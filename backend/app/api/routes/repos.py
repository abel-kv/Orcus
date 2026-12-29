"""Repository management, file/branch/commit browsing, and Git credential routes (FR-010..014)."""

from __future__ import annotations

import base64
import binascii
import mimetypes
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_authorized_repository, get_current_user, get_optional_user
from app.core.audit import record_audit_event
from app.core.security import decode_access_token, decrypt_secret, encrypt_secret, mask_secret
from app.db.base import get_db
from app.db.models import (
    ExternalGitCredential,
    PullRequest,
    Repository,
    RepositoryPermission,
    User,
)
from app.schemas.repos import (
    GitCredentialCreateRequest,
    GitCredentialResponse,
    PullRequestCreateRequest,
    PullRequestResponse,
    RepoBranchResponse,
    RepoCommitResponse,
    RepoContributorStat,
    RepoDetailsResponse,
    RepoFileContentResponse,
    RepoLanguageStat,
    RepositoryCreateRequest,
    RepositoryImportRequest,
    RepositoryLocalImportRequest,
    RepositoryResponse,
    RepositoryUpdateRequest,
    RepoTreeEntry,
)
from app.services.git_service import GitServiceError, _run_git, git_service

router = APIRouter(prefix="/repos", tags=["repositories"])


@router.post("/credentials", response_model=GitCredentialResponse, status_code=status.HTTP_201_CREATED)
def create_git_credential(
    payload: GitCredentialCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GitCredentialResponse:
    cred = ExternalGitCredential(
        user_id=current_user.id,
        provider=payload.provider.strip().lower(),
        label=payload.label.strip(),
        encrypted_token=encrypt_secret(payload.token.strip()),
        masked_token=mask_secret(payload.token.strip()),
        scope=payload.scope.strip(),
    )
    db.add(cred)
    db.flush()
    record_audit_event(
        db,
        user_id=current_user.id,
        action="git_credential.created",
        resource_type="external_git_credential",
        resource_id=cred.id,
        metadata={"provider": cred.provider},
    )
    db.commit()
    db.refresh(cred)
    return GitCredentialResponse.model_validate(cred)


@router.get("/credentials", response_model=list[GitCredentialResponse])
def list_git_credentials(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GitCredentialResponse]:
    creds = db.scalars(
        select(ExternalGitCredential)
        .where(ExternalGitCredential.user_id == current_user.id)
        .order_by(ExternalGitCredential.created_at.desc())
    ).all()
    return [GitCredentialResponse.model_validate(c) for c in creds]


@router.delete("/credentials/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_git_credential(
    credential_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    cred = db.get(ExternalGitCredential, credential_id)
    if cred is None or cred.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credential not found")
    db.delete(cred)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="git_credential.deleted",
        resource_type="external_git_credential",
        resource_id=credential_id,
    )
    db.commit()


@router.get("", response_model=list[RepositoryResponse])
def list_repositories(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RepositoryResponse]:
    permitted_repo_ids = select(RepositoryPermission.repository_id).where(
        RepositoryPermission.user_id == current_user.id
    )
    repos = db.scalars(
        select(Repository)
        .where(
            or_(
                Repository.owner_id == current_user.id,
                Repository.visibility == "public",
                Repository.id.in_(permitted_repo_ids),
            )
        )
        .order_by(Repository.updated_at.desc())
    ).all()
    return [RepositoryResponse.model_validate(r) for r in repos]


@router.post("", response_model=RepositoryResponse, status_code=status.HTTP_201_CREATED)
def create_repository(
    payload: RepositoryCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    existing = db.scalar(
        select(Repository).where(
            Repository.owner_id == current_user.id,
            Repository.name == payload.name,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already own a repository with this name",
        )

    repo = Repository(
        owner_id=current_user.id,
        name=payload.name,
        description=payload.description.strip(),
        visibility=payload.visibility,
        default_branch="main",
        local_path="",
    )
    db.add(repo)
    db.flush()

    try:
        bare_path, default_branch = git_service.create_bare_repository(
            repo_id=repo.id,
            repo_name=repo.name,
            description=repo.description,
            visibility=repo.visibility,
            template=payload.template,
            author_name=current_user.name,
            author_email=current_user.email,
        )
    except GitServiceError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    repo.local_path = str(bare_path)
    repo.default_branch = default_branch
    record_audit_event(
        db,
        user_id=current_user.id,
        action="repo.created",
        resource_type="repository",
        resource_id=repo.id,
        metadata={"name": repo.name, "visibility": repo.visibility, "template": payload.template},
    )
    db.commit()
    db.refresh(repo)
    return RepositoryResponse.model_validate(repo)


@router.post("/import", response_model=RepositoryResponse, status_code=status.HTTP_201_CREATED)
def import_repository(
    payload: RepositoryImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    existing = db.scalar(
        select(Repository).where(
            Repository.owner_id == current_user.id,
            Repository.name == payload.name,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already own a repository with this name",
        )

    raw_token: str | None = None
    if payload.credential_id:
        cred = db.get(ExternalGitCredential, payload.credential_id)
        if cred is None or cred.user_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Git credential not found")
        raw_token = decrypt_secret(cred.encrypted_token)

    repo = Repository(
        owner_id=current_user.id,
        name=payload.name,
        description=payload.description.strip(),
        visibility=payload.visibility,
        remote_url=payload.remote_url.strip(),
        default_branch="main",
        local_path="",
        external_credential_id=payload.credential_id,
    )
    db.add(repo)
    db.flush()

    try:
        bare_path, default_branch = git_service.import_remote_repository(
            repo_id=repo.id,
            remote_url=payload.remote_url,
            token=raw_token,
        )
    except GitServiceError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    repo.local_path = str(bare_path)
    repo.default_branch = default_branch
    record_audit_event(
        db,
        user_id=current_user.id,
        action="repo.imported",
        resource_type="repository",
        resource_id=repo.id,
        metadata={"name": repo.name, "visibility": repo.visibility},
    )
    db.commit()
    db.refresh(repo)
    return RepositoryResponse.model_validate(repo)


@router.post("/import-local", response_model=RepositoryResponse, status_code=status.HTTP_201_CREATED)
def import_local_repository(
    payload: RepositoryLocalImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    existing = db.scalar(
        select(Repository).where(
            Repository.owner_id == current_user.id,
            Repository.name == payload.name,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already own a repository with this name",
        )

    decoded_files: list[tuple[str, bytes]] = []
    for entry in payload.files:
        try:
            raw_bytes = base64.b64decode(entry.content_b64, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid base64 content for {entry.path}",
            ) from exc
        decoded_files.append((entry.path, raw_bytes))

    repo = Repository(
        owner_id=current_user.id,
        name=payload.name,
        description=payload.description.strip() or "Imported from local storage",
        visibility=payload.visibility,
        default_branch="main",
        local_path="",
    )
    db.add(repo)
    db.flush()

    try:
        bare_path, default_branch = git_service.import_local_files_repository(
            repo_id=repo.id,
            repo_name=repo.name,
            description=repo.description,
            visibility=repo.visibility,
            files=decoded_files,
            author_name=current_user.name,
            author_email=current_user.email,
        )
    except GitServiceError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    repo.local_path = str(bare_path)
    repo.default_branch = default_branch
    record_audit_event(
        db,
        user_id=current_user.id,
        action="repo.imported_local",
        resource_type="repository",
        resource_id=repo.id,
        metadata={"name": repo.name, "visibility": repo.visibility, "file_count": len(decoded_files)},
    )
    db.commit()
    db.refresh(repo)
    return RepositoryResponse.model_validate(repo)


@router.get("/{repo_id}", response_model=RepositoryResponse)
def get_repository(
    repo_id: str,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    return RepositoryResponse.model_validate(repo)


@router.get("/{repo_id}/tree", response_model=list[RepoTreeEntry])
def get_repository_tree(
    repo_id: str,
    ref: str = Query(default="HEAD"),
    path: str = Query(default=""),
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[RepoTreeEntry]:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    try:
        items = git_service.list_tree(Path(repo.local_path), ref=ref, path=path)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return [RepoTreeEntry(**item) for item in items]


@router.get("/{repo_id}/blob", response_model=RepoFileContentResponse)
def get_repository_blob(
    repo_id: str,
    path: str = Query(..., min_length=1),
    ref: str = Query(default="HEAD"),
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> RepoFileContentResponse:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    try:
        content = git_service.read_blob(Path(repo.local_path), ref=ref, file_path=path)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return RepoFileContentResponse(path=path, ref=ref, content=content)


@router.get("/{repo_id}/raw")
def get_repository_raw_blob(
    repo_id: str,
    path: str = Query(..., min_length=1),
    ref: str = Query(default="HEAD"),
    token: str | None = Query(default=None),
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> Response:
    """Serve raw binary/text file from Git bare repo for PDF, image, and media previews."""
    effective_user = current_user
    if effective_user is None and token:
        decoded = decode_access_token(token)
        if decoded and "sub" in decoded:
            effective_user = db.get(User, decoded["sub"])
    repo = get_authorized_repository(repo_id, user=effective_user, db=db)

    proc = subprocess.run(
        ["git", "show", f"{ref}:{path}"],
        cwd=str(Path(repo.local_path)),
        capture_output=True,
        timeout=15,
        check=False,
    )
    if proc.returncode != 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found in repository")

    mime, _ = mimetypes.guess_type(path)
    if path.lower().endswith(".pdf"):
        mime = "application/pdf"
    elif path.lower().endswith(".svg"):
        mime = "image/svg+xml"
    return Response(
        content=proc.stdout,
        media_type=mime or "application/octet-stream",
        headers={"Content-Disposition": f'inline; filename="{Path(path).name}"'},
    )


@router.get("/{repo_id}/branches", response_model=list[RepoBranchResponse])
def get_repository_branches(
    repo_id: str,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[RepoBranchResponse]:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    items = git_service.list_branches(Path(repo.local_path), default_branch=repo.default_branch)
    return [RepoBranchResponse(**item) for item in items]


@router.get("/{repo_id}/commits", response_model=list[RepoCommitResponse])
def get_repository_commits(
    repo_id: str,
    ref: str = Query(default="HEAD"),
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[RepoCommitResponse]:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    try:
        items = git_service.list_commits(Path(repo.local_path), ref=ref, limit=limit)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return [RepoCommitResponse(**item) for item in items]


@router.get("/{repo_id}/details", response_model=RepoDetailsResponse)
def get_repository_details(
    repo_id: str,
    ref: str = Query(default="HEAD"),
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> RepoDetailsResponse:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    bare_path = Path(repo.local_path)

    # README preview
    readme_content: str | None = None
    for candidate in ("README.md", "readme.md", "README.txt"):
        try:
            readme_content = git_service.read_blob(bare_path, ref=ref, file_path=candidate)
            break
        except GitServiceError:
            continue

    # Language breakdown from Git tree
    ext_map = {
        ".py": ("Python", "#3572A5"),
        ".ts": ("TypeScript", "#3178c6"),
        ".tsx": ("TypeScript", "#3178c6"),
        ".js": ("JavaScript", "#f1e05a"),
        ".jsx": ("JavaScript", "#f1e05a"),
        ".html": ("HTML", "#e34c26"),
        ".css": ("CSS", "#563d7c"),
        ".java": ("Java", "#b07219"),
        ".c": ("C", "#555555"),
        ".cpp": ("C++", "#f34b7d"),
        ".go": ("Go", "#00ADD8"),
        ".rs": ("Rust", "#dea584"),
        ".ipynb": ("Jupyter Notebook", "#DA5B0B"),
        ".php": ("PHP", "#4F5D95"),
        ".rb": ("Ruby", "#701516"),
    }
    lang_bytes: dict[str, int] = {}
    lang_colors: dict[str, str] = {}
    try:
        proc = _run_git(["ls-tree", "-r", "-l", ref], cwd=bare_path)
        for line in proc.stdout.splitlines():
            parts = line.split()
            if len(parts) < 5 or parts[1] != "blob":
                continue
            size = int(parts[3]) if parts[3].isdigit() else 1
            file_path = parts[4].lower()
            for ext, (lname, lcolor) in ext_map.items():
                if file_path.endswith(ext):
                    lang_bytes[lname] = lang_bytes.get(lname, 0) + max(size, 1)
                    lang_colors[lname] = lcolor
                    break
    except GitServiceError:
        pass

    total_bytes = sum(lang_bytes.values()) or 1
    languages = [
        RepoLanguageStat(
            name=name,
            percent=round((b / total_bytes) * 100, 1),
            color=lang_colors[name],
        )
        for name, b in sorted(lang_bytes.items(), key=lambda item: item[1], reverse=True)
    ]

    # Contributors (owner + explicit collaborators)
    contributors: list[RepoContributorStat] = []
    seen_names: set[str] = set()
    owner = db.get(User, repo.owner_id)
    if owner:
        contributors.append(
            RepoContributorStat(
                name=owner.name,
                username=owner.username,
                avatar_color=owner.avatar_color,
                role="owner",
            )
        )
        seen_names.add(owner.name.lower())

    perms = db.scalars(select(RepositoryPermission).where(RepositoryPermission.repository_id == repo.id)).all()
    for p in perms:
        u = db.get(User, p.user_id)
        if u and u.name.lower() not in seen_names:
            contributors.append(
                RepoContributorStat(
                    name=u.name,
                    username=u.username,
                    avatar_color=u.avatar_color,
                    role=p.role,
                )
            )
            seen_names.add(u.name.lower())

    commits = git_service.list_commits(bare_path, ref=ref, limit=100)
    branches = git_service.list_branches(bare_path, default_branch=repo.default_branch)

    return RepoDetailsResponse(
        readme_content=readme_content,
        languages=languages,
        contributors=contributors,
        commit_count=len(commits),
        branch_count=len(branches),
    )


@router.patch("/{repo_id}", response_model=RepositoryResponse)
def update_repository(
    repo_id: str,
    payload: RepositoryUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    repo = get_authorized_repository(repo_id, user=current_user, db=db, require_write=True)
    if payload.name is not None:
        repo.name = payload.name.strip()
    if payload.description is not None:
        repo.description = payload.description.strip()
    if payload.visibility is not None:
        repo.visibility = payload.visibility
    if payload.default_branch is not None:
        repo.default_branch = payload.default_branch.strip()
    record_audit_event(
        db,
        user_id=current_user.id,
        action="repo.updated",
        resource_type="repository",
        resource_id=repo.id,
    )
    db.commit()
    db.refresh(repo)
    return RepositoryResponse.model_validate(repo)


@router.delete("/{repo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_repository(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    import shutil

    repo = get_authorized_repository(repo_id, user=current_user, db=db, require_write=True)
    bare_path = Path(repo.local_path)
    if bare_path.exists():
        shutil.rmtree(bare_path, ignore_errors=True)
    for ws in list(repo.workspaces):
        ws_dir = Path(ws.local_path)
        if ws_dir.exists():
            shutil.rmtree(ws_dir, ignore_errors=True)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="repo.deleted",
        resource_type="repository",
        resource_id=repo.id,
    )
    db.delete(repo)
    db.commit()


@router.get("/{repo_id}/pulls", response_model=list[PullRequestResponse])
def list_pull_requests(
    repo_id: str,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> list[PullRequestResponse]:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    prs = db.scalars(
        select(PullRequest)
        .where(PullRequest.repository_id == repo.id)
        .order_by(PullRequest.created_at.desc())
    ).all()
    return [PullRequestResponse.model_validate(p) for p in prs]


@router.post("/{repo_id}/pulls", response_model=PullRequestResponse, status_code=status.HTTP_201_CREATED)
def create_pull_request(
    repo_id: str,
    payload: PullRequestCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PullRequestResponse:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    pr = PullRequest(
        repository_id=repo.id,
        author_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        source_branch=payload.source_branch.strip(),
        target_branch=payload.target_branch.strip(),
    )
    db.add(pr)
    db.flush()
    record_audit_event(
        db,
        user_id=current_user.id,
        action="git.pull_request_created",
        resource_type="pull_request",
        resource_id=pr.id,
        metadata={"source": pr.source_branch, "target": pr.target_branch},
    )
    db.commit()
    db.refresh(pr)
    return PullRequestResponse.model_validate(pr)


@router.post("/{repo_id}/pulls/{pr_id}/merge", response_model=PullRequestResponse)
def merge_pull_request(
    repo_id: str,
    pr_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PullRequestResponse:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    pr = db.get(PullRequest, pr_id)
    if pr is None or pr.repository_id != repo.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pull request not found")
    if pr.status != "open":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Pull request is {pr.status}")
    try:
        git_service.merge_bare_branches(
            bare_path=Path(repo.local_path),
            source_branch=pr.source_branch,
            target_branch=pr.target_branch,
            author_name=current_user.name,
            author_email=current_user.email,
        )
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    pr.status = "merged"
    pr.merged_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(pr)
    return PullRequestResponse.model_validate(pr)


@router.post("/{repo_id}/pulls/{pr_id}/close", response_model=PullRequestResponse)
def close_pull_request(
    repo_id: str,
    pr_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PullRequestResponse:
    repo = get_authorized_repository(repo_id, user=current_user, db=db)
    pr = db.get(PullRequest, pr_id)
    if pr is None or pr.repository_id != repo.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pull request not found")
    pr.status = "closed"
    db.commit()
    db.refresh(pr)
    return PullRequestResponse.model_validate(pr)

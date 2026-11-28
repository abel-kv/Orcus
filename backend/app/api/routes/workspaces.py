"""Workspace lifecycle, file CRUD, terminal, preview proxy, and workspace Git routes."""

from __future__ import annotations

import asyncio
import secrets
from datetime import datetime, timezone
from pathlib import Path
import httpx
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_authorized_repository, get_current_user, get_optional_user, get_owned_workspace
from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.security import decode_access_token, decrypt_secret
from app.db.base import get_db
from app.db.models import ExternalGitCredential, Repository, UsageRecord, User, Workspace, WorkspaceResource
from app.schemas.auth import MessageResponse
from app.schemas.repos import (
    GitBranchCreateRequest,
    GitBranchMergeRequest,
    GitBranchSwitchRequest,
    GitCommitRequest,
    GitConflictFile,
    GitDiffResponse,
    GitMergeResponse,
    GitPathsRequest,
    GitResolveConflictRequest,
    GitStatusResponse,
    GitSyncRequest,
    RepoBranchResponse,
    RepoCommitResponse,
)
from app.schemas.workspaces import (
    TerminalExecRequest,
    TerminalExecResponse,
    WorkspaceCreateRequest,
    WorkspaceFileEntry,
    WorkspaceFileReadResponse,
    WorkspaceFileRenameRequest,
    WorkspaceFileWriteRequest,
    WorkspacePreviewVisibilityRequest,
    WorkspaceResourceUpdateRequest,
    WorkspaceResponse,
    WorkspaceRunRequest,
    WorkspaceRunResponse,
    WorkspaceSearchMatch,
)
from app.services.git_service import GitServiceError, git_service
from app.services.workspace_service import ConfirmationRequiredError, WorkspaceError, workspace_manager

router = APIRouter(tags=["workspaces"])


def _touch_workspace(ws: Workspace) -> None:
    ws.last_active_at = datetime.now(timezone.utc)


def _resolve_repo_token(db: Session, repo: Repository, user: User) -> str | None:
    if not repo.external_credential_id:
        return None
    cred = db.get(ExternalGitCredential, repo.external_credential_id)
    if cred is None or cred.user_id != user.id:
        return None
    return decrypt_secret(cred.encrypted_token)


@router.get("/workspaces", response_model=list[WorkspaceResponse])
def list_workspaces(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WorkspaceResponse]:
    items = db.scalars(
        select(Workspace)
        .where(Workspace.user_id == current_user.id)
        .order_by(Workspace.last_active_at.desc())
    ).all()
    return [WorkspaceResponse.model_validate(w) for w in items]


@router.post("/workspaces", response_model=WorkspaceResponse, status_code=status.HTTP_201_CREATED)
def launch_workspace(
    payload: WorkspaceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    repo = get_authorized_repository(payload.repository_id, user=current_user, db=db)

    # Enforce one workspace per repository per user
    existing_ws = db.scalar(
        select(Workspace)
        .where(Workspace.user_id == current_user.id, Workspace.repository_id == repo.id)
        .order_by(Workspace.created_at.desc())
    )
    if existing_ws is not None:
        if existing_ws.status != "running":
            try:
                existing_ws.sandbox_id = workspace_manager.start_workspace(existing_ws)
                existing_ws.status = "running"
                existing_ws.stopped_at = None
            except WorkspaceError as exc:
                existing_ws.status = "error"
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)
                ) from exc
        existing_ws.runtime = payload.runtime
        _touch_workspace(existing_ws)
        db.commit()
        db.refresh(existing_ws)
        return WorkspaceResponse.model_validate(existing_ws)

    active_count = db.scalar(
        select(func.count(Workspace.id)).where(Workspace.user_id == current_user.id)
    ) or 0
    if active_count >= settings.max_workspaces_per_user:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Workspace quota reached (max {settings.max_workspaces_per_user})",
        )

    ws_id_slug = secrets.token_hex(6)
    ws = Workspace(
        user_id=current_user.id,
        repository_id=repo.id,
        status="starting",
        runtime=payload.runtime,
        local_path="",
        preview_subdomain=f"ws-{ws_id_slug}",
        idle_timeout_seconds=payload.idle_timeout_seconds,
    )
    db.add(ws)
    db.flush()

    ws_dir = workspace_manager.workspace_dir(ws.id)
    ws.local_path = str(ws_dir)

    resource = WorkspaceResource(
        workspace_id=ws.id,
        cpu_limit=payload.cpu_limit,
        memory_limit=payload.memory_limit,
        storage_limit=payload.storage_limit,
    )
    db.add(resource)

    try:
        git_service.clone_into_workspace(
            bare_path=Path(repo.local_path),
            workspace_dir=ws_dir,
            author_name=current_user.name,
            author_email=current_user.email,
        )
        ws.sandbox_id = workspace_manager.start_workspace(ws)
        ws.status = "running"
    except (GitServiceError, WorkspaceError) as exc:
        ws.status = "error"
        db.commit()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc

    _touch_workspace(ws)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="workspace.launched",
        resource_type="workspace",
        resource_id=ws.id,
        metadata={"repository_id": repo.id, "runtime": ws.runtime},
    )
    db.commit()
    db.refresh(ws)
    return WorkspaceResponse.model_validate(ws)


@router.get("/workspaces/{workspace_id}", response_model=WorkspaceResponse)
def get_workspace(ws: Workspace = Depends(get_owned_workspace)) -> WorkspaceResponse:
    return WorkspaceResponse.model_validate(ws)


@router.post("/workspaces/{workspace_id}/stop", response_model=WorkspaceResponse)
def stop_workspace(
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    now = datetime.now(timezone.utc)
    if ws.status == "running":
        last = ws.last_active_at
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        elapsed = max(0.0, (now - last).total_seconds())
        db.add(
            UsageRecord(
                user_id=current_user.id,
                workspace_id=ws.id,
                provider="workspace",
                model=ws.runtime,
                credential_source="platform",
                compute_seconds=elapsed,
            )
        )
    workspace_manager.stop_workspace(ws)
    ws.status = "stopped"
    ws.preview_port = None
    ws.stopped_at = now
    record_audit_event(
        db,
        user_id=current_user.id,
        action="workspace.stopped",
        resource_type="workspace",
        resource_id=ws.id,
    )
    db.commit()
    db.refresh(ws)
    return WorkspaceResponse.model_validate(ws)


@router.post("/workspaces/{workspace_id}/restart", response_model=WorkspaceResponse)
def restart_workspace(
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    workspace_manager.stop_workspace(ws)
    try:
        ws.sandbox_id = workspace_manager.start_workspace(ws)
        ws.status = "running"
        ws.stopped_at = None
        _touch_workspace(ws)
    except WorkspaceError as exc:
        ws.status = "error"
        db.commit()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc

    record_audit_event(
        db,
        user_id=current_user.id,
        action="workspace.restarted",
        resource_type="workspace",
        resource_id=ws.id,
    )
    db.commit()
    db.refresh(ws)
    return WorkspaceResponse.model_validate(ws)


@router.delete("/workspaces/{workspace_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workspace(
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    workspace_manager.stop_workspace(ws)
    ws_dir = Path(ws.local_path)
    if ws_dir.exists():
        import shutil

        shutil.rmtree(ws_dir, ignore_errors=True)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="workspace.deleted",
        resource_type="workspace",
        resource_id=ws.id,
    )
    db.delete(ws)
    db.commit()


# --- File Explorer & Editor CRUD (FR-022) ---


@router.get("/workspaces/{workspace_id}/files", response_model=list[WorkspaceFileEntry])
def list_workspace_files(
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> list[WorkspaceFileEntry]:
    _touch_workspace(ws)
    db.commit()
    entries = workspace_manager.list_files(Path(ws.local_path))
    return [WorkspaceFileEntry(**item) for item in entries]


@router.get("/workspaces/{workspace_id}/search", response_model=list[WorkspaceSearchMatch])
def search_workspace_files(
    q: str = Query(..., min_length=1, max_length=200),
    ws: Workspace = Depends(get_owned_workspace),
) -> list[WorkspaceSearchMatch]:
    matches = workspace_manager.search_files(Path(ws.local_path), q)
    return [WorkspaceSearchMatch(**m) for m in matches]


@router.get("/workspaces/{workspace_id}/files/read", response_model=WorkspaceFileReadResponse)
def read_workspace_file(
    path: str = Query(..., min_length=1),
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> WorkspaceFileReadResponse:
    try:
        content = workspace_manager.read_file(Path(ws.local_path), path)
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return WorkspaceFileReadResponse(path=path, content=content)


@router.put("/workspaces/{workspace_id}/files/write", response_model=MessageResponse)
def write_workspace_file(
    payload: WorkspaceFileWriteRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> MessageResponse:
    try:
        workspace_manager.write_file(Path(ws.local_path), payload.path, payload.content)
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return MessageResponse(message=f"Saved {payload.path}")


@router.post("/workspaces/{workspace_id}/files/rename", response_model=MessageResponse)
def rename_workspace_file(
    payload: WorkspaceFileRenameRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> MessageResponse:
    try:
        workspace_manager.rename_path(Path(ws.local_path), payload.old_path, payload.new_path)
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return MessageResponse(message=f"Moved {payload.old_path} to {payload.new_path}")


@router.delete("/workspaces/{workspace_id}/files", response_model=MessageResponse)
def delete_workspace_file(
    path: str = Query(..., min_length=1),
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> MessageResponse:
    try:
        workspace_manager.delete_path(Path(ws.local_path), path)
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return MessageResponse(message=f"Deleted {path}")


# --- Run, Preview & Terminal (FR-023, FR-025, FR-026) ---


@router.post("/workspaces/{workspace_id}/run", response_model=WorkspaceRunResponse)
def run_workspace_app(
    payload: WorkspaceRunRequest | None = None,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> WorkspaceRunResponse:
    if ws.status != "running":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Workspace must be running")
    try:
        port, cmd_str = workspace_manager.start_preview_app(
            ws, custom_command=payload.command if payload else None
        )
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    ws.preview_port = port
    _touch_workspace(ws)
    db.commit()
    return WorkspaceRunResponse(
        running=True,
        preview_subdomain=ws.preview_subdomain,
        preview_port=port,
        preview_url=f"/api/preview/{ws.preview_subdomain}/",
        command=cmd_str,
    )


@router.post("/workspaces/{workspace_id}/run/stop", response_model=WorkspaceRunResponse)
def stop_workspace_app(
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> WorkspaceRunResponse:
    workspace_manager.stop_preview_app(ws.id)
    ws.preview_port = None
    _touch_workspace(ws)
    db.commit()
    return WorkspaceRunResponse(
        running=False,
        preview_subdomain=ws.preview_subdomain,
        preview_port=None,
        preview_url=None,
    )


@router.api_route("/preview/{preview_subdomain}/{subpath:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"])
async def proxy_workspace_preview(
    preview_subdomain: str,
    subpath: str,
    request: Request,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> Response:
    """Origin-isolated preview gateway enforcing private workspace auth and cookie stripping."""
    ws = db.scalar(select(Workspace).where(Workspace.preview_subdomain == preview_subdomain))
    if ws is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preview target not found")

    repo = db.get(Repository, ws.repository_id)
    if not ws.preview_public and repo and repo.visibility == "private":
        # Allow owner via header or ?token= for iframe/new-tab previews
        token_param = request.query_params.get("token")
        authorized_user = current_user
        if authorized_user is None and token_param:
            decoded = decode_access_token(token_param)
            if decoded and "sub" in decoded:
                authorized_user = db.get(User, decoded["sub"])
        if authorized_user is None or authorized_user.id != ws.user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Private workspace preview denied")

    handle = workspace_manager.get_preview_handle(ws.id)
    port = handle.port if handle else ws.preview_port
    if not port:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Workspace app is not running")

    target_url = f"http://127.0.0.1:{port}/{subpath}"
    fwd_headers = {
        k: v
        for k, v in request.headers.items()
        if k.lower() not in {"host", "cookie", "authorization"}
    }
    body = await request.body()
    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            upstream = await client.request(
                method=request.method,
                url=target_url,
                headers=fwd_headers,
                content=body,
            )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Preview upstream unreachable: {exc}",
            ) from exc

    resp_headers = {
        k: v
        for k, v in upstream.headers.items()
        if k.lower() not in {"set-cookie", "transfer-encoding", "content-encoding", "content-length"}
    }
    resp_headers["X-Atheon-Preview-Sandbox"] = preview_subdomain
    return Response(content=upstream.content, status_code=upstream.status_code, headers=resp_headers)


@router.post("/workspaces/{workspace_id}/terminal/exec", response_model=TerminalExecResponse)
def exec_terminal_command(
    payload: TerminalExecRequest,
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TerminalExecResponse:
    if ws.status != "running":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Workspace must be running")
    try:
        code, stdout, stderr = workspace_manager.exec_command(
            ws, payload.command, confirmed=payload.confirmed
        )
    except ConfirmationRequiredError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    _touch_workspace(ws)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="workspace.terminal_exec",
        resource_type="workspace",
        resource_id=ws.id,
        metadata={"exit_code": code, "confirmed": payload.confirmed},
    )
    db.commit()
    return TerminalExecResponse(exit_code=code, stdout=stdout, stderr=stderr)


@router.websocket("/workspaces/{workspace_id}/terminal/ws")
async def workspace_terminal_ws(
    websocket: WebSocket,
    workspace_id: str,
    token: str = Query(...),
    db: Session = Depends(get_db),
) -> None:
    """Interactive WebSocket terminal endpoint for xterm.js."""
    decoded = decode_access_token(token)
    if not decoded or "sub" not in decoded:
        await websocket.close(code=4401)
        return
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != decoded["sub"]:
        await websocket.close(code=4403)
        return

    await websocket.accept()
    await websocket.send_text(f"ATHEON Sandbox Terminal ({ws.runtime}) - {ws.local_path}\r\n$ ")
    try:
        while True:
            raw_cmd = await websocket.receive_text()
            cmd = raw_cmd.strip()
            if not cmd:
                await websocket.send_text("$ ")
                continue
            try:
                code, out, err = await asyncio.to_thread(
                    workspace_manager.exec_command, ws, cmd, confirmed=False
                )
                output = (out or "") + (err or "")
                if output and not output.endswith("\n"):
                    output += "\n"
                await websocket.send_text(f"{output}[exit {code}]\r\n$ ")
                _touch_workspace(ws)
                db.commit()
            except ConfirmationRequiredError:
                await websocket.send_text(
                    "[blocked: destructive/external command requires explicit confirmation in IDE]\r\n$ "
                )
            except WorkspaceError as exc:
                await websocket.send_text(f"[error: {exc}]\r\n$ ")
    except WebSocketDisconnect:
        return


# --- Workspace Git Operations (FR-040..048, FR-074) ---


@router.get("/workspaces/{workspace_id}/git/status", response_model=GitStatusResponse)
def get_workspace_git_status(
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> GitStatusResponse:
    try:
        data = git_service.workspace_status(Path(ws.local_path))
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return GitStatusResponse(**data)


@router.get("/workspaces/{workspace_id}/git/diff", response_model=GitDiffResponse)
def get_workspace_git_diff(ws: Workspace = Depends(get_owned_workspace)) -> GitDiffResponse:
    try:
        data = git_service.workspace_diff(Path(ws.local_path))
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return GitDiffResponse(**data)


@router.post("/workspaces/{workspace_id}/git/stage", response_model=MessageResponse)
def stage_workspace_files(
    payload: GitPathsRequest,
    ws: Workspace = Depends(get_owned_workspace),
) -> MessageResponse:
    try:
        git_service.workspace_stage(Path(ws.local_path), payload.paths)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return MessageResponse(message="Files staged")


@router.post("/workspaces/{workspace_id}/git/unstage", response_model=MessageResponse)
def unstage_workspace_files(
    payload: GitPathsRequest,
    ws: Workspace = Depends(get_owned_workspace),
) -> MessageResponse:
    try:
        git_service.workspace_unstage(Path(ws.local_path), payload.paths)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return MessageResponse(message="Files unstaged")


@router.post("/workspaces/{workspace_id}/git/commit", response_model=MessageResponse)
def commit_workspace_changes(
    payload: GitCommitRequest,
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    try:
        sha = git_service.workspace_commit(Path(ws.local_path), payload.message.strip())
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    _touch_workspace(ws)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="git.commit",
        resource_type="workspace",
        resource_id=ws.id,
        metadata={"sha": sha},
    )
    db.commit()
    return MessageResponse(message=f"Committed {sha[:8]}")


@router.get("/workspaces/{workspace_id}/git/branches", response_model=list[RepoBranchResponse])
def list_workspace_branches(ws: Workspace = Depends(get_owned_workspace)) -> list[RepoBranchResponse]:
    return [RepoBranchResponse(**b) for b in git_service.workspace_branches(Path(ws.local_path))]


@router.post("/workspaces/{workspace_id}/git/branches", response_model=MessageResponse)
def create_workspace_branch(
    payload: GitBranchCreateRequest,
    ws: Workspace = Depends(get_owned_workspace),
) -> MessageResponse:
    try:
        git_service.workspace_create_branch(Path(ws.local_path), payload.name, checkout=payload.checkout)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return MessageResponse(message=f"Created branch {payload.name}")


@router.post("/workspaces/{workspace_id}/git/branches/switch", response_model=MessageResponse)
def switch_workspace_branch(
    payload: GitBranchSwitchRequest,
    ws: Workspace = Depends(get_owned_workspace),
) -> MessageResponse:
    try:
        git_service.workspace_switch_branch(Path(ws.local_path), payload.name)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return MessageResponse(message=f"Switched to branch {payload.name}")


@router.delete("/workspaces/{workspace_id}/git/branches/{branch_name}", response_model=MessageResponse)
def delete_workspace_branch(
    branch_name: str,
    ws: Workspace = Depends(get_owned_workspace),
) -> MessageResponse:
    try:
        git_service.workspace_delete_branch(Path(ws.local_path), branch_name)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return MessageResponse(message=f"Deleted branch {branch_name}")


@router.get("/workspaces/{workspace_id}/git/commits", response_model=list[RepoCommitResponse])
def list_workspace_commits(
    ws: Workspace = Depends(get_owned_workspace),
    limit: int = Query(default=25, ge=1, le=100),
) -> list[RepoCommitResponse]:
    repo_commits = git_service.list_commits(Path(ws.local_path) / ".git", ref="HEAD", limit=limit)
    return [RepoCommitResponse(**c) for c in repo_commits]


@router.post("/workspaces/{workspace_id}/git/pull", response_model=MessageResponse)
def pull_workspace_changes(
    payload: GitSyncRequest,
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    repo = db.get(Repository, ws.repository_id)
    token = _resolve_repo_token(db, repo, current_user) if repo else None
    try:
        output = git_service.workspace_pull(
            Path(ws.local_path), remote=payload.remote, branch=payload.branch, token=token
        )
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return MessageResponse(message=output)


@router.post("/workspaces/{workspace_id}/git/fetch", response_model=MessageResponse)
def fetch_workspace_changes(
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    repo = db.get(Repository, ws.repository_id)
    token = _resolve_repo_token(db, repo, current_user) if repo else None
    try:
        output = git_service.workspace_fetch(Path(ws.local_path), token=token)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return MessageResponse(message=output)


@router.post("/workspaces/{workspace_id}/git/merge", response_model=GitMergeResponse)
def merge_workspace_branch(
    payload: GitBranchMergeRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> GitMergeResponse:
    try:
        res = git_service.workspace_merge(Path(ws.local_path), payload.source_branch)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return GitMergeResponse(**res)


@router.get("/workspaces/{workspace_id}/git/conflicts", response_model=list[GitConflictFile])
def list_workspace_conflicts(ws: Workspace = Depends(get_owned_workspace)) -> list[GitConflictFile]:
    return [GitConflictFile(**c) for c in git_service.workspace_conflicts(Path(ws.local_path))]


@router.post("/workspaces/{workspace_id}/git/conflicts/resolve", response_model=MessageResponse)
def resolve_workspace_conflict(
    payload: GitResolveConflictRequest,
    ws: Workspace = Depends(get_owned_workspace),
) -> MessageResponse:
    try:
        git_service.workspace_resolve_conflict(Path(ws.local_path), payload.path, payload.resolved_content)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return MessageResponse(message=f"Resolved conflict in {payload.path}")


@router.post("/workspaces/{workspace_id}/install-deps", response_model=TerminalExecResponse)
def install_workspace_dependencies(
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> TerminalExecResponse:
    try:
        code, stdout, stderr = workspace_manager.install_dependencies(ws)
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _touch_workspace(ws)
    db.commit()
    return TerminalExecResponse(exit_code=code, stdout=stdout, stderr=stderr)


@router.patch("/workspaces/{workspace_id}/resources", response_model=WorkspaceResponse)
def update_workspace_resources(
    payload: WorkspaceResourceUpdateRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    if ws.resource_limits is None:
        ws.resource_limits = WorkspaceResource(
            workspace_id=ws.id,
            cpu_limit=payload.cpu_limit,
            memory_limit=payload.memory_limit,
            storage_limit=payload.storage_limit,
        )
    else:
        ws.resource_limits.cpu_limit = payload.cpu_limit
        ws.resource_limits.memory_limit = payload.memory_limit
        ws.resource_limits.storage_limit = payload.storage_limit
    db.commit()
    db.refresh(ws)
    return WorkspaceResponse.model_validate(ws)


@router.post("/workspaces/{workspace_id}/preview-visibility", response_model=WorkspaceResponse)
def set_preview_visibility(
    payload: WorkspacePreviewVisibilityRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    ws.preview_public = payload.public
    db.commit()
    db.refresh(ws)
    return WorkspaceResponse.model_validate(ws)


@router.post("/workspaces/{workspace_id}/git/push", response_model=MessageResponse)
def push_workspace_changes(
    payload: GitSyncRequest,
    ws: Workspace = Depends(get_owned_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if not payload.confirmed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Push requires explicit user confirmation (FR-074 policy)",
        )
    repo = db.get(Repository, ws.repository_id)
    token = _resolve_repo_token(db, repo, current_user) if repo else None
    try:
        output = git_service.workspace_push(
            Path(ws.local_path), remote=payload.remote, branch=payload.branch, token=token
        )
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    _touch_workspace(ws)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="git.push",
        resource_type="workspace",
        resource_id=ws.id,
        metadata={"remote": payload.remote, "branch": payload.branch or "current"},
    )
    db.commit()
    return MessageResponse(message=output)

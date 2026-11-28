"""API dependencies for authentication and repository/workspace authorization."""

from __future__ import annotations

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.base import get_db
from app.db.models import Repository, RepositoryPermission, User, Workspace

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and validate the current authenticated user from a Bearer JWT."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    payload = decode_access_token(credentials.credentials)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    user = db.get(User, payload["sub"])
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    return user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """Return authenticated user if Bearer token is present and valid, else None."""
    if credentials is None or not credentials.credentials:
        return None
    payload = decode_access_token(credentials.credentials)
    if not payload or "sub" not in payload:
        return None
    return db.get(User, payload["sub"])


def get_authorized_repository(
    repo_id: str,
    *,
    user: User | None,
    db: Session,
    require_write: bool = False,
) -> Repository:
    """Enforce repository visibility and ownership rules (FR-010, FR-011, Sec 14.2)."""
    repo = db.get(Repository, repo_id)
    if repo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")

    is_owner = user is not None and repo.owner_id == user.id
    is_collaborator = (
        user is not None
        and db.scalar(
            select(RepositoryPermission).where(
                RepositoryPermission.repository_id == repo.id,
                RepositoryPermission.user_id == user.id,
            )
        )
        is not None
    )
    if require_write:
        if not is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the repository owner can modify this repository",
            )
        return repo

    if repo.visibility == "public" or is_owner or is_collaborator:
        return repo

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied to private repository",
    )


def get_owned_workspace(
    workspace_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Workspace:
    """Ensure the caller owns the requested workspace."""
    workspace = db.get(Workspace, workspace_id)
    if workspace is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    if workspace.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to workspace")
    return workspace

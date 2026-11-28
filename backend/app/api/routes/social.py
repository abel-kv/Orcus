"""User search, friend requests, and repository contribution permission routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.audit import record_audit_event
from app.db.base import get_db
from app.db.models import AuditEvent, Friendship, Repository, RepositoryPermission, User, UserFollow
from app.schemas.ai import AuditEventResponse
from app.schemas.auth import MessageResponse
from app.schemas.repos import RepositoryResponse
from app.schemas.social import (
    CollaboratorCreateRequest,
    CollaboratorResponse,
    FriendRequestCreate,
    FriendshipResponse,
    FriendsOverviewResponse,
    PublicUserResponse,
    UserProfileDetailResponse,
)

router = APIRouter(tags=["social"])


def _to_public_user(
    u: User,
    *,
    status_str: str = "none",
    friendship_id: str | None = None,
    is_following: bool = False,
) -> PublicUserResponse:
    return PublicUserResponse(
        id=u.id,
        name=u.name,
        username=u.username,
        bio=u.bio,
        location=u.location,
        website=u.website,
        avatar_color=u.avatar_color,
        email=u.email,
        created_at=u.created_at,
        friendship_status=status_str,  # type: ignore[arg-type]
        friendship_id=friendship_id,
        is_following=is_following,
    )


def _find_friendship(db: Session, user_a: str, user_b: str) -> Friendship | None:
    return db.scalar(
        select(Friendship).where(
            or_(
                and_(Friendship.requester_id == user_a, Friendship.addressee_id == user_b),
                and_(Friendship.requester_id == user_b, Friendship.addressee_id == user_a),
            )
        )
    )


@router.get("/users/search", response_model=list[PublicUserResponse])
def search_users(
    q: str = Query(default="", max_length=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PublicUserResponse]:
    needle = f"%{q.strip()}%"
    stmt = select(User).where(User.id != current_user.id)
    if q.strip():
        stmt = stmt.where(
            or_(
                User.name.ilike(needle),
                User.email.ilike(needle),
                User.username.ilike(needle),
            )
        )
    users = db.scalars(stmt.order_by(User.name.asc()).limit(25)).all()
    results: list[PublicUserResponse] = []
    for u in users:
        fs = _find_friendship(db, current_user.id, u.id)
        f_status = "none"
        f_id = None
        if fs is not None:
            f_id = fs.id
            if fs.status == "accepted":
                f_status = "accepted"
            elif fs.status == "pending":
                f_status = "pending_sent" if fs.requester_id == current_user.id else "pending_received"
        is_following = (
            db.scalar(
                select(UserFollow).where(
                    UserFollow.follower_id == current_user.id,
                    UserFollow.following_id == u.id,
                )
            )
            is not None
        )
        results.append(
            _to_public_user(
                u, status_str=f_status, friendship_id=f_id, is_following=is_following
            )
        )
    return results


@router.get("/friends", response_model=FriendsOverviewResponse)
def list_friends(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FriendsOverviewResponse:
    rows = db.scalars(
        select(Friendship).where(
            or_(
                Friendship.requester_id == current_user.id,
                Friendship.addressee_id == current_user.id,
            )
        )
    ).all()

    friends: list[PublicUserResponse] = []
    incoming: list[FriendshipResponse] = []
    outgoing: list[FriendshipResponse] = []

    for fs in rows:
        other_id = fs.addressee_id if fs.requester_id == current_user.id else fs.requester_id
        other = db.get(User, other_id)
        if other is None:
            continue
        if fs.status == "accepted":
            friends.append(_to_public_user(other, status_str="accepted", friendship_id=fs.id))
        elif fs.status == "pending":
            if fs.addressee_id == current_user.id:
                incoming.append(
                    FriendshipResponse(
                        id=fs.id,
                        requester_id=fs.requester_id,
                        addressee_id=fs.addressee_id,
                        status=fs.status,
                        user=_to_public_user(other, status_str="pending_received", friendship_id=fs.id),
                        created_at=fs.created_at,
                    )
                )
            else:
                outgoing.append(
                    FriendshipResponse(
                        id=fs.id,
                        requester_id=fs.requester_id,
                        addressee_id=fs.addressee_id,
                        status=fs.status,
                        user=_to_public_user(other, status_str="pending_sent", friendship_id=fs.id),
                        created_at=fs.created_at,
                    )
                )

    return FriendsOverviewResponse(friends=friends, incoming_requests=incoming, outgoing_requests=outgoing)


@router.post("/friends/request", response_model=FriendshipResponse, status_code=status.HTTP_201_CREATED)
def send_friend_request(
    payload: FriendRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FriendshipResponse:
    if payload.user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot add yourself")
    target = db.get(User, payload.user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    existing = _find_friendship(db, current_user.id, target.id)
    if existing is not None:
        if existing.status == "accepted":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Already friends")
        if existing.status == "pending" and existing.addressee_id == current_user.id:
            existing.status = "accepted"
            db.commit()
            db.refresh(existing)
            return FriendshipResponse(
                id=existing.id,
                requester_id=existing.requester_id,
                addressee_id=existing.addressee_id,
                status=existing.status,
                user=_to_public_user(target, status_str="accepted", friendship_id=existing.id),
                created_at=existing.created_at,
            )
        if existing.status == "rejected":
            existing.requester_id = current_user.id
            existing.addressee_id = target.id
            existing.status = "pending"
            db.commit()
            db.refresh(existing)
            return FriendshipResponse(
                id=existing.id,
                requester_id=existing.requester_id,
                addressee_id=existing.addressee_id,
                status=existing.status,
                user=_to_public_user(target, status_str="pending_sent", friendship_id=existing.id),
                created_at=existing.created_at,
            )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Friend request already pending")

    fs = Friendship(requester_id=current_user.id, addressee_id=target.id, status="pending")
    db.add(fs)
    db.flush()
    record_audit_event(
        db,
        user_id=current_user.id,
        action="social.friend_requested",
        resource_type="friendship",
        resource_id=fs.id,
        metadata={"target_user_id": target.id},
    )
    db.commit()
    db.refresh(fs)
    return FriendshipResponse(
        id=fs.id,
        requester_id=fs.requester_id,
        addressee_id=fs.addressee_id,
        status=fs.status,
        user=_to_public_user(target, status_str="pending_sent", friendship_id=fs.id),
        created_at=fs.created_at,
    )


@router.post("/friends/{friendship_id}/accept", response_model=MessageResponse)
def accept_friend_request(
    friendship_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    fs = db.get(Friendship, friendship_id)
    if fs is None or fs.addressee_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Friend request not found")
    fs.status = "accepted"
    record_audit_event(
        db,
        user_id=current_user.id,
        action="social.friend_accepted",
        resource_type="friendship",
        resource_id=fs.id,
    )
    db.commit()
    return MessageResponse(message="Friend request accepted")


@router.post("/friends/{friendship_id}/reject", response_model=MessageResponse)
def reject_friend_request(
    friendship_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    fs = db.get(Friendship, friendship_id)
    if fs is None or (fs.addressee_id != current_user.id and fs.requester_id != current_user.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Friend request not found")
    fs.status = "rejected"
    db.commit()
    return MessageResponse(message="Friend request declined")


@router.get("/repos/{repo_id}/collaborators", response_model=list[CollaboratorResponse])
def list_repo_collaborators(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CollaboratorResponse]:
    repo = db.get(Repository, repo_id)
    if repo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    if repo.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only repository owner can manage collaborators")
    perms = db.scalars(select(RepositoryPermission).where(RepositoryPermission.repository_id == repo.id)).all()
    out: list[CollaboratorResponse] = []
    for p in perms:
        u = db.get(User, p.user_id)
        if u:
            out.append(
                CollaboratorResponse(
                    id=p.id,
                    repository_id=p.repository_id,
                    user_id=p.user_id,
                    role=p.role,
                    user=_to_public_user(u, status_str="accepted"),
                )
            )
    return out


@router.post("/repos/{repo_id}/collaborators", response_model=CollaboratorResponse, status_code=status.HTTP_201_CREATED)
def add_repo_collaborator(
    repo_id: str,
    payload: CollaboratorCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CollaboratorResponse:
    repo = db.get(Repository, repo_id)
    if repo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    if repo.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only repository owner can allow contributors")
    target = db.get(User, payload.user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if target.id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Owner already has full access")

    existing = db.scalar(
        select(RepositoryPermission).where(
            RepositoryPermission.repository_id == repo.id,
            RepositoryPermission.user_id == target.id,
        )
    )
    if existing is not None:
        return CollaboratorResponse(
            id=existing.id,
            repository_id=existing.repository_id,
            user_id=existing.user_id,
            role=existing.role,
            user=_to_public_user(target, status_str="accepted"),
        )

    perm = RepositoryPermission(repository_id=repo.id, user_id=target.id, role=payload.role)
    db.add(perm)
    db.flush()
    record_audit_event(
        db,
        user_id=current_user.id,
        action="repo.collaborator_added",
        resource_type="repository",
        resource_id=repo.id,
        metadata={"contributor_id": target.id},
    )
    db.commit()
    db.refresh(perm)
    return CollaboratorResponse(
        id=perm.id,
        repository_id=perm.repository_id,
        user_id=perm.user_id,
        role=perm.role,
        user=_to_public_user(target, status_str="accepted"),
    )


@router.delete("/repos/{repo_id}/collaborators/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_repo_collaborator(
    repo_id: str,
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    repo = db.get(Repository, repo_id)
    if repo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    if repo.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only repository owner can revoke contributors")
    perm = db.scalar(
        select(RepositoryPermission).where(
            RepositoryPermission.repository_id == repo.id,
            RepositoryPermission.user_id == user_id,
        )
    )
    if perm:
        db.delete(perm)
        db.commit()


@router.get("/users/{user_id}/profile", response_model=UserProfileDetailResponse)
def get_user_profile_detail(
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileDetailResponse:
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    fs = _find_friendship(db, current_user.id, target.id) if target.id != current_user.id else None
    f_status = "none"
    f_id = None
    if fs is not None:
        f_id = fs.id
        if fs.status == "accepted":
            f_status = "accepted"
        elif fs.status == "pending":
            f_status = "pending_sent" if fs.requester_id == current_user.id else "pending_received"

    is_following = (
        db.scalar(
            select(UserFollow).where(
                UserFollow.follower_id == current_user.id,
                UserFollow.following_id == target.id,
            )
        )
        is not None
    )

    follower_rows = db.scalars(select(UserFollow).where(UserFollow.following_id == target.id)).all()
    following_rows = db.scalars(select(UserFollow).where(UserFollow.follower_id == target.id)).all()

    followers_list: list[PublicUserResponse] = []
    for row in follower_rows:
        u = db.get(User, row.follower_id)
        if u:
            followers_list.append(_to_public_user(u))

    following_list: list[PublicUserResponse] = []
    for row in following_rows:
        u = db.get(User, row.following_id)
        if u:
            following_list.append(_to_public_user(u))

    friends_count = (
        db.scalar(
            select(func.count(Friendship.id)).where(
                Friendship.status == "accepted",
                or_(Friendship.requester_id == target.id, Friendship.addressee_id == target.id),
            )
        )
        or 0
    )

    is_self = target.id == current_user.id
    repo_query = select(Repository).where(Repository.owner_id == target.id)
    if not is_self:
        repo_query = repo_query.where(Repository.visibility == "public")
    public_repos = db.scalars(repo_query.order_by(Repository.updated_at.desc())).all()

    contributions = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.user_id == target.id)
        .order_by(AuditEvent.timestamp.desc())
        .limit(100)
    ).all()
    contribution_dates = [ev.timestamp.date().isoformat() for ev in contributions]

    return UserProfileDetailResponse(
        user=_to_public_user(
            target, status_str=f_status, friendship_id=f_id, is_following=is_following
        ),
        followers_count=len(followers_list),
        following_count=len(following_list),
        friends_count=int(friends_count),
        public_repos=[RepositoryResponse.model_validate(r) for r in public_repos],
        contributions=[AuditEventResponse.model_validate(ev) for ev in contributions] if is_self else [],
        contribution_dates=contribution_dates,
        followers=followers_list,
        following=following_list,
    )


@router.post("/users/{user_id}/follow", response_model=MessageResponse)
def follow_user(
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot follow yourself")
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    existing = db.scalar(
        select(UserFollow).where(
            UserFollow.follower_id == current_user.id,
            UserFollow.following_id == target.id,
        )
    )
    if existing is None:
        db.add(UserFollow(follower_id=current_user.id, following_id=target.id))
        db.commit()
    return MessageResponse(message=f"Following {target.name}")


@router.delete("/users/{user_id}/follow", response_model=MessageResponse)
def unfollow_user(
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    existing = db.scalar(
        select(UserFollow).where(
            UserFollow.follower_id == current_user.id,
            UserFollow.following_id == user_id,
        )
    )
    if existing:
        db.delete(existing)
        db.commit()
    return MessageResponse(message="Unfollowed user")

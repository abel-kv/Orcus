"""Schemas for user discovery, friend requests, and repository contribution permissions."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


from app.schemas.ai import AuditEventResponse
from app.schemas.repos import RepositoryResponse


class PublicUserResponse(BaseModel):
    id: str
    name: str
    username: str | None = None
    bio: str = ""
    location: str = ""
    website: str = ""
    avatar_color: str = "#e16b7a"
    email: str
    created_at: datetime | None = None
    friendship_status: Literal["none", "pending_sent", "pending_received", "accepted"] = "none"
    friendship_id: str | None = None
    is_following: bool = False


class FriendRequestCreate(BaseModel):
    user_id: str


class FriendshipResponse(BaseModel):
    id: str
    requester_id: str
    addressee_id: str
    status: str
    user: PublicUserResponse
    created_at: datetime


class FriendsOverviewResponse(BaseModel):
    friends: list[PublicUserResponse]
    incoming_requests: list[FriendshipResponse]
    outgoing_requests: list[FriendshipResponse]


class CollaboratorCreateRequest(BaseModel):
    user_id: str
    role: Literal["contributor"] = "contributor"


class CollaboratorResponse(BaseModel):
    id: str
    repository_id: str
    user_id: str
    role: str
    user: PublicUserResponse


class UserProfileDetailResponse(BaseModel):
    user: PublicUserResponse
    followers_count: int
    following_count: int
    friends_count: int
    public_repos: list[RepositoryResponse]
    contributions: list[AuditEventResponse]
    contribution_dates: list[str] = []
    followers: list[PublicUserResponse]
    following: list[PublicUserResponse]

"""Schemas for repositories, external Git credentials, and Git operations."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class GitCredentialCreateRequest(BaseModel):
    provider: str = Field(default="github", min_length=2, max_length=64)
    label: str = Field(default="Personal Access Token", min_length=1, max_length=120)
    token: str = Field(min_length=4, max_length=512)
    scope: str = Field(default="repo", max_length=128)


class GitCredentialResponse(BaseModel):
    id: str
    provider: str
    label: str
    masked_token: str
    scope: str
    created_at: datetime

    model_config = {"from_attributes": True}


class RepositoryCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")
    description: str = Field(default="", max_length=1000)
    visibility: Literal["public", "private"] = "private"
    template: Literal["python", "node", "static", "blank"] = "python"


class RepositoryImportRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")
    description: str = Field(default="", max_length=1000)
    visibility: Literal["public", "private"] = "private"
    remote_url: str = Field(min_length=8, max_length=1024)
    credential_id: str | None = None


class LocalFileEntry(BaseModel):
    path: str = Field(min_length=1, max_length=512)
    content_b64: str


class RepositoryLocalImportRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")
    description: str = Field(default="", max_length=1000)
    visibility: Literal["public", "private"] = "private"
    files: list[LocalFileEntry] = Field(min_length=1, max_length=1000)


class RepositoryResponse(BaseModel):
    id: str
    owner_id: str
    name: str
    description: str
    visibility: str
    remote_url: str | None
    default_branch: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class RepositoryUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")
    description: str | None = Field(default=None, max_length=1000)
    visibility: Literal["public", "private"] | None = None
    default_branch: str | None = Field(default=None, min_length=1, max_length=120)


class RepoLanguageStat(BaseModel):
    name: str
    percent: float
    color: str


class RepoContributorStat(BaseModel):
    name: str
    username: str | None = None
    avatar_color: str = "#e16b7a"
    role: str = "contributor"


class RepoDetailsResponse(BaseModel):
    readme_content: str | None = None
    languages: list[RepoLanguageStat] = []
    contributors: list[RepoContributorStat] = []
    commit_count: int = 0
    branch_count: int = 0


class RepoTreeEntry(BaseModel):
    name: str
    path: str
    type: Literal["blob", "tree"]
    size: int | None = None


class RepoFileContentResponse(BaseModel):
    path: str
    ref: str
    content: str


class RepoBranchResponse(BaseModel):
    name: str
    is_default: bool = False
    is_current: bool = False


class RepoCommitResponse(BaseModel):
    sha: str
    short_sha: str
    author_name: str
    author_email: str
    message: str
    timestamp: str


class GitStatusEntry(BaseModel):
    path: str
    index_status: str
    worktree_status: str


class GitStatusResponse(BaseModel):
    branch: str
    clean: bool
    ahead: int = 0
    behind: int = 0
    entries: list[GitStatusEntry]


class GitDiffResponse(BaseModel):
    diff: str
    staged_diff: str


class GitPathsRequest(BaseModel):
    paths: list[str] = Field(min_length=1)


class GitCommitRequest(BaseModel):
    message: str = Field(min_length=1, max_length=500)


class GitBranchCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    checkout: bool = True


class GitBranchSwitchRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class GitBranchMergeRequest(BaseModel):
    source_branch: str = Field(min_length=1, max_length=120)


class GitMergeResponse(BaseModel):
    merged: bool
    conflicts: list[str] = Field(default_factory=list)
    message: str


class GitConflictFile(BaseModel):
    path: str
    content: str


class GitResolveConflictRequest(BaseModel):
    path: str = Field(min_length=1, max_length=512)
    resolved_content: str


class PullRequestCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    source_branch: str = Field(min_length=1, max_length=120)
    target_branch: str = Field(default="main", min_length=1, max_length=120)


class PullRequestResponse(BaseModel):
    id: str
    repository_id: str
    author_id: str
    title: str
    description: str
    source_branch: str
    target_branch: str
    status: str
    created_at: datetime
    merged_at: datetime | None

    model_config = {"from_attributes": True}


class GitSyncRequest(BaseModel):
    remote: str = Field(default="origin", min_length=1, max_length=64)
    branch: str | None = None
    confirmed: bool = False  # FR-074 confirmation gate for push

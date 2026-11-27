"""Schemas for workspaces, file operations, terminal execution, and app previews."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class WorkspaceResourceResponse(BaseModel):
    cpu_limit: float
    memory_limit: int
    storage_limit: int

    model_config = {"from_attributes": True}


class WorkspaceCreateRequest(BaseModel):
    repository_id: str
    runtime: Literal["python", "node", "static"] = "python"
    idle_timeout_seconds: int = Field(default=1200, ge=60, le=86400)


class WorkspaceResponse(BaseModel):
    id: str
    user_id: str
    repository_id: str
    status: str
    runtime: str
    sandbox_id: str | None
    preview_subdomain: str
    preview_port: int | None
    idle_timeout_seconds: int
    created_at: datetime
    last_active_at: datetime
    stopped_at: datetime | None
    resource_limits: WorkspaceResourceResponse | None = None

    model_config = {"from_attributes": True}


class WorkspaceFileEntry(BaseModel):
    name: str
    path: str
    type: Literal["file", "dir"]
    size: int = 0


class WorkspaceFileReadResponse(BaseModel):
    path: str
    content: str


class WorkspaceFileWriteRequest(BaseModel):
    path: str = Field(min_length=1, max_length=512)
    content: str


class WorkspaceFileRenameRequest(BaseModel):
    old_path: str = Field(min_length=1, max_length=512)
    new_path: str = Field(min_length=1, max_length=512)


class TerminalExecRequest(BaseModel):
    command: str = Field(min_length=1, max_length=2000)
    confirmed: bool = False


class TerminalExecResponse(BaseModel):
    exit_code: int
    stdout: str
    stderr: str


class WorkspaceRunRequest(BaseModel):
    command: str | None = Field(default=None, max_length=500)


class WorkspaceRunResponse(BaseModel):
    running: bool
    preview_subdomain: str
    preview_port: int | None
    preview_url: str | None
    command: str | None = None

"""Schemas for AI provider configuration (BYOK + platform tier), chat, diff proposals, and usage."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class AIProviderConfigCreateRequest(BaseModel):
    provider: Literal["gemini", "openai", "groq", "openrouter", "ollama", "mock"]
    model: str = Field(min_length=1, max_length=128)
    api_key: str | None = Field(default=None, max_length=512)
    is_default: bool = True
    enabled: bool = True


class AIProviderConfigResponse(BaseModel):
    id: str
    provider: str
    credential_source: str
    masked_credential: str | None
    model: str
    enabled: bool
    is_default: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AIChatRequest(BaseModel):
    workspace_id: str
    conversation_id: str | None = None
    prompt: str = Field(min_length=1, max_length=12000)
    context_files: list[str] = Field(default_factory=list, max_length=25)
    provider_config_id: str | None = None
    external_consent: bool = True


class AIDiffFileChange(BaseModel):
    path: str
    original_content: str
    proposed_content: str


class AIDiffProposalResponse(BaseModel):
    id: str
    task_id: str
    workspace_id: str
    target_files: list[str]
    changes: list[AIDiffFileChange]
    diff_content: str
    summary: str
    approval_status: str
    applied_at: datetime | None
    created_at: datetime


class AIMessageResponse(BaseModel):
    id: str
    conversation_id: str
    role: str
    content: str
    context_files: list[str]
    created_at: datetime


class AIChatResponse(BaseModel):
    conversation_id: str
    assistant_message: AIMessageResponse
    provider: str
    model: str
    credential_source: str
    input_tokens: int
    output_tokens: int
    proposal: AIDiffProposalResponse | None = None


class AIConversationResponse(BaseModel):
    id: str
    workspace_id: str
    title: str
    created_at: datetime
    messages: list[AIMessageResponse] = Field(default_factory=list)


class UsageSummaryResponse(BaseModel):
    total_compute_seconds: float
    total_input_tokens: int
    total_output_tokens: int
    platform_tokens_used_today: int
    platform_daily_token_quota: int
    platform_requests_used_today: int
    platform_daily_request_quota: int
    workspace_count: int
    max_workspaces_per_user: int


class AuditEventResponse(BaseModel):
    id: str
    action: str
    resource_type: str
    resource_id: str
    metadata_json: str
    timestamp: datetime

    model_config = {"from_attributes": True}


class AICommitMessageRequest(BaseModel):
    provider_config_id: str | None = None


class AICommitMessageResponse(BaseModel):
    commit_message: str
    rationale: str
    changed_files: list[str]


class AIConflictExplainRequest(BaseModel):
    path: str = Field(min_length=1, max_length=512)
    provider_config_id: str | None = None


class AIConflictExplainResponse(BaseModel):
    path: str
    explanation: str
    suggested_content: str


class AICommitSummaryResponse(BaseModel):
    summary: str
    commit_count: int


class AIPRDescriptionRequest(BaseModel):
    source_branch: str = Field(min_length=1, max_length=120)
    target_branch: str = Field(default="main", min_length=1, max_length=120)
    provider_config_id: str | None = None


class AIPRDescriptionResponse(BaseModel):
    title: str
    description: str


class AIOnboardingResponse(BaseModel):
    languages: list[str]
    frameworks: list[str]
    folder_structure: list[str]
    dependencies: list[str]
    architecture_mermaid: str
    run_instructions: str
    configuration_issues: list[str]
    summary: str


class AIProjectServiceSpec(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    cwd: str = Field(default=".", max_length=256)
    command: str = Field(min_length=1, max_length=500)
    is_primary_preview: bool = False
    health_path: str = Field(default="/", max_length=128)


class AIProjectRunPlanResponse(BaseModel):
    project_type: str
    summary: str
    install_commands: list[str] = Field(default_factory=list)
    services: list[AIProjectServiceSpec] = Field(default_factory=list)
    env_notes: list[str] = Field(default_factory=list)


class AIProjectRunDiagnoseRequest(BaseModel):
    service_name: str = Field(min_length=1, max_length=64)
    command: str = Field(min_length=1, max_length=500)
    logs: str = Field(default="", max_length=16000)
    provider_config_id: str | None = None


class AIProjectRunDiagnoseResponse(BaseModel):
    diagnosis: str
    suggested_command: str | None = None
    suggested_install_commands: list[str] = Field(default_factory=list)


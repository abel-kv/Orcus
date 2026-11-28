"""AI provider configuration (BYOK), repository-context chat, and diff proposal approval routes."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.audit import record_audit_event
from app.core.security import encrypt_secret, mask_secret
from app.db.base import get_db
from app.db.models import (
    AIConversation,
    AIDiffProposal,
    AIMessage,
    AIProviderConfig,
    AITask,
    UsageRecord,
    User,
    Workspace,
)
from app.schemas.ai import (
    AIChatRequest,
    AIChatResponse,
    AICommitMessageRequest,
    AICommitMessageResponse,
    AICommitSummaryResponse,
    AIConflictExplainRequest,
    AIConflictExplainResponse,
    AIConversationResponse,
    AIDiffFileChange,
    AIDiffProposalResponse,
    AIMessageResponse,
    AIOnboardingResponse,
    AIPRDescriptionRequest,
    AIPRDescriptionResponse,
    AIProjectRunDiagnoseRequest,
    AIProjectRunDiagnoseResponse,
    AIProjectRunPlanResponse,
    AIProviderConfigCreateRequest,
    AIProviderConfigResponse,
)
from app.services.ai_gateway import (
    AIGatewayError,
    AIQuotaExceededError,
    ai_gateway,
    build_context_bundle,
    resolve_provider,
)
from app.services.ai_intel import (
    analyze_project_onboarding,
    diagnose_project_run_failure,
    explain_and_suggest_conflict,
    generate_commit_message,
    generate_pr_description,
    generate_project_run_plan,
    summarize_commits,
)
from app.services.git_service import GitServiceError
from app.services.workspace_service import WorkspaceError, workspace_manager

router = APIRouter(prefix="/ai", tags=["ai"])


def _serialize_proposal(proposal: AIDiffProposal) -> AIDiffProposalResponse:
    changes_raw = json.loads(proposal.proposed_changes_json or "[]")
    target_files = json.loads(proposal.target_files_json or "[]")
    return AIDiffProposalResponse(
        id=proposal.id,
        task_id=proposal.task_id,
        workspace_id=proposal.workspace_id,
        target_files=target_files,
        changes=[AIDiffFileChange(**c) for c in changes_raw],
        diff_content=proposal.diff_content,
        summary=proposal.summary,
        approval_status=proposal.approval_status,
        applied_at=proposal.applied_at,
        created_at=proposal.created_at,
    )


def _serialize_message(msg: AIMessage) -> AIMessageResponse:
    return AIMessageResponse(
        id=msg.id,
        conversation_id=msg.conversation_id,
        role=msg.role,
        content=msg.content,
        context_files=json.loads(msg.context_files_json or "[]"),
        created_at=msg.created_at,
    )


@router.get("/providers", response_model=list[AIProviderConfigResponse])
def list_ai_providers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AIProviderConfigResponse]:
    configs = db.scalars(
        select(AIProviderConfig)
        .where(AIProviderConfig.user_id == current_user.id)
        .order_by(AIProviderConfig.created_at.desc())
    ).all()
    return [AIProviderConfigResponse.model_validate(c) for c in configs]


@router.post("/providers", response_model=AIProviderConfigResponse, status_code=status.HTTP_201_CREATED)
def upsert_ai_provider(
    payload: AIProviderConfigCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIProviderConfigResponse:
    if payload.provider not in {"ollama", "mock"} and not payload.api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="API key is required for BYOK cloud providers",
        )

    if payload.is_default:
        existing_defaults = db.scalars(
            select(AIProviderConfig).where(
                AIProviderConfig.user_id == current_user.id,
                AIProviderConfig.is_default.is_(True),
            )
        ).all()
        for item in existing_defaults:
            item.is_default = False

    encrypted = encrypt_secret(payload.api_key.strip()) if payload.api_key else None
    masked = mask_secret(payload.api_key.strip()) if payload.api_key else None
    config = AIProviderConfig(
        user_id=current_user.id,
        provider=payload.provider,
        credential_source="byok",
        encrypted_credential=encrypted,
        masked_credential=masked,
        model=payload.model.strip(),
        enabled=payload.enabled,
        is_default=payload.is_default,
    )
    db.add(config)
    db.flush()
    record_audit_event(
        db,
        user_id=current_user.id,
        action="ai.provider_configured",
        resource_type="ai_provider_config",
        resource_id=config.id,
        metadata={"provider": config.provider, "model": config.model},
    )
    db.commit()
    db.refresh(config)
    return AIProviderConfigResponse.model_validate(config)


@router.delete("/providers/{config_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ai_provider(
    config_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    config = db.get(AIProviderConfig, config_id)
    if config is None or config.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider config not found")
    db.delete(config)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="ai.provider_revoked",
        resource_type="ai_provider_config",
        resource_id=config_id,
    )
    db.commit()


@router.post("/chat", response_model=AIChatResponse)
def chat_with_ai(
    payload: AIChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIChatResponse:
    ws = db.get(Workspace, payload.workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    try:
        resolution = resolve_provider(
            db,
            user_id=current_user.id,
            provider_config_id=payload.provider_config_id,
            external_consent=payload.external_consent,
        )
    except AIQuotaExceededError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
    except AIGatewayError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if payload.conversation_id:
        conversation = db.get(AIConversation, payload.conversation_id)
        if conversation is None or conversation.user_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    else:
        conversation = AIConversation(
            user_id=current_user.id,
            workspace_id=ws.id,
            title=payload.prompt.strip()[:80],
        )
        db.add(conversation)
        db.flush()

    user_msg = AIMessage(
        conversation_id=conversation.id,
        role="user",
        content=payload.prompt,
        context_files_json=json.dumps(payload.context_files),
    )
    db.add(user_msg)

    context_bundle = build_context_bundle(ws, payload.context_files)
    try:
        result = ai_gateway.generate(
            resolution=resolution,
            prompt=payload.prompt,
            context_bundle=context_bundle,
        )
    except AIGatewayError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    assistant_msg = AIMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=result.reply_text,
        context_files_json=json.dumps(list(context_bundle.keys())),
    )
    db.add(assistant_msg)

    task = AITask(
        user_id=current_user.id,
        workspace_id=ws.id,
        conversation_id=conversation.id,
        status="completed",
        task_type="chat_diff" if result.proposed_changes else "chat",
        provider=resolution.provider,
        model=resolution.model,
    )
    db.add(task)
    db.flush()

    proposal_record: AIDiffProposal | None = None
    if result.proposed_changes:
        structured, unified = ai_gateway.build_unified_diff(ws, result.proposed_changes)
        proposal_record = AIDiffProposal(
            task_id=task.id,
            workspace_id=ws.id,
            target_files_json=json.dumps([c["path"] for c in structured]),
            proposed_changes_json=json.dumps(structured),
            diff_content=unified,
            summary=result.summary or "AI proposed modifications",
            approval_status="pending",
        )
        db.add(proposal_record)

    db.add(
        UsageRecord(
            user_id=current_user.id,
            workspace_id=ws.id,
            provider=resolution.provider,
            model=resolution.model,
            credential_source=resolution.credential_source,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
        )
    )
    record_audit_event(
        db,
        user_id=current_user.id,
        action="ai.chat",
        resource_type="workspace",
        resource_id=ws.id,
        metadata={
            "provider": resolution.provider,
            "credential_source": resolution.credential_source,
            "has_proposal": proposal_record is not None,
        },
    )
    db.commit()
    db.refresh(assistant_msg)
    if proposal_record is not None:
        db.refresh(proposal_record)

    return AIChatResponse(
        conversation_id=conversation.id,
        assistant_message=_serialize_message(assistant_msg),
        provider=resolution.provider,
        model=resolution.model,
        credential_source=resolution.credential_source,
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
        proposal=_serialize_proposal(proposal_record) if proposal_record else None,
    )


@router.get("/workspaces/{workspace_id}/conversations", response_model=list[AIConversationResponse])
def list_workspace_conversations(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AIConversationResponse]:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    convs = db.scalars(
        select(AIConversation)
        .where(AIConversation.workspace_id == workspace_id)
        .order_by(AIConversation.created_at.desc())
    ).all()
    results: list[AIConversationResponse] = []
    for c in convs:
        msgs = db.scalars(
            select(AIMessage)
            .where(AIMessage.conversation_id == c.id)
            .order_by(AIMessage.created_at.asc())
        ).all()
        results.append(
            AIConversationResponse(
                id=c.id,
                workspace_id=c.workspace_id,
                title=c.title,
                created_at=c.created_at,
                messages=[_serialize_message(m) for m in msgs],
            )
        )
    return results


@router.get("/workspaces/{workspace_id}/proposals", response_model=list[AIDiffProposalResponse])
def list_workspace_proposals(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AIDiffProposalResponse]:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    proposals = db.scalars(
        select(AIDiffProposal)
        .where(AIDiffProposal.workspace_id == workspace_id)
        .order_by(AIDiffProposal.created_at.desc())
    ).all()
    return [_serialize_proposal(p) for p in proposals]


@router.post("/proposals/{proposal_id}/approve", response_model=AIDiffProposalResponse)
def approve_and_apply_proposal(
    proposal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIDiffProposalResponse:
    """Apply AI-proposed changes ONLY after explicit user approval (FR-065)."""
    proposal = db.get(AIDiffProposal, proposal_id)
    if proposal is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diff proposal not found")
    ws = db.get(Workspace, proposal.workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    if proposal.approval_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Proposal already {proposal.approval_status}",
        )

    changes = json.loads(proposal.proposed_changes_json or "[]")
    ws_dir = Path(ws.local_path)
    try:
        for change in changes:
            workspace_manager.write_file(ws_dir, change["path"], change["proposed_content"])
    except WorkspaceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    now = datetime.now(timezone.utc)
    proposal.approval_status = "applied"
    proposal.applied_at = now
    ws.last_active_at = now
    record_audit_event(
        db,
        user_id=current_user.id,
        action="ai.diff_applied",
        resource_type="ai_diff_proposal",
        resource_id=proposal.id,
        metadata={"workspace_id": ws.id, "files": json.loads(proposal.target_files_json or "[]")},
    )
    db.commit()
    db.refresh(proposal)
    return _serialize_proposal(proposal)


@router.post("/proposals/{proposal_id}/reject", response_model=AIDiffProposalResponse)
def reject_proposal(
    proposal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIDiffProposalResponse:
    proposal = db.get(AIDiffProposal, proposal_id)
    if proposal is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Diff proposal not found")
    ws = db.get(Workspace, proposal.workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    if proposal.approval_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Proposal already {proposal.approval_status}",
        )

    proposal.approval_status = "rejected"
    record_audit_event(
        db,
        user_id=current_user.id,
        action="ai.diff_rejected",
        resource_type="ai_diff_proposal",
        resource_id=proposal.id,
    )
    db.commit()
    db.refresh(proposal)
    return _serialize_proposal(proposal)


@router.post("/workspaces/{workspace_id}/git/commit-message", response_model=AICommitMessageResponse)
def ai_generate_commit_message(
    workspace_id: str,
    payload: AICommitMessageRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AICommitMessageResponse:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resolution = resolve_provider(
        db,
        user_id=current_user.id,
        provider_config_id=payload.provider_config_id if payload else None,
    )
    return AICommitMessageResponse(**generate_commit_message(ws, resolution))


@router.post("/workspaces/{workspace_id}/git/explain-conflict", response_model=AIConflictExplainResponse)
def ai_explain_conflict(
    workspace_id: str,
    payload: AIConflictExplainRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIConflictExplainResponse:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resolution = resolve_provider(db, user_id=current_user.id, provider_config_id=payload.provider_config_id)
    try:
        res = explain_and_suggest_conflict(ws, payload.path, resolution)
    except GitServiceError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return AIConflictExplainResponse(**res)


@router.post("/workspaces/{workspace_id}/git/summarize-commits", response_model=AICommitSummaryResponse)
def ai_summarize_commits(
    workspace_id: str,
    payload: AICommitMessageRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AICommitSummaryResponse:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resolution = resolve_provider(
        db,
        user_id=current_user.id,
        provider_config_id=payload.provider_config_id if payload else None,
    )
    return AICommitSummaryResponse(**summarize_commits(ws, resolution))


@router.post("/workspaces/{workspace_id}/git/pr-description", response_model=AIPRDescriptionResponse)
def ai_generate_pr_description(
    workspace_id: str,
    payload: AIPRDescriptionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIPRDescriptionResponse:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resolution = resolve_provider(db, user_id=current_user.id, provider_config_id=payload.provider_config_id)
    return AIPRDescriptionResponse(
        **generate_pr_description(ws, payload.source_branch, payload.target_branch, resolution)
    )


@router.post("/workspaces/{workspace_id}/onboard", response_model=AIOnboardingResponse)
def ai_onboard_project(
    workspace_id: str,
    payload: AICommitMessageRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIOnboardingResponse:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resolution = resolve_provider(
        db,
        user_id=current_user.id,
        provider_config_id=payload.provider_config_id if payload else None,
    )
    return AIOnboardingResponse(**analyze_project_onboarding(ws, resolution))


@router.post("/workspaces/{workspace_id}/run-plan", response_model=AIProjectRunPlanResponse)
def ai_project_run_plan(
    workspace_id: str,
    payload: AICommitMessageRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIProjectRunPlanResponse:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resolution = resolve_provider(
        db,
        user_id=current_user.id,
        provider_config_id=payload.provider_config_id if payload else None,
    )
    return AIProjectRunPlanResponse(**generate_project_run_plan(ws, resolution))


@router.post("/workspaces/{workspace_id}/diagnose-run", response_model=AIProjectRunDiagnoseResponse)
def ai_diagnose_project_run(
    workspace_id: str,
    payload: AIProjectRunDiagnoseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIProjectRunDiagnoseResponse:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resolution = resolve_provider(
        db,
        user_id=current_user.id,
        provider_config_id=payload.provider_config_id,
    )
    return AIProjectRunDiagnoseResponse(
        **diagnose_project_run_failure(
            ws,
            service_name=payload.service_name,
            command=payload.command,
            logs=payload.logs,
            resolution=resolution,
        )
    )

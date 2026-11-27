"""Usage tracking, quota visibility, and security audit log routes (FR-090..092, FR-095)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.base import get_db
from app.db.models import AuditEvent, UsageRecord, User, Workspace
from app.schemas.ai import AuditEventResponse, UsageSummaryResponse
from app.services.ai_gateway import get_platform_usage_today

router = APIRouter(prefix="/usage", tags=["usage"])


@router.get("/summary", response_model=UsageSummaryResponse)
def get_usage_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UsageSummaryResponse:
    totals = db.execute(
        select(
            func.coalesce(func.sum(UsageRecord.compute_seconds), 0.0),
            func.coalesce(func.sum(UsageRecord.input_tokens), 0),
            func.coalesce(func.sum(UsageRecord.output_tokens), 0),
        ).where(UsageRecord.user_id == current_user.id)
    ).one()

    ws_count = db.scalar(
        select(func.count(Workspace.id)).where(Workspace.user_id == current_user.id)
    ) or 0
    platform_tokens_today, platform_requests_today = get_platform_usage_today(db, current_user.id)

    return UsageSummaryResponse(
        total_compute_seconds=float(totals[0] or 0.0),
        total_input_tokens=int(totals[1] or 0),
        total_output_tokens=int(totals[2] or 0),
        platform_tokens_used_today=platform_tokens_today,
        platform_daily_token_quota=settings.platform_daily_token_quota,
        platform_requests_used_today=platform_requests_today,
        platform_daily_request_quota=settings.platform_daily_request_quota,
        workspace_count=int(ws_count),
        max_workspaces_per_user=settings.max_workspaces_per_user,
    )


@router.get("/audit", response_model=list[AuditEventResponse])
def list_audit_events(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AuditEventResponse]:
    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.user_id == current_user.id)
        .order_by(AuditEvent.timestamp.desc())
        .limit(limit)
    ).all()
    return [AuditEventResponse.model_validate(e) for e in events]

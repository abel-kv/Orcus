"""Identity, authentication, profile, and password reset routes (FR-001..FR-003)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import secrets
import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.security import (
    create_access_token,
    generate_reset_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.base import get_db
from app.db.models import PasswordResetToken, User
from app.schemas.auth import (
    AuthTokenResponse,
    GoogleAuthRequest,
    MessageResponse,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    UserLoginRequest,
    UserProfileUpdateRequest,
    UserRegisterRequest,
    UserResponse,
)
from app.services.email_service import email_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegisterRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    existing = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    user = User(
        name=payload.name.strip(),
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()

    record_audit_event(
        db,
        user_id=user.id,
        action="auth.register",
        resource_type="user",
        resource_id=user.id,
        metadata={"email": user.email},
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=user.id)
    return AuthTokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/google", response_model=AuthTokenResponse)
async def google_login(payload: GoogleAuthRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    if not payload.credential and not payload.access_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Google credential or access_token",
        )

    google_info: dict[str, str | bool] = {}
    async with httpx.AsyncClient(timeout=10.0) as client:
        if payload.credential:
            resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.credential},
            )
            if resp.status_code != 200:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google ID token")
            google_info = resp.json()
            if google_info.get("aud") != settings.google_client_id:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google client ID mismatch")
        else:
            resp = await client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {payload.access_token}"},
            )
            if resp.status_code != 200:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google access token")
            google_info = resp.json()

    email = str(google_info.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google account did not provide an email")

    name = str(google_info.get("name") or email.split("@")[0]).strip()[:120]
    email_verified = str(google_info.get("email_verified", "")).lower() == "true" or google_info.get("email_verified") is True

    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            name=name or "ORCUS Developer",
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            email_verified_at=datetime.now(timezone.utc) if email_verified else None,
        )
        db.add(user)
        db.flush()
    elif email_verified and user.email_verified_at is None:
        user.email_verified_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        user_id=user.id,
        action="auth.google_login",
        resource_type="user",
        resource_id=user.id,
        metadata={"email": user.email},
    )
    db.commit()
    db.refresh(user)
    token = create_access_token(subject=user.id)
    return AuthTokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: UserLoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        record_audit_event(
            db,
            user_id=user.id if user else None,
            action="auth.login_failed",
            resource_type="user",
            resource_id=payload.email.lower(),
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    record_audit_event(
        db,
        user_id=user.id,
        action="auth.login",
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()
    token = create_access_token(subject=user.id)
    return AuthTokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/google", response_model=AuthTokenResponse)
async def google_login(payload: GoogleAuthRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    if not payload.credential and not payload.access_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Google credential or access_token",
        )

    google_info: dict[str, str | bool] = {}
    async with httpx.AsyncClient(timeout=10.0) as client:
        if payload.credential:
            resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.credential},
            )
            if resp.status_code != 200:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google ID token")
            google_info = resp.json()
            if google_info.get("aud") != settings.google_client_id:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google client ID mismatch")
        else:
            resp = await client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {payload.access_token}"},
            )
            if resp.status_code != 200:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google access token")
            google_info = resp.json()

    email = str(google_info.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google account did not provide an email")

    name = str(google_info.get("name") or email.split("@")[0]).strip()[:120]
    email_verified = str(google_info.get("email_verified", "")).lower() == "true" or google_info.get("email_verified") is True

    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            name=name or "ORCUS Developer",
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            email_verified_at=datetime.now(timezone.utc) if email_verified else None,
        )
        db.add(user)
        db.flush()
    elif email_verified and user.email_verified_at is None:
        user.email_verified_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        user_id=user.id,
        action="auth.google_login",
        resource_type="user",
        resource_id=user.id,
        metadata={"email": user.email},
    )
    db.commit()
    db.refresh(user)
    token = create_access_token(subject=user.id)
    return AuthTokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/logout", response_model=MessageResponse)
def logout(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    record_audit_event(
        db,
        user_id=current_user.id,
        action="auth.logout",
        resource_type="user",
        resource_id=current_user.id,
    )
    db.commit()
    return MessageResponse(message="Signed out")


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UserProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    if payload.name is not None:
        current_user.name = payload.name.strip()
    if payload.username is not None:
        current_user.username = payload.username.strip() or None
    if payload.bio is not None:
        current_user.bio = payload.bio.strip()
    if payload.location is not None:
        current_user.location = payload.location.strip()
    if payload.website is not None:
        current_user.website = payload.website.strip()
    if payload.avatar_color is not None:
        current_user.avatar_color = payload.avatar_color.strip() or "#e16b7a"
    record_audit_event(
        db,
        user_id=current_user.id,
        action="auth.profile_update",
        resource_type="user",
        resource_id=current_user.id,
    )
    db.commit()
    db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.post("/password-reset/request", response_model=MessageResponse)
def request_password_reset(
    payload: PasswordResetRequest, db: Session = Depends(get_db)
) -> MessageResponse:
    """Always return a generic 200 response to avoid account enumeration."""
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is not None:
        raw_token, token_digest = generate_reset_token()
        expires_at = datetime.now(timezone.utc) + timedelta(
            minutes=settings.password_reset_expire_minutes
        )
        reset_record = PasswordResetToken(
            user_id=user.id,
            token_hash=token_digest,
            expires_at=expires_at,
        )
        db.add(reset_record)
        record_audit_event(
            db,
            user_id=user.id,
            action="auth.password_reset_requested",
            resource_type="user",
            resource_id=user.id,
        )
        db.commit()
        email_service.send_password_reset(to_email=user.email, reset_token=raw_token)

    return MessageResponse(
        message="If an account with that email exists, a reset link has been sent."
    )


@router.post("/password-reset/confirm", response_model=MessageResponse)
def confirm_password_reset(
    payload: PasswordResetConfirmRequest, db: Session = Depends(get_db)
) -> MessageResponse:
    token_digest = hash_token(payload.token)
    reset_record = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_digest)
    )
    now = datetime.now(timezone.utc)
    if (
        reset_record is None
        or reset_record.used_at is not None
        or reset_record.expires_at.replace(tzinfo=timezone.utc) < now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token",
        )

    user = db.get(User, reset_record.user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid password reset token",
        )

    user.password_hash = hash_password(payload.new_password)
    reset_record.used_at = now
    record_audit_event(
        db,
        user_id=user.id,
        action="auth.password_reset_completed",
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()
    return MessageResponse(message="Password has been reset successfully.")

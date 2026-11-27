"""Email delivery service for FR-003 password reset flows."""

from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger("atheon.email")


class EmailService:
    """Sends transactional emails via SMTP when configured, or logs safely in dev."""

    def __init__(self) -> None:
        self.sent_dev_emails: list[dict[str, str]] = []

    def send_password_reset(self, *, to_email: str, reset_token: str) -> None:
        subject = "ATHEON Password Reset"
        body = (
            "You requested a password reset for your ATHEON account.\n\n"
            f"Reset token: {reset_token}\n"
            f"This token expires in {settings.password_reset_expire_minutes} minutes.\n"
            "If you did not request this, you can safely ignore this message.\n"
        )

        if settings.smtp_host:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = settings.smtp_from
            msg["To"] = to_email
            msg.set_content(body)
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as client:
                client.starttls()
                if settings.smtp_user and settings.smtp_password:
                    client.login(settings.smtp_user, settings.smtp_password)
                client.send_message(msg)
            return

        # Development fallback: store in memory for tests/dev without exposing in HTTP response
        self.sent_dev_emails.append({"to": to_email, "subject": subject, "token": reset_token})
        logger.info("Password reset email queued for %s (SMTP not configured)", to_email)


email_service = EmailService()

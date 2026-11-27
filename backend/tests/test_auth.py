"""Tests for identity, auth, profile, and password reset (FR-001..003)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.services.email_service import email_service
from tests.conftest import register_and_login


def test_register_login_profile_and_logout(test_client: TestClient) -> None:
    token, user = register_and_login(test_client)
    assert user["email"] == "alice@example.com"

    # Duplicate email returns 409
    dup = test_client.post(
        "/api/auth/register",
        json={"name": "Alice 2", "email": "alice@example.com", "password": "Password123!"},
    )
    assert dup.status_code == 409

    # Profile fetch & update
    me = test_client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["name"] == "Alice"

    upd = test_client.patch(
        "/api/auth/me",
        json={"name": "Alice Updated"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Alice Updated"

    # Login works with valid creds and rejects invalid creds
    bad = test_client.post("/api/auth/login", json={"email": "alice@example.com", "password": "wrong"})
    assert bad.status_code == 401

    ok = test_client.post("/api/auth/login", json={"email": "alice@example.com", "password": "Password123!"})
    assert ok.status_code == 200
    assert ok.json()["access_token"]

    out = test_client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out.status_code == 200


def test_password_reset_flow(test_client: TestClient) -> None:
    register_and_login(test_client, email="bob@example.com")

    req = test_client.post("/api/auth/password-reset/request", json={"email": "bob@example.com"})
    assert req.status_code == 200
    assert len(email_service.sent_dev_emails) == 1
    reset_token = email_service.sent_dev_emails[0]["token"]

    confirm = test_client.post(
        "/api/auth/password-reset/confirm",
        json={"token": reset_token, "new_password": "NewPassword456!"},
    )
    assert confirm.status_code == 200

    # Token cannot be reused
    reuse = test_client.post(
        "/api/auth/password-reset/confirm",
        json={"token": reset_token, "new_password": "AnotherPassword789!"},
    )
    assert reuse.status_code == 400

    # Old password fails, new password succeeds
    old_login = test_client.post(
        "/api/auth/login", json={"email": "bob@example.com", "password": "Password123!"}
    )
    assert old_login.status_code == 401

    new_login = test_client.post(
        "/api/auth/login", json={"email": "bob@example.com", "password": "NewPassword456!"}
    )
    assert new_login.status_code == 200

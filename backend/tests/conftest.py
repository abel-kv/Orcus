"""Pytest fixtures providing isolated temporary DB, Git repos, and workspace dirs."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app import main as app_main
from app.core.config import settings
from app.db.base import Base, create_db_engine, get_db
from app.main import app
from app.services.email_service import email_service
from app.services.workspace_service import workspace_manager


@pytest.fixture()
def test_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    monkeypatch.setattr(settings, "sandbox_backend", "local")
    monkeypatch.setattr(settings, "platform_ai_provider", "mock")
    monkeypatch.setattr(settings, "platform_daily_token_quota", 50_000)
    monkeypatch.setattr(settings, "platform_daily_request_quota", 100)
    settings.ensure_directories()
    email_service.sent_dev_emails.clear()

    db_path = tmp_path / "test_atheon.db"
    test_engine = create_db_engine(f"sqlite:///{db_path.as_posix()}")
    TestingSessionLocal = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    monkeypatch.setattr(app_main, "engine", test_engine)
    monkeypatch.setattr(app_main, "SessionLocal", TestingSessionLocal)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client

    # Stop any preview processes spawned during tests
    for ws_id in list(workspace_manager._running_apps.keys()):
        workspace_manager.stop_preview_app(ws_id)
    app.dependency_overrides.clear()
    test_engine.dispose()


def register_and_login(client: TestClient, *, name: str = "Alice", email: str = "alice@example.com", password: str = "Password123!") -> tuple[str, dict]:
    resp = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    return data["access_token"], data["user"]

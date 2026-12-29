"""Tests for hybrid AI gateway (platform quota + BYOK), diff proposals, approval, and audit."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import settings
from tests.conftest import register_and_login


def test_ai_byok_diff_approval_and_quota(test_client: TestClient, monkeypatch) -> None:
    token, _ = register_and_login(test_client, email="ai@example.com")
    repo = test_client.post(
        "/api/repos",
        json={"name": "ai-demo", "visibility": "private", "template": "python"},
        headers={"Authorization": f"Bearer {token}"},
    ).json()
    ws = test_client.post(
        "/api/workspaces",
        json={"repository_id": repo["id"], "runtime": "python"},
        headers={"Authorization": f"Bearer {token}"},
    ).json()
    ws_id = ws["id"]

    write_resp = test_client.put(
        f"/api/workspaces/{ws_id}/files/write",
        json={"path": "app.py", "content": "def greet():\n    return 'hello'\n"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert write_resp.status_code == 200

    # Configure a BYOK provider key and verify secret is encrypted & masked
    raw_key = "sk-test-secret-key-1234567890"
    cfg_resp = test_client.post(
        "/api/ai/providers",
        json={
            "provider": "mock",
            "model": "atheon-byok-model",
            "api_key": raw_key,
            "is_default": False,
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert cfg_resp.status_code == 201
    cfg = cfg_resp.json()
    assert raw_key not in str(cfg)
    assert cfg["masked_credential"].startswith("sk-t")

    # 1. Chat using platform default tier proposing a file edit
    chat_resp = test_client.post(
        "/api/ai/chat",
        json={
            "workspace_id": ws_id,
            "prompt": "Update app.py to add a helpful comment",
            "context_files": ["app.py"],
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert chat_resp.status_code == 200, chat_resp.text
    chat_data = chat_resp.json()
    assert chat_data["credential_source"] == "platform"
    proposal = chat_data["proposal"]
    assert proposal is not None
    assert proposal["approval_status"] == "pending"
    assert "ATHEON AI suggestion" in proposal["diff_content"]

    # File is NOT modified on disk until explicit user approval (FR-065)
    before_read = test_client.get(
        f"/api/workspaces/{ws_id}/files/read",
        params={"path": "app.py"},
        headers={"Authorization": f"Bearer {token}"},
    ).json()
    assert "ATHEON AI suggestion" not in before_read["content"]

    # Approve and apply diff
    approve_resp = test_client.post(
        f"/api/ai/proposals/{proposal['id']}/approve",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["approval_status"] == "applied"

    after_read = test_client.get(
        f"/api/workspaces/{ws_id}/files/read",
        params={"path": "app.py"},
        headers={"Authorization": f"Bearer {token}"},
    ).json()
    assert "ATHEON AI suggestion" in after_read["content"]

    # 2. Enforce platform quota exhaustion and verify BYOK continues working
    monkeypatch.setattr(settings, "platform_daily_request_quota", 1)
    blocked = test_client.post(
        "/api/ai/chat",
        json={"workspace_id": ws_id, "prompt": "Explain app.py", "context_files": ["app.py"]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert blocked.status_code == 429

    byok_chat = test_client.post(
        "/api/ai/chat",
        json={
            "workspace_id": ws_id,
            "prompt": "Explain app.py",
            "context_files": ["app.py"],
            "provider_config_id": cfg["id"],
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert byok_chat.status_code == 200
    assert byok_chat.json()["credential_source"] == "byok"

    # 3. Verify usage summary & audit events do not expose secrets
    summary = test_client.get("/api/usage/summary", headers={"Authorization": f"Bearer {token}"})
    assert summary.status_code == 200
    assert summary.json()["platform_requests_used_today"] == 1

    audit = test_client.get("/api/usage/audit", headers={"Authorization": f"Bearer {token}"})
    assert audit.status_code == 200
    assert raw_key not in audit.text

"""Tests for workspace launch, file isolation, run/preview, Git cycle, and idle auto-stop."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.api.deps import get_db
from app.db.models import Workspace
from app.main import app
from app.services.workspace_service import workspace_manager
from tests.conftest import register_and_login


def _create_repo_and_workspace(client: TestClient, token: str, template: str = "python") -> tuple[dict, dict]:
    repo = client.post(
        "/api/repos",
        json={"name": f"ws-proj-{template}", "visibility": "private", "template": template},
        headers={"Authorization": f"Bearer {token}"},
    ).json()
    ws = client.post(
        "/api/workspaces",
        json={"repository_id": repo["id"], "runtime": template if template != "blank" else "python"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert ws.status_code == 201, ws.text
    return repo, ws.json()


def test_workspace_files_terminal_git_and_persistence(test_client: TestClient) -> None:
    token_a, _ = register_and_login(test_client, email="dev@example.com")
    token_b, _ = register_and_login(test_client, name="Other", email="other@example.com")

    repo, ws = _create_repo_and_workspace(test_client, token_a, template="python")
    ws_id = ws["id"]

    # Another user cannot access workspace
    assert (
        test_client.get(
            f"/api/workspaces/{ws_id}/files",
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 403
    )

    # Path traversal and .git tampering are blocked
    bad_write = test_client.put(
        f"/api/workspaces/{ws_id}/files/write",
        json={"path": "../escape.txt", "content": "nope"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert bad_write.status_code == 400

    # Write a file, verify status, stage, commit, and push with FR-074 confirmation gate
    save = test_client.put(
        f"/api/workspaces/{ws_id}/files/write",
        json={"path": "notes.txt", "content": "hello workspace"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert save.status_code == 200

    status_resp = test_client.get(
        f"/api/workspaces/{ws_id}/git/status",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert status_resp.status_code == 200
    assert not status_resp.json()["clean"]

    assert (
        test_client.post(
            f"/api/workspaces/{ws_id}/git/stage",
            json={"paths": ["notes.txt"]},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 200
    )
    assert (
        test_client.post(
            f"/api/workspaces/{ws_id}/git/commit",
            json={"message": "Add notes.txt"},
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 200
    )

    # Push without confirmed=true is blocked per FR-074
    unconfirmed_push = test_client.post(
        f"/api/workspaces/{ws_id}/git/push",
        json={"remote": "origin", "confirmed": False},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert unconfirmed_push.status_code == 409

    confirmed_push = test_client.post(
        f"/api/workspaces/{ws_id}/git/push",
        json={"remote": "origin", "confirmed": True},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert confirmed_push.status_code == 200

    # Verify pushed commit appears in bare repo history
    repo_commits = test_client.get(
        f"/api/repos/{repo['id']}/commits",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert repo_commits.status_code == 200
    assert repo_commits.json()[0]["message"] == "Add notes.txt"

    # Terminal execution + destructive command gate
    blocked_cmd = test_client.post(
        f"/api/workspaces/{ws_id}/terminal/exec",
        json={"command": "rm -rf /", "confirmed": False},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert blocked_cmd.status_code == 409

    ok_cmd = test_client.post(
        f"/api/workspaces/{ws_id}/terminal/exec",
        json={"command": "python -c \"print(40 + 2)\""},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert ok_cmd.status_code == 200
    assert ok_cmd.json()["stdout"].strip() == "42"

    # Stop and restart preserves files
    assert (
        test_client.post(
            f"/api/workspaces/{ws_id}/stop",
            headers={"Authorization": f"Bearer {token_a}"},
        ).json()["status"]
        == "stopped"
    )
    assert (
        test_client.post(
            f"/api/workspaces/{ws_id}/restart",
            headers={"Authorization": f"Bearer {token_a}"},
        ).json()["status"]
        == "running"
    )
    read_back = test_client.get(
        f"/api/workspaces/{ws_id}/files/read",
        params={"path": "notes.txt"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert read_back.status_code == 200
    assert read_back.json()["content"] == "hello workspace"


def test_run_preview_and_idle_reaper(test_client: TestClient) -> None:
    token, _ = register_and_login(test_client, email="runner@example.com")
    token_other, _ = register_and_login(test_client, name="Other", email="other2@example.com")
    _, ws = _create_repo_and_workspace(test_client, token, template="python")
    ws_id = ws["id"]

    write_app = test_client.put(
        f"/api/workspaces/{ws_id}/files/write",
        json={
            "path": "app.py",
            "content": (
                "from http.server import BaseHTTPRequestHandler, HTTPServer\n"
                "import os\n\n"
                "class H(BaseHTTPRequestHandler):\n"
                "    def do_GET(self):\n"
                "        self.send_response(200)\n"
                "        self.send_header('Content-Type', 'text/html')\n"
                "        self.end_headers()\n"
                "        self.wfile.write(b'<h1>Hello from ws-proj-python</h1>')\n\n"
                "HTTPServer(('127.0.0.1', int(os.environ.get('PORT', '8000'))), H).serve_forever()\n"
            ),
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert write_app.status_code == 200

    run_resp = test_client.post(
        f"/api/workspaces/{ws_id}/run",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert run_resp.status_code == 200, run_resp.text
    preview_url = run_resp.json()["preview_url"]
    assert preview_url

    # Private preview denied to other users
    denied = test_client.get(
        preview_url,
        headers={"Authorization": f"Bearer {token_other}"},
    )
    assert denied.status_code == 403

    # Owner gets HTML response from running app via isolated preview proxy
    ok_preview = test_client.get(
        preview_url,
        headers={"Authorization": f"Bearer {token}"},
    )
    assert ok_preview.status_code == 200
    assert "Hello from ws-proj-python" in ok_preview.text

    # Idle reaper automatically stops inactive workspaces (FR-093)
    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        ws_obj = db.get(Workspace, ws_id)
        assert ws_obj is not None
        ws_obj.last_active_at = datetime.now(timezone.utc) - timedelta(seconds=3600)
        db.commit()

        stopped_ids = workspace_manager.reap_idle_workspaces(db)
        assert ws_id in stopped_ids
        db.refresh(ws_obj)
        assert ws_obj.status == "stopped"
    finally:
        db_gen.close()

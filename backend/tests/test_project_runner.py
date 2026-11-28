"""Tests for AI-assisted project run plan, multi-service execution, status, stop, and diagnosis."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_ai_project_run_plan_launch_status_stop_and_diagnose(test_client: TestClient) -> None:
    token, _ = register_and_login(test_client, email="runner@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    repo_resp = test_client.post(
        "/api/repos",
        json={"name": "fullstack-demo", "visibility": "private", "template": "static"},
        headers=headers,
    )
    assert repo_resp.status_code == 201, repo_resp.text
    repo_id = repo_resp.json()["id"]

    ws_resp = test_client.post(
        "/api/workspaces",
        json={"repository_id": repo_id, "runtime": "static"},
        headers=headers,
    )
    assert ws_resp.status_code == 201, ws_resp.text
    ws_id = ws_resp.json()["id"]

    # 1. AI generates a run plan
    plan_resp = test_client.post(
        f"/api/ai/workspaces/{ws_id}/run-plan",
        json={},
        headers=headers,
    )
    assert plan_resp.status_code == 200, plan_resp.text
    plan = plan_resp.json()
    assert plan["project_type"]
    assert len(plan["services"]) >= 1
    assert any(s["is_primary_preview"] for s in plan["services"])

    # 2. Launch the entire project
    run_resp = test_client.post(
        f"/api/workspaces/{ws_id}/run-project",
        json={
            "install": False,
            "install_commands": [],
            "services": plan["services"],
        },
        headers=headers,
    )
    assert run_resp.status_code == 200, run_resp.text
    run_data = run_resp.json()
    assert run_data["running"] is True
    assert run_data["preview_url"] is not None
    assert len(run_data["services"]) == len(plan["services"])
    assert run_data["services"][0]["status"] == "running"

    # 3. Poll status
    status_resp = test_client.get(
        f"/api/workspaces/{ws_id}/run-project/status",
        headers=headers,
    )
    assert status_resp.status_code == 200, status_resp.text
    assert status_resp.json()["running"] is True

    # 4. Stop project
    stop_resp = test_client.post(
        f"/api/workspaces/{ws_id}/run-project/stop",
        headers=headers,
    )
    assert stop_resp.status_code == 200, stop_resp.text
    assert stop_resp.json()["running"] is False

    # 5. Diagnose a failure log
    diag_resp = test_client.post(
        f"/api/ai/workspaces/{ws_id}/diagnose-run",
        json={
            "service_name": "backend",
            "command": "python app.py",
            "logs": "ModuleNotFoundError: No module named 'fastapi'",
        },
        headers=headers,
    )
    assert diag_resp.status_code == 200, diag_resp.text
    diag = diag_resp.json()
    assert "fastapi" in diag["diagnosis"].lower()
    assert any("fastapi" in c for c in diag["suggested_install_commands"])

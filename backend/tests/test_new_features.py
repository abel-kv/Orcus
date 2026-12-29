"""End-to-end verification tests for all newly added ATHEON IDE & Git features."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_one_workspace_per_repo_search_multilang_git_pr_and_preview_visibility(
    test_client: TestClient,
) -> None:
    token, _ = register_and_login(test_client, email="verify@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Create repository
    repo_resp = test_client.post(
        "/api/repos",
        json={"name": "verify-repo", "visibility": "private", "template": "python"},
        headers=headers,
    )
    assert repo_resp.status_code == 201, repo_resp.text
    repo_id = repo_resp.json()["id"]

    # 2. Enforce one workspace per repository
    ws1 = test_client.post(
        "/api/workspaces",
        json={"repository_id": repo_id, "runtime": "python", "cpu_limit": 2.0, "memory_limit": 2048},
        headers=headers,
    )
    assert ws1.status_code == 201, ws1.text
    ws_id = ws1.json()["id"]
    subdomain = ws1.json()["preview_subdomain"]

    ws2 = test_client.post(
        "/api/workspaces",
        json={"repository_id": repo_id, "runtime": "python"},
        headers=headers,
    )
    assert ws2.status_code == 201, ws2.text
    assert ws2.json()["id"] == ws_id  # Reused same workspace

    # 3. Multi-language execution & Python print() in terminal
    py_exec = test_client.post(
        f"/api/workspaces/{ws_id}/terminal/exec",
        json={"command": 'print("HelloFromTerminal")'},
        headers=headers,
    )
    assert py_exec.status_code == 200, py_exec.text
    assert "HelloFromTerminal" in py_exec.json()["stdout"]

    test_client.put(
        f"/api/workspaces/{ws_id}/files/write",
        json={"path": "calc.js", "content": 'console.log("JS_SUM=" + (2 + 3));\n'},
        headers=headers,
    )
    js_exec = test_client.post(
        f"/api/workspaces/{ws_id}/terminal/exec",
        json={"command": 'node "calc.js"'},
        headers=headers,
    )
    assert js_exec.status_code == 200, js_exec.text
    assert "JS_SUM=5" in js_exec.json()["stdout"]

    # 4. Workspace search
    search_resp = test_client.get(
        f"/api/workspaces/{ws_id}/search",
        params={"q": "JS_SUM"},
        headers=headers,
    )
    assert search_resp.status_code == 200, search_resp.text
    matches = search_resp.json()
    assert any(m["path"] == "calc.js" and m["line"] == 1 for m in matches)

    # 5. Git branch, commit, push, fetch, and Pull Request merge
    br = test_client.post(
        f"/api/workspaces/{ws_id}/git/branches",
        json={"name": "feature-sum", "checkout": True},
        headers=headers,
    )
    assert br.status_code == 200, br.text

    test_client.post(f"/api/workspaces/{ws_id}/git/stage", json={"paths": ["calc.js"]}, headers=headers)
    commit = test_client.post(
        f"/api/workspaces/{ws_id}/git/commit",
        json={"message": "Add calc.js"},
        headers=headers,
    )
    assert commit.status_code == 200, commit.text

    push = test_client.post(
        f"/api/workspaces/{ws_id}/git/push",
        json={"remote": "origin", "confirmed": True},
        headers=headers,
    )
    assert push.status_code == 200, push.text

    fetch = test_client.post(f"/api/workspaces/{ws_id}/git/fetch", headers=headers)
    assert fetch.status_code == 200, fetch.text

    pr_create = test_client.post(
        f"/api/repos/{repo_id}/pulls",
        json={
            "title": "Add calc.js",
            "description": "Adds JS calculator",
            "source_branch": "feature-sum",
            "target_branch": "main",
        },
        headers=headers,
    )
    assert pr_create.status_code == 201, pr_create.text
    pr_id = pr_create.json()["id"]

    pr_merge = test_client.post(f"/api/repos/{repo_id}/pulls/{pr_id}/merge", headers=headers)
    assert pr_merge.status_code == 200, pr_merge.text
    assert pr_merge.json()["status"] == "merged"

    # 6. Resource allocation update
    res_upd = test_client.patch(
        f"/api/workspaces/{ws_id}/resources",
        json={"cpu_limit": 2.5, "memory_limit": 4096, "storage_limit": 4096},
        headers=headers,
    )
    assert res_upd.status_code == 200, res_upd.text
    assert res_upd.json()["resource_limits"]["cpu_limit"] == 2.5

    # 7. Public vs Private preview URL visibility
    test_client.put(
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
                "        self.wfile.write(b'<h1>Preview OK</h1>')\n\n"
                "HTTPServer(('127.0.0.1', int(os.environ.get('PORT', '8000'))), H).serve_forever()\n"
            ),
        },
        headers=headers,
    )
    run_resp = test_client.post(f"/api/workspaces/{ws_id}/run", json={}, headers=headers)
    assert run_resp.status_code == 200, run_resp.text

    private_unauth = test_client.get(f"/api/preview/{subdomain}/")
    assert private_unauth.status_code == 403

    vis_resp = test_client.post(
        f"/api/workspaces/{ws_id}/preview-visibility",
        json={"public": True},
        headers=headers,
    )
    assert vis_resp.status_code == 200, vis_resp.text
    assert vis_resp.json()["preview_public"] is True

    public_unauth = test_client.get(f"/api/preview/{subdomain}/")
    assert public_unauth.status_code == 200

    test_client.post(f"/api/workspaces/{ws_id}/run/stop", headers=headers)

    # 8. AI Git intelligence & Project Onboarding
    cm_resp = test_client.post(
        f"/api/ai/workspaces/{ws_id}/git/commit-message",
        json={},
        headers=headers,
    )
    assert cm_resp.status_code == 200, cm_resp.text
    assert cm_resp.json()["commit_message"]

    sum_resp = test_client.post(
        f"/api/ai/workspaces/{ws_id}/git/summarize-commits",
        json={},
        headers=headers,
    )
    assert sum_resp.status_code == 200, sum_resp.text
    assert sum_resp.json()["commit_count"] >= 1

    pr_desc_resp = test_client.post(
        f"/api/ai/workspaces/{ws_id}/git/pr-description",
        json={"source_branch": "feature-sum", "target_branch": "main"},
        headers=headers,
    )
    assert pr_desc_resp.status_code == 200, pr_desc_resp.text
    assert pr_desc_resp.json()["title"]

    test_client.put(
        f"/api/workspaces/{ws_id}/files/write",
        json={
            "path": "conflict_demo.py",
            "content": "<<<<<<< HEAD\nx = 1\n=======\nx = 2\n>>>>>>> feature\n",
        },
        headers=headers,
    )
    conf_resp = test_client.post(
        f"/api/ai/workspaces/{ws_id}/git/explain-conflict",
        json={"path": "conflict_demo.py"},
        headers=headers,
    )
    assert conf_resp.status_code == 200, conf_resp.text
    assert "<<<<<<<" not in conf_resp.json()["suggested_content"]

    onboard_resp = test_client.post(
        f"/api/ai/workspaces/{ws_id}/onboard",
        json={},
        headers=headers,
    )
    assert onboard_resp.status_code == 200, onboard_resp.text
    ob = onboard_resp.json()
    assert "Python" in ob["languages"]
    assert "flowchart TD" in ob["architecture_mermaid"]

    # 9. Delete workspace
    del_resp = test_client.delete(f"/api/workspaces/{ws_id}", headers=headers)
    assert del_resp.status_code == 204

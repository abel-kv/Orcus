"""Tests for repository creation, visibility enforcement, tree/blob/commit browsing, and Git credentials."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_repository_create_browse_and_visibility(test_client: TestClient) -> None:
    token_a, _ = register_and_login(test_client, name="Alice", email="alice@example.com")
    token_b, _ = register_and_login(test_client, name="Bob", email="bob@example.com")

    # Alice creates a private Python repository
    priv_resp = test_client.post(
        "/api/repos",
        json={
            "name": "secret-app",
            "description": "Private Python starter",
            "visibility": "private",
            "template": "python",
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert priv_resp.status_code == 201, priv_resp.text
    priv_repo = priv_resp.json()

    # Alice creates a public Node repository
    pub_resp = test_client.post(
        "/api/repos",
        json={
            "name": "open-node",
            "description": "Public Node starter",
            "visibility": "public",
            "template": "node",
        },
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert pub_resp.status_code == 201
    pub_repo = pub_resp.json()

    # Bob cannot read Alice's private repo, but can read her public repo
    assert (
        test_client.get(
            f"/api/repos/{priv_repo['id']}",
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 403
    )
    assert (
        test_client.get(
            f"/api/repos/{pub_repo['id']}",
            headers={"Authorization": f"Bearer {token_b}"},
        ).status_code
        == 200
    )

    # Alice can browse files, file content, branches, and commits
    tree = test_client.get(
        f"/api/repos/{priv_repo['id']}/tree",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert tree.status_code == 200
    names = {entry["name"] for entry in tree.json()}
    assert {"app.py", "test_app.py", "README.md"}.issubset(names)

    blob = test_client.get(
        f"/api/repos/{priv_repo['id']}/blob",
        params={"path": "app.py"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert blob.status_code == 200
    assert "HTTPServer" in blob.json()["content"]

    branches = test_client.get(
        f"/api/repos/{priv_repo['id']}/branches",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert branches.status_code == 200
    assert branches.json()[0]["name"] == "main"

    commits = test_client.get(
        f"/api/repos/{priv_repo['id']}/commits",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert commits.status_code == 200
    assert commits.json()[0]["message"] == "Initial commit"


def test_external_git_credential_is_masked_and_never_returned(test_client: TestClient) -> None:
    token, _ = register_and_login(test_client)
    secret_pat = "ghp_superSecretTokenValue987654321"
    created = test_client.post(
        "/api/repos/credentials",
        json={"provider": "github", "label": "GitHub PAT", "token": secret_pat},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert created.status_code == 201
    data = created.json()
    assert secret_pat not in str(data)
    assert data["masked_token"].startswith("ghp_")

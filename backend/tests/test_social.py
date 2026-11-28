"""Tests for user discovery, friend requests, and repository contributor permissions."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_friends_and_contributor_permissions(test_client: TestClient) -> None:
    token_a, user_a = register_and_login(test_client, name="Alice Dev", email="alice.social@example.com")
    token_b, user_b = register_and_login(test_client, name="Bob Dev", email="bob.social@example.com")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # 1. Alice searches for Bob
    search = test_client.get("/api/users/search", params={"q": "Bob"}, headers=headers_a)
    assert search.status_code == 200, search.text
    assert any(u["id"] == user_b["id"] and u["friendship_status"] == "none" for u in search.json())

    # 2. Alice sends friend request to Bob
    req = test_client.post("/api/friends/request", json={"user_id": user_b["id"]}, headers=headers_a)
    assert req.status_code == 201, req.text
    fs_id = req.json()["id"]

    # 3. Bob sees incoming request and accepts
    bob_friends = test_client.get("/api/friends", headers=headers_b)
    assert bob_friends.status_code == 200
    assert len(bob_friends.json()["incoming_requests"]) == 1

    acc = test_client.post(f"/api/friends/{fs_id}/accept", headers=headers_b)
    assert acc.status_code == 200

    # 4. Alice creates a private repo
    repo = test_client.post(
        "/api/repos",
        json={"name": "alice-private", "visibility": "private", "template": "python"},
        headers=headers_a,
    ).json()
    repo_id = repo["id"]

    # Bob cannot access private repo before permission
    denied = test_client.get(f"/api/repos/{repo_id}/tree", headers=headers_b)
    assert denied.status_code == 403

    # 5. Alice allows Bob to contribute
    collab = test_client.post(
        f"/api/repos/{repo_id}/collaborators",
        json={"user_id": user_b["id"], "role": "contributor"},
        headers=headers_a,
    )
    assert collab.status_code == 201, collab.text

    # Bob now sees the repo and can launch a workspace & open a PR
    bob_repos = test_client.get("/api/repos", headers=headers_b).json()
    assert any(r["id"] == repo_id for r in bob_repos)

    ws_b = test_client.post(
        "/api/workspaces",
        json={"repository_id": repo_id, "runtime": "python"},
        headers=headers_b,
    )
    assert ws_b.status_code == 201, ws_b.text

    pr_b = test_client.post(
        f"/api/repos/{repo_id}/pulls",
        json={"title": "Bob contribution", "description": "Test PR", "source_branch": "main", "target_branch": "main"},
        headers=headers_b,
    )
    assert pr_b.status_code == 201, pr_b.text

    # 6. Bob creates a public repo, Alice follows Bob and views Bob's profile
    test_client.post(
        "/api/repos",
        json={"name": "bob-public", "visibility": "public", "template": "python"},
        headers=headers_b,
    )
    test_client.post(
        "/api/repos",
        json={"name": "bob-secret", "visibility": "private", "template": "python"},
        headers=headers_b,
    )

    follow = test_client.post(f"/api/users/{user_b['id']}/follow", headers=headers_a)
    assert follow.status_code == 200

    prof = test_client.get(f"/api/users/{user_b['id']}/profile", headers=headers_a)
    assert prof.status_code == 200, prof.text
    pdata = prof.json()
    assert pdata["followers_count"] == 1
    assert pdata["user"]["is_following"] is True
    repo_names = [r["name"] for r in pdata["public_repos"]]
    assert "bob-public" in repo_names
    assert "bob-secret" not in repo_names
    assert pdata["contributions"] == []
    assert len(pdata["contribution_dates"]) >= 1

    unfollow = test_client.delete(f"/api/users/{user_b['id']}/follow", headers=headers_a)
    assert unfollow.status_code == 200

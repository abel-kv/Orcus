"""Native Git CLI engine, project templates, and optional Gitea/Forgejo adapter."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.config import settings

SAFE_REF_RE = re.compile(r"^[a-zA-Z0-9._/\-]+$")


class GitServiceError(Exception):
    """Raised when a Git CLI or remote operation fails safely."""


def validate_git_ref(ref: str) -> str:
    """Prevent flag injection or traversal via branch/ref names."""
    cleaned = ref.strip()
    if not cleaned or cleaned.startswith("-") or ".." in cleaned or not SAFE_REF_RE.match(cleaned):
        raise GitServiceError(f"Invalid Git ref name: {ref!r}")
    return cleaned


def validate_remote_url(url: str) -> str:
    """Allow only http(s) or local file/git paths without flag injection."""
    cleaned = url.strip()
    if not cleaned or cleaned.startswith("-"):
        raise GitServiceError("Invalid remote URL")
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"https", "http"}:
        raise GitServiceError("Only http:// or https:// Git remote URLs are supported")
    if not parsed.netloc:
        raise GitServiceError("Remote URL must include a valid host")
    return cleaned


def _template_files(template: str, repo_name: str) -> dict[str, str]:
    """Starter files for MVP runtime templates (Python, Node.js, static web)."""
    if template == "python":
        return {
            "README.md": f"# {repo_name}\n\nPython starter project running in ATHEON.\n",
            "app.py": (
                "from http.server import BaseHTTPRequestHandler, HTTPServer\n"
                "import os\n\n"
                "class Handler(BaseHTTPRequestHandler):\n"
                "    def do_GET(self):\n"
                "        self.send_response(200)\n"
                "        self.send_header('Content-Type', 'text/html; charset=utf-8')\n"
                "        self.end_headers()\n"
                f"        self.wfile.write(b'<h1>Hello from {repo_name} (Python)</h1>')\n\n"
                "if __name__ == '__main__':\n"
                "    port = int(os.environ.get('PORT', '8000'))\n"
                "    HTTPServer(('127.0.0.1', port), Handler).serve_forever()\n"
            ),
            "test_app.py": (
                "def add(a: int, b: int) -> int:\n"
                "    return a + b\n\n"
                "def test_add():\n"
                "    assert add(2, 3) == 5\n"
            ),
            "requirements.txt": "pytest>=8.0.0\n",
        }
    if template == "node":
        return {
            "README.md": f"# {repo_name}\n\nNode.js starter project running in ATHEON.\n",
            "package.json": (
                '{\n'
                f'  "name": "{repo_name.lower()}",\n'
                '  "version": "0.1.0",\n'
                '  "scripts": {\n'
                '    "start": "node index.js",\n'
                '    "test": "node --test"\n'
                '  }\n'
                '}\n'
            ),
            "index.js": (
                "const http = require('http');\n"
                "const port = Number(process.env.PORT || 3000);\n"
                "const server = http.createServer((_req, res) => {\n"
                "  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });\n"
                f"  res.end('<h1>Hello from {repo_name} (Node.js)</h1>');\n"
                "});\n"
                "server.listen(port, '127.0.0.1', () => {\n"
                "  console.log(`Server listening on http://127.0.0.1:${port}`);\n"
                "});\n"
            ),
            "index.test.js": (
                "const test = require('node:test');\n"
                "const assert = require('node:assert');\n"
                "test('basic arithmetic', () => {\n"
                "  assert.strictEqual(2 + 2, 4);\n"
                "});\n"
            ),
        }
    if template == "static":
        return {
            "README.md": f"# {repo_name}\n\nStatic web starter project running in ATHEON.\n",
            "index.html": (
                "<!doctype html>\n"
                "<html lang=\"en\">\n"
                "<head><meta charset=\"utf-8\"><title>" + repo_name + "</title></head>\n"
                "<body>\n"
                f"  <h1>{repo_name}</h1>\n"
                "  <p>Static preview served from ATHEON.</p>\n"
                "  <script src=\"app.js\"></script>\n"
                "</body>\n"
                "</html>\n"
            ),
            "app.js": "console.log('ATHEON static starter ready');\n",
        }
    return {
        "README.md": f"# {repo_name}\n\nInitialized in ATHEON.\n",
    }


def _run_git(
    args: list[str],
    *,
    cwd: Path | None = None,
    env_extra: dict[str, str] | None = None,
    timeout: int = 30,
) -> subprocess.CompletedProcess[str]:
    """Execute native git CLI safely without shell interpolation."""
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    if env_extra:
        env.update(env_extra)
    try:
        proc = subprocess.run(
            ["git", *args],
            cwd=str(cwd) if cwd else None,
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise GitServiceError("Git operation timed out") from exc
    except OSError as exc:
        raise GitServiceError(f"Failed to invoke git CLI: {exc}") from exc

    if proc.returncode != 0:
        stderr = (proc.stderr or proc.stdout or "Git command failed").strip()
        raise GitServiceError(stderr)
    return proc


class GitAskPassContext:
    """Transient GIT_ASKPASS script so tokens are never saved in .git/config or logs."""

    def __init__(self, token: str | None) -> None:
        self.token = token
        self._tmpdir: tempfile.TemporaryDirectory[str] | None = None

    def __enter__(self) -> dict[str, str]:
        if not self.token:
            return {}
        self._tmpdir = tempfile.TemporaryDirectory(prefix="atheon_askpass_")
        dir_path = Path(self._tmpdir.name)
        if os.name == "nt":
            script = dir_path / "askpass.bat"
            # Echo username or password depending on prompt
            script.write_text(
                "@echo off\r\n"
                "echo %* | findstr /I \"Username\" >nul\r\n"
                "if %errorlevel%==0 (\r\n"
                "  echo x-access-token\r\n"
                ") else (\r\n"
                f"  echo {self.token}\r\n"
                ")\r\n",
                encoding="utf-8",
            )
        else:
            script = dir_path / "askpass.sh"
            script.write_text(
                "#!/bin/sh\n"
                "case \"$1\" in\n"
                "  *Username*) echo 'x-access-token' ;;\n"
                f"  *) printf '%s\\n' '{self.token}' ;;\n"
                "esac\n",
                encoding="utf-8",
            )
            script.chmod(0o700)
        return {"GIT_ASKPASS": str(script)}

    def __exit__(self, _exc_type, _exc_val, _exc_tb) -> None:
        if self._tmpdir is not None:
            self._tmpdir.cleanup()


class GitService:
    """Manages hosted bare repositories, external imports, and workspace Git state."""

    def _sync_gitea_if_configured(self, *, name: str, description: str, private: bool) -> str | None:
        if settings.git_hosting_mode != "gitea" or not settings.gitea_base_url or not settings.gitea_admin_token:
            return None
        url = f"{settings.gitea_base_url.rstrip('/')}/api/v1/user/repos"
        resp = httpx.post(
            url,
            headers={"Authorization": f"token {settings.gitea_admin_token}"},
            json={"name": name, "description": description, "private": private, "auto_init": False},
            timeout=10.0,
        )
        if resp.status_code >= 400:
            raise GitServiceError(f"Gitea repository creation failed ({resp.status_code})")
        data = resp.json()
        return data.get("clone_url")

    def create_bare_repository(
        self,
        *,
        repo_id: str,
        repo_name: str,
        description: str,
        visibility: str,
        template: str,
        author_name: str,
        author_email: str,
    ) -> tuple[Path, str]:
        """Create a bare Git repository and seed an initial commit on `main`."""
        settings.ensure_directories()
        bare_path = settings.repos_dir / f"{repo_id}.git"
        if bare_path.exists():
            shutil.rmtree(bare_path)

        _run_git(["init", "--bare", "--initial-branch=main", str(bare_path)])

        # Seed initial commit via a temporary working tree
        with tempfile.TemporaryDirectory(prefix="atheon_seed_") as tmp:
            work_dir = Path(tmp) / "seed"
            _run_git(["clone", str(bare_path), str(work_dir)])
            _run_git(["checkout", "-B", "main"], cwd=work_dir)
            _run_git(["config", "user.name", author_name], cwd=work_dir)
            _run_git(["config", "user.email", author_email], cwd=work_dir)

            for rel_path, content in _template_files(template, repo_name).items():
                file_path = work_dir / rel_path
                file_path.parent.mkdir(parents=True, exist_ok=True)
                file_path.write_text(content, encoding="utf-8")

            _run_git(["add", "."], cwd=work_dir)
            _run_git(["commit", "-m", "Initial commit"], cwd=work_dir)
            _run_git(["push", "-u", "origin", "main"], cwd=work_dir)

        _run_git(["--git-dir", str(bare_path), "symbolic-ref", "HEAD", "refs/heads/main"])

        # Optional Gitea sync if enabled
        self._sync_gitea_if_configured(
            name=repo_name,
            description=description,
            private=(visibility == "private"),
        )
        return bare_path, "main"

    def import_remote_repository(
        self,
        *,
        repo_id: str,
        remote_url: str,
        token: str | None = None,
    ) -> tuple[Path, str]:
        """Clone an external Git repository into a platform bare repository."""
        safe_url = validate_remote_url(remote_url)
        settings.ensure_directories()
        bare_path = settings.repos_dir / f"{repo_id}.git"
        if bare_path.exists():
            shutil.rmtree(bare_path)

        with GitAskPassContext(token) as askpass_env:
            _run_git(
                ["clone", "--bare", safe_url, str(bare_path)],
                env_extra=askpass_env,
                timeout=90,
            )

        # Determine default branch
        head_proc = _run_git(["--git-dir", str(bare_path), "symbolic-ref", "--short", "HEAD"])
        default_branch = head_proc.stdout.strip() or "main"
        return bare_path, default_branch

    def list_tree(self, bare_path: Path, *, ref: str = "HEAD", path: str = "") -> list[dict[str, Any]]:
        safe_ref = "HEAD" if ref == "HEAD" else validate_git_ref(ref)
        target = safe_ref if not path else f"{safe_ref}:{path.strip('/')}"
        try:
            proc = _run_git(["--git-dir", str(bare_path), "ls-tree", "-l", target])
        except GitServiceError:
            return []

        entries: list[dict[str, Any]] = []
        prefix = path.strip("/")
        for line in proc.stdout.splitlines():
            if not line.strip():
                continue
            meta, name = line.split("\t", 1)
            parts = meta.split()
            obj_type = parts[1]
            size_str = parts[3]
            size = int(size_str) if size_str.isdigit() else None
            full_path = f"{prefix}/{name}" if prefix else name
            entries.append({"name": name, "path": full_path, "type": obj_type, "size": size})
        entries.sort(key=lambda item: (0 if item["type"] == "tree" else 1, item["name"].lower()))
        return entries

    def read_blob(self, bare_path: Path, *, ref: str = "HEAD", file_path: str) -> str:
        safe_ref = "HEAD" if ref == "HEAD" else validate_git_ref(ref)
        clean_path = file_path.lstrip("/")
        if ".." in clean_path.split("/"):
            raise GitServiceError("Invalid file path")
        proc = _run_git(["--git-dir", str(bare_path), "show", f"{safe_ref}:{clean_path}"])
        return proc.stdout

    def list_branches(self, bare_path: Path, *, default_branch: str) -> list[dict[str, Any]]:
        proc = _run_git(
            ["--git-dir", str(bare_path), "for-each-ref", "--format=%(refname:short)", "refs/heads/"]
        )
        branches = []
        for line in proc.stdout.splitlines():
            name = line.strip()
            if name:
                branches.append(
                    {
                        "name": name,
                        "is_default": name == default_branch,
                        "is_current": name == default_branch,
                    }
                )
        return branches

    def list_commits(self, bare_path: Path, *, ref: str = "HEAD", limit: int = 30) -> list[dict[str, str]]:
        safe_ref = "HEAD" if ref == "HEAD" else validate_git_ref(ref)
        fmt = "%H%x1f%h%x1f%an%x1f%ae%x1f%s%x1f%aI"
        try:
            proc = _run_git(
                ["--git-dir", str(bare_path), "log", safe_ref, f"-n{limit}", f"--pretty=format:{fmt}"]
            )
        except GitServiceError:
            return []

        commits: list[dict[str, str]] = []
        for line in proc.stdout.splitlines():
            parts = line.split("\x1f")
            if len(parts) != 6:
                continue
            commits.append(
                {
                    "sha": parts[0],
                    "short_sha": parts[1],
                    "author_name": parts[2],
                    "author_email": parts[3],
                    "message": parts[4],
                    "timestamp": parts[5],
                }
            )
        return commits

    # --- Workspace Git Operations ---

    def clone_into_workspace(
        self,
        *,
        bare_path: Path,
        workspace_dir: Path,
        author_name: str,
        author_email: str,
    ) -> None:
        if workspace_dir.exists() and (workspace_dir / ".git").exists():
            return
        workspace_dir.parent.mkdir(parents=True, exist_ok=True)
        _run_git(["clone", str(bare_path), str(workspace_dir)])
        _run_git(["config", "user.name", author_name], cwd=workspace_dir)
        _run_git(["config", "user.email", author_email], cwd=workspace_dir)

    def workspace_status(self, workspace_dir: Path) -> dict[str, Any]:
        branch_proc = _run_git(["rev-parse", "--abbrev-ref", "HEAD"], cwd=workspace_dir)
        branch = branch_proc.stdout.strip() or "main"

        proc = _run_git(["status", "--porcelain=v1"], cwd=workspace_dir)
        entries: list[dict[str, str]] = []
        for line in proc.stdout.splitlines():
            if len(line) < 4:
                continue
            index_status = line[0]
            worktree_status = line[1]
            path = line[3:].strip()
            entries.append(
                {
                    "path": path,
                    "index_status": index_status,
                    "worktree_status": worktree_status,
                }
            )

        ahead, behind = 0, 0
        try:
            ab_proc = _run_git(
                ["rev-list", "--left-right", "--count", f"HEAD...@{{upstream}}"],
                cwd=workspace_dir,
            )
            counts = ab_proc.stdout.strip().split()
            if len(counts) == 2:
                ahead, behind = int(counts[0]), int(counts[1])
        except GitServiceError:
            pass

        return {
            "branch": branch,
            "clean": len(entries) == 0,
            "ahead": ahead,
            "behind": behind,
            "entries": entries,
        }

    def workspace_diff(self, workspace_dir: Path) -> dict[str, str]:
        unstaged = _run_git(["diff"], cwd=workspace_dir).stdout
        staged = _run_git(["diff", "--cached"], cwd=workspace_dir).stdout
        return {"diff": unstaged, "staged_diff": staged}

    def workspace_stage(self, workspace_dir: Path, paths: list[str]) -> None:
        _run_git(["add", "--", *paths], cwd=workspace_dir)

    def workspace_unstage(self, workspace_dir: Path, paths: list[str]) -> None:
        _run_git(["reset", "HEAD", "--", *paths], cwd=workspace_dir)

    def workspace_commit(self, workspace_dir: Path, message: str) -> str:
        _run_git(["commit", "-m", message], cwd=workspace_dir)
        sha = _run_git(["rev-parse", "HEAD"], cwd=workspace_dir).stdout.strip()
        return sha

    def workspace_branches(self, workspace_dir: Path) -> list[dict[str, Any]]:
        current = _run_git(["rev-parse", "--abbrev-ref", "HEAD"], cwd=workspace_dir).stdout.strip()
        proc = _run_git(["branch", "--format=%(refname:short)"], cwd=workspace_dir)
        return [
            {"name": line.strip(), "is_default": line.strip() == "main", "is_current": line.strip() == current}
            for line in proc.stdout.splitlines()
            if line.strip()
        ]

    def workspace_create_branch(self, workspace_dir: Path, name: str, checkout: bool = True) -> None:
        safe_name = validate_git_ref(name)
        if checkout:
            _run_git(["checkout", "-b", safe_name], cwd=workspace_dir)
        else:
            _run_git(["branch", safe_name], cwd=workspace_dir)

    def workspace_switch_branch(self, workspace_dir: Path, name: str) -> None:
        safe_name = validate_git_ref(name)
        _run_git(["checkout", safe_name], cwd=workspace_dir)

    def workspace_delete_branch(self, workspace_dir: Path, name: str) -> None:
        safe_name = validate_git_ref(name)
        _run_git(["branch", "-d", safe_name], cwd=workspace_dir)

    def workspace_pull(
        self,
        workspace_dir: Path,
        *,
        remote: str = "origin",
        branch: str | None = None,
        token: str | None = None,
    ) -> str:
        safe_remote = validate_git_ref(remote)
        args = ["pull", safe_remote]
        if branch:
            args.append(validate_git_ref(branch))
        with GitAskPassContext(token) as askpass_env:
            proc = _run_git(args, cwd=workspace_dir, env_extra=askpass_env, timeout=60)
        return proc.stdout.strip() or "Already up to date."

    def workspace_fetch(
        self,
        workspace_dir: Path,
        *,
        remote: str = "origin",
        token: str | None = None,
    ) -> str:
        safe_remote = validate_git_ref(remote)
        with GitAskPassContext(token) as askpass_env:
            proc = _run_git(["fetch", safe_remote, "--prune"], cwd=workspace_dir, env_extra=askpass_env, timeout=60)
        return (proc.stdout + proc.stderr).strip() or f"Fetched updates from {safe_remote}"

    def workspace_conflicts(self, workspace_dir: Path) -> list[dict[str, str]]:
        proc = _run_git(["diff", "--name-only", "--diff-filter=U"], cwd=workspace_dir)
        conflicts: list[dict[str, str]] = []
        for rel in proc.stdout.splitlines():
            cleaned = rel.strip()
            if not cleaned:
                continue
            target = (workspace_dir / cleaned).resolve()
            content = target.read_text(encoding="utf-8", errors="replace") if target.is_file() else ""
            conflicts.append({"path": cleaned, "content": content})
        return conflicts

    def workspace_merge(self, workspace_dir: Path, source_branch: str) -> dict[str, Any]:
        safe_source = validate_git_ref(source_branch)
        proc = subprocess.run(
            ["git", "merge", "--no-ff", safe_source],
            cwd=str(workspace_dir),
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if proc.returncode == 0:
            return {
                "merged": True,
                "conflicts": [],
                "message": (proc.stdout or proc.stderr).strip() or f"Merged {safe_source}",
            }
        conflicts = [c["path"] for c in self.workspace_conflicts(workspace_dir)]
        if conflicts:
            return {
                "merged": False,
                "conflicts": conflicts,
                "message": f"Merge conflict in: {', '.join(conflicts)}. Resolve conflicts and commit.",
            }
        raise GitServiceError((proc.stderr or proc.stdout or "Git merge failed").strip())

    def workspace_resolve_conflict(self, workspace_dir: Path, rel_path: str, resolved_content: str) -> None:
        root = workspace_dir.resolve()
        target = (root / rel_path.replace("\\", "/").lstrip("/")).resolve()
        try:
            target.relative_to(root)
        except ValueError as exc:
            raise GitServiceError("Path escapes workspace") from exc
        target.write_text(resolved_content, encoding="utf-8")
        _run_git(["add", "--", rel_path], cwd=workspace_dir)

    def merge_bare_branches(
        self,
        *,
        bare_path: Path,
        source_branch: str,
        target_branch: str,
        author_name: str,
        author_email: str,
    ) -> str:
        safe_src = validate_git_ref(source_branch)
        safe_dst = validate_git_ref(target_branch)
        with tempfile.TemporaryDirectory(prefix="atheon_pr_merge_") as tmp:
            work_dir = Path(tmp) / "repo"
            _run_git(["clone", "--branch", safe_dst, str(bare_path), str(work_dir)])
            _run_git(["config", "user.name", author_name], cwd=work_dir)
            _run_git(["config", "user.email", author_email], cwd=work_dir)
            _run_git(["merge", "--no-ff", f"origin/{safe_src}", "-m", f"Merge {safe_src} into {safe_dst}"], cwd=work_dir)
            _run_git(["push", "origin", safe_dst], cwd=work_dir)
            sha = _run_git(["rev-parse", "HEAD"], cwd=work_dir).stdout.strip()
        return sha

    def workspace_push(
        self,
        workspace_dir: Path,
        *,
        remote: str = "origin",
        branch: str | None = None,
        token: str | None = None,
    ) -> str:
        safe_remote = validate_git_ref(remote)
        target_branch = branch or _run_git(["rev-parse", "--abbrev-ref", "HEAD"], cwd=workspace_dir).stdout.strip()
        safe_branch = validate_git_ref(target_branch)
        with GitAskPassContext(token) as askpass_env:
            proc = _run_git(
                ["push", "-u", safe_remote, safe_branch],
                cwd=workspace_dir,
                env_extra=askpass_env,
                timeout=60,
            )
        return (proc.stdout + proc.stderr).strip() or f"Pushed {safe_branch} to {safe_remote}"


git_service = GitService()

"""Workspace sandbox lifecycle, file isolation, preview process manager, and idle reaper."""

from __future__ import annotations

import os
import re
import shutil
import socket
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.config import settings
from app.db.models import UsageRecord, Workspace

DESTRUCTIVE_CMD_PATTERNS = [
    re.compile(r"(^|\s)rm\s+-rf\s+[/~*]"),
    re.compile(r"(^|\s)git\s+push\b.*--force"),
    re.compile(r"(^|\s)git\s+reset\s+--hard"),
    re.compile(r"\b(curl|wget|Invoke-WebRequest)\b", re.IGNORECASE),
    re.compile(r"\b(mkfs|dd\s+if=|shutdown|reboot)\b", re.IGNORECASE),
]


class WorkspaceError(Exception):
    """Raised on workspace sandbox, path, or quota errors."""


class ConfirmationRequiredError(WorkspaceError):
    """Raised when FR-074 requires explicit user confirmation before execution."""


def is_destructive_or_external_command(command: str) -> bool:
    return any(pattern.search(command) for pattern in DESTRUCTIVE_CMD_PATTERNS)


def resolve_safe_path(workspace_dir: Path, rel_path: str) -> Path:
    """Resolve a user-supplied relative path strictly inside the workspace root."""
    cleaned = rel_path.replace("\\", "/").lstrip("/")
    if not cleaned:
        raise WorkspaceError("Path cannot be empty")
    parts = [p for p in cleaned.split("/") if p]
    if ".git" in parts or ".." in parts:
        raise WorkspaceError("Access to .git internals or parent traversal is forbidden")
    root = workspace_dir.resolve()
    target = (root / cleaned).resolve()
    try:
        target.relative_to(root)
    except ValueError as exc:
        raise WorkspaceError("Path escapes workspace sandbox") from exc
    return target


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _sanitized_sandbox_env(port: int | None = None) -> dict[str, str]:
    """Strip control-plane secrets from environment passed to workspace processes."""
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("ATHEON_") and "SECRET" not in k.upper() and "TOKEN" not in k.upper()
    }
    env["PYTHONUNBUFFERED"] = "1"
    if not shutil.which("python"):
        py_dir = str(Path(sys.executable).parent)
        env["PATH"] = f"{py_dir}{os.pathsep}{env.get('PATH', '')}"
    if port is not None:
        env["PORT"] = str(port)
    return env


@dataclass
class RunningAppHandle:
    process: subprocess.Popen[str]
    port: int
    command: str


class SandboxRuntime:
    """Builds hardened isolation specs (gVisor/Firecracker/Docker) or local dev sandboxes."""

    def start_sandbox(self, workspace: Workspace) -> str:
        backend = settings.sandbox_backend.lower()
        if backend in {"gvisor", "docker"}:
            runtime_flag = ["--runtime=runsc"] if backend == "gvisor" else []
            container_name = f"atheon-ws-{workspace.id[:12]}"
            cmd = [
                "docker",
                "run",
                "-d",
                "--name",
                container_name,
                *runtime_flag,
                "--cap-drop=ALL",
                "--security-opt=no-new-privileges",
                f"--cpus={settings.workspace_default_cpu_limit}",
                f"--memory={settings.workspace_default_memory_mb}m",
                "--pids-limit=256",
                "-v",
                f"{workspace.local_path}:/workspace:rw",
                "-w",
                "/workspace",
                "atheon-sandbox:latest",
                "sleep",
                "infinity",
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
            if proc.returncode != 0:
                raise WorkspaceError(f"Sandbox launch failed: {proc.stderr.strip()}")
            return proc.stdout.strip()[:64] or container_name

        if backend == "firecracker":
            # Production microVM hook: returns deterministic microVM sandbox ID
            return f"fc-{workspace.id[:12]}"

        # Local dev fallback
        return f"local-{workspace.id[:12]}"

    def stop_sandbox(self, workspace: Workspace) -> None:
        backend = settings.sandbox_backend.lower()
        if backend in {"gvisor", "docker"} and workspace.sandbox_id:
            subprocess.run(
                ["docker", "rm", "-f", workspace.sandbox_id],
                capture_output=True,
                text=True,
                check=False,
            )


class WorkspaceManager:
    """Manages workspace directories, files, preview apps, commands, and idle shutdown."""

    def __init__(self) -> None:
        self.runtime = SandboxRuntime()
        self._running_apps: dict[str, RunningAppHandle] = {}

    def workspace_dir(self, workspace_id: str) -> Path:
        settings.ensure_directories()
        return settings.workspaces_dir / workspace_id

    def start_workspace(self, workspace: Workspace) -> str:
        ws_dir = Path(workspace.local_path)
        ws_dir.mkdir(parents=True, exist_ok=True)
        return self.runtime.start_sandbox(workspace)

    def stop_workspace(self, workspace: Workspace) -> None:
        self.stop_preview_app(workspace.id)
        self.runtime.stop_sandbox(workspace)

    def list_files(self, workspace_dir: Path) -> list[dict[str, Any]]:
        root = workspace_dir.resolve()
        if not root.exists():
            return []
        items: list[dict[str, Any]] = []
        for entry in sorted(root.rglob("*"), key=lambda p: p.as_posix().lower()):
            rel = entry.relative_to(root).as_posix()
            parts = rel.split("/")
            if ".git" in parts or "node_modules" in parts or "__pycache__" in parts:
                continue
            items.append(
                {
                    "name": entry.name,
                    "path": rel,
                    "type": "dir" if entry.is_dir() else "file",
                    "size": 0 if entry.is_dir() else entry.stat().st_size,
                }
            )
        return items

    def search_files(
        self, workspace_dir: Path, query: str, *, max_results: int = 100
    ) -> list[dict[str, Any]]:
        """Case-insensitive substring search across workspace text files."""
        root = workspace_dir.resolve()
        needle = query.strip().lower()
        if not root.exists() or not needle:
            return []
        matches: list[dict[str, Any]] = []
        for entry in sorted(root.rglob("*"), key=lambda p: p.as_posix().lower()):
            if not entry.is_file():
                continue
            rel = entry.relative_to(root).as_posix()
            parts = rel.split("/")
            if ".git" in parts or "node_modules" in parts or "__pycache__" in parts or ".venv" in parts:
                continue
            if entry.stat().st_size > 512_000:
                continue
            try:
                text = entry.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            for idx, line in enumerate(text.splitlines(), start=1):
                if needle in line.lower():
                    matches.append({"path": rel, "line": idx, "text": line.strip()[:200]})
                    if len(matches) >= max_results:
                        return matches
        return matches

    def read_file(self, workspace_dir: Path, rel_path: str) -> str:
        target = resolve_safe_path(workspace_dir, rel_path)
        if not target.is_file():
            raise WorkspaceError("File not found")
        return target.read_text(encoding="utf-8", errors="replace")

    def write_file(self, workspace_dir: Path, rel_path: str, content: str) -> None:
        target = resolve_safe_path(workspace_dir, rel_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    def rename_path(self, workspace_dir: Path, old_path: str, new_path: str) -> None:
        src = resolve_safe_path(workspace_dir, old_path)
        dst = resolve_safe_path(workspace_dir, new_path)
        if not src.exists():
            raise WorkspaceError("Source path not found")
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(src), str(dst))

    def delete_path(self, workspace_dir: Path, rel_path: str) -> None:
        target = resolve_safe_path(workspace_dir, rel_path)
        if not target.exists():
            raise WorkspaceError("Path not found")
        if target.is_dir():
            shutil.rmtree(target)
        else:
            target.unlink()

    def exec_command(
        self,
        workspace: Workspace,
        command: str,
        *,
        confirmed: bool = False,
        timeout: int = 30,
    ) -> tuple[int, str, str]:
        if is_destructive_or_external_command(command) and not confirmed:
            raise ConfirmationRequiredError(
                "Command requires explicit user confirmation (FR-074 policy)"
            )
        ws_dir = Path(workspace.local_path)
        if not ws_dir.exists():
            raise WorkspaceError("Workspace directory does not exist")

        if settings.sandbox_backend.lower() in {"gvisor", "docker"} and workspace.sandbox_id:
            cmd = ["docker", "exec", workspace.sandbox_id, "sh", "-lc", command]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
            return proc.returncode, proc.stdout, proc.stderr

        # Local sandboxed subprocess
        if workspace.runtime == "python" and re.match(r"^\s*print\s*\(", command):
            shell_cmd: list[str] = [sys.executable, "-c", command]
        elif os.name == "nt":
            shell_cmd = ["powershell", "-NoProfile", "-Command", command]
        else:
            shell_cmd = ["sh", "-lc", command]
        proc = subprocess.run(
            shell_cmd,
            cwd=str(ws_dir),
            env=_sanitized_sandbox_env(),
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, proc.stdout, proc.stderr

    def install_dependencies(self, workspace: Workspace, timeout: int = 120) -> tuple[int, str, str]:
        """Auto-detect and install Python (requirements.txt) or Node (package.json) dependencies."""
        ws_dir = Path(workspace.local_path)
        if not ws_dir.exists():
            raise WorkspaceError("Workspace directory does not exist")
        env = _sanitized_sandbox_env()
        outputs: list[str] = []
        errors: list[str] = []
        last_code = 0

        req_file = ws_dir / "requirements.txt"
        pkg_file = ws_dir / "package.json"

        if req_file.is_file():
            proc = subprocess.run(
                [sys.executable, "-m", "pip", "install", "-r", "requirements.txt"],
                cwd=str(ws_dir),
                env=env,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
            last_code = proc.returncode
            if proc.stdout:
                outputs.append(proc.stdout)
            if proc.stderr:
                errors.append(proc.stderr)

        if pkg_file.is_file() and last_code == 0:
            npm_bin = "npm.cmd" if os.name == "nt" else "npm"
            proc = subprocess.run(
                [npm_bin, "install"],
                cwd=str(ws_dir),
                env=env,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
            last_code = proc.returncode
            if proc.stdout:
                outputs.append(proc.stdout)
            if proc.stderr:
                errors.append(proc.stderr)

        if not req_file.is_file() and not pkg_file.is_file():
            outputs.append("No requirements.txt or package.json found to install.")

        return last_code, "\n".join(outputs), "\n".join(errors)

    def _infer_run_command(self, workspace: Workspace, custom_command: str | None) -> list[str]:
        if custom_command:
            if is_destructive_or_external_command(custom_command):
                raise WorkspaceError("Disallowed command in preview runner")
            if os.name == "nt":
                return ["powershell", "-NoProfile", "-Command", custom_command]
            return ["sh", "-lc", custom_command]

        ws_dir = Path(workspace.local_path)
        if workspace.runtime == "node" or (ws_dir / "package.json").exists():
            return ["node", "index.js"]
        if workspace.runtime == "static" or (
            (ws_dir / "index.html").exists() and not (ws_dir / "app.py").exists()
        ):
            return ["python", "-m", "http.server", os.environ.get("PORT", "8000")]
        if (ws_dir / "app.py").exists():
            return ["python", "app.py"]
        return ["python", "-m", "http.server", "8000"]

    def start_preview_app(self, workspace: Workspace, custom_command: str | None = None) -> tuple[int, str]:
        self.stop_preview_app(workspace.id)
        port = _find_free_port()
        ws_dir = Path(workspace.local_path)
        cmd = self._infer_run_command(workspace, custom_command)
        # Ensure http.server uses the allocated port
        if cmd[:3] == ["python", "-m", "http.server"]:
            cmd = ["python", "-m", "http.server", str(port), "--bind", "127.0.0.1"]

        env = _sanitized_sandbox_env(port=port)
        proc = subprocess.Popen(
            cmd,
            cwd=str(ws_dir),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        # Give server a brief moment to bind
        time.sleep(0.4)
        if proc.poll() is not None:
            err = proc.stderr.read() if proc.stderr else ""
            raise WorkspaceError(f"Application exited immediately: {err.strip()}")

        cmd_str = " ".join(cmd)
        self._running_apps[workspace.id] = RunningAppHandle(process=proc, port=port, command=cmd_str)
        return port, cmd_str

    def stop_preview_app(self, workspace_id: str) -> None:
        handle = self._running_apps.pop(workspace_id, None)
        if handle is not None and handle.process.poll() is None:
            handle.process.terminate()
            try:
                handle.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                handle.process.kill()

    def get_preview_handle(self, workspace_id: str) -> RunningAppHandle | None:
        handle = self._running_apps.get(workspace_id)
        if handle is not None and handle.process.poll() is not None:
            self._running_apps.pop(workspace_id, None)
            return None
        return handle

    def reap_idle_workspaces(self, db: Session, *, now: datetime | None = None) -> list[str]:
        """Automatically stop running workspaces past their idle_timeout_seconds (FR-093)."""
        current = now or datetime.now(timezone.utc)
        running = db.scalars(select(Workspace).where(Workspace.status == "running")).all()
        stopped_ids: list[str] = []

        for ws in running:
            last_active = ws.last_active_at
            if last_active.tzinfo is None:
                last_active = last_active.replace(tzinfo=timezone.utc)
            if (current - last_active) >= timedelta(seconds=ws.idle_timeout_seconds):
                elapsed = max(0.0, (current - last_active).total_seconds())
                self.stop_workspace(ws)
                ws.status = "stopped"
                ws.preview_port = None
                ws.stopped_at = current
                db.add(
                    UsageRecord(
                        user_id=ws.user_id,
                        workspace_id=ws.id,
                        provider="workspace",
                        model=ws.runtime,
                        credential_source="platform",
                        compute_seconds=elapsed,
                    )
                )
                record_audit_event(
                    db,
                    user_id=ws.user_id,
                    action="workspace.idle_stopped",
                    resource_type="workspace",
                    resource_id=ws.id,
                    metadata={"idle_timeout_seconds": ws.idle_timeout_seconds},
                )
                stopped_ids.append(ws.id)

        if stopped_ids:
            db.commit()
        return stopped_ids

    def install_dependencies(self, workspace: Workspace, timeout: int = 120) -> tuple[int, str, str]:
        """Auto-detect and install Python (requirements.txt) or Node (package.json) dependencies."""
        ws_dir = Path(workspace.local_path)
        if not ws_dir.exists():
            raise WorkspaceError("Workspace directory does not exist")
        env = _sanitized_sandbox_env()
        outputs: list[str] = []
        errors: list[str] = []
        last_code = 0

        req_file = ws_dir / "requirements.txt"
        pkg_file = ws_dir / "package.json"

        if req_file.is_file():
            proc = subprocess.run(
                [sys.executable, "-m", "pip", "install", "-r", "requirements.txt"],
                cwd=str(ws_dir),
                env=env,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
            last_code = proc.returncode
            if proc.stdout:
                outputs.append(proc.stdout)
            if proc.stderr:
                errors.append(proc.stderr)

        if pkg_file.is_file() and last_code == 0:
            npm_bin = "npm.cmd" if os.name == "nt" else "npm"
            proc = subprocess.run(
                [npm_bin, "install"],
                cwd=str(ws_dir),
                env=env,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
            last_code = proc.returncode
            if proc.stdout:
                outputs.append(proc.stdout)
            if proc.stderr:
                errors.append(proc.stderr)

        if not req_file.is_file() and not pkg_file.is_file():
            outputs.append("No requirements.txt or package.json found to install.")

        return last_code, "\n".join(outputs), "\n".join(errors)


workspace_manager = WorkspaceManager()

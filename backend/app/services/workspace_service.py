"""Workspace sandbox lifecycle, file isolation, preview process manager, and idle reaper."""

from __future__ import annotations

import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
from collections import deque
from dataclasses import dataclass, field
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


def _find_free_port(start_port: int = 8001, end_port: int = 8050) -> int:
    for port in range(start_port, end_port + 1):
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.05):
                continue
        except OSError:
            pass
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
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


@dataclass
class RunningProjectService:
    name: str
    cwd: str
    command: str
    port: int
    is_primary_preview: bool
    process: subprocess.Popen[str]
    log_lines: deque[str] = field(default_factory=lambda: deque(maxlen=250))

    def start_log_reader(self) -> None:
        if self.process.stdout is None:
            return

        def _reader() -> None:
            assert self.process.stdout is not None
            try:
                for line in self.process.stdout:
                    self.log_lines.append(line.rstrip("\r\n"))
            except Exception:
                pass

        t = threading.Thread(target=_reader, daemon=True)
        t.start()

    def detected_port(self) -> int:
        for line in self.log_lines:
            m = re.search(r"https?://(?:127\.0\.0\.1|localhost|0\.0\.0\.0):(\d+)", line)
            if m:
                return int(m.group(1))
        return self.port

    def to_status_dict(self) -> dict[str, Any]:
        poll_code = self.process.poll()
        actual_port = self.detected_port()
        return {
            "name": self.name,
            "cwd": self.cwd,
            "command": self.command,
            "port": actual_port,
            "pid": self.process.pid,
            "status": "running" if poll_code is None else "exited",
            "exit_code": poll_code,
            "is_primary_preview": self.is_primary_preview,
            "logs": "\n".join(self.log_lines),
        }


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
        self._running_project_services: dict[str, list[RunningProjectService]] = {}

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
        ignored_dirs = {".git", "node_modules", "__pycache__", ".venv"}
        items: list[dict[str, Any]] = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = sorted(
                (d for d in dirnames if d not in ignored_dirs),
                key=str.lower,
            )
            current = Path(dirpath)
            for d in dirnames:
                entry = current / d
                rel = entry.relative_to(root).as_posix()
                items.append({"name": d, "path": rel, "type": "dir", "size": 0})
            for f in sorted(filenames, key=str.lower):
                entry = current / f
                rel = entry.relative_to(root).as_posix()
                try:
                    size = entry.stat().st_size
                except OSError:
                    size = 0
                items.append({"name": f, "path": rel, "type": "file", "size": size})
        items.sort(key=lambda item: item["path"].lower())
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
            shell_cmd = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command]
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

    def _infer_run_command(
        self, workspace: Workspace, custom_command: str | None, port: int = 8000
    ) -> list[str]:
        if custom_command:
            if is_destructive_or_external_command(custom_command):
                raise WorkspaceError("Disallowed command in preview runner")
            resolved = custom_command.replace("{PORT}", str(port))
            if os.name == "nt":
                return ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", resolved]
            return ["sh", "-lc", resolved]

        ws_dir = Path(workspace.local_path)
        pkg_file = ws_dir / "package.json"
        if workspace.runtime == "node" or pkg_file.exists():
            npm_bin = "npm.cmd" if os.name == "nt" else "npm"
            if pkg_file.exists():
                try:
                    import json

                    pkg = json.loads(pkg_file.read_text(encoding="utf-8", errors="replace"))
                    scripts = pkg.get("scripts") or {}
                    deps = {**(pkg.get("dependencies") or {}), **(pkg.get("devDependencies") or {})}
                    if "next" in deps and "dev" in scripts:
                        return [npm_bin, "run", "dev", "--", "-p", str(port), "-H", "0.0.0.0"]
                    if "vite" in deps and "dev" in scripts:
                        return [npm_bin, "run", "dev", "--", "--host", "0.0.0.0", "--port", str(port)]
                    if "dev" in scripts:
                        return [npm_bin, "run", "dev"]
                    if "start" in scripts:
                        return [npm_bin, "start"]
                except Exception:
                    pass
            if (ws_dir / "server.js").exists():
                return ["node", "server.js"]
            return ["node", "index.js"]
        if workspace.runtime == "static" or (
            (ws_dir / "index.html").exists() and not (ws_dir / "app.py").exists()
        ):
            return ["python", "-m", "http.server", str(port), "--bind", "0.0.0.0"]
        if (ws_dir / "app.py").exists():
            return ["python", "app.py"]
        if (ws_dir / "main.py").exists():
            return ["python", "main.py"]
        return ["python", "-m", "http.server", str(port), "--bind", "0.0.0.0"]

    def start_preview_app(self, workspace: Workspace, custom_command: str | None = None) -> tuple[int, str]:
        self.stop_preview_app(workspace.id)
        port = _find_free_port()
        ws_dir = Path(workspace.local_path)
        cmd = self._infer_run_command(workspace, custom_command, port=port)

        env = _sanitized_sandbox_env(port=port)
        popen_kwargs: dict[str, Any] = {
            "cwd": str(ws_dir),
            "env": env,
            "stdout": subprocess.PIPE,
            "stderr": subprocess.PIPE,
            "text": True,
        }
        if os.name != "nt":
            popen_kwargs["start_new_session"] = True
        proc = subprocess.Popen(cmd, **popen_kwargs)
        # Wait up to 5s for the preview server to start accepting connections
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline and proc.poll() is None:
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.25):
                    break
            except OSError:
                time.sleep(0.2)
        if proc.poll() is not None:
            err = proc.stderr.read() if proc.stderr else ""
            out = proc.stdout.read() if proc.stdout else ""
            detail = (err or out).strip()
            raise WorkspaceError(f"Application exited immediately: {detail}")

        cmd_str = " ".join(cmd)
        self._running_apps[workspace.id] = RunningAppHandle(process=proc, port=port, command=cmd_str)
        return port, cmd_str

    def _terminate_process_tree(self, proc: subprocess.Popen[str]) -> None:
        if proc.poll() is not None:
            return
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                capture_output=True,
                text=True,
                check=False,
            )
        else:
            try:
                pgid = os.getpgid(proc.pid)
                os.killpg(pgid, signal.SIGTERM)
                proc.wait(timeout=3)
            except (ProcessLookupError, subprocess.TimeoutExpired, OSError):
                try:
                    os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                except (ProcessLookupError, OSError):
                    proc.kill()

    def stop_preview_app(self, workspace_id: str) -> None:
        handle = self._running_apps.pop(workspace_id, None)
        if handle is not None:
            self._terminate_process_tree(handle.process)
        self.stop_project_services(workspace_id)

    def stop_project_services(self, workspace_id: str) -> None:
        services = self._running_project_services.pop(workspace_id, [])
        for svc in services:
            self._terminate_process_tree(svc.process)

    def start_project(
        self,
        workspace: Workspace,
        *,
        services: list[dict[str, Any]],
        install_commands: list[str] | None = None,
        install: bool = True,
    ) -> tuple[int | None, str, list[dict[str, Any]]]:
        """Install dependencies (optional) and start all project services on isolated ports."""
        self.stop_preview_app(workspace.id)
        ws_dir = Path(workspace.local_path)
        if not ws_dir.exists():
            raise WorkspaceError("Workspace directory does not exist")

        install_log_parts: list[str] = []
        if install and install_commands:
            for cmd in install_commands:
                clean_cmd = cmd.strip()
                if not clean_cmd:
                    continue
                if is_destructive_or_external_command(clean_cmd):
                    raise WorkspaceError(f"Disallowed install command: {clean_cmd}")
                if "npm install" in clean_cmd and "--no-audit" not in clean_cmd:
                    clean_cmd = f"{clean_cmd} --no-audit --no-fund --prefer-offline"
                elif "pip install" in clean_cmd and "--disable-pip-version-check" not in clean_cmd:
                    clean_cmd = f"{clean_cmd} --disable-pip-version-check -q"
                shell_cmd = (
                    ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", clean_cmd]
                    if os.name == "nt"
                    else ["sh", "-lc", clean_cmd]
                )
                proc = subprocess.run(
                    shell_cmd,
                    cwd=str(ws_dir),
                    env=_sanitized_sandbox_env(),
                    capture_output=True,
                    text=True,
                    timeout=180,
                    check=False,
                )
                install_log_parts.append(f"$ {clean_cmd}")
                if proc.stdout:
                    install_log_parts.append(proc.stdout.strip())
                if proc.stderr:
                    install_log_parts.append(proc.stderr.strip())
                if proc.returncode != 0:
                    raise WorkspaceError(
                        f"Dependency install failed ({clean_cmd}):\n" + "\n".join(install_log_parts)[-2000:]
                    )

        started: list[RunningProjectService] = []
        primary_port: int | None = None

        for idx, svc in enumerate(services):
            raw_cmd = str(svc["command"]).strip()
            if is_destructive_or_external_command(raw_cmd):
                self.stop_project_services(workspace.id)
                raise WorkspaceError(f"Disallowed service command: {raw_cmd}")

            raw_cwd = str(svc.get("cwd") or ".").strip() or "."
            svc_cwd = ws_dir if raw_cwd in {".", "./"} else resolve_safe_path(ws_dir, raw_cwd)
            if not svc_cwd.exists() or not svc_cwd.is_dir():
                self.stop_project_services(workspace.id)
                raise WorkspaceError(f"Service working directory not found: {raw_cwd}")

            port = _find_free_port()
            resolved_cmd = raw_cmd.replace("{PORT}", str(port))
            env = _sanitized_sandbox_env(port=port)
            # Helpful env vars for Vite/Python/Node apps
            env["VITE_PORT"] = str(port)

            shell_cmd = (
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", resolved_cmd]
                if os.name == "nt"
                else ["sh", "-lc", resolved_cmd]
            )
            popen_kwargs: dict[str, Any] = {
                "cwd": str(svc_cwd),
                "env": env,
                "stdout": subprocess.PIPE,
                "stderr": subprocess.STDOUT,
                "text": True,
                "bufsize": 1,
            }
            if os.name != "nt":
                popen_kwargs["start_new_session"] = True
            proc = subprocess.Popen(shell_cmd, **popen_kwargs)
            handle = RunningProjectService(
                name=str(svc.get("name") or f"service-{idx + 1}"),
                cwd=raw_cwd,
                command=resolved_cmd,
                port=port,
                is_primary_preview=bool(svc.get("is_primary_preview", False)),
                process=proc,
            )
            handle.start_log_reader()
            started.append(handle)
            if handle.is_primary_preview or primary_port is None:
                primary_port = port

        self._running_project_services[workspace.id] = started

        # Keep primary handle in _running_apps if running so preview proxy works seamlessly
        primary_handle = next((s for s in started if s.is_primary_preview), started[-1] if started else None)
        if primary_handle is not None:
            # Wait up to 5s for the primary service port to start accepting connections
            deadline = time.monotonic() + 5.0
            while time.monotonic() < deadline and primary_handle.process.poll() is None:
                candidate_port = primary_handle.detected_port()
                try:
                    with socket.create_connection(("127.0.0.1", candidate_port), timeout=0.25):
                        primary_handle.port = candidate_port
                        break
                except OSError:
                    time.sleep(0.25)

            primary_port = primary_handle.detected_port()
            self._running_apps[workspace.id] = RunningAppHandle(
                process=primary_handle.process,
                port=primary_port,
                command=primary_handle.command,
            )

        return primary_port, "\n".join(install_log_parts), [s.to_status_dict() for s in started]

    def get_project_status(self, workspace_id: str) -> list[dict[str, Any]]:
        services = self._running_project_services.get(workspace_id, [])
        return [s.to_status_dict() for s in services]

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

    def install_dependencies(self, workspace: Workspace, timeout: int = 240) -> tuple[int, str, str]:
        """Auto-detect and install Python (requirements.txt) or Node (package.json) dependencies."""
        ws_dir = Path(workspace.local_path)
        if not ws_dir.exists():
            raise WorkspaceError("Workspace directory does not exist")
        env = _sanitized_sandbox_env()
        if os.name != "nt":
            env.setdefault("npm_config_cache", "/tmp/.npm")
        outputs: list[str] = []
        errors: list[str] = []
        last_code = 0

        req_candidates = [ws_dir / "requirements.txt", ws_dir / "backend" / "requirements.txt"]
        pkg_candidates = [ws_dir / "package.json", ws_dir / "frontend" / "package.json"]
        found_any = False

        try:
            for req_file in req_candidates:
                if req_file.is_file():
                    found_any = True
                    proc = subprocess.run(
                        [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", str(req_file)],
                        cwd=str(req_file.parent),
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

            for pkg_file in pkg_candidates:
                if pkg_file.is_file() and last_code == 0:
                    found_any = True
                    npm_bin = "npm.cmd" if os.name == "nt" else "npm"
                    proc = subprocess.run(
                        [npm_bin, "install", "--no-audit", "--no-fund", "--prefer-offline"],
                        cwd=str(pkg_file.parent),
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
        except subprocess.TimeoutExpired as exc:
            raise WorkspaceError(f"Dependency installation timed out after {timeout}s") from exc
        except OSError as exc:
            raise WorkspaceError(f"Dependency installer could not be executed: {exc}") from exc

        if not found_any:
            outputs.append("No requirements.txt or package.json found to install.")

        return last_code, "\n".join(outputs), "\n".join(errors)


workspace_manager = WorkspaceManager()

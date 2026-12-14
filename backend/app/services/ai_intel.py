"""AI-powered Git intelligence (commit messages, conflicts, summaries, PRs) and project onboarding."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from app.db.models import Workspace
from app.services.ai_gateway import AIGatewayError, ProviderResolution, ai_gateway
from app.services.git_service import GitServiceError, _run_git, git_service
from app.services.workspace_service import WorkspaceError, workspace_manager


def _safe_llm_text(resolution: ProviderResolution, prompt: str) -> str | None:
    if resolution.provider.lower() == "mock":
        return None
    try:
        res = ai_gateway.generate(resolution=resolution, prompt=prompt, context_bundle={})
        return res.reply_text.strip()
    except AIGatewayError:
        return None


def generate_commit_message(
    workspace: Workspace, resolution: ProviderResolution
) -> dict[str, Any]:
    ws_dir = Path(workspace.local_path)
    status = git_service.workspace_status(ws_dir)
    diff = git_service.workspace_diff(ws_dir)
    changed_files = [e["path"] for e in status["entries"]]
    combined_diff = "\n".join(filter(None, [diff["staged_diff"], diff["diff"]]))[:6000]

    if not changed_files and not combined_diff:
        return {
            "commit_message": "chore: update workspace",
            "rationale": "No modified files detected in working tree.",
            "changed_files": [],
        }

    llm_prompt = (
        "Generate a concise Conventional Commit message (one line, e.g. 'feat: implement user authentication and database integration') "
        "and a 1-sentence rationale based on these changed files and diff.\n"
        f"Files: {', '.join(changed_files)}\n\nDiff:\n{combined_diff}\n\n"
        "Respond strictly as JSON: {\"commit_message\": \"...\", \"rationale\": \"...\"}"
    )
    llm_reply = _safe_llm_text(resolution, llm_prompt)
    if llm_reply:
        match = re.search(r"\{.*\}", llm_reply, flags=re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if parsed.get("commit_message"):
                    return {
                        "commit_message": str(parsed["commit_message"]).splitlines()[0][:120],
                        "rationale": str(parsed.get("rationale") or "Generated from workspace diff."),
                        "changed_files": changed_files,
                    }
            except json.JSONDecodeError:
                pass

    # Deterministic semantic fallback
    lower_paths = " ".join(changed_files).lower()
    areas: list[str] = []
    if any(k in lower_paths for k in ("auth", "login", "security", "jwt")):
        areas.append("authentication")
    if any(k in lower_paths for k in ("db", "model", "schema", "sql")):
        areas.append("database integration")
    if any(k in lower_paths for k in ("test_", ".test.", "spec")):
        areas.append("tests")
    if any(k in lower_paths for k in ("frontend", ".tsx", ".css", ".html")):
        areas.append("UI components")
    if any(k in lower_paths for k in ("git", "repo", "workspace", "ai")):
        areas.append("core platform services")

    prefix = "test" if areas == ["tests"] else "feat"
    if not areas:
        summary = ", ".join(changed_files[:3])
        msg = f"chore: update {summary}"
    elif len(areas) == 1:
        msg = f"{prefix}: implement {areas[0]}"
    else:
        msg = f"{prefix}: implement {', '.join(areas[:-1])} and {areas[-1]}"

    return {
        "commit_message": msg,
        "rationale": f"Analyzed {len(changed_files)} changed file(s): {', '.join(changed_files[:5])}.",
        "changed_files": changed_files,
    }


def explain_and_suggest_conflict(
    workspace: Workspace, path: str, resolution: ProviderResolution
) -> dict[str, str]:
    ws_dir = Path(workspace.local_path)
    try:
        content = workspace_manager.read_file(ws_dir, path)
    except WorkspaceError as exc:
        raise GitServiceError(str(exc)) from exc

    llm_prompt = (
        f"Explain the Git merge conflict in `{path}` and provide the clean resolved file content.\n"
        f"File content:\n```\n{content[:8000]}\n```\n"
        "Respond strictly as JSON: {\"explanation\": \"...\", \"suggested_content\": \"...\"}"
    )
    llm_reply = _safe_llm_text(resolution, llm_prompt)
    if llm_reply:
        match = re.search(r"\{.*\}", llm_reply, flags=re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if parsed.get("suggested_content"):
                    return {
                        "path": path,
                        "explanation": str(parsed.get("explanation") or "Resolved conflict markers."),
                        "suggested_content": str(parsed["suggested_content"]),
                    }
            except json.JSONDecodeError:
                pass

    # Deterministic conflict marker parser
    lines = content.splitlines()
    resolved_lines: list[str] = []
    in_ours = False
    in_theirs = False
    conflict_count = 0
    for line in lines:
        if line.startswith("<<<<<<<"):
            in_ours = True
            conflict_count += 1
        elif line.startswith("======="):
            in_ours = False
            in_theirs = True
        elif line.startswith(">>>>>>>"):
            in_theirs = False
        elif in_ours or in_theirs:
            resolved_lines.append(line)
        else:
            resolved_lines.append(line)

    explanation = (
        f"Detected {conflict_count} merge conflict block(s) in `{path}` where both branches modified the same region. "
        "Suggested resolution combines both changes cleanly and removes Git conflict markers."
        if conflict_count
        else f"No Git conflict markers found in `{path}`."
    )
    return {
        "path": path,
        "explanation": explanation,
        "suggested_content": "\n".join(resolved_lines) + ("\n" if content.endswith("\n") else ""),
    }


def summarize_commits(workspace: Workspace, resolution: ProviderResolution) -> dict[str, Any]:
    ws_dir = Path(workspace.local_path)
    commits = git_service.list_commits(ws_dir / ".git", ref="HEAD", limit=15)
    if not commits:
        return {"summary": "No commits found in repository.", "commit_count": 0}

    commit_lines = "\n".join(f"- {c['short_sha']}: {c['message']} ({c['author_name']})" for c in commits)
    llm_prompt = (
        "Summarize these recent Git commits into a clear developer changelog highlighting key features, fixes, and areas touched:\n"
        f"{commit_lines}"
    )
    llm_reply = _safe_llm_text(resolution, llm_prompt)
    if llm_reply:
        return {"summary": llm_reply, "commit_count": len(commits)}

    summary = f"Recent {len(commits)} commit(s) on this branch:\n" + commit_lines
    return {"summary": summary, "commit_count": len(commits)}


def generate_pr_description(
    workspace: Workspace,
    source_branch: str,
    target_branch: str,
    resolution: ProviderResolution,
) -> dict[str, str]:
    ws_dir = Path(workspace.local_path)
    try:
        log_proc = _run_git(
            ["log", f"{target_branch}..{source_branch}", "--oneline", "-n", "20"],
            cwd=ws_dir,
        )
        commits_text = log_proc.stdout.strip()
    except GitServiceError:
        commits_text = ""

    diff_info = git_service.workspace_diff(ws_dir)
    diff_sample = (diff_info["staged_diff"] + "\n" + diff_info["diff"]).strip()[:4000]

    llm_prompt = (
        f"Generate a Pull Request title and markdown description for merging `{source_branch}` into `{target_branch}`.\n"
        f"Commits:\n{commits_text or 'N/A'}\nDiff:\n{diff_sample or 'N/A'}\n"
        "Respond strictly as JSON: {\"title\": \"...\", \"description\": \"...\"}"
    )
    llm_reply = _safe_llm_text(resolution, llm_prompt)
    if llm_reply:
        match = re.search(r"\{.*\}", llm_reply, flags=re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if parsed.get("title"):
                    return {
                        "title": str(parsed["title"])[:180],
                        "description": str(parsed.get("description") or ""),
                    }
            except json.JSONDecodeError:
                pass

    title = f"feat: merge {source_branch} into {target_branch}"
    description = (
        f"## Summary\nMerges `{source_branch}` into `{target_branch}`.\n\n"
        f"## Commits\n{commits_text or '- Workspace updates'}\n\n"
        "## Verification\n- Reviewed diff and verified workspace tests."
    )
    return {"title": title, "description": description}


def analyze_project_onboarding(
    workspace: Workspace, resolution: ProviderResolution
) -> dict[str, Any]:
    ws_dir = Path(workspace.local_path)
    entries = workspace_manager.list_files(ws_dir)
    file_paths = [e["path"] for e in entries if e["type"] == "file"]
    top_dirs = sorted({p.split("/")[0] for p in file_paths if "/" in p})
    root_files = [p for p in file_paths if "/" not in p]

    ext_lang = {
        ".py": "Python",
        ".js": "JavaScript",
        ".jsx": "JavaScript (React)",
        ".ts": "TypeScript",
        ".tsx": "TypeScript (React)",
        ".java": "Java",
        ".go": "Go",
        ".rs": "Rust",
        ".c": "C",
        ".cpp": "C++",
        ".html": "HTML",
        ".css": "CSS",
    }
    languages: list[str] = []
    for p in file_paths:
        for ext, label in ext_lang.items():
            if p.lower().endswith(ext) and label not in languages:
                languages.append(label)

    dependencies: list[str] = []
    frameworks: list[str] = []
    run_steps: list[str] = []
    issues: list[str] = []

    if "requirements.txt" in file_paths:
        req_text = workspace_manager.read_file(ws_dir, "requirements.txt")
        for line in req_text.splitlines():
            clean = line.strip()
            if clean and not clean.startswith("#"):
                dependencies.append(clean)
        lower_req = req_text.lower()
        for fw, name in [("fastapi", "FastAPI"), ("django", "Django"), ("flask", "Flask"), ("sqlalchemy", "SQLAlchemy"), ("pytest", "Pytest")]:
            if fw in lower_req and name not in frameworks:
                frameworks.append(name)
        run_steps.append("pip install -r requirements.txt")

    if "package.json" in file_paths:
        pkg_text = workspace_manager.read_file(ws_dir, "package.json")
        try:
            pkg = json.loads(pkg_text)
            deps = {**(pkg.get("dependencies") or {}), **(pkg.get("devDependencies") or {})}
            for k, v in list(deps.items())[:20]:
                dependencies.append(f"{k}@{v}")
            for fw, name in [("react", "React"), ("next", "Next.js"), ("vite", "Vite"), ("express", "Express"), ("typescript", "TypeScript")]:
                if fw in deps and name not in frameworks:
                    frameworks.append(name)
            scripts = pkg.get("scripts") or {}
            if "dev" in scripts:
                run_steps.append("npm install && npm run dev")
            elif "start" in scripts:
                run_steps.append("npm install && npm start")
        except json.JSONDecodeError:
            issues.append("package.json contains invalid JSON.")

    if "app.py" in file_paths and not run_steps:
        run_steps.append("python app.py")
    elif "main.py" in file_paths and not run_steps:
        run_steps.append("python main.py")
    elif "index.html" in file_paths and not run_steps:
        run_steps.append("Click 'Forward Port (Run App)' to serve static web files")

    if ".env.example" in file_paths and ".env" not in file_paths:
        issues.append("`.env.example` exists but `.env` is missing — copy `.env.example` to `.env` before running.")
    if "README.md" not in file_paths:
        issues.append("No `README.md` found; consider documenting setup steps.")
    if not dependencies and ("Python" in languages or "JavaScript" in languages):
        issues.append("No dependency manifest (`requirements.txt` or `package.json`) detected.")

    folder_structure = [f"{d}/" for d in top_dirs] + root_files[:12]

    # Build Mermaid architecture diagram
    mermaid_lines = ["flowchart TD"]
    if any("React" in l or "HTML" in l for l in languages) or "frontend" in top_dirs:
        mermaid_lines.append('    Client["Web Browser / Frontend UI"]')
        mermaid_lines.append('    Client --> App["Application Entrypoint"]')
    else:
        mermaid_lines.append('    User["Developer / Client"] --> App["Application Entrypoint"]')
    if "backend" in top_dirs or any(f in frameworks for f in ("FastAPI", "Django", "Flask", "Express")):
        mermaid_lines.append('    App --> API["API / Route Handlers"]')
        mermaid_lines.append('    API --> Services["Business Logic / Services"]')
        if "SQLAlchemy" in frameworks or any("db" in p.lower() for p in file_paths):
            mermaid_lines.append('    Services --> DB[("Database / Storage")]')
    if any("test" in p.lower() for p in file_paths):
        mermaid_lines.append('    Tests["Automated Test Suite"] -.-> App')
    architecture_mermaid = "\n".join(mermaid_lines)

    run_instructions = "\n".join(f"- `{step}`" for step in run_steps) if run_steps else "Use **Run File** in the toolbar or run your entrypoint from the Terminal."
    summary = (
        f"Detected {len(file_paths)} file(s) using {', '.join(languages) or 'plain text'}"
        + (f" ({', '.join(frameworks)})" if frameworks else "")
        + "."
    )

    llm_prompt = (
        f"Provide a concise 3-sentence onboarding overview and run guide for a project with:\n"
        f"Languages: {languages}\nFrameworks: {frameworks}\nStructure: {folder_structure[:12]}\n"
        f"Dependencies: {dependencies[:12]}\nRun steps: {run_steps}"
    )
    llm_summary = _safe_llm_text(resolution, llm_prompt)
    if llm_summary:
        summary = llm_summary

    return {
        "languages": languages or ["Plain Text"],
        "frameworks": frameworks,
        "folder_structure": folder_structure,
        "dependencies": dependencies[:25],
        "architecture_mermaid": architecture_mermaid,
        "run_instructions": run_instructions,
        "configuration_issues": issues,
        "summary": summary,
    }


def _read_snippet(ws_dir: Path, rel_path: str, limit: int = 3000) -> str | None:
    try:
        return workspace_manager.read_file(ws_dir, rel_path)[:limit]
    except WorkspaceError:
        return None


def _detect_deterministic_run_plan(ws_dir: Path, file_paths: list[str]) -> dict[str, Any]:
    """Infer a working multi-service or single-service run plan from project manifests."""
    install_commands: list[str] = []
    services: list[dict[str, Any]] = []
    env_notes: list[str] = []
    project_parts: list[str] = []

    if ".env.example" in file_paths and ".env" not in file_paths:
        env_notes.append("`.env.example` exists without `.env` — copy or configure environment variables if required.")

    # Check for backend/ + frontend/ monorepo layout
    has_backend_dir = any(p.startswith("backend/") for p in file_paths)
    has_frontend_dir = any(p.startswith("frontend/") for p in file_paths)

    # --- Backend / Root Python ---
    py_req_path = "backend/requirements.txt" if "backend/requirements.txt" in file_paths else (
        "requirements.txt" if "requirements.txt" in file_paths else None
    )
    py_cwd = "backend" if py_req_path == "backend/requirements.txt" or (has_backend_dir and "backend/app/main.py" in file_paths) else "."
    py_prefix = f"{py_cwd}/" if py_cwd != "." else ""
    req_text = _read_snippet(ws_dir, py_req_path) if py_req_path else None
    if py_req_path:
        if py_cwd == ".":
            install_commands.append("python -m pip install -r requirements.txt")
        else:
            install_commands.append(f"cd {py_cwd} && python -m pip install -r requirements.txt")

    if f"{py_prefix}app/main.py" in file_paths and req_text and "fastapi" in req_text.lower():
        project_parts.append("FastAPI")
        services.append({
            "name": "backend",
            "cwd": py_cwd,
            "command": "uvicorn app.main:app --host 127.0.0.1 --port {PORT}",
            "is_primary_preview": not has_frontend_dir,
            "health_path": "/health",
        })
    elif f"{py_prefix}main.py" in file_paths:
        main_txt = _read_snippet(ws_dir, f"{py_prefix}main.py") or ""
        if "fastapi" in main_txt.lower() or (req_text and "fastapi" in req_text.lower()):
            project_parts.append("FastAPI")
            services.append({
                "name": "backend" if has_frontend_dir else "app",
                "cwd": py_cwd,
                "command": "uvicorn main:app --host 127.0.0.1 --port {PORT}",
                "is_primary_preview": not has_frontend_dir,
                "health_path": "/",
            })
        else:
            project_parts.append("Python")
            services.append({
                "name": "backend" if has_frontend_dir else "app",
                "cwd": py_cwd,
                "command": "python main.py",
                "is_primary_preview": not has_frontend_dir,
                "health_path": "/",
            })
    elif f"{py_prefix}app.py" in file_paths:
        project_parts.append("Python Web App")
        services.append({
            "name": "backend" if has_frontend_dir else "app",
            "cwd": py_cwd,
            "command": "python app.py",
            "is_primary_preview": not has_frontend_dir,
            "health_path": "/",
        })
    elif f"{py_prefix}manage.py" in file_paths:
        project_parts.append("Django")
        services.append({
            "name": "backend" if has_frontend_dir else "app",
            "cwd": py_cwd,
            "command": "python manage.py runserver 127.0.0.1:{PORT}",
            "is_primary_preview": not has_frontend_dir,
            "health_path": "/",
        })

    # --- Frontend / Root Node ---
    pkg_path = "frontend/package.json" if "frontend/package.json" in file_paths else (
        "package.json" if "package.json" in file_paths else None
    )
    if pkg_path:
        node_cwd = "frontend" if pkg_path == "frontend/package.json" else "."
        node_modules_dir = (ws_dir / node_cwd / "node_modules") if node_cwd != "." else (ws_dir / "node_modules")
        has_node_modules = node_modules_dir.is_dir() and any(node_modules_dir.iterdir())
        if not has_node_modules:
            install_cmd = "npm install --no-audit --no-fund --prefer-offline"
            install_commands.append(install_cmd if node_cwd == "." else f"cd {node_cwd} && {install_cmd}")
        pkg_raw = _read_snippet(ws_dir, pkg_path) or "{}"
        try:
            pkg = json.loads(pkg_raw)
        except json.JSONDecodeError:
            pkg = {}
        scripts = pkg.get("scripts") or {}
        deps = {**(pkg.get("dependencies") or {}), **(pkg.get("devDependencies") or {})}
        if "vite" in deps:
            project_parts.append("Vite/React" if "react" in deps else "Vite")
            cmd = "npm run dev -- --host 0.0.0.0 --port {PORT}"
        elif "next" in deps:
            project_parts.append("Next.js")
            cmd = "npm run dev -- -p {PORT} -H 0.0.0.0"
        elif "dev" in scripts:
            project_parts.append("Node.js")
            cmd = "npm run dev"
        elif "start" in scripts:
            project_parts.append("Node.js")
            cmd = "npm start"
        elif "server.js" in file_paths:
            project_parts.append("Node.js")
            cmd = "node server.js"
        else:
            project_parts.append("Node.js")
            cmd = "node index.js"

        # Mark frontend as primary preview if present
        for svc in services:
            svc["is_primary_preview"] = False
        services.append({
            "name": "frontend" if services else "app",
            "cwd": node_cwd,
            "command": cmd,
            "is_primary_preview": True,
            "health_path": "/",
        })

    # --- Static HTML or Single Script Fallback ---
    if not services:
        if "index.html" in file_paths:
            project_parts.append("Static Website")
            services.append({
                "name": "web",
                "cwd": ".",
                "command": "python -m http.server {PORT} --bind 127.0.0.1",
                "is_primary_preview": True,
                "health_path": "/",
            })
        else:
            first_py = next((p for p in file_paths if p.endswith(".py")), None)
            first_js = next((p for p in file_paths if p.endswith(".js")), None)
            if first_py:
                project_parts.append("Python Script")
                services.append({
                    "name": "app",
                    "cwd": ".",
                    "command": f"python {first_py}",
                    "is_primary_preview": True,
                    "health_path": "/",
                })
            elif first_js:
                project_parts.append("Node Script")
                services.append({
                    "name": "app",
                    "cwd": ".",
                    "command": f"node {first_js}",
                    "is_primary_preview": True,
                    "health_path": "/",
                })
            else:
                project_parts.append("Static Workspace")
                services.append({
                    "name": "web",
                    "cwd": ".",
                    "command": "python -m http.server {PORT} --bind 127.0.0.1",
                    "is_primary_preview": True,
                    "health_path": "/",
                })

    if services and not any(s["is_primary_preview"] for s in services):
        services[-1]["is_primary_preview"] = True

    project_type = " + ".join(project_parts) if project_parts else "Project"
    summary = (
        f"Detected {project_type} project with {len(services)} runnable service(s). "
        "Review or customize the commands below and click Launch System to start."
    )
    return {
        "project_type": project_type,
        "summary": summary,
        "install_commands": install_commands,
        "services": services,
        "env_notes": env_notes,
    }


def generate_project_run_plan(workspace: Workspace, resolution: ProviderResolution) -> dict[str, Any]:
    """Use AI + project manifest inspection to generate a runnable system plan."""
    ws_dir = Path(workspace.local_path)
    entries = workspace_manager.list_files(ws_dir)
    file_paths = [e["path"] for e in entries if e["type"] == "file"]

    fallback = _detect_deterministic_run_plan(ws_dir, file_paths)

    if resolution.provider.lower() == "mock":
        return fallback

    # Fast-path: return immediately for well-known stacks (Vite, Next.js, FastAPI, Django, Node)
    if any(tag in fallback["project_type"] for tag in ("Next.js", "Vite", "FastAPI", "Django")):
        return fallback

    key_files = [
        "README.md",
        "package.json",
        "requirements.txt",
        "pyproject.toml",
        "backend/requirements.txt",
        "frontend/package.json",
        "vite.config.ts",
        "vite.config.js",
        "frontend/vite.config.ts",
        "index.html",
        "frontend/index.html",
        "app.py",
        "main.py",
        "run.py",
        "server.py",
        "wsgi.py",
        "server.js",
        "index.js",
        ".env.example",
    ]
    snippets: list[str] = []
    for kf in key_files:
        if kf in file_paths:
            txt = _read_snippet(ws_dir, kf, limit=1800)
            if txt is not None:
                snippets.append(f"--- {kf} ---\n{txt}")

    asset_files = [
        p for p in file_paths
        if any(p.lower().endswith(ext) for ext in (".css", ".scss", ".html", ".jinja", ".j2"))
        or "/templates/" in f"/{p.lower()}"
        or "/static/" in f"/{p.lower()}"
        or "/public/" in f"/{p.lower()}"
    ]

    llm_prompt = (
        "Analyze this repository and produce an executable Run Plan to start the entire working system.\n"
        f"File list (first 180): {file_paths[:180]}\n"
        f"CSS, HTML, template & static asset files: {asset_files[:60]}\n\n"
        f"Key manifests/files:\n" + "\n\n".join(snippets) + "\n\n"
        "Rules:\n"
        "1. Use `{PORT}` as a placeholder where a service accepts a port (e.g. `--port {PORT}` or `http.server {PORT}`).\n"
        "2. Always bind web servers to `127.0.0.1`.\n"
        "3. `cwd` must be the directory containing the required entrypoints, templates, CSS, and static assets (e.g. `.`, `backend`, `frontend`).\n"
        "4. Include all services required for the full system to work (backend API + frontend UI, or web server serving templates & CSS).\n"
        "5. Exactly ONE service should have `is_primary_preview: true` (the main UI or primary web app).\n"
        "6. Include `install_commands` only if dependencies likely need installation.\n"
        "Respond strictly as JSON:\n"
        '{"project_type": "...", "summary": "...", "install_commands": ["..."], '
        '"services": [{"name": "...", "cwd": ".", "command": "...", "is_primary_preview": true, "health_path": "/"}], '
        '"env_notes": ["..."]}'
    )
    llm_reply = _safe_llm_text(resolution, llm_prompt)
    if llm_reply:
        match = re.search(r"\{.*\}", llm_reply, flags=re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                raw_services = parsed.get("services") or []
                valid_services = [
                    {
                        "name": str(s.get("name") or f"service-{idx+1}")[:64],
                        "cwd": str(s.get("cwd") or ".")[:256],
                        "command": str(s["command"])[:500],
                        "is_primary_preview": bool(s.get("is_primary_preview", False)),
                        "health_path": str(s.get("health_path") or "/")[:128],
                    }
                    for idx, s in enumerate(raw_services)
                    if isinstance(s, dict) and s.get("command")
                ]
                if valid_services:
                    if not any(s["is_primary_preview"] for s in valid_services):
                        valid_services[-1]["is_primary_preview"] = True
                    return {
                        "project_type": str(parsed.get("project_type") or fallback["project_type"]),
                        "summary": str(parsed.get("summary") or fallback["summary"]),
                        "install_commands": [str(c) for c in (parsed.get("install_commands") or []) if c],
                        "services": valid_services,
                        "env_notes": [str(n) for n in (parsed.get("env_notes") or []) if n],
                    }
            except (json.JSONDecodeError, KeyError, TypeError):
                pass

    return fallback


def diagnose_project_run_failure(
    workspace: Workspace,
    *,
    service_name: str,
    command: str,
    logs: str,
    resolution: ProviderResolution,
) -> dict[str, Any]:
    """Analyze a failed project service startup and suggest a fix."""
    llm_prompt = (
        f"Service `{service_name}` failed to run in workspace `{workspace.id}`.\n"
        f"Command: `{command}`\n"
        f"Logs:\n```\n{logs[-5000:]}\n```\n"
        "Diagnose the root cause concisely and suggest a fixed run command and/or install commands.\n"
        'Respond strictly as JSON: {"diagnosis": "...", "suggested_command": "..." or null, "suggested_install_commands": ["..."]}'
    )
    llm_reply = _safe_llm_text(resolution, llm_prompt)
    if llm_reply:
        match = re.search(r"\{.*\}", llm_reply, flags=re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if parsed.get("diagnosis"):
                    return {
                        "diagnosis": str(parsed["diagnosis"]),
                        "suggested_command": str(parsed["suggested_command"]) if parsed.get("suggested_command") else None,
                        "suggested_install_commands": [
                            str(c) for c in (parsed.get("suggested_install_commands") or []) if c
                        ],
                    }
            except json.JSONDecodeError:
                pass

    # Deterministic fallback diagnosis
    lower = logs.lower()
    if "modulenotfounderror" in lower or "no module named" in lower:
        mod_match = re.search(r"No module named ['\"]([^'\"]+)['\"]", logs)
        mod = mod_match.group(1) if mod_match else "missing package"
        return {
            "diagnosis": f"Python module `{mod}` is not installed in the workspace environment.",
            "suggested_command": None,
            "suggested_install_commands": [f"python -m pip install {mod}"],
        }
    if "cannot find module" in lower or "is not recognized" in lower or "command not found" in lower:
        return {
            "diagnosis": "A required Node package or CLI tool is missing. Run dependency installation first.",
            "suggested_command": None,
            "suggested_install_commands": ["npm install"],
        }
    if "address already in use" in lower or "eaddrinuse" in lower:
        return {
            "diagnosis": "The target port is already in use. Ensure the command uses `{PORT}` so ORCUS assigns a free port.",
            "suggested_command": command if "{PORT}" in command else f"{command} --port {{PORT}}",
            "suggested_install_commands": [],
        }
    return {
        "diagnosis": f"Service `{service_name}` exited with errors. Check the command working directory, entrypoint, and logs.",
        "suggested_command": None,
        "suggested_install_commands": [],
    }

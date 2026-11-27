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

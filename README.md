# ATHEON

*Build beyond boundaries*

**ATHEON** is an AI-native cloud development and repository management platform combining Git-based repository hosting, browser-based cloud workspaces, a Monaco-powered Cloud IDE, AI-assisted engineering & project execution, and developer collaboration in one unified workspace.

---

## Key Features

### 1. Authentication, Profiles & Social Collaboration
- **Account Management:** Email/password registration, JWT authentication, and password reset flows (`/api/auth/*`).
- **Developer Profiles:** Customizable user profiles (`username`, `bio`, `location`, `website`, `avatar_color`), public repository showcase, and activity/contribution history (`ProfileView.tsx`).
- **Friends & Collaborators:** Search developers, follow/unfollow users, send/accept/reject friend requests, and manage repository collaborators (`FriendsView.tsx`, `/api/friends/*`, `/api/users/*`).

### 2. Git Repository Hosting & Browser
- **Repository Lifecycle:** Create repositories from templates (`python`, `node`, `static`, `blank`) or import external Git repositories with encrypted Personal Access Token (PAT) credentials (`/api/repos/*`).
- **Repository Browser:** Browse directory trees, view commit history, switch branches, inspect & merge Pull Requests, and preview rich files (`README.md`, Markdown, PDF, images, HTML, CSV) directly in `RepoBrowserView.tsx`.

### 3. Cloud IDE & Isolated Workspaces
- **One Workspace per Repository:** Isolated sandbox directories under `backend/data/workspaces/` with configurable CPU, memory, and storage limits plus automatic idle reaping (`workspace_service.py`).
- **Monaco Code Editor & Rich File Previews:** Syntax highlighting across 18+ languages, multi-tab editing, auto-save, global workspace search, and built-in rich preview mode for Markdown, PDF, images, HTML, and CSV (`CloudIdeView.tsx`).
- **Integrated Terminal & Multi-Language Runner:** Execute shell commands or run the active file (`Python`, `Node.js`, `TypeScript`, `Java`, `C`, `C++`, `Go`, `Rust`, `PHP`, `Ruby`, `Shell`, `PowerShell`) directly in `TerminalPanel.tsx`.
- **Full-Pane App Preview:** Launch applications on isolated local ports and view them in a dedicated **`App Preview`** editor tab (or open in a separate browser tab) with public/private preview visibility controls.
- **Visual Git & PR Workflow:** Stage/unstage files, view diffs, create/switch/merge branches, resolve merge conflicts, push/pull, and create/merge Pull Requests from the IDE sidebar.

### 4. AI-Native Engineering & Project Runner
- **Hybrid AI Gateway (Platform + BYOK):** Supports `groq`, `gemini`, `openai`, `openrouter`, `ollama`, and `mock` providers with encrypted BYOK credential storage (`ai_gateway.py`, `/api/ai/providers`).
- **Repository-Context Chat & Diff Proposals:** Ask questions with attached workspace files and review/approve/reject structured diff proposals (`AIDiffProposal`) before writing changes to disk.
- **Run Project (AI):** Automatically inspects repository manifests (`package.json`, `requirements.txt`, `pyproject.toml`, `vite.config.*`, `index.html`, `README.md`, CSS/template/static folders), generates an editable multi-service execution plan, installs dependencies, launches all services on isolated ports, streams live per-service logs, and provides **AI Diagnose & Fix** when a service fails (`ai_intel.py`, `CloudIdeView.tsx`).
- **AI Git & Onboarding Intelligence:** Auto-generate Conventional Commit messages, explain and suggest merge conflict resolutions, summarize commits, draft PR descriptions, and generate project onboarding architecture diagrams.

---

## Tech Stack

- **Backend:** Python 3.13, FastAPI, SQLAlchemy, SQLite (`backend/data/atheon.db`), Pydantic v2, HTTPX, Passlib/JWT, Cryptography (Fernet).
- **Frontend:** React, TypeScript, Vite, Monaco Editor (`@monaco-editor/react`), Lucide Icons.

---

## Project Structure

```text
d:\Atheon\
├── backend/
│   ├── app/
│   │   ├── api/routes/      # auth, repos, workspaces, ai, social, usage
│   │   ├── core/            # config, security, audit
│   │   ├── db/              # SQLAlchemy base & models
│   │   ├── schemas/         # Pydantic request/response schemas
│   │   ├── services/        # ai_gateway, ai_intel, git_service, workspace_service, email_service
│   │   └── main.py          # FastAPI entrypoint & idle reaper
│   ├── data/                # SQLite DB (atheon.db), bare repos (repos/), workspaces (workspaces/)
│   ├── tests/               # Pytest suite
│   ├── .env                 # Environment configuration (ATHEON_*)
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/client.ts    # Typed API client
│   │   ├── components/      # LandingView, AuthView, DashboardView, RepoBrowserView,
│   │   │                    # CloudIdeView, TerminalPanel, ProfileView, FriendsView, etc.
│   │   ├── App.tsx
│   │   └── types.ts
│   ├── package.json
│   └── vite.config.ts       # Proxies /api and /health to 127.0.0.1:8000
├── PRD.md
└── README.md
```

---

## Getting Started

### Prerequisites
- Python 3.11+ (with virtual environment at `backend/.venv`)
- Node.js 18+ & `npm`
- Git CLI installed on `PATH`

### 1. Backend Setup & Run
```powershell
cd d:\Atheon\backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```
- API Docs (Swagger): `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/health`

### 2. Frontend Setup & Run
```powershell
cd d:\Atheon\frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```
- Web App: `http://127.0.0.1:5173/`

### 3. Environment Variables (`backend/.env`)
Configure platform AI defaults or security secrets using `ATHEON_*` variables in `backend/.env` (see `backend/app/core/config.py`):
- `ATHEON_PLATFORM_AI_PROVIDER`: `mock` | `groq` | `gemini` | `openai` | `openrouter` | `ollama`
- `ATHEON_PLATFORM_AI_MODEL`: Model identifier for the selected provider
- `ATHEON_PLATFORM_AI_API_KEY`: API key for the platform default provider

---

## Verification & Testing

### Backend Tests
```powershell
cd d:\Atheon\backend
.\.venv\Scripts\pytest.exe -q
```

### Frontend Production Build
```powershell
cd d:\Atheon\frontend
npm run build
```

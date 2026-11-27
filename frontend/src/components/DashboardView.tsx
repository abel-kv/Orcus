import React, { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  FolderGit2,
  KeyRound,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Square,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { api } from "../api/client";
import type {
  AIProviderConfig,
  AuditEvent,
  GitCredential,
  Repository,
  UsageSummary,
  User,
  Workspace,
} from "../types";

interface DashboardViewProps {
  user: User;
  onLogout: () => void;
  onOpenRepo: (repo: Repository) => void;
  onOpenWorkspace: (workspace: Workspace, repo: Repository | undefined) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  onLogout,
  onOpenRepo,
  onOpenWorkspace,
}) => {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [aiConfigs, setAiConfigs] = useState<AIProviderConfig[]>([]);
  const [gitCreds, setGitCreds] = useState<GitCredential[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [tab, setTab] = useState<"repos" | "ai" | "usage">("repos");
  const [error, setError] = useState<string | null>(null);

  // Create Repo Form
  const [repoName, setRepoName] = useState("");
  const [repoDesc, setRepoDesc] = useState("");
  const [repoVis, setRepoVis] = useState<"public" | "private">("private");
  const [repoTemplate, setRepoTemplate] = useState<"python" | "node" | "static" | "blank">("python");

  // Import Repo Form
  const [importName, setImportName] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [importVis, setImportVis] = useState<"public" | "private">("private");
  const [importCredId, setImportCredId] = useState("");

  // BYOK Form
  const [aiProvider, setAiProvider] = useState<"gemini" | "openai" | "groq" | "openrouter" | "ollama" | "mock">("gemini");
  const [aiModel, setAiModel] = useState("gemini-2.5-flash");
  const [aiKey, setAiKey] = useState("");

  // Git PAT Form
  const [patLabel, setPatLabel] = useState("GitHub PAT");
  const [patToken, setPatToken] = useState("");

  async function refreshAll() {
    setError(null);
    try {
      const [r, w, p, c, u, a] = await Promise.all([
        api.listRepos(),
        api.listWorkspaces(),
        api.listAIProviders(),
        api.listGitCredentials(),
        api.usageSummary(),
        api.auditEvents(),
      ]);
      setRepos(r);
      setWorkspaces(w);
      setAiConfigs(p);
      setGitCreds(c);
      setUsage(u);
      setAudit(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    }
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  async function handleCreateRepo(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createRepo({
        name: repoName.trim(),
        description: repoDesc.trim(),
        visibility: repoVis,
        template: repoTemplate,
      });
      setRepoName("");
      setRepoDesc("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create repository");
    }
  }

  async function handleImportRepo(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.importRepo({
        name: importName.trim(),
        description: "Imported Git repository",
        visibility: importVis,
        remote_url: importUrl.trim(),
        credential_id: importCredId || null,
      });
      setImportName("");
      setImportUrl("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import repository");
    }
  }

  async function handleLaunchWorkspace(repo: Repository) {
    setError(null);
    try {
      const ws = await api.launchWorkspace({ repository_id: repo.id, runtime: "python" });
      onOpenWorkspace(ws, repo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to launch workspace");
    }
  }

  async function handleSaveAI(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.saveAIProvider({
        provider: aiProvider,
        model: aiModel.trim(),
        api_key: aiKey.trim() || undefined,
        is_default: true,
      });
      setAiKey("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save AI provider");
    }
  }

  async function handleSavePAT(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createGitCredential({ provider: "github", label: patLabel, token: patToken });
      setPatToken("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save Git credential");
    }
  }

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: 24 }}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: 18,
          marginBottom: 20,
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>ATHEON Workspace Dashboard</h1>
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Signed in as <strong>{user.name}</strong> ({user.email})
          </div>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button className={`btn ${tab === "repos" ? "btn-primary" : ""}`} onClick={() => setTab("repos")}>
            <FolderGit2 size={15} /> Repositories &amp; Workspaces
          </button>
          <button className={`btn ${tab === "ai" ? "btn-primary" : ""}`} onClick={() => setTab("ai")}>
            <Bot size={15} /> AI Providers (BYOK) &amp; Git PATs
          </button>
          <button className={`btn ${tab === "usage" ? "btn-primary" : ""}`} onClick={() => setTab("usage")}>
            <Activity size={15} /> Usage &amp; Audit
          </button>
          <button className="btn" onClick={() => void refreshAll()} title="Refresh">
            <RefreshCw size={15} />
          </button>
          <button className="btn" onClick={onLogout}>
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </header>

      {error && (
        <div className="card" style={{ borderColor: "var(--danger)", color: "#fecaca", marginBottom: 16 }}>
          {error}
        </div>
      )}

      {usage && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div className="card">
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Workspaces</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
              {usage.workspace_count} / {usage.max_workspaces_per_user}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Platform AI Tokens Today</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
              {usage.platform_tokens_used_today.toLocaleString()} /{" "}
              {usage.platform_daily_token_quota.toLocaleString()}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Platform AI Requests Today</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
              {usage.platform_requests_used_today} / {usage.platform_daily_request_quota}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Total Compute Seconds</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
              {usage.total_compute_seconds.toFixed(1)}s
            </div>
          </div>
        </div>
      )}

      {tab === "repos" && (
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 20 }}>
          <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <div className="card">
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Repositories ({repos.length})</h3>
              {repos.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  No repositories yet. Create one from a template or import from GitHub/GitLab.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {repos.map((repo) => (
                    <div
                      key={repo.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: 12,
                        borderRadius: 8,
                        background: "#0f1522",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <strong style={{ fontSize: 14 }}>{repo.name}</strong>
                          <span className={`badge badge-${repo.visibility}`}>{repo.visibility}</span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                          {repo.description || "Standard Git repository"}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="btn" onClick={() => onOpenRepo(repo)}>
                          Browse
                        </button>
                        <button className="btn btn-primary" onClick={() => void handleLaunchWorkspace(repo)}>
                          <Play size={13} /> Open IDE
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
                Recent Workspaces ({workspaces.length})
              </h3>
              {workspaces.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Launch a workspace from any repository to start coding in Monaco + xterm.js.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {workspaces.map((ws) => {
                    const repo = repos.find((r) => r.id === ws.repository_id);
                    return (
                      <div
                        key={ws.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: 12,
                          borderRadius: 8,
                          background: "#0f1522",
                          border: "1px solid var(--border)",
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <strong>{repo?.name ?? ws.repository_id.slice(0, 8)}</strong>
                            <span className={`badge badge-${ws.status === "running" ? "running" : "stopped"}`}>
                              {ws.status}
                            </span>
                            <span className="badge">{ws.runtime}</span>
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                            Idle auto-stop: {Math.round(ws.idle_timeout_seconds / 60)}m • Sandbox:{" "}
                            <code>{ws.sandbox_id ?? "stopped"}</code>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          {ws.status === "running" ? (
                            <button
                              className="btn"
                              onClick={() => void api.stopWorkspace(ws.id).then(refreshAll)}
                            >
                              <Square size={13} /> Stop
                            </button>
                          ) : (
                            <button
                              className="btn"
                              onClick={() => void api.restartWorkspace(ws.id).then(refreshAll)}
                            >
                              <Play size={13} /> Start
                            </button>
                          )}
                          <button
                            className="btn btn-primary"
                            onClick={() => onOpenWorkspace(ws, repo)}
                          >
                            Enter IDE
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <form className="card" onSubmit={handleCreateRepo} style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Plus size={16} color="#60a5fa" />
                <h3 style={{ margin: 0, fontSize: 16 }}>Create New Repository</h3>
              </div>
              <input
                className="input"
                placeholder="Repository name (e.g. my-api)"
                value={repoName}
                onChange={(e) => setRepoName(e.target.value)}
                required
              />
              <input
                className="input"
                placeholder="Description"
                value={repoDesc}
                onChange={(e) => setRepoDesc(e.target.value)}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <select
                  className="select"
                  value={repoTemplate}
                  onChange={(e) => setRepoTemplate(e.target.value as typeof repoTemplate)}
                >
                  <option value="python">Python Starter</option>
                  <option value="node">Node.js Starter</option>
                  <option value="static">Static Web Starter</option>
                  <option value="blank">Blank Repo</option>
                </select>
                <select
                  className="select"
                  value={repoVis}
                  onChange={(e) => setRepoVis(e.target.value as "public" | "private")}
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                </select>
              </div>
              <button className="btn btn-primary" type="submit" style={{ justifyContent: "center" }}>
                Create Repository
              </button>
            </form>

            <form className="card" onSubmit={handleImportRepo} style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <UploadCloud size={16} color="#60a5fa" />
                <h3 style={{ margin: 0, fontSize: 16 }}>Import Existing Git Repository</h3>
              </div>
              <input
                className="input"
                placeholder="Local repository name"
                value={importName}
                onChange={(e) => setImportName(e.target.value)}
                required
              />
              <input
                className="input"
                placeholder="https://github.com/org/repo.git"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                required
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <select
                  className="select"
                  value={importVis}
                  onChange={(e) => setImportVis(e.target.value as "public" | "private")}
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                </select>
                <select
                  className="select"
                  value={importCredId}
                  onChange={(e) => setImportCredId(e.target.value)}
                >
                  <option value="">No PAT (Public repo)</option>
                  {gitCreds.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({c.masked_token})
                    </option>
                  ))}
                </select>
              </div>
              <button className="btn" type="submit" style={{ justifyContent: "center" }}>
                Clone &amp; Import
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === "ai" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>BYOK AI Provider Keys (P0)</h3>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 0 }}>
              Keys are encrypted at rest and never returned to the browser after saving. Leave blank
              to use the quota-limited ATHEON platform default tier.
            </p>
            <form onSubmit={handleSaveAI} style={{ display: "grid", gap: 10, marginBottom: 16 }}>
              <select
                className="select"
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as typeof aiProvider)}
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="groq">Groq</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Ollama (Local)</option>
                <option value="mock">ATHEON Offline Assistant</option>
              </select>
              <input
                className="input"
                placeholder="Model name (e.g. gemini-2.5-flash, gpt-4o-mini)"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                required
              />
              {aiProvider !== "ollama" && aiProvider !== "mock" && (
                <input
                  className="input"
                  type="password"
                  placeholder="API Key (stored encrypted)"
                  value={aiKey}
                  onChange={(e) => setAiKey(e.target.value)}
                  required
                />
              )}
              <button className="btn btn-primary" type="submit" style={{ justifyContent: "center" }}>
                Save Default Provider
              </button>
            </form>

            <div style={{ display: "grid", gap: 8 }}>
              {aiConfigs.map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: 10,
                    borderRadius: 6,
                    background: "#0f1522",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div>
                    <strong>{c.provider}</strong> • <code>{c.model}</code>{" "}
                    {c.is_default && <span className="badge badge-running">default</span>}
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      Credential: {c.masked_credential ?? "none"}
                    </div>
                  </div>
                  <button
                    className="btn"
                    onClick={() => void api.deleteAIProvider(c.id).then(refreshAll)}
                    title="Revoke key"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>External Git Credentials (PATs)</h3>
            <form onSubmit={handleSavePAT} style={{ display: "grid", gap: 10, marginBottom: 16 }}>
              <input
                className="input"
                placeholder="Label"
                value={patLabel}
                onChange={(e) => setPatLabel(e.target.value)}
                required
              />
              <input
                className="input"
                type="password"
                placeholder="Personal Access Token"
                value={patToken}
                onChange={(e) => setPatToken(e.target.value)}
                required
              />
              <button className="btn btn-primary" type="submit" style={{ justifyContent: "center" }}>
                <KeyRound size={14} /> Save Encrypted PAT
              </button>
            </form>

            <div style={{ display: "grid", gap: 8 }}>
              {gitCreds.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    background: "#0f1522",
                    border: "1px solid var(--border)",
                    fontSize: 13,
                  }}
                >
                  <strong>{c.label}</strong> ({c.provider}) — <code>{c.masked_token}</code>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "usage" && (
        <div className="card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <Shield size={16} color="#34d399" />
            <h3 style={{ margin: 0 }}>Security &amp; Activity Audit Log</h3>
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {audit.map((ev) => (
              <div
                key={ev.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#0f1522",
                  border: "1px solid var(--border)",
                  fontSize: 12,
                }}
              >
                <div>
                  <strong>{ev.action}</strong> • {ev.resource_type}:{" "}
                  <code>{ev.resource_id}</code>
                </div>
                <div style={{ color: "var(--text-muted)" }}>
                  {new Date(ev.timestamp).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

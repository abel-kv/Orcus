import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Code2,
  Cpu,
  FolderGit2,
  GitBranch,
  KeyRound,
  LogOut,
  Menu,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Square,
  Trash2,
  UploadCloud,
  User as UserIcon,
  Users,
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
import { NavigationDrawer } from "./NavigationDrawer";
import { AtheonLogo } from "./AtheonLogo";

interface DashboardViewProps {
  user: User;
  onLogout: () => void;
  onOpenRepo: (repo: Repository) => void;
  onOpenWorkspace: (workspace: Workspace, repo: Repository | undefined) => void;
  onOpenProfile: () => void;
  onOpenFriends: () => void;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ${Math.round(seconds % 60)}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  onLogout,
  onOpenRepo,
  onOpenWorkspace,
  onOpenProfile,
  onOpenFriends,
}) => {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [aiConfigs, setAiConfigs] = useState<AIProviderConfig[]>([]);
  const [gitCreds, setGitCreds] = useState<GitCredential[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [tab, setTab] = useState<"repos" | "ai" | "usage">("repos");
  const [repoSearch, setRepoSearch] = useState("");
  const [createMode, setCreateMode] = useState<"create" | "import">("create");
  const [drawerOpen, setDrawerOpen] = useState(false);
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
  const [aiProvider, setAiProvider] = useState<
    "gemini" | "openai" | "groq" | "openrouter" | "ollama" | "mock"
  >("gemini");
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
      setError(err instanceof Error ? err.message : "Failed to load dashboard data");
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
      await api.createGitCredential({
        provider: "github",
        label: patLabel.trim(),
        token: patToken.trim(),
      });
      setPatToken("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save PAT");
    }
  }

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.visibility.toLowerCase().includes(q)
    );
  }, [repos, repoSearch]);

  const wsPct = usage ? Math.min(100, (usage.workspace_count / Math.max(1, usage.max_workspaces_per_user)) * 100) : 0;
  const tokPct = usage ? Math.min(100, (usage.platform_tokens_used_today / Math.max(1, usage.platform_daily_token_quota)) * 100) : 0;
  const reqPct = usage ? Math.min(100, (usage.platform_requests_used_today / Math.max(1, usage.platform_daily_request_quota)) * 100) : 0;

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "250px 1fr",
        background: "radial-gradient(ellipse at top right, rgba(37, 99, 235, 0.12), transparent 50%), #070b14",
      }}
    >
      {/* Left Studio Navigation Rail */}
      <aside
        style={{
          background: "#0b101b",
          borderRight: "1px solid #1e293b",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "20px 14px",
        }}
      >
        <div style={{ display: "grid", gap: 24 }}>
          {/* Brand Logo */}
          <div style={{ padding: "0 6px" }}>
            <AtheonLogo size={36} showWordmark subtitle="Cloud IDE Studio" />
          </div>

          {/* Primary Nav */}
          <nav style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b", letterSpacing: 1, padding: "0 10px" }}>
              WORKSPACE
            </div>
            <button
              type="button"
              onClick={() => setTab("repos")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 12px",
                borderRadius: 8,
                border: "none",
                background: tab === "repos" ? "rgba(59,130,246,0.16)" : "transparent",
                color: tab === "repos" ? "#60a5fa" : "#cbd5e1",
                fontWeight: tab === "repos" ? 600 : 500,
                fontSize: 13,
                textAlign: "left",
              }}
            >
              <FolderGit2 size={16} /> Repositories &amp; IDEs
            </button>
            <button
              type="button"
              onClick={() => setTab("ai")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 12px",
                borderRadius: 8,
                border: "none",
                background: tab === "ai" ? "rgba(59,130,246,0.16)" : "transparent",
                color: tab === "ai" ? "#60a5fa" : "#cbd5e1",
                fontWeight: tab === "ai" ? 600 : 500,
                fontSize: 13,
                textAlign: "left",
              }}
            >
              <Bot size={16} /> AI Keys &amp; Git PATs
            </button>
            <button
              type="button"
              onClick={() => setTab("usage")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 12px",
                borderRadius: 8,
                border: "none",
                background: tab === "usage" ? "rgba(59,130,246,0.16)" : "transparent",
                color: tab === "usage" ? "#60a5fa" : "#cbd5e1",
                fontWeight: tab === "usage" ? 600 : 500,
                fontSize: 13,
                textAlign: "left",
              }}
            >
              <Activity size={16} /> Telemetry &amp; Audit
            </button>

            <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b", letterSpacing: 1, padding: "12px 10px 0" }}>
              COMMUNITY
            </div>
            <button
              type="button"
              onClick={onOpenProfile}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 12px",
                borderRadius: 8,
                border: "none",
                background: "transparent",
                color: "#cbd5e1",
                fontWeight: 500,
                fontSize: 13,
                textAlign: "left",
              }}
            >
              <UserIcon size={16} /> Developer Profile
            </button>
            <button
              type="button"
              onClick={onOpenFriends}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 12px",
                borderRadius: 8,
                border: "none",
                background: "transparent",
                color: "#cbd5e1",
                fontWeight: 500,
                fontSize: 13,
                textAlign: "left",
              }}
            >
              <Users size={16} /> Friends &amp; Access
            </button>
          </nav>
        </div>

        {/* Bottom User Card */}
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            background: "#111827",
            border: "1px solid #1e293b",
            display: "grid",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: "50%",
                background: user.avatar_color || "#3b82f6",
                display: "grid",
                placeItems: "center",
                fontWeight: 700,
                fontSize: 13,
                color: "#ffffff",
                flexShrink: 0,
              }}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
                {user.name}
              </div>
              <div style={{ fontSize: 11, color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis" }}>
                {user.email}
              </div>
            </div>
          </div>
          <button
            className="btn"
            style={{ justifyContent: "center", background: "#0b101b", fontSize: 12 }}
            onClick={onLogout}
          >
            <LogOut size={13} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <main style={{ padding: "24px 32px", overflowY: "auto", maxWidth: 1320, width: "100%", margin: "0 auto" }}>
        <NavigationDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          user={user}
          onNavigateDashboard={() => setTab("repos")}
          onNavigateProfile={onOpenProfile}
          onNavigateFriends={onOpenFriends}
          onSelectRepo={onOpenRepo}
        />

        {/* Top Command Header */}
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 22,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              className="btn"
              onClick={() => setDrawerOpen(true)}
              title="Open navigation menu"
              style={{ padding: "7px 9px", background: "#0b101b", borderColor: "#1e293b" }}
            >
              <Menu size={16} />
            </button>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
                {tab === "repos"
                  ? "Workspaces & Repositories"
                  : tab === "ai"
                    ? "AI Gateway & Git Credentials"
                    : "Usage Telemetry & Audit Trail"}
              </h1>
              <div style={{ fontSize: 13, color: "#94a3b8", marginTop: 3 }}>
                Welcome back, <strong>{user.name}</strong> — isolated cloud development environments ready.
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {tab === "repos" && (
              <div style={{ position: "relative", width: 240 }}>
                <Search
                  size={14}
                  color="#64748b"
                  style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 32, background: "#0b101b", borderColor: "#1e293b" }}
                  placeholder="Filter repositories..."
                  value={repoSearch}
                  onChange={(e) => setRepoSearch(e.target.value)}
                />
              </div>
            )}
            <button className="btn" onClick={() => void refreshAll()} title="Refresh">
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </header>

        {error && (
          <div className="card" style={{ borderColor: "var(--danger)", color: "#fecaca", marginBottom: 16 }}>
            {error}
          </div>
        )}

        {/* Telemetry KPI Strip */}
        {usage && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: 14,
              marginBottom: 24,
            }}
          >
            <div className="card" style={{ background: "#0b101b", borderTop: "2px solid #3b82f6" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#94a3b8" }}>
                <span>Active Workspaces</span>
                <Cpu size={14} color="#60a5fa" />
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {usage.workspace_count} <span style={{ fontSize: 13, color: "#64748b" }}>/ {usage.max_workspaces_per_user}</span>
              </div>
              <div style={{ height: 4, borderRadius: 4, background: "#1e293b", marginTop: 10, overflow: "hidden" }}>
                <div style={{ width: `${wsPct}%`, height: "100%", background: "#3b82f6" }} />
              </div>
            </div>

            <div className="card" style={{ background: "#0b101b", borderTop: "2px solid #8b5cf6" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#94a3b8" }}>
                <span>AI Tokens Today</span>
                <Sparkles size={14} color="#a78bfa" />
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {usage.platform_tokens_used_today.toLocaleString()}{" "}
                <span style={{ fontSize: 13, color: "#64748b" }}>/ {usage.platform_daily_token_quota.toLocaleString()}</span>
              </div>
              <div style={{ height: 4, borderRadius: 4, background: "#1e293b", marginTop: 10, overflow: "hidden" }}>
                <div style={{ width: `${tokPct}%`, height: "100%", background: "#8b5cf6" }} />
              </div>
            </div>

            <div className="card" style={{ background: "#0b101b", borderTop: "2px solid #10b981" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#94a3b8" }}>
                <span>AI Requests Today</span>
                <Bot size={14} color="#34d399" />
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {usage.platform_requests_used_today}{" "}
                <span style={{ fontSize: 13, color: "#64748b" }}>/ {usage.platform_daily_request_quota}</span>
              </div>
              <div style={{ height: 4, borderRadius: 4, background: "#1e293b", marginTop: 10, overflow: "hidden" }}>
                <div style={{ width: `${reqPct}%`, height: "100%", background: "#10b981" }} />
              </div>
            </div>

            <div className="card" style={{ background: "#0b101b", borderTop: "2px solid #f59e0b" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#94a3b8" }}>
                <span>Total Compute Time</span>
                <Activity size={14} color="#fbbf24" />
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {formatDuration(usage.total_compute_seconds)}
              </div>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 10 }}>
                {usage.total_compute_seconds.toFixed(1)}s cumulative runtime
              </div>
            </div>
          </div>
        )}

        {tab === "repos" && (
          <div style={{ display: "grid", gridTemplateColumns: "1.45fr 380px", gap: 20, alignItems: "start" }}>
            {/* Repositories & Single-Codespace Cards */}
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>Your Repositories ({filteredRepos.length})</h2>
                <span style={{ fontSize: 12, color: "#64748b" }}>1 isolated Codespace per repository</span>
              </div>

              {filteredRepos.length === 0 ? (
                <div className="card" style={{ background: "#0b101b", color: "#94a3b8", fontSize: 13 }}>
                  No repositories match your filter. Create a new repository or import one on the right.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  {filteredRepos.map((repo) => {
                    const repoWs = workspaces.find((w) => w.repository_id === repo.id);
                    const isRunning = repoWs?.status === "running";
                    return (
                      <div
                        key={repo.id}
                        className="card"
                        style={{
                          background: "#0b101b",
                          borderColor: isRunning ? "#1e3a8a" : "#1e293b",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: 14,
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                              <FolderGit2 size={17} color="#60a5fa" style={{ flexShrink: 0 }} />
                              <strong style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis" }}>
                                {repo.name}
                              </strong>
                            </div>
                            <span className={`badge badge-${repo.visibility}`}>{repo.visibility}</span>
                          </div>

                          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 8, minHeight: 32 }}>
                            {repo.description || "Git repository hosted on ATHEON"}
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                            <span className="badge" style={{ fontSize: 10 }}>
                              <GitBranch size={10} /> {repo.default_branch}
                            </span>
                            {repo.owner_id !== user.id && (
                              <span className="badge badge-running" style={{ fontSize: 10 }}>
                                shared contributor
                              </span>
                            )}
                            {repoWs && (
                              <span className={`badge badge-${isRunning ? "running" : "stopped"}`} style={{ fontSize: 10 }}>
                                {isRunning ? "● running" : "○ stopped"}
                              </span>
                            )}
                          </div>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            borderTop: "1px solid #1e293b",
                            paddingTop: 10,
                            gap: 6,
                          }}
                        >
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="btn" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => onOpenRepo(repo)}>
                              Browse
                            </button>
                            {isRunning && repoWs && (
                              <button
                                className="btn"
                                style={{ padding: "5px 8px", fontSize: 12 }}
                                onClick={() => void api.stopWorkspace(repoWs.id).then(refreshAll)}
                                title="Stop Codespace"
                              >
                                <Square size={12} /> Stop
                              </button>
                            )}
                            {repoWs && (
                              <button
                                className="btn"
                                style={{ padding: "5px 8px", fontSize: 12 }}
                                onClick={() => void api.deleteWorkspace(repoWs.id).then(refreshAll)}
                                title="Reset Codespace"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                          <button
                            className="btn btn-primary"
                            style={{
                              padding: "5px 12px",
                              fontSize: 12,
                              background: "linear-gradient(135deg, #2563eb, #4f46e5)",
                              borderColor: "transparent",
                            }}
                            onClick={() => void handleLaunchWorkspace(repo)}
                          >
                            <Play size={12} /> Open IDE
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Segmented Create / Import Card */}
            <div className="card" style={{ background: "#0b101b", display: "grid", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, background: "#070b14", padding: 4, borderRadius: 8 }}>
                <button
                  type="button"
                  className={`btn ${createMode === "create" ? "btn-primary" : ""}`}
                  style={{ justifyContent: "center", border: "none", fontSize: 12 }}
                  onClick={() => setCreateMode("create")}
                >
                  <Plus size={14} /> New Repo
                </button>
                <button
                  type="button"
                  className={`btn ${createMode === "import" ? "btn-primary" : ""}`}
                  style={{ justifyContent: "center", border: "none", fontSize: 12 }}
                  onClick={() => setCreateMode("import")}
                >
                  <UploadCloud size={14} /> Import Git
                </button>
              </div>

              {createMode === "create" ? (
                <form onSubmit={handleCreateRepo} style={{ display: "grid", gap: 10 }}>
                  <input
                    className="input"
                    placeholder="Repository name (e.g. my-api)"
                    value={repoName}
                    onChange={(e) => setRepoName(e.target.value)}
                    required
                  />
                  <input
                    className="input"
                    placeholder="Short description"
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
                      <option value="static">Static Web</option>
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
              ) : (
                <form onSubmit={handleImportRepo} style={{ display: "grid", gap: 10 }}>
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
                      <option value="">No PAT (Public)</option>
                      {gitCreds.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label} ({c.masked_token})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn btn-primary" type="submit" style={{ justifyContent: "center" }}>
                    Clone &amp; Import
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {tab === "ai" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            <div className="card" style={{ background: "#0b101b" }}>
              <h3 style={{ margin: "0 0 12px" }}>BYOK AI Provider Keys</h3>
              <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 0 }}>
                Keys are encrypted at rest and never returned to the browser after saving.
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
                  placeholder="Model name (e.g. gemini-2.5-flash, llama-3.3-70b-versatile)"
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
                      borderRadius: 8,
                      background: "#070b14",
                      border: "1px solid #1e293b",
                    }}
                  >
                    <div>
                      <strong>{c.provider}</strong> • <code>{c.model}</code>{" "}
                      {c.is_default && <span className="badge badge-running">default</span>}
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>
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

            <div className="card" style={{ background: "#0b101b" }}>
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
                {gitCreds.map((cred) => (
                  <div
                    key={cred.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: 10,
                      borderRadius: 8,
                      background: "#070b14",
                      border: "1px solid #1e293b",
                      fontSize: 13,
                    }}
                  >
                    <span>
                      <strong>{cred.label}</strong> ({cred.provider})
                    </span>
                    <code>{cred.masked_token}</code>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "usage" && (
          <div className="card" style={{ background: "#0b101b" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Shield size={16} color="#60a5fa" />
              <h3 style={{ margin: 0 }}>Security &amp; Action Audit Trail</h3>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {audit.map((ev) => (
                <div
                  key={ev.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    padding: "8px 12px",
                    borderRadius: 6,
                    background: "#070b14",
                    border: "1px solid #1e293b",
                    fontSize: 12,
                  }}
                >
                  <span>
                    <code>{ev.action}</code> • {ev.resource_type} ({ev.resource_id.slice(0, 8)})
                  </span>
                  <span style={{ color: "#94a3b8" }}>
                    {new Date(ev.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

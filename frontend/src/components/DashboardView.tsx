import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Code2,
  FolderGit2,
  GitBranch,
  KeyRound,
  LayoutGrid,
  List,
  LogOut,
  Menu,
  Play,
  Plus,
  RefreshCw,
  Search,
  Square,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { ThemeToggleButton, useTheme } from "../lib/theme";
import type {
  AIProviderConfig,
  AuditEvent,
  GitCredential,
  Repository,
  UsageSummary,
  User,
  Workspace,
} from "../types";
import { CreateRepoDrawer } from "./CreateRepoDrawer";
import { OrcusMark } from "./OrcusMark";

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
  const { theme } = useTheme();
  const [repos, setRepos] = useState<Repository[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [aiConfigs, setAiConfigs] = useState<AIProviderConfig[]>([]);
  const [gitCreds, setGitCreds] = useState<GitCredential[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [audit, setAudit] = useState<AuditEvent[]>([]);

  const [section, setSection] = useState<"repos" | "ai" | "usage">("repos");
  const [query, setQuery] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "public" | "private">("all");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Repository | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // BYOK Form
  const [aiProvider, setAiProvider] = useState<
    "gemini" | "openai" | "groq" | "openrouter" | "ollama" | "mock"
  >("gemini");
  const [aiModel, setAiModel] = useState("gemini-2.5-flash");
  const [aiKey, setAiKey] = useState("");

  // Git PAT Form
  const [patLabel, setPatLabel] = useState("GitHub PAT");
  const [patToken, setPatToken] = useState("");

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }

  async function refreshAll(withIndicator = false) {
    if (withIndicator) setRefreshing(true);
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
    } finally {
      if (withIndicator) setRefreshing(false);
    }
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  const workspaceByRepo = useMemo(() => {
    const map = new Map<string, Workspace>();
    for (const ws of workspaces) {
      map.set(ws.repository_id, ws);
    }
    return map;
  }, [workspaces]);

  const filteredRepos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return repos.filter((r) => {
      const matchesVis = visibilityFilter === "all" || r.visibility === visibilityFilter;
      const matchesQuery =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.default_branch.toLowerCase().includes(q);
      return matchesVis && matchesQuery;
    });
  }, [repos, query, visibilityFilter]);

  const runningCount = workspaces.filter((w) => w.status === "running").length;

  async function handleLaunchWorkspace(repo: Repository) {
    setError(null);
    try {
      const ws = await api.launchWorkspace({ repository_id: repo.id, runtime: "python" });
      onOpenWorkspace(ws, repo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to launch workspace");
    }
  }

  async function handleToggleSandbox(repo: Repository) {
    setError(null);
    const existing = workspaceByRepo.get(repo.id);
    try {
      if (existing && existing.status === "running") {
        await api.stopWorkspace(existing.id);
        showToast(`Stopped sandbox for ${repo.name}.`);
      } else if (existing) {
        await api.restartWorkspace(existing.id);
        showToast(`Started sandbox for ${repo.name}.`);
      } else {
        await api.launchWorkspace({ repository_id: repo.id, runtime: "python" });
        showToast(`Provisioned sandbox for ${repo.name}.`);
      }
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update sandbox state");
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setError(null);
    try {
      await api.deleteRepo(pendingDelete.id);
      showToast(`Deleted repository ${pendingDelete.name}.`);
      setPendingDelete(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete repository");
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
      showToast(`Saved ${aiProvider} configuration.`);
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
      showToast("Saved encrypted Git PAT.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save PAT");
    }
  }

  const wsPct = usage
    ? Math.min(100, (usage.workspace_count / Math.max(1, usage.max_workspaces_per_user)) * 100)
    : 0;
  const tokPct = usage
    ? Math.min(100, (usage.platform_tokens_used_today / Math.max(1, usage.platform_daily_token_quota)) * 100)
    : 0;
  const reqPct = usage
    ? Math.min(100, (usage.platform_requests_used_today / Math.max(1, usage.platform_daily_request_quota)) * 100)
    : 0;

  const sidebarContent = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--bg-elevated)", color: "var(--text)" }}>
      <div
        style={{
          height: 64,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 20px",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <OrcusMark size={24} tone={theme} />
          <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.02em", color: "var(--text)" }}>
            ORCUS
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="console-mobile-btn"
          style={{
            background: "none",
            border: "none",
            color: "var(--text-muted)",
            padding: 4,
          }}
        >
          <X size={16} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "20px 12px", display: "grid", gap: 24, alignContent: "start" }}>
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ padding: "0 12px 6px", fontSize: 11, fontWeight: 500, color: "var(--dim)" }}>
            Workspace
          </div>
          {(
            [
              { id: "repos", label: "Repositories & IDEs", icon: <FolderGit2 size={16} /> },
              { id: "ai", label: "AI Keys & Git PATs", icon: <KeyRound size={16} /> },
              { id: "usage", label: "Usage & Audit", icon: <Activity size={16} /> },
            ] as const
          ).map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: "none",
                  background: active ? "var(--border)" : "transparent",
                  color: active ? "var(--text)" : "var(--text-muted)",
                  fontWeight: active ? 600 : 500,
                  fontSize: 13,
                  textAlign: "left",
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ padding: "0 12px 6px", fontSize: 11, fontWeight: 500, color: "var(--dim)" }}>
            Community
          </div>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenProfile();
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 12px",
              borderRadius: 8,
              border: "none",
              background: "transparent",
              color: "var(--text-muted)",
              fontSize: 13,
              fontWeight: 500,
              textAlign: "left",
            }}
          >
            <UserIcon size={16} />
            <span>Developer Profile</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenFriends();
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 12px",
              borderRadius: 8,
              border: "none",
              background: "transparent",
              color: "var(--text-muted)",
              fontSize: 13,
              fontWeight: 500,
              textAlign: "left",
            }}
          >
            <Users size={16} />
            <span>Friends &amp; Access</span>
          </button>
        </div>
      </div>

      {/* User Footer */}
      <div
        style={{
          padding: 14,
          borderTop: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              background: user.avatar_color || "var(--border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 13,
              fontWeight: 700,
              color: "var(--text)",
              flexShrink: 0,
            }}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "var(--text)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user.name}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "var(--dim)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user.email}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          title="Sign out"
          aria-label="Sign out"
          style={{
            width: 32,
            height: 32,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--bg)",
            color: "var(--text-muted)",
            flexShrink: 0,
          }}
        >
          <LogOut size={14} />
        </button>
      </div>
    </div>
  );

  const sectionTitle =
    section === "repos"
      ? "Repositories & IDEs"
      : section === "ai"
        ? "AI Keys & Git PATs"
        : "Usage & Audit";

  return (
    <div className="console-root">
      {/* Desktop Sidebar */}
      <aside className="console-sidebar">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 55,
            display: "flex",
            background: "rgba(0,0,0,0.7)",
          }}
        >
          <div style={{ width: 256, height: "100%" }} onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        {/* Top Bar */}
        <header
          style={{
            height: 64,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 24px",
            borderBottom: "1px solid var(--border)",
            background: theme === "light" ? "rgba(248, 250, 252, 0.9)" : "rgba(11, 13, 17, 0.9)",
            backdropFilter: "blur(8px)",
            position: "sticky",
            top: 0,
            zIndex: 20,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="console-mobile-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              style={{
                width: 34,
                height: 34,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--text)",
              }}
            >
              <Menu size={16} />
            </button>
            <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--text)" }}>
              {sectionTitle}
            </h1>
            <span className="badge" style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {runningCount} running
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ThemeToggleButton />
            <button
              type="button"
              className="btn"
              onClick={() => void refreshAll(true)}
              disabled={refreshing}
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCreateDrawerOpen(true)}
              style={{
                height: 34,
                padding: "0 14px",
                borderRadius: 8,
              }}
            >
              <Plus size={15} />
              <span>Add repository</span>
            </button>
          </div>
        </header>

        <main style={{ flex: 1, padding: "24px", maxWidth: 1240, width: "100%", margin: "0 auto" }}>
          {error && (
            <div
              style={{
                marginBottom: 16,
                padding: "10px 14px",
                borderRadius: 8,
                background: "#1c0b0e",
                border: "1px solid #7f1d1d",
                color: "#fca5a5",
                fontSize: 13,
              }}
            >
              {error}
            </div>
          )}

          {/* REPOSITORIES & IDEs */}
          {section === "repos" && (
            <div style={{ display: "grid", gap: 18 }}>
              {/* Filter & View Bar */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ position: "relative", flex: "1 1 260px", maxWidth: 380 }}>
                  <Search
                    size={14}
                    color="var(--dim)"
                    style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }}
                  />
                  <input
                    className="input"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter repositories by name, branch, or description..."
                    style={{ paddingLeft: 34, background: "var(--bg-elevated)" }}
                  />
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div
                    style={{
                      display: "inline-flex",
                      padding: 3,
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      background: "var(--bg-elevated)",
                    }}
                  >
                    {(["all", "public", "private"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setVisibilityFilter(f)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 6,
                          border: "none",
                          fontSize: 12,
                          textTransform: "capitalize",
                          background: visibilityFilter === f ? "var(--border)" : "transparent",
                          color: visibilityFilter === f ? "var(--text)" : "var(--dim)",
                          fontWeight: visibilityFilter === f ? 600 : 500,
                        }}
                      >
                        {f}
                      </button>
                    ))}
                  </div>

                  <div
                    style={{
                      display: "inline-flex",
                      padding: 3,
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      background: "var(--bg-elevated)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      aria-label="List view"
                      style={{
                        padding: "5px 8px",
                        borderRadius: 6,
                        border: "none",
                        background: viewMode === "list" ? "var(--border)" : "transparent",
                        color: viewMode === "list" ? "var(--text)" : "var(--dim)",
                      }}
                    >
                      <List size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("grid")}
                      aria-label="Grid view"
                      style={{
                        padding: "5px 8px",
                        borderRadius: 6,
                        border: "none",
                        background: viewMode === "grid" ? "var(--border)" : "transparent",
                        color: viewMode === "grid" ? "var(--text)" : "var(--dim)",
                      }}
                    >
                      <LayoutGrid size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Repo List / Grid */}
              {filteredRepos.length === 0 ? (
                <div
                  className="card"
                  style={{
                    padding: 40,
                    textAlign: "center",
                    background: "var(--bg-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <FolderGit2 size={28} color="var(--dim)" style={{ marginBottom: 10 }} />
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>
                    No repositories found
                  </div>
                  <div style={{ fontSize: 13, color: "var(--dim)", marginBottom: 16 }}>
                    Create a new repository, clone from Git, or import a folder from local storage.
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setCreateDrawerOpen(true)}
                  >
                    <Plus size={14} /> Add repository
                  </button>
                </div>
              ) : (
                <div
                  className={viewMode === "grid" ? "console-repo-grid" : undefined}
                  style={
                    viewMode === "list"
                      ? {
                          border: "1px solid var(--border)",
                          borderRadius: 12,
                          overflow: "hidden",
                          background: "var(--bg-elevated)",
                        }
                      : undefined
                  }
                >
                  {filteredRepos.map((repo, idx) => {
                    const ws = workspaceByRepo.get(repo.id);
                    const isRunning = ws?.status === "running";

                    if (viewMode === "grid") {
                      return (
                        <div
                          key={repo.id}
                          className="card"
                          style={{
                            background: "var(--bg-elevated)",
                            borderColor: "var(--border)",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                            gap: 14,
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                              <button
                                type="button"
                                onClick={() => onOpenRepo(repo)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  padding: 0,
                                  fontSize: 15,
                                  fontWeight: 600,
                                  color: "var(--text)",
                                  textAlign: "left",
                                }}
                              >
                                {repo.name}
                              </button>
                              <span className={`badge ${repo.visibility === "public" ? "badge-public" : "badge-private"}`}>
                                {repo.visibility}
                              </span>
                            </div>
                            <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 }}>
                              {repo.description || "No description"}
                            </p>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11, color: "var(--dim)" }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <GitBranch size={12} /> {repo.default_branch}
                              </span>
                              <span className={`badge ${isRunning ? "badge-running" : "badge-stopped"}`}>
                                {isRunning ? "running" : ws ? ws.status : "no sandbox"}
                              </span>
                            </div>
                          </div>

                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ flex: 1, justifyContent: "center", padding: "6px 10px", fontSize: 12 }}
                              onClick={() => void handleLaunchWorkspace(repo)}
                            >
                              <Code2 size={13} /> Open IDE
                            </button>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: "6px 10px", fontSize: 12 }}
                              onClick={() => void handleToggleSandbox(repo)}
                              title={isRunning ? "Stop sandbox" : "Start sandbox"}
                            >
                              {isRunning ? <Square size={12} /> : <Play size={12} />}
                            </button>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: "6px 10px", fontSize: 12, color: "#f87171" }}
                              onClick={() => setPendingDelete(repo)}
                              title="Delete repository"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={repo.id}
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          padding: "14px 18px",
                          borderTop: idx > 0 ? "1px solid var(--border)" : undefined,
                        }}
                      >
                        <div style={{ minWidth: 220, flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              onClick={() => onOpenRepo(repo)}
                              style={{
                                background: "none",
                                border: "none",
                                padding: 0,
                                fontSize: 14,
                                fontWeight: 600,
                                color: "var(--text)",
                              }}
                            >
                              {repo.name}
                            </button>
                            <span className={`badge ${repo.visibility === "public" ? "badge-public" : "badge-private"}`}>
                              {repo.visibility}
                            </span>
                            <span className={`badge ${isRunning ? "badge-running" : "badge-stopped"}`}>
                              {isRunning ? "running" : ws ? ws.status : "no sandbox"}
                            </span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--dim)", fontFamily: "monospace" }}>
                              <GitBranch size={11} /> {repo.default_branch}
                            </span>
                          </div>
                          {repo.description && (
                            <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 4 }}>
                              {repo.description}
                            </div>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: "6px 10px", fontSize: 12 }}
                            onClick={() => onOpenRepo(repo)}
                          >
                            Browse
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ padding: "6px 12px", fontSize: 12 }}
                            onClick={() => void handleLaunchWorkspace(repo)}
                          >
                            <Code2 size={13} /> Open IDE
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: "6px 10px", fontSize: 12 }}
                            onClick={() => void handleToggleSandbox(repo)}
                            title={isRunning ? "Stop sandbox" : "Start sandbox"}
                          >
                            {isRunning ? <Square size={12} /> : <Play size={12} />}
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: "6px 10px", fontSize: 12, color: "#f87171" }}
                            onClick={() => setPendingDelete(repo)}
                            title="Delete repository"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* AI KEYS & GIT PATs */}
          {section === "ai" && (
            <div className="console-two-col">
              <div className="card" style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                  <Bot size={16} color="#c0c4cc" />
                  <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>BYOK AI Providers</h2>
                </div>
                <form onSubmit={handleSaveAI} style={{ display: "grid", gap: 10, marginBottom: 18 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <select
                      className="select"
                      value={aiProvider}
                      onChange={(e) => setAiProvider(e.target.value as typeof aiProvider)}
                    >
                      <option value="gemini">Gemini</option>
                      <option value="openai">OpenAI</option>
                      <option value="groq">Groq</option>
                      <option value="openrouter">OpenRouter</option>
                      <option value="ollama">Ollama (Local)</option>
                      <option value="mock">Mock (Offline)</option>
                    </select>
                    <input
                      className="input"
                      value={aiModel}
                      onChange={(e) => setAiModel(e.target.value)}
                      placeholder="Model name"
                      required
                    />
                  </div>
                  <input
                    className="input"
                    type="password"
                    value={aiKey}
                    onChange={(e) => setAiKey(e.target.value)}
                    placeholder="API Key (stored Fernet-encrypted)"
                  />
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
                        padding: "8px 12px",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        background: "var(--bg)",
                        fontSize: 12,
                      }}
                    >
                      <div>
                        <strong style={{ textTransform: "uppercase" }}>{c.provider}</strong> Ã‚Â·{" "}
                        <span style={{ color: "var(--text-muted)" }}>{c.model}</span>
                      </div>
                      <span style={{ fontFamily: "monospace", color: "var(--dim)" }}>
                        {c.masked_credential || "no key"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card" style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                  <KeyRound size={16} color="#c0c4cc" />
                  <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Encrypted Git PATs</h2>
                </div>
                <form onSubmit={handleSavePAT} style={{ display: "grid", gap: 10, marginBottom: 18 }}>
                  <input
                    className="input"
                    value={patLabel}
                    onChange={(e) => setPatLabel(e.target.value)}
                    placeholder="Label (e.g. GitHub PAT)"
                    required
                  />
                  <input
                    className="input"
                    type="password"
                    value={patToken}
                    onChange={(e) => setPatToken(e.target.value)}
                    placeholder="ghp_... (stored Fernet-encrypted)"
                    required
                  />
                  <button className="btn btn-primary" type="submit" style={{ justifyContent: "center" }}>
                    Save Git Credential
                  </button>
                </form>

                <div style={{ display: "grid", gap: 8 }}>
                  {gitCreds.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "8px 12px",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        background: "var(--bg)",
                        fontSize: 12,
                      }}
                    >
                      <span>{c.label}</span>
                      <span style={{ fontFamily: "monospace", color: "var(--dim)" }}>{c.masked_token}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* USAGE & AUDIT */}
          {section === "usage" && (
            <div style={{ display: "grid", gap: 18 }}>
              {usage && (
                <div className="console-repo-grid">
                  <div className="card" style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Active Workspaces</div>
                    <div style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 10px" }}>
                      {usage.workspace_count} / {usage.max_workspaces_per_user}
                    </div>
                    <div style={{ height: 5, borderRadius: 99, background: "var(--border)", overflow: "hidden" }}>
                      <div style={{ width: `${wsPct}%`, height: "100%", background: "#c0c4cc" }} />
                    </div>
                  </div>
                  <div className="card" style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>AI Tokens Today</div>
                    <div style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 10px" }}>
                      {usage.platform_tokens_used_today.toLocaleString()} /{" "}
                      {usage.platform_daily_token_quota.toLocaleString()}
                    </div>
                    <div style={{ height: 5, borderRadius: 99, background: "var(--border)", overflow: "hidden" }}>
                      <div style={{ width: `${tokPct}%`, height: "100%", background: "#c0c4cc" }} />
                    </div>
                  </div>
                  <div className="card" style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Compute Time</div>
                    <div style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 10px" }}>
                      {formatDuration(usage.total_compute_seconds)}
                    </div>
                    <div style={{ height: 5, borderRadius: 99, background: "var(--border)", overflow: "hidden" }}>
                      <div style={{ width: `${reqPct}%`, height: "100%", background: "#10b981" }} />
                    </div>
                  </div>
                </div>
              )}

              <div className="card" style={{ background: "var(--bg-elevated)", borderColor: "var(--border)", padding: 0, overflow: "hidden" }}>
                <div style={{ padding: "12px 18px", borderBottom: "1px solid var(--border)", fontSize: 13, fontWeight: 600 }}>
                  Recent Audit Events
                </div>
                <div>
                  {audit.slice(0, 25).map((ev, idx) => (
                    <div
                      key={ev.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 12,
                        padding: "10px 18px",
                        borderTop: idx > 0 ? "1px solid var(--border)" : undefined,
                        fontSize: 12,
                      }}
                    >
                      <span style={{ fontFamily: "monospace", color: "var(--text)" }}>{ev.action}</span>
                      <span style={{ color: "var(--dim)" }}>
                        {ev.resource_type} Ã‚Â· {new Date(ev.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add / Import Repository Drawer */}
      <CreateRepoDrawer
        open={createDrawerOpen}
        gitCreds={gitCreds}
        onClose={() => setCreateDrawerOpen(false)}
        onCreated={async (msg) => {
          showToast(msg);
          await refreshAll();
        }}
      />

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPendingDelete(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 70,
            display: "grid",
            placeItems: "center",
            background: "rgba(0,0,0,0.75)",
            padding: 16,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 420, width: "100%", background: "var(--bg)", borderColor: "var(--border)", padding: 24 }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>Delete {pendingDelete.name}?</h3>
            <p style={{ margin: "0 0 18px", fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5 }}>
              This permanently removes the repository and its associated sandbox data.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void handleConfirmDelete()}>
                Delete repository
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 20,
            right: 20,
            zIndex: 80,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--bg)",
            border: "1px solid var(--border)",
            color: "var(--text)",
            fontSize: 13,
            boxShadow: "0 12px 32px rgba(0,0,0,0.7)",
          }}
        >
          <CheckCircle2 size={15} color="#10b981" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

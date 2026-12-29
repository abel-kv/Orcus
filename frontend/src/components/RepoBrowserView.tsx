import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Code2,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  GitBranch,
  GitPullRequest,
  History,
  Menu,
  Play,
  Search,
  Settings,
  Trash2,
  Users,
} from "lucide-react";
import { api, getStoredToken } from "../api/client";
import type {
  Collaborator,
  PublicUser,
  PullRequest,
  RepoBranch,
  RepoCommit,
  RepoDetails,
  Repository,
  RepoTreeEntry,
  User,
} from "../types";
import { NavigationDrawer } from "./NavigationDrawer";
import { AtheonLogo } from "./AtheonLogo";

interface RepoBrowserViewProps {
  repo: Repository;
  user?: User;
  onBack: () => void;
  onOpenProfile?: () => void;
  onOpenFriends?: () => void;
  onSelectRepo?: (repo: Repository) => void;
  onLaunchIde: (repo: Repository, runtime: "python" | "node" | "static") => void;
}

function renderMarkdownNodes(md: string): React.ReactNode {
  const lines = md.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      if (inCode) {
        blocks.push(
          <pre
            key={`code-${i}`}
            style={{
              background: "var(--bg)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              padding: 12,
              overflowX: "auto",
              fontSize: 12,
              margin: "8px 0",
            }}
          >
            <code>{codeLines.join("\n")}</code>
          </pre>
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push(<h3 key={i} style={{ margin: "12px 0 6px", fontSize: 15 }}>{line.slice(4)}</h3>);
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h2 key={i} style={{ margin: "16px 0 8px", fontSize: 18, borderBottom: "1px solid var(--border)", paddingBottom: 4 }}>
          {line.slice(3)}
        </h2>
      );
    } else if (line.startsWith("# ")) {
      blocks.push(
        <h1 key={i} style={{ margin: "14px 0 10px", fontSize: 22, borderBottom: "1px solid var(--border)", paddingBottom: 6 }}>
          {line.slice(2)}
        </h1>
      );
    } else if (line.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={i}
          style={{
            margin: "6px 0",
            padding: "4px 12px",
            borderLeft: "3px solid #3b82f6",
            color: "var(--text-muted)",
          }}
        >
          {line.slice(2)}
        </blockquote>
      );
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      blocks.push(
        <div key={i} style={{ paddingLeft: 14, margin: "3px 0", fontSize: 13 }}>
          â€¢ {line.slice(2)}
        </div>
      );
    } else if (line.trim() === "---") {
      blocks.push(<hr key={i} style={{ border: "none", borderTop: "1px solid var(--border)", margin: "12px 0" }} />);
    } else if (!line.trim()) {
      blocks.push(<div key={i} style={{ height: 6 }} />);
    } else {
      const formatted = line.replace(/\*\*(.+?)\*\*/g, "$1");
      blocks.push(
        <p key={i} style={{ margin: "4px 0", fontSize: 13, lineHeight: 1.6 }}>
          {formatted}
        </p>
      );
    }
  }
  return blocks;
}

export const RepoBrowserView: React.FC<RepoBrowserViewProps> = ({
  repo: initialRepo,
  user,
  onBack,
  onOpenProfile,
  onOpenFriends,
  onSelectRepo,
  onLaunchIde,
}) => {
  const [repo, setRepo] = useState<Repository>(initialRepo);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tab, setTab] = useState<"code" | "pulls" | "insights" | "settings">("code");
  const [branches, setBranches] = useState<RepoBranch[]>([]);
  const [ref, setRef] = useState(initialRepo.default_branch || "HEAD");
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<RepoTreeEntry[]>([]);
  const [commits, setCommits] = useState<RepoCommit[]>([]);
  const [pullRequests, setPullRequests] = useState<PullRequest[]>([]);
  const [details, setDetails] = useState<RepoDetails | null>(null);
  const [selectedFile, setSelectedFile] = useState<{
    path: string;
    content: string;
    kind: "text" | "markdown" | "pdf" | "image" | "html" | "csv";
    rawUrl?: string;
  } | null>(null);
  const [previewMode, setPreviewMode] = useState<"preview" | "raw">("preview");
  const [readmeMode, setReadmeMode] = useState<"preview" | "raw">("preview");
  const [runtime, setRuntime] = useState<"python" | "node" | "static">("python");
  const [fileFilter, setFileFilter] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Settings state
  const [editName, setEditName] = useState(initialRepo.name);
  const [editDesc, setEditDesc] = useState(initialRepo.description);
  const [editVis, setEditVis] = useState<"public" | "private">(initialRepo.visibility);
  const [editBranch, setEditBranch] = useState(initialRepo.default_branch || "main");
  const [savingSettings, setSavingSettings] = useState(false);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [userResults, setUserResults] = useState<PublicUser[]>([]);

  async function refreshContributors() {
    try {
      const [cols, users, det] = await Promise.all([
        api.listRepoCollaborators(repo.id).catch(() => []),
        api.searchUsers(userSearch).catch(() => []),
        api.getRepoDetails(repo.id, ref),
      ]);
      setCollaborators(cols);
      setUserResults(users);
      setDetails(det);
    } catch {
      // ignore if not owner
    }
  }

  async function refreshRepoData() {
    try {
      const [br, cm, det, prs] = await Promise.all([
        api.listRepoBranches(repo.id),
        api.listRepoCommits(repo.id),
        api.getRepoDetails(repo.id, ref),
        api.listPullRequests(repo.id).catch(() => []),
      ]);
      setBranches(br);
      setCommits(cm);
      setDetails(det);
      setPullRequests(prs);
      const [cols, users] = await Promise.all([
        api.listRepoCollaborators(repo.id).catch(() => []),
        api.searchUsers("").catch(() => []),
      ]);
      setCollaborators(cols);
      setUserResults(users);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load repository metadata");
    }
  }

  useEffect(() => {
    setRepo(initialRepo);
    setEditName(initialRepo.name);
    setEditDesc(initialRepo.description);
    setEditVis(initialRepo.visibility);
    setEditBranch(initialRepo.default_branch || "main");
    setRef(initialRepo.default_branch || "HEAD");
    setCurrentPath("");
    setSelectedFile(null);
  }, [initialRepo.id]);

  useEffect(() => {
    void refreshRepoData();
  }, [repo.id, ref]);

  useEffect(() => {
    void (async () => {
      try {
        const tree = await api.listRepoTree(repo.id, ref, currentPath);
        setEntries(tree);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to list files");
      }
    })();
  }, [repo.id, ref, currentPath]);

  // '/' keyboard shortcut to focus search bar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filteredEntries = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [entries, fileFilter]);

  async function openBlob(path: string) {
    const lower = path.toLowerCase();
    const token = getStoredToken() || "";
    const rawUrl = `/api/repos/${repo.id}/raw?path=${encodeURIComponent(path)}&ref=${encodeURIComponent(ref)}&token=${encodeURIComponent(token)}`;
    setPreviewMode("preview");

    if (lower.endsWith(".pdf")) {
      setSelectedFile({ path, content: "", kind: "pdf", rawUrl });
      return;
    }
    if (/\.(png|jpe?g|gif|webp|svg|ico)$/.test(lower)) {
      setSelectedFile({ path, content: "", kind: "image", rawUrl });
      return;
    }

    try {
      const res = await api.readRepoBlob(repo.id, path, ref);
      const kind = lower.endsWith(".md")
        ? "markdown"
        : lower.endsWith(".html") || lower.endsWith(".htm")
          ? "html"
          : lower.endsWith(".csv")
            ? "csv"
            : "text";
      setSelectedFile({ path: res.path, content: res.content, kind, rawUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file");
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateRepo(repo.id, {
        name: editName.trim(),
        description: editDesc.trim(),
        visibility: editVis,
        default_branch: editBranch.trim(),
      });
      setRepo(updated);
      setNotice("Repository settings saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update repository");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleDeleteRepo() {
    if (!window.confirm(`Delete repository "${repo.name}" permanently?`)) return;
    setError(null);
    try {
      await api.deleteRepo(repo.id);
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete repository");
    }
  }

  const openPrCount = pullRequests.filter((p) => p.status === "open").length;
  const ownerHandle =
    details?.contributors.find((c) => c.role === "owner")?.username ||
    details?.contributors.find((c) => c.role === "owner")?.name ||
    user?.username ||
    user?.name ||
    "ORCUS";

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "radial-gradient(ellipse at top right, rgba(37, 99, 235, 0.1), transparent 50%), var(--bg)",
      }}
    >
      <NavigationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={user}
        onNavigateDashboard={onBack}
        onNavigateProfile={onOpenProfile}
        onNavigateFriends={onOpenFriends}
        onSelectRepo={onSelectRepo}
        onSelectTab={(t) => setTab(t)}
        onOpenIde={() => onLaunchIde(repo, runtime)}
      />

      {/* Top GitHub-Style Repository Navigation Header */}
      <header style={{ background: "var(--bg-elevated)", borderBottom: "1px solid var(--border)" }}>
        {/* Row 1: Breadcrumb + Search + Quick Actions */}
        <div
          style={{
            maxWidth: 1260,
            margin: "0 auto",
            padding: "10px 24px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              className="btn"
              onClick={() => setDrawerOpen(true)}
              title="Open navigation menu"
              style={{ padding: "6px 8px", background: "var(--bg)", borderColor: "var(--border)" }}
            >
              <Menu size={15} />
            </button>
            <AtheonLogo size={28} />
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
              <button
                type="button"
                onClick={onBack}
                style={{ background: "none", border: "none", color: "var(--text-muted)", padding: 0 }}
              >
                {ownerHandle}
              </button>
              <span style={{ color: "#475569" }}>/</span>
              <strong style={{ color: "#f8fafc" }}>{repo.name}</strong>
              <span className={`badge badge-${repo.visibility}`} style={{ marginLeft: 4 }}>
                {repo.visibility}
              </span>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ position: "relative", width: 220 }}>
              <Search
                size={13}
                color="#64748b"
                style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                ref={searchInputRef}
                className="input"
                style={{
                  padding: "5px 10px 5px 28px",
                  fontSize: 12,
                  background: "var(--bg)",
                  borderColor: "var(--border)",
                }}
                placeholder="Type / to search files"
                value={fileFilter}
                onChange={(e) => {
                  setFileFilter(e.target.value);
                  if (tab !== "code") setTab("code");
                }}
              />
            </div>

            <select
              className="select"
              style={{ width: 115, padding: "5px 8px", fontSize: 12, background: "var(--bg)" }}
              value={runtime}
              onChange={(e) => setRuntime(e.target.value as "python" | "node" | "static")}
            >
              <option value="python">Python</option>
              <option value="node">Node.js</option>
              <option value="static">Static Web</option>
            </select>

            <button
              className="btn btn-primary"
              style={{
                padding: "5px 12px",
                fontSize: 12,
                background: "linear-gradient(135deg, #2563eb, #4f46e5)",
                borderColor: "transparent",
              }}
              onClick={() => onLaunchIde(repo, runtime)}
            >
              <Play size={13} /> Open IDE
            </button>

            {user && onOpenProfile && (
              <button
                type="button"
                onClick={onOpenProfile}
                title={user.name}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  border: "1px solid #334155",
                  background: user.avatar_color || "#3b82f6",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: 12,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {user.name.slice(0, 1).toUpperCase()}
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Underline Navigation Tabs */}
        <div
          style={{
            maxWidth: 1260,
            margin: "0 auto",
            padding: "0 24px",
            display: "flex",
            gap: 6,
          }}
        >
          {(
            [
              { id: "code", label: "Code", icon: <Code2 size={14} /> },
              {
                id: "pulls",
                label: `Pull requests${openPrCount ? ` (${openPrCount})` : ""}`,
                icon: <GitPullRequest size={14} />,
              },
              { id: "insights", label: "Insights", icon: <BarChart3 size={14} /> },
              { id: "settings", label: "Settings", icon: <Settings size={14} /> },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 12px",
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  color: active ? "#f8fafc" : "var(--text-muted)",
                  background: "transparent",
                  border: "none",
                  borderBottom: active ? "2px solid #3b82f6" : "2px solid transparent",
                }}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Page Body */}
      <div style={{ maxWidth: 1260, margin: "0 auto", padding: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <button className="btn" onClick={onBack} style={{ padding: "5px 10px", fontSize: 12 }}>
            <ArrowLeft size={13} /> Dashboard
          </button>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {repo.description || "Git repository hosted on ORCUS"}
          </span>
        </div>

        {error && (
          <div className="card" style={{ borderColor: "var(--danger)", marginBottom: 16, color: "#fca5a5" }}>
            {error}
          </div>
        )}
        {notice && (
          <div className="card" style={{ borderColor: "var(--success)", marginBottom: 16, color: "#86efac" }}>
            {notice}
          </div>
        )}

        {tab === "code" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 310px", gap: 20, alignItems: "start" }}>
            <div style={{ display: "grid", gap: 16 }}>
              <div className="card" style={{ background: "var(--bg-elevated)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <GitBranch size={15} color="#60a5fa" />
                    <select
                      className="select"
                      style={{ width: 170 }}
                      value={ref}
                      onChange={(e) => {
                        setRef(e.target.value);
                        setSelectedFile(null);
                      }}
                    >
                      {branches.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    {currentPath && (
                      <button className="btn" onClick={() => setCurrentPath("")}>
                        / root
                      </button>
                    )}
                  </div>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {filteredEntries.length} entries
                  </span>
                </div>

                <div style={{ display: "grid", gap: 4 }}>
                  {filteredEntries.map((entry) => (
                    <button
                      key={entry.path}
                      className="btn"
                      style={{ justifyContent: "space-between", background: "var(--bg)" }}
                      onClick={() =>
                        entry.type === "tree" ? setCurrentPath(entry.path) : void openBlob(entry.path)
                      }
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {entry.type === "tree" ? (
                          <Folder size={15} color="#60a5fa" />
                        ) : (
                          <FileText size={15} color="#9ca3af" />
                        )}
                        {entry.name}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {entry.size !== null ? `${entry.size} B` : "dir"}
                      </span>
                    </button>
                  ))}
                </div>

                {selectedFile && (
                  <div style={{ marginTop: 16, borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 8,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 600, color: "#93c5fd" }}>
                        {selectedFile.path}
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        {(selectedFile.kind === "markdown" ||
                          selectedFile.kind === "html" ||
                          selectedFile.kind === "csv") && (
                          <>
                            <button
                              type="button"
                              className={`btn ${previewMode === "preview" ? "btn-primary" : ""}`}
                              style={{ padding: "2px 8px", fontSize: 11 }}
                              onClick={() => setPreviewMode("preview")}
                            >
                              <Eye size={12} /> Preview
                            </button>
                            <button
                              type="button"
                              className={`btn ${previewMode === "raw" ? "btn-primary" : ""}`}
                              style={{ padding: "2px 8px", fontSize: 11 }}
                              onClick={() => setPreviewMode("raw")}
                            >
                              Raw
                            </button>
                          </>
                        )}
                        {selectedFile.rawUrl && (
                          <a
                            className="btn"
                            href={selectedFile.rawUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ padding: "2px 8px", fontSize: 11, textDecoration: "none" }}
                          >
                            <ExternalLink size={12} /> Open Raw
                          </a>
                        )}
                      </div>
                    </div>

                    {selectedFile.kind === "pdf" && selectedFile.rawUrl ? (
                      <iframe
                        title={selectedFile.path}
                        src={selectedFile.rawUrl}
                        style={{
                          width: "100%",
                          height: 560,
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          background: "#ffffff",
                        }}
                      />
                    ) : selectedFile.kind === "image" && selectedFile.rawUrl ? (
                      <div
                        style={{
                          padding: 16,
                          borderRadius: 8,
                          background: "var(--bg)",
                          border: "1px solid var(--border)",
                          display: "grid",
                          placeItems: "center",
                        }}
                      >
                        <img
                          src={selectedFile.rawUrl}
                          alt={selectedFile.path}
                          style={{ maxWidth: "100%", maxHeight: 460, borderRadius: 4 }}
                        />
                      </div>
                    ) : selectedFile.kind === "html" && previewMode === "preview" ? (
                      <iframe
                        title={selectedFile.path}
                        srcDoc={selectedFile.content}
                        sandbox=""
                        style={{
                          width: "100%",
                          height: 440,
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          background: "#ffffff",
                        }}
                      />
                    ) : selectedFile.kind === "markdown" && previewMode === "preview" ? (
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 8,
                          background: "var(--bg)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        {renderMarkdownNodes(selectedFile.content)}
                      </div>
                    ) : selectedFile.kind === "csv" && previewMode === "preview" ? (
                      <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                          <tbody>
                            {selectedFile.content
                              .trim()
                              .split(/\r?\n/)
                              .slice(0, 50)
                              .map((row, rIdx) => (
                                <tr key={rIdx} style={{ borderBottom: "1px solid var(--border)" }}>
                                  {row.split(",").map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      style={{
                                        padding: "6px 10px",
                                        fontWeight: rIdx === 0 ? 600 : 400,
                                        background: rIdx === 0 ? "#111827" : "transparent",
                                      }}
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <pre
                        style={{
                          margin: 0,
                          padding: 12,
                          borderRadius: 8,
                          background: "var(--bg)",
                          border: "1px solid var(--border)",
                          overflowX: "auto",
                          fontSize: 12,
                          lineHeight: 1.5,
                        }}
                      >
                        {selectedFile.content}
                      </pre>
                    )}
                  </div>
                )}
              </div>

              {details?.readme_content !== undefined && details?.readme_content !== null && (
                <div className="card" style={{ background: "var(--bg-elevated)" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingBottom: 10,
                      marginBottom: 12,
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
                      <BookOpen size={15} color="#60a5fa" /> README.md
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className={`btn ${readmeMode === "preview" ? "btn-primary" : ""}`}
                        style={{ padding: "2px 8px", fontSize: 11 }}
                        onClick={() => setReadmeMode("preview")}
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        className={`btn ${readmeMode === "raw" ? "btn-primary" : ""}`}
                        style={{ padding: "2px 8px", fontSize: 11 }}
                        onClick={() => setReadmeMode("raw")}
                      >
                        Raw
                      </button>
                    </div>
                  </div>
                  {readmeMode === "preview" ? (
                    <div>{renderMarkdownNodes(details.readme_content)}</div>
                  ) : (
                    <pre
                      style={{
                        margin: 0,
                        whiteSpace: "pre-wrap",
                        fontFamily: "inherit",
                        fontSize: 13,
                        lineHeight: 1.6,
                        color: "#e6edf3",
                      }}
                    >
                      {details.readme_content}
                    </pre>
                  )}
                </div>
              )}
            </div>

            {/* Right Sidebar */}
            <div style={{ display: "grid", gap: 16 }}>
              <div className="card" style={{ background: "var(--bg-elevated)", display: "grid", gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>About</h3>
                <div style={{ fontSize: 13, color: repo.description ? "#e6edf3" : "var(--text-muted)" }}>
                  {repo.description || "No description, website, or topics provided."}
                </div>
                <div style={{ display: "grid", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <BookOpen size={14} /> <span>{details?.readme_content ? "Readme" : "No Readme"}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Activity size={14} /> <span>{details?.commit_count ?? commits.length} commits</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <GitBranch size={14} /> <span>{details?.branch_count ?? branches.length} branch(es)</span>
                  </div>
                </div>
              </div>

              <div className="card" style={{ background: "var(--bg-elevated)", display: "grid", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Users size={15} color="#60a5fa" />
                  <h3 style={{ margin: 0, fontSize: 15 }}>
                    Contributors <span className="badge">{details?.contributors.length ?? 0}</span>
                  </h3>
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {(details?.contributors ?? []).map((c, idx) => (
                    <div key={idx} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                      <div
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: "50%",
                          background: c.avatar_color,
                          display: "grid",
                          placeItems: "center",
                          fontWeight: 700,
                          fontSize: 11,
                          color: "#ffffff",
                          flexShrink: 0,
                        }}
                      >
                        {c.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div>
                        <strong>{c.username || c.name}</strong>{" "}
                        <span style={{ color: "var(--text-muted)", fontSize: 12 }}>{c.name}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {details && details.languages.length > 0 && (
                <div className="card" style={{ background: "var(--bg-elevated)", display: "grid", gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 15 }}>Languages</h3>
                  <div
                    style={{
                      display: "flex",
                      height: 8,
                      borderRadius: 4,
                      overflow: "hidden",
                      background: "#1f2937",
                    }}
                  >
                    {details.languages.map((lang) => (
                      <div
                        key={lang.name}
                        style={{ width: `${lang.percent}%`, background: lang.color }}
                        title={`${lang.name} ${lang.percent}%`}
                      />
                    ))}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 12 }}>
                    {details.languages.map((lang) => (
                      <span key={lang.name} style={{ display: "flex", alignItems: "center", gap: 5 }}>
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            background: lang.color,
                          }}
                        />
                        <strong>{lang.name}</strong>{" "}
                        <span style={{ color: "var(--text-muted)" }}>{lang.percent}%</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="card" style={{ background: "var(--bg-elevated)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <History size={15} color="#60a5fa" />
                  <h3 style={{ margin: 0, fontSize: 15 }}>Recent Commits</h3>
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {commits.slice(0, 5).map((c) => (
                    <div
                      key={c.sha}
                      style={{
                        padding: 8,
                        borderRadius: 6,
                        background: "var(--bg)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{c.message}</div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>
                        <code>{c.short_sha}</code> â€¢ {c.author_name}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "pulls" && (
          <div className="card" style={{ background: "var(--bg-elevated)", display: "grid", gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Pull Requests ({pullRequests.length})</h3>
            {pullRequests.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                No pull requests yet. Create a Pull Request from Source Control inside the Cloud IDE.
              </div>
            ) : (
              pullRequests.map((pr) => (
                <div
                  key={pr.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: 12,
                    borderRadius: 8,
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong>{pr.title}</strong>
                      <span className="badge">{pr.status}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                      {pr.source_branch} â†’ {pr.target_branch}
                    </div>
                  </div>
                  {pr.status === "open" && (
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        className="btn btn-success"
                        onClick={() =>
                          void api
                            .mergePullRequest(repo.id, pr.id)
                            .then(() => {
                              setNotice(`Merged PR: ${pr.title}`);
                              void refreshRepoData();
                            })
                            .catch((e) => setError(e instanceof Error ? e.message : "Merge failed"))
                        }
                      >
                        Merge PR
                      </button>
                      <button
                        className="btn"
                        onClick={() =>
                          void api.closePullRequest(repo.id, pr.id).then(() => void refreshRepoData())
                        }
                      >
                        Close
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "insights" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div className="card" style={{ background: "var(--bg-elevated)" }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Commit Activity ({commits.length})</h3>
              <div style={{ display: "grid", gap: 8 }}>
                {commits.map((c) => (
                  <div
                    key={c.sha}
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      background: "var(--bg)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{c.message}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                      <code>{c.short_sha}</code> â€¢ {c.author_name} â€¢{" "}
                      {new Date(c.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card" style={{ background: "var(--bg-elevated)", display: "grid", gap: 14, alignContent: "start" }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Repository Breakdown</h3>
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                Branches: <strong style={{ color: "#f8fafc" }}>{branches.length}</strong> â€¢ Contributors:{" "}
                <strong style={{ color: "#f8fafc" }}>{details?.contributors.length ?? 1}</strong>
              </div>
              {details && details.languages.length > 0 && (
                <div style={{ display: "grid", gap: 8 }}>
                  {details.languages.map((lang) => (
                    <div key={lang.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span>{lang.name}</span>
                      <strong>{lang.percent}%</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "settings" && (
          <div style={{ maxWidth: 680, display: "grid", gap: 20 }}>
            <form className="card" style={{ background: "var(--bg-elevated)", display: "grid", gap: 12 }} onSubmit={handleSaveSettings}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Repository Settings</h3>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Repository Name
                <input
                  className="input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                Description
                <textarea
                  className="textarea"
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  Visibility
                  <select
                    className="select"
                    value={editVis}
                    onChange={(e) => setEditVis(e.target.value as "public" | "private")}
                  >
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                  </select>
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  Default Branch
                  <input
                    className="input"
                    value={editBranch}
                    onChange={(e) => setEditBranch(e.target.value)}
                  />
                </label>
              </div>
              <button className="btn btn-primary" type="submit" disabled={savingSettings}>
                {savingSettings ? "Saving..." : "Save Settings"}
              </button>
            </form>

            {/* Manage Contributors */}
            <div className="card" style={{ background: "var(--bg-elevated)", display: "grid", gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Contributors &amp; Access</h3>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Search for any registered developer to grant contribution access to this project.
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input"
                  placeholder="Search users by name, username, or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => void api.searchUsers(userSearch).then(setUserResults)}
                >
                  Search
                </button>
              </div>

              {userResults.length > 0 && (
                <div style={{ display: "grid", gap: 6, maxHeight: 180, overflowY: "auto" }}>
                  {userResults.map((u) => {
                    const alreadyAdded = collaborators.some((c) => c.user_id === u.id);
                    return (
                      <div
                        key={u.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "6px 10px",
                          borderRadius: 6,
                          background: "var(--bg)",
                          border: "1px solid var(--border)",
                          fontSize: 12,
                        }}
                      >
                        <span>
                          <strong>{u.name}</strong>{" "}
                          <span style={{ color: "var(--text-muted)" }}>({u.email})</span>
                        </span>
                        {alreadyAdded ? (
                          <span className="badge badge-running">Contributor</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-success"
                            style={{ padding: "3px 10px", fontSize: 11 }}
                            onClick={() =>
                              void api
                                .addRepoCollaborator(repo.id, u.id)
                                .then(() => {
                                  setNotice(`Added ${u.name} as contributor`);
                                  void refreshContributors();
                                })
                                .catch((err) =>
                                  setError(err instanceof Error ? err.message : "Failed to add contributor")
                                )
                            }
                          >
                            Add Contributor
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {collaborators.length > 0 && (
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>Current Contributors ({collaborators.length})</div>
                  {collaborators.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "6px 10px",
                        borderRadius: 6,
                        background: "var(--bg)",
                        border: "1px solid var(--border)",
                        fontSize: 12,
                      }}
                    >
                      <span>
                        <strong>{c.user.name}</strong> ({c.user.email})
                      </span>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "2px 8px", fontSize: 11 }}
                        onClick={() =>
                          void api
                            .removeRepoCollaborator(repo.id, c.user_id)
                            .then(() => {
                              setNotice(`Removed ${c.user.name}`);
                              void refreshContributors();
                            })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card" style={{ background: "var(--bg-elevated)", borderColor: "var(--danger)", display: "grid", gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: "#fca5a5" }}>Danger Zone</h3>
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                Deleting this repository permanently removes its Git storage and associated Codespace.
              </div>
              <div>
                <button className="btn btn-danger" type="button" onClick={() => void handleDeleteRepo()}>
                  <Trash2 size={14} /> Delete Repository
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

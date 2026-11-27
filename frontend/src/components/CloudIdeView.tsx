import React, { useEffect, useRef, useState } from "react";
import Editor, { DiffEditor } from "@monaco-editor/react";
import {
  ArrowLeft,
  Bot,
  Check,
  ExternalLink,
  FilePlus,
  FolderTree,
  GitBranch,
  GitCommit,
  Globe,
  Play,
  RefreshCw,
  Save,
  Send,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, getStoredToken } from "../api/client";
import type {
  AIDiffProposal,
  AIMessage,
  AIProviderConfig,
  GitStatus,
  RepoBranch,
  Repository,
  Workspace,
  WorkspaceFileEntry,
} from "../types";
import { TerminalPanel, type TerminalPanelHandle } from "./TerminalPanel";

interface CloudIdeViewProps {
  workspace: Workspace;
  repo?: Repository;
  onBack: () => void;
}

function detectLanguage(path: string): string {
  if (path.endsWith(".py")) return "python";
  if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
  if (path.endsWith(".js") || path.endsWith(".jsx")) return "javascript";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".html")) return "html";
  if (path.endsWith(".css")) return "css";
  if (path.endsWith(".md")) return "markdown";
  return "plaintext";
}

export const CloudIdeView: React.FC<CloudIdeViewProps> = ({
  workspace: initialWorkspace,
  repo,
  onBack,
}) => {
  const [ws, setWs] = useState<Workspace>(initialWorkspace);
  const [files, setFiles] = useState<WorkspaceFileEntry[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState<string>("");
  const [dirty, setDirty] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [leftTab, setLeftTab] = useState<"files" | "git">("files");
  const [bottomTab, setBottomTab] = useState<"terminal" | "preview">("terminal");

  // Git state
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [gitDiffText, setGitDiffText] = useState("");
  const [branches, setBranches] = useState<RepoBranch[]>([]);
  const [commitMsg, setCommitMsg] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [confirmPushOpen, setConfirmPushOpen] = useState(false);

  // Preview state
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    initialWorkspace.preview_port ? `/api/preview/${initialWorkspace.preview_subdomain}/` : null
  );

  // AI state
  const [providers, setProviders] = useState<AIProviderConfig[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>("");
  const [contextFiles, setContextFiles] = useState<string[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [activeProposal, setActiveProposal] = useState<AIDiffProposal | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runningFile, setRunningFile] = useState(false);
  const terminalRef = useRef<TerminalPanelHandle | null>(null);

  async function refreshFilesAndGit() {
    try {
      const [fileList, status, diff, branchList] = await Promise.all([
        api.listWorkspaceFiles(ws.id),
        api.gitStatus(ws.id),
        api.gitDiff(ws.id),
        api.gitBranches(ws.id),
      ]);
      setFiles(fileList);
      setGitStatus(status);
      setGitDiffText([diff.staged_diff, diff.diff].filter(Boolean).join("\n"));
      setBranches(branchList);

      if (!activeFile) {
        const preferred =
          fileList.find((f) => f.type === "file" && (f.path === "app.py" || f.path === "index.js" || f.path === "index.html")) ??
          fileList.find((f) => f.type === "file");
        if (preferred) {
          await openFile(preferred.path);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspace");
    }
  }

  useEffect(() => {
    void refreshFilesAndGit();
    void api.listAIProviders().then(setProviders).catch(() => {});
  }, [ws.id]);

  async function openFile(path: string) {
    try {
      const data = await api.readWorkspaceFile(ws.id, path);
      setActiveFile(data.path);
      setEditorContent(data.content);
      setDirty(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file");
    }
  }

  async function saveCurrentFile() {
    if (!activeFile) return;
    setError(null);
    try {
      await api.writeWorkspaceFile(ws.id, activeFile, editorContent);
      setDirty(false);
      setNotice(`Saved ${activeFile}`);
      await refreshFilesAndGit();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save file");
    }
  }

  async function createNewFile(e: React.FormEvent) {
    e.preventDefault();
    const path = newFilePath.trim();
    if (!path) return;
    try {
      await api.writeWorkspaceFile(ws.id, path, "");
      setNewFilePath("");
      await refreshFilesAndGit();
      await openFile(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file");
    }
  }

  async function handleRunActiveFile() {
    if (!activeFile) {
      setError("Select or create a file to run");
      return;
    }
    setError(null);
    setRunningFile(true);
    try {
      if (dirty) {
        await api.writeWorkspaceFile(ws.id, activeFile, editorContent);
        setDirty(false);
        await refreshFilesAndGit();
      }
      const lower = activeFile.toLowerCase();
      let cmd: string;
      if (lower.endsWith(".py")) {
        cmd = `python "${activeFile}"`;
      } else if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) {
        cmd = `node "${activeFile}"`;
      } else if (lower.endsWith(".ts") || lower.endsWith(".tsx")) {
        cmd = `npx tsx "${activeFile}"`;
      } else if (lower.endsWith(".ps1")) {
        cmd = `powershell -File "${activeFile}"`;
      } else if (lower.endsWith(".sh")) {
        cmd = `sh "${activeFile}"`;
      } else if (ws.runtime === "node") {
        cmd = `node "${activeFile}"`;
      } else {
        cmd = `python "${activeFile}"`;
      }
      setBottomTab("terminal");
      await terminalRef.current?.runCommand(cmd);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run file");
    } finally {
      setRunningFile(false);
    }
  }

  async function handleRunApp() {
    setError(null);
    try {
      const res = await api.runWorkspaceApp(ws.id);
      setPreviewUrl(res.preview_url);
      setBottomTab("preview");
      setNotice(`Preview live on ${res.preview_subdomain}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run application");
    }
  }

  async function handleStopApp() {
    try {
      await api.stopWorkspaceApp(ws.id);
      setPreviewUrl(null);
      setNotice("Preview stopped");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop preview");
    }
  }

  async function handleSendAI(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setError(null);
    setAiBusy(true);
    const effectiveContextFiles =
      contextFiles.length > 0 ? contextFiles : activeFile ? [activeFile] : [];
    const localUserMsg: AIMessage = {
      id: `local-${Date.now()}`,
      conversation_id: conversationId ?? "",
      role: "user",
      content: prompt,
      context_files: effectiveContextFiles,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, localUserMsg]);
    const currentPrompt = prompt;
    setPrompt("");
    try {
      const res = await api.aiChat({
        workspace_id: ws.id,
        conversation_id: conversationId,
        prompt: currentPrompt,
        context_files: effectiveContextFiles,
        provider_config_id: selectedProviderId || null,
      });
      setConversationId(res.conversation_id);
      setMessages((prev) => [...prev, res.assistant_message]);
      if (res.proposal) {
        setActiveProposal(res.proposal);
      }
      setNotice(
        `AI response via ${res.provider}/${res.model} (${res.credential_source}) • ${res.input_tokens + res.output_tokens} tokens`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI request failed");
    } finally {
      setAiBusy(false);
    }
  }

  async function handleApproveProposal() {
    if (!activeProposal) return;
    setError(null);
    try {
      const updated = await api.approveProposal(activeProposal.id);
      setActiveProposal(updated);
      setNotice("AI diff approved and applied to workspace");
      await refreshFilesAndGit();
      if (activeFile && updated.target_files.includes(activeFile)) {
        await openFile(activeFile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply diff");
    }
  }

  async function handleRejectProposal() {
    if (!activeProposal) return;
    try {
      const updated = await api.rejectProposal(activeProposal.id);
      setActiveProposal(updated);
      setNotice("AI diff proposal rejected");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reject diff");
    }
  }

  function toggleContextFile(path: string) {
    setContextFiles((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  }

  const token = getStoredToken() || "";
  const tokenizedPreviewUrl = previewUrl
    ? `${previewUrl}?token=${encodeURIComponent(token)}`
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>
      {/* Top IDE Toolbar (PRD Sec 9.1.B) */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "8px 14px",
          background: "#111827",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button className="btn" onClick={onBack}>
            <ArrowLeft size={14} /> Dashboard
          </button>
          <strong style={{ fontSize: 14 }}>{repo?.name ?? "Workspace"}</strong>
          <span className={`badge badge-${ws.status === "running" ? "running" : "stopped"}`}>
            {ws.status}
          </span>
          <span className="badge">{ws.runtime}</span>
          {gitStatus && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <GitBranch size={14} color="#60a5fa" />
              <select
                className="select"
                style={{ width: 130, padding: "4px 8px" }}
                value={gitStatus.branch}
                onChange={(e) =>
                  void api.gitSwitchBranch(ws.id, e.target.value).then(refreshFilesAndGit)
                }
              >
                {branches.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button className="btn" onClick={() => void saveCurrentFile()} disabled={!activeFile || !dirty}>
            <Save size={14} /> {dirty ? "Save *" : "Saved"}
          </button>
          <button
            className="btn btn-primary"
            onClick={() => void handleRunActiveFile()}
            disabled={!activeFile || runningFile}
            title="Save and execute the active editor file in the sandbox terminal"
          >
            <Play size={14} /> {runningFile ? "Running..." : "Run File"}
          </button>
          {previewUrl ? (
            <>
              <button className="btn btn-danger" onClick={() => void handleStopApp()}>
                <Square size={14} /> Stop App
              </button>
              <a
                className="btn"
                href={tokenizedPreviewUrl ?? "#"}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: "none" }}
              >
                <ExternalLink size={14} /> Preview
              </a>
            </>
          ) : (
            <button className="btn btn-success" onClick={() => void handleRunApp()}>
              <Play size={14} /> Run App
            </button>
          )}
          <button
            className="btn"
            onClick={() =>
              void (ws.status === "running" ? api.stopWorkspace(ws.id) : api.restartWorkspace(ws.id)).then(
                setWs
              )
            }
          >
            {ws.status === "running" ? "Stop Sandbox" : "Start Sandbox"}
          </button>
        </div>
      </div>

      {(error || notice) && (
        <div
          style={{
            padding: "6px 14px",
            fontSize: 12,
            background: error ? "#450a0a" : "#0f172a",
            borderBottom: "1px solid var(--border)",
            color: error ? "#fecaca" : "#93c5fd",
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>{error ?? notice}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setNotice(null);
            }}
            style={{ background: "none", border: "none", color: "inherit" }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 3-Column IDE Workspace */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "260px 1fr 370px",
        }}
      >
        {/* Left Sidebar: Explorer + Git */}
        <div
          style={{
            borderRight: "1px solid var(--border)",
            background: "#0f1522",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <div style={{ display: "flex", borderBottom: "1px solid var(--border)" }}>
            <button
              className="btn"
              style={{
                flex: 1,
                borderRadius: 0,
                border: "none",
                background: leftTab === "files" ? "#1e293b" : "transparent",
                justifyContent: "center",
              }}
              onClick={() => setLeftTab("files")}
            >
              <FolderTree size={14} /> Files
            </button>
            <button
              className="btn"
              style={{
                flex: 1,
                borderRadius: 0,
                border: "none",
                background: leftTab === "git" ? "#1e293b" : "transparent",
                justifyContent: "center",
              }}
              onClick={() => setLeftTab("git")}
            >
              <GitCommit size={14} /> Git ({gitStatus?.entries.length ?? 0})
            </button>
          </div>

          {leftTab === "files" ? (
            <div style={{ flex: 1, overflowY: "auto", padding: 8, display: "grid", gap: 6, alignContent: "start" }}>
              <form onSubmit={createNewFile} style={{ display: "flex", gap: 4 }}>
                <input
                  className="input"
                  style={{ padding: "5px 8px", fontSize: 12 }}
                  placeholder="new_file.py"
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                />
                <button className="btn" type="submit" title="Create file" style={{ padding: "5px 8px" }}>
                  <FilePlus size={14} />
                </button>
                <button
                  className="btn"
                  type="button"
                  onClick={() => void refreshFilesAndGit()}
                  title="Refresh"
                  style={{ padding: "5px 8px" }}
                >
                  <RefreshCw size={14} />
                </button>
              </form>

              <div style={{ fontSize: 11, color: "var(--text-muted)", padding: "2px 4px" }}>
                Check box to attach file to AI context
              </div>

              {files
                .filter((f) => f.type === "file")
                .map((file) => (
                  <div
                    key={file.path}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 6px",
                      borderRadius: 6,
                      background: activeFile === file.path ? "#1e293b" : "transparent",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={contextFiles.includes(file.path)}
                      onChange={() => toggleContextFile(file.path)}
                      title="Include in AI context"
                    />
                    <button
                      type="button"
                      onClick={() => void openFile(file.path)}
                      style={{
                        flex: 1,
                        textAlign: "left",
                        background: "none",
                        border: "none",
                        fontSize: 12,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {file.path}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void api.deleteWorkspaceFile(ws.id, file.path).then(refreshFilesAndGit)
                      }
                      style={{ background: "none", border: "none", color: "#9ca3af" }}
                      title="Delete file"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
            </div>
          ) : (
            <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "grid", gap: 10, alignContent: "start" }}>
              <div style={{ display: "flex", gap: 4 }}>
                <input
                  className="input"
                  style={{ fontSize: 12 }}
                  placeholder="New branch name"
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value)}
                />
                <button
                  className="btn"
                  onClick={() => {
                    if (!newBranch.trim()) return;
                    void api.gitCreateBranch(ws.id, newBranch.trim()).then(() => {
                      setNewBranch("");
                      void refreshFilesAndGit();
                    });
                  }}
                >
                  Create
                </button>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Changed Files</div>
                {gitStatus?.entries.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Working tree clean</div>
                ) : (
                  <div style={{ display: "grid", gap: 4 }}>
                    {gitStatus?.entries.map((entry) => (
                      <div
                        key={entry.path}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          fontSize: 12,
                          padding: "4px 6px",
                          background: "#161e2e",
                          borderRadius: 4,
                        }}
                      >
                        <span>
                          <code>{entry.index_status}{entry.worktree_status}</code> {entry.path}
                        </span>
                        <button
                          className="btn"
                          style={{ padding: "2px 6px", fontSize: 11 }}
                          onClick={() =>
                            void api.gitStage(ws.id, [entry.path]).then(refreshFilesAndGit)
                          }
                        >
                          Stage
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                className="btn"
                onClick={() => void api.gitStage(ws.id, ["."]).then(refreshFilesAndGit)}
              >
                Stage All Changes
              </button>

              <textarea
                className="textarea"
                rows={2}
                placeholder="Commit message..."
                value={commitMsg}
                onChange={(e) => setCommitMsg(e.target.value)}
              />
              <button
                className="btn btn-primary"
                disabled={!commitMsg.trim()}
                onClick={() =>
                  void api.gitCommit(ws.id, commitMsg.trim()).then(() => {
                    setCommitMsg("");
                    setNotice("Committed changes");
                    void refreshFilesAndGit();
                  })
                }
              >
                Commit
              </button>

              <div style={{ display: "flex", gap: 6 }}>
                <button
                  className="btn"
                  style={{ flex: 1, justifyContent: "center" }}
                  onClick={() =>
                    void api.gitPull(ws.id).then((r) => {
                      setNotice(r.message);
                      void refreshFilesAndGit();
                    })
                  }
                >
                  Pull
                </button>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, justifyContent: "center" }}
                  onClick={() => setConfirmPushOpen(true)}
                >
                  <Upload size={13} /> Push
                </button>
              </div>

              {confirmPushOpen && (
                <div
                  style={{
                    padding: 8,
                    borderRadius: 6,
                    background: "#451a03",
                    border: "1px solid #f59e0b",
                    fontSize: 12,
                  }}
                >
                  <div>Confirm pushing local commits to origin? (FR-074)</div>
                  <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        setConfirmPushOpen(false);
                        void api
                          .gitPush(ws.id)
                          .then((r) => setNotice(r.message))
                          .catch((e) => setError(e instanceof Error ? e.message : "Push failed"));
                      }}
                    >
                      Confirm Push
                    </button>
                    <button className="btn" onClick={() => setConfirmPushOpen(false)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {gitDiffText && (
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    fontSize: 11,
                    background: "#090d16",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    maxHeight: 180,
                    overflow: "auto",
                  }}
                >
                  {gitDiffText}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* Center: Monaco Editor / Diff Preview + Bottom Terminal/Preview */}
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
          <div style={{ flex: 1.3, minHeight: 0, display: "flex", flexDirection: "column" }}>
            {activeProposal && activeProposal.approval_status === "pending" ? (
              <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 12px",
                    background: "#1e1b4b",
                    borderBottom: "1px solid #4f46e5",
                    fontSize: 12,
                  }}
                >
                  <span>
                    <strong>AI Diff Proposal:</strong> {activeProposal.summary} (
                    {activeProposal.target_files.join(", ")})
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn btn-success" onClick={() => void handleApproveProposal()}>
                      <Check size={14} /> Approve &amp; Apply
                    </button>
                    <button className="btn btn-danger" onClick={() => void handleRejectProposal()}>
                      <X size={14} /> Reject
                    </button>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <DiffEditor
                    height="100%"
                    theme="vs-dark"
                    language={detectLanguage(activeProposal.changes[0]?.path ?? "app.py")}
                    original={activeProposal.changes[0]?.original_content ?? ""}
                    modified={activeProposal.changes[0]?.proposed_content ?? ""}
                    options={{ readOnly: true, minimap: { enabled: false }, fontSize: 13 }}
                  />
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, minHeight: 0 }}>
                <Editor
                  height="100%"
                  theme="vs-dark"
                  path={activeFile ?? "untitled.txt"}
                  language={detectLanguage(activeFile ?? "")}
                  value={editorContent}
                  onChange={(val) => {
                    setEditorContent(val ?? "");
                    setDirty(true);
                  }}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 13,
                    automaticLayout: true,
                    tabSize: 4,
                  }}
                />
              </div>
            )}
          </div>

          <div
            style={{
              flex: 0.9,
              minHeight: 180,
              borderTop: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div style={{ display: "flex", background: "#111827", borderBottom: "1px solid var(--border)" }}>
              <button
                className="btn"
                style={{
                  borderRadius: 0,
                  border: "none",
                  background: bottomTab === "terminal" ? "#1e293b" : "transparent",
                }}
                onClick={() => setBottomTab("terminal")}
              >
                <TerminalIcon size={14} /> Terminal
              </button>
              <button
                className="btn"
                style={{
                  borderRadius: 0,
                  border: "none",
                  background: bottomTab === "preview" ? "#1e293b" : "transparent",
                }}
                onClick={() => setBottomTab("preview")}
              >
                <Globe size={14} /> App Preview {previewUrl ? "(Live)" : ""}
              </button>
            </div>

            <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
              <div
                style={{
                  display: bottomTab === "terminal" ? "flex" : "none",
                  flexDirection: "column",
                  height: "100%",
                }}
              >
                <TerminalPanel ref={terminalRef} workspaceId={ws.id} />
              </div>
              {bottomTab === "preview" &&
                (tokenizedPreviewUrl ? (
                  <iframe
                    title="ATHEON Workspace App Preview"
                    src={tokenizedPreviewUrl}
                    style={{ width: "100%", height: "100%", border: "none", background: "#ffffff" }}
                  />
                ) : (
                  <div style={{ padding: 20, fontSize: 13, color: "var(--text-muted)" }}>
                    Click <strong>Run App</strong> in the top toolbar to launch and preview your
                    application on an isolated preview origin.
                  </div>
                ))}
            </div>
          </div>
        </div>

        {/* Right Panel: Repository-Aware AI Assistant */}
        <div
          style={{
            borderLeft: "1px solid var(--border)",
            background: "#0f1522",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: "10px 12px",
              borderBottom: "1px solid var(--border)",
              display: "grid",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Bot size={16} color="#60a5fa" />
              <strong style={{ fontSize: 14 }}>ATHEON AI Assistant</strong>
            </div>
            <select
              className="select"
              style={{ fontSize: 12 }}
              value={selectedProviderId}
              onChange={(e) => setSelectedProviderId(e.target.value)}
            >
              <option value="">Platform Default Tier (Offline Mock / Server Key)</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  BYOK: {p.provider} / {p.model}
                </option>
              ))}
            </select>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              Context:{" "}
              {contextFiles.length > 0
                ? contextFiles.join(", ")
                : activeFile
                  ? `${activeFile} (auto-attached)`
                  : "none selected"}
              {!selectedProviderId && providers.length === 0 && (
                <div style={{ marginTop: 4, color: "#fbbf24" }}>
                  Tip: Add a Gemini, OpenAI, Groq, or Ollama key in Dashboard → AI Providers for real code generation.
                </div>
              )}
            </div>
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "grid", gap: 10, alignContent: "start" }}>
            {messages.length === 0 && (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Select repository files in the Explorer, then ask AI to explain code or propose
                an edit. All proposed changes open in Monaco Diff view for your approval.
              </div>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: m.role === "user" ? "#1e293b" : "#161e2e",
                  border: "1px solid var(--border)",
                  fontSize: 13,
                  whiteSpace: "pre-wrap",
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4, color: "#93c5fd" }}>
                  {m.role === "user" ? "You" : "ATHEON AI"}
                </div>
                {m.content}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSendAI}
            style={{
              padding: 10,
              borderTop: "1px solid var(--border)",
              display: "grid",
              gap: 8,
            }}
          >
            <textarea
              className="textarea"
              rows={3}
              placeholder="Ask about selected files or request a code change..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <button className="btn btn-primary" type="submit" disabled={aiBusy} style={{ justifyContent: "center" }}>
              <Send size={14} /> {aiBusy ? "Thinking..." : "Send to AI"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

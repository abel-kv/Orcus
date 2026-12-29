import React, { useEffect, useRef, useState } from "react";
import Editor, { DiffEditor } from "@monaco-editor/react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  ChevronDown,
  Compass,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FilePlus,
  Files,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Globe,
  History,
  Lock,
  Package,
  PanelLeft,
  Play,
  RefreshCw,
  Save,
  Search,
  Send,
  Sliders,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import { api, getStoredToken } from "../api/client";
import { ThemeToggleButton, useTheme } from "../lib/theme";
import type {
  AICommitMessageResponse,
  AIConflictExplainResponse,
  AIDiffProposal,
  AIMessage,
  AIOnboardingResponse,
  AIProjectRunDiagnoseResponse,
  AIProjectRunPlan,
  AIProviderConfig,
  GitConflictFile,
  GitStatus,
  PullRequest,
  RepoBranch,
  RepoCommit,
  Repository,
  Workspace,
  WorkspaceFileEntry,
  WorkspaceProjectServiceStatus,
  WorkspaceSearchMatch,
} from "../types";
import { TerminalPanel, type TerminalPanelHandle } from "./TerminalPanel";

interface CloudIdeViewProps {
  workspace: Workspace;
  repo?: Repository;
  onBack: () => void;
}

const LANGUAGE_OPTIONS: { id: string; label: string; ext: string; starter: string }[] = [
  { id: "python", label: "Python", ext: "py", starter: 'print("Hello from Python!")\n' },
  { id: "javascript", label: "JavaScript", ext: "js", starter: 'console.log("Hello from JavaScript!");\n' },
  { id: "typescript", label: "TypeScript", ext: "ts", starter: 'const greeting: string = "Hello from TypeScript!";\nconsole.log(greeting);\n' },
  { id: "java", label: "Java", ext: "java", starter: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from Java!");\n    }\n}\n' },
  { id: "c", label: "C", ext: "c", starter: '#include <stdio.h>\n\nint main() {\n    printf("Hello from C!\\n");\n    return 0;\n}\n' },
  { id: "cpp", label: "C++", ext: "cpp", starter: '#include <iostream>\n\nint main() {\n    std::cout << "Hello from C++!" << std::endl;\n    return 0;\n}\n' },
  { id: "go", label: "Go", ext: "go", starter: 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello from Go!")\n}\n' },
  { id: "rust", label: "Rust", ext: "rs", starter: 'fn main() {\n    println!("Hello from Rust!");\n}\n' },
  { id: "php", label: "PHP", ext: "php", starter: '<?php\necho "Hello from PHP!\\n";\n' },
  { id: "ruby", label: "Ruby", ext: "rb", starter: 'puts "Hello from Ruby!"\n' },
  { id: "html", label: "HTML", ext: "html", starter: '<!doctype html>\n<html>\n  <body>\n    <h1>Hello from HTML!</h1>\n  </body>\n</html>\n' },
  { id: "css", label: "CSS", ext: "css", starter: 'body {\n  font-family: system-ui, sans-serif;\n}\n' },
  { id: "json", label: "JSON", ext: "json", starter: '{\n  "name": "ORCUS-project"\n}\n' },
  { id: "markdown", label: "Markdown", ext: "md", starter: '# Notes\n' },
  { id: "shell", label: "Shell (sh/bash)", ext: "sh", starter: '#!/usr/bin/env sh\necho "Hello from Shell!"\n' },
  { id: "powershell", label: "PowerShell", ext: "ps1", starter: 'Write-Output "Hello from PowerShell!"\n' },
  { id: "sql", label: "SQL", ext: "sql", starter: 'SELECT 1;\n' },
  { id: "yaml", label: "YAML", ext: "yml", starter: 'version: 1\n' },
  { id: "plaintext", label: "Plain Text", ext: "txt", starter: '' },
];

const THEME_OPTIONS: { id: "orcus-quiet" | "vs-dark" | "vs" | "hc-black"; label: string }[] = [
  { id: "orcus-quiet", label: "ORCUS Quiet" },
  { id: "vs-dark", label: "Dark+ (VS Code)" },
  { id: "vs", label: "Light+" },
  { id: "hc-black", label: "High Contrast" },
];

function detectLanguage(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) return "javascript";
  if (lower.endsWith(".java")) return "java";
  if (lower.endsWith(".c") || lower.endsWith(".h")) return "c";
  if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".cxx") || lower.endsWith(".hpp")) return "cpp";
  if (lower.endsWith(".cs")) return "csharp";
  if (lower.endsWith(".go")) return "go";
  if (lower.endsWith(".rs")) return "rust";
  if (lower.endsWith(".php")) return "php";
  if (lower.endsWith(".rb")) return "ruby";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return "css";
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".sh") || lower.endsWith(".bash")) return "shell";
  if (lower.endsWith(".ps1")) return "powershell";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".yml") || lower.endsWith(".yaml")) return "yaml";
  if (lower.endsWith(".xml") || lower.endsWith(".svg")) return "xml";
  if (lower.endsWith("dockerfile")) return "dockerfile";
  return "plaintext";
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
          Ã¢â‚¬Â¢ {line.slice(2)}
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

export const CloudIdeView: React.FC<CloudIdeViewProps> = ({
  workspace: initialWorkspace,
  repo,
  onBack,
}) => {
  const { theme } = useTheme();
  const [ws, setWs] = useState<Workspace>(initialWorkspace);
  const [files, setFiles] = useState<WorkspaceFileEntry[]>([]);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState<string>("");
  const [dirty, setDirty] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
  const [editorTheme, setEditorTheme] = useState<"orcus-quiet" | "vs-dark" | "vs" | "hc-black">(
    theme === "light" ? "vs" : "orcus-quiet"
  );

  useEffect(() => {
    setEditorTheme(theme === "light" ? "vs" : "orcus-quiet");
  }, [theme]);
  const [editorMode, setEditorMode] = useState<"code" | "preview">("code");
  const [newFilePath, setNewFilePath] = useState("");
  const [leftTab, setLeftTab] = useState<"files" | "search" | "git" | "onboard" | "settings">("files");
  const [bottomTab, setBottomTab] = useState<"terminal" | "ports" | "run-project">("terminal");
  const [chatOpen, setChatOpen] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [runMenuOpen, setRunMenuOpen] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<WorkspaceSearchMatch[]>([]);
  const [searching, setSearching] = useState(false);

  // Git & PR state
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [gitDiffText, setGitDiffText] = useState("");
  const [branches, setBranches] = useState<RepoBranch[]>([]);
  const [commits, setCommits] = useState<RepoCommit[]>([]);
  const [conflicts, setConflicts] = useState<GitConflictFile[]>([]);
  const [pullRequests, setPullRequests] = useState<PullRequest[]>([]);
  const [commitMsg, setCommitMsg] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [mergeSourceBranch, setMergeSourceBranch] = useState("");
  const [prTitle, setPrTitle] = useState("");
  const [prDescription, setPrDescription] = useState("");
  const [prSourceBranch, setPrSourceBranch] = useState("");
  const [prTargetBranch, setPrTargetBranch] = useState("main");
  const [confirmPushOpen, setConfirmPushOpen] = useState(false);

  // AI Git & Onboarding state
  const [aiCommitInfo, setAiCommitInfo] = useState<AICommitMessageResponse | null>(null);
  const [aiConflictHelp, setAiConflictHelp] = useState<AIConflictExplainResponse | null>(null);
  const [commitSummary, setCommitSummary] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState<AIOnboardingResponse | null>(null);
  const [intelBusy, setIntelBusy] = useState(false);

  // Cloud resources & dependency install
  const [cpuLimit, setCpuLimit] = useState<number>(initialWorkspace.resource_limits?.cpu_limit ?? 1.0);
  const [memoryMb, setMemoryMb] = useState<number>(initialWorkspace.resource_limits?.memory_limit ?? 1024);
  const [storageMb, setStorageMb] = useState<number>(initialWorkspace.resource_limits?.storage_limit ?? 2048);
  const [installingDeps, setInstallingDeps] = useState(false);

  // Preview / Ports state
  const [previewPort, setPreviewPort] = useState<number | null>(initialWorkspace.preview_port ?? null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    initialWorkspace.preview_port ? `/api/preview/${initialWorkspace.preview_subdomain}/` : null
  );
  const [appPreviewTabOpen, setAppPreviewTabOpen] = useState(false);
  const [appPreviewTabActive, setAppPreviewTabActive] = useState(false);
  const [appPreviewReloadKey, setAppPreviewReloadKey] = useState(0);
  const isDockerMode =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_DOCKER_MODE === "true";
  const [useProxyPreview, setUseProxyPreview] = useState<boolean>(false);

  // AI Project Runner state
  const [runPlan, setRunPlan] = useState<AIProjectRunPlan | null>(null);
  const [runPlanLoading, setRunPlanLoading] = useState(false);
  const [projectInstallEnabled, setProjectInstallEnabled] = useState(true);
  const [projectLaunching, setProjectLaunching] = useState(false);
  const [projectServices, setProjectServices] = useState<WorkspaceProjectServiceStatus[]>([]);
  const [projectInstallLogs, setProjectInstallLogs] = useState("");
  const [selectedServiceLog, setSelectedServiceLog] = useState<string>("");
  const [diagnoseBusy, setDiagnoseBusy] = useState(false);
  const [diagnoseResult, setDiagnoseResult] = useState<AIProjectRunDiagnoseResponse | null>(null);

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
  const [languageOverride, setLanguageOverride] = useState<string | null>(null);
  const terminalRef = useRef<TerminalPanelHandle | null>(null);

  async function refreshFilesAndGit() {
    try {
      const filesPromise = api.listWorkspaceFiles(ws.id).then(async (fileList) => {
        setFiles(fileList);
        if (!activeFile) {
          const preferred =
            fileList.find((f) => f.type === "file" && (f.path === "app.py" || f.path === "index.js" || f.path === "index.html" || f.path === "README.md")) ??
            fileList.find((f) => f.type === "file");
          if (preferred) {
            await openFile(preferred.path);
          }
        }
      });

      const gitPromise = Promise.all([
        api.gitStatus(ws.id),
        api.gitDiff(ws.id),
        api.gitBranches(ws.id),
        api.gitCommits(ws.id),
        api.gitConflicts(ws.id),
      ]).then(([status, diff, branchList, commitList, conflictList]) => {
        setGitStatus(status);
        setGitDiffText([diff.staged_diff, diff.diff].filter(Boolean).join("\n"));
        setBranches(branchList);
        setCommits(commitList);
        setConflicts(conflictList);
      });

      if (repo?.id) {
        api.listPullRequests(repo.id).then(setPullRequests).catch(() => {});
      }

      await Promise.all([filesPromise, gitPromise]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspace");
    }
  }

  useEffect(() => {
    void refreshFilesAndGit();
    void api.listAIProviders().then(setProviders).catch(() => {});
  }, [ws.id]);

  // Debounced auto-save
  useEffect(() => {
    if (!autoSave || !dirty || !activeFile) return;
    const timer = window.setTimeout(() => {
      void api
        .writeWorkspaceFile(ws.id, activeFile, editorContent)
        .then(() => {
          setDirty(false);
          setNotice(`Auto-saved ${activeFile}`);
        })
        .catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [autoSave, dirty, activeFile, editorContent, ws.id]);

  async function openFile(path: string) {
    setAppPreviewTabActive(false);
    const lower = path.toLowerCase();
    const isBinaryPreview = lower.endsWith(".pdf") || /\.(png|jpe?g|gif|webp|svg|ico)$/.test(lower);
    if (isBinaryPreview) {
      setActiveFile(path);
      setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
      setEditorContent("");
      setDirty(false);
      setLanguageOverride(null);
      setEditorMode("preview");
      return;
    }
    try {
      const data = await api.readWorkspaceFile(ws.id, path);
      setActiveFile(data.path);
      setOpenTabs((prev) => (prev.includes(data.path) ? prev : [...prev, data.path]));
      setEditorContent(data.content);
      setDirty(false);
      setLanguageOverride(null);
      setEditorMode("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file");
    }
  }

  function closeTab(path: string, e: React.MouseEvent) {
    e.stopPropagation();
    const nextTabs = openTabs.filter((t) => t !== path);
    setOpenTabs(nextTabs);
    if (activeFile === path) {
      const next = nextTabs[nextTabs.length - 1] ?? null;
      if (next) {
        void openFile(next);
      } else {
        setActiveFile(null);
        setEditorContent("");
        setDirty(false);
      }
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

  async function createStarterFile(langId: string) {
    const opt = LANGUAGE_OPTIONS.find((l) => l.id === langId);
    if (!opt) return;
    const baseName = opt.id === "java" ? "Main" : opt.id === "html" ? "index" : "main";
    let candidate = `${baseName}.${opt.ext}`;
    const existingNames = new Set(files.map((f) => f.path));
    let idx = 2;
    while (existingNames.has(candidate)) {
      candidate = `${baseName}_${idx}.${opt.ext}`;
      idx += 1;
    }
    try {
      await api.writeWorkspaceFile(ws.id, candidate, opt.starter);
      await refreshFilesAndGit();
      await openFile(candidate);
      setNotice(`Created ${candidate} (${opt.label})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create starter file");
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const res = await api.searchWorkspaceFiles(ws.id, searchQuery.trim());
      setSearchResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  }

  async function handleInstallDeps() {
    setInstallingDeps(true);
    setError(null);
    try {
      const res = await api.installWorkspaceDeps(ws.id);
      if (res.exit_code === 0) {
        setNotice(res.stdout.trim() || "Dependencies installed");
      } else {
        setError(res.stderr.trim() || "Dependency installation failed");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dependency install failed");
    } finally {
      setInstallingDeps(false);
    }
  }

  async function handleSaveResources(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const updated = await api.updateWorkspaceResources(ws.id, {
        cpu_limit: cpuLimit,
        memory_limit: memoryMb,
        storage_limit: storageMb,
      });
      setWs(updated);
      setNotice(`Updated Codespace resources: ${cpuLimit} vCPU, ${memoryMb} MB RAM, ${storageMb} MB storage`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update resources");
    }
  }

  async function handleTogglePreviewVisibility() {
    setError(null);
    try {
      const updated = await api.setPreviewVisibility(ws.id, !ws.preview_public);
      setWs(updated);
      setNotice(`Preview URL is now ${updated.preview_public ? "Public (shareable)" : "Private (authenticated)"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update preview visibility");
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
      const effectiveLang = languageOverride ?? detectLanguage(activeFile);
      const stem = activeFile.replace(/\.[^/.]+$/, "");
      let cmd: string | null = null;

      switch (effectiveLang) {
        case "python":
          cmd = `python "${activeFile}"`;
          break;
        case "javascript":
          cmd = `node "${activeFile}"`;
          break;
        case "typescript":
          cmd = `npx tsx "${activeFile}"`;
          break;
        case "java":
          cmd = `java "${activeFile}"`;
          break;
        case "c":
          cmd = `gcc "${activeFile}" -o "${stem}.exe"; if ($LASTEXITCODE -eq 0) { & ".\\${stem}.exe" }`;
          break;
        case "cpp":
          cmd = `g++ "${activeFile}" -o "${stem}.exe"; if ($LASTEXITCODE -eq 0) { & ".\\${stem}.exe" }`;
          break;
        case "go":
          cmd = `go run "${activeFile}"`;
          break;
        case "rust":
          cmd = `rustc "${activeFile}" -o "${stem}.exe"; if ($LASTEXITCODE -eq 0) { & ".\\${stem}.exe" }`;
          break;
        case "php":
          cmd = `php "${activeFile}"`;
          break;
        case "ruby":
          cmd = `ruby "${activeFile}"`;
          break;
        case "powershell":
          cmd = `powershell -File "${activeFile}"`;
          break;
        case "shell":
          cmd = `sh "${activeFile}"`;
          break;
        case "html":
          await handleRunApp();
          return;
        default:
          cmd = ws.runtime === "node" ? `node "${activeFile}"` : `python "${activeFile}"`;
          break;
      }

      setBottomTab("terminal");
      if (cmd) {
        await terminalRef.current?.runCommand(cmd);
      }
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
      setPreviewPort(res.preview_port ?? null);
      setPreviewUrl(res.preview_url);
      setAppPreviewTabOpen(true);
      setAppPreviewTabActive(true);
      setAppPreviewReloadKey((k) => k + 1);
      setNotice(`Port forwarded on ${res.preview_subdomain}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run application");
    }
  }

  async function handleStopApp() {
    try {
      await api.stopWorkspaceApp(ws.id);
      setPreviewPort(null);
      setPreviewUrl(null);
      setProjectServices([]);
      setNotice("Forwarded port stopped");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop preview");
    }
  }

  useEffect(() => {
    const anyRunning = projectServices.some((s) => s.status === "running");
    if (!anyRunning) return;
    const timer = window.setInterval(async () => {
      try {
        const statusRes = await api.getWorkspaceProjectStatus(ws.id);
        setProjectServices(statusRes.services);
        if (statusRes.preview_url) {
          setPreviewPort(statusRes.preview_port ?? null);
          setPreviewUrl(statusRes.preview_url);
        }
      } catch {
        // ignore transient polling error
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [projectServices, ws.id]);

  async function handleAnalyzeProjectRun() {
    setError(null);
    setDiagnoseResult(null);
    setBottomTab("run-project");
    setRunPlanLoading(true);
    try {
      const plan = await api.aiProjectRunPlan(ws.id, selectedProviderId || null);
      setRunPlan(plan);
      setNotice(`AI Run Plan ready: ${plan.project_type}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze project for running");
    } finally {
      setRunPlanLoading(false);
    }
  }

  async function handleLaunchProject(overridePlan?: AIProjectRunPlan) {
    const plan = overridePlan ?? runPlan;
    if (!plan || plan.services.length === 0) {
      await handleAnalyzeProjectRun();
      return;
    }
    setError(null);
    setDiagnoseResult(null);
    setProjectLaunching(true);
    setBottomTab("run-project");
    try {
      if (dirty && activeFile) {
        await api.writeWorkspaceFile(ws.id, activeFile, editorContent);
        setDirty(false);
      }
      const res = await api.runWorkspaceProject(ws.id, {
        install: projectInstallEnabled,
        install_commands: plan.install_commands,
        services: plan.services.map((s) => ({
          name: s.name,
          cwd: s.cwd || ".",
          command: s.command,
          is_primary_preview: s.is_primary_preview,
        })),
      });
      setProjectInstallLogs(res.install_logs);
      setProjectServices(res.services);
      if (res.services.length > 0) {
        setSelectedServiceLog(res.services[0].name);
      }
      setPreviewPort(res.preview_port ?? null);
      setPreviewPort(res.preview_port ?? null);
      setPreviewUrl(res.preview_url);
      if (res.preview_url) {
        setAppPreviewTabOpen(true);
        setAppPreviewTabActive(true);
        setAppPreviewReloadKey((k) => k + 1);
      }
      setNotice(
        res.running
          ? `Project running (${res.services.filter((s) => s.status === "running").length}/${res.services.length} services active)`
          : "Project started Ã¢â‚¬â€ check service logs below"
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to launch project");
    } finally {
      setProjectLaunching(false);
    }
  }

  async function handleStopProject() {
    setError(null);
    try {
      await api.stopWorkspaceProject(ws.id);
      setProjectServices([]);
      setPreviewPort(null);
      setPreviewUrl(null);
      setAppPreviewTabOpen(false);
      setAppPreviewTabActive(false);
      setNotice("All project services stopped");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop project");
    }
  }

  async function handleDiagnoseService(svc: WorkspaceProjectServiceStatus) {
    setError(null);
    setDiagnoseBusy(true);
    try {
      const res = await api.aiDiagnoseProjectRun(ws.id, {
        service_name: svc.name,
        command: svc.command,
        logs: svc.logs || projectInstallLogs || "Process exited with no output.",
        provider_config_id: selectedProviderId || null,
      });
      setDiagnoseResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI diagnosis failed");
    } finally {
      setDiagnoseBusy(false);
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
        `AI response via ${res.provider}/${res.model} (${res.credential_source}) Ã¢â‚¬Â¢ ${res.input_tokens + res.output_tokens} tokens`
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

  async function handleAICommitMessage() {
    setIntelBusy(true);
    setError(null);
    try {
      const res = await api.aiCommitMessage(ws.id, selectedProviderId || null);
      setCommitMsg(res.commit_message);
      setAiCommitInfo(res);
      setNotice("AI generated commit message Ã¢â‚¬â€ review and click Commit to approve");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate commit message");
    } finally {
      setIntelBusy(false);
    }
  }

  async function handleAIExplainConflict(path: string) {
    setIntelBusy(true);
    setError(null);
    try {
      const res = await api.aiExplainConflict(ws.id, path, selectedProviderId || null);
      setAiConflictHelp(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze conflict");
    } finally {
      setIntelBusy(false);
    }
  }

  async function handleAISummarizeCommits() {
    setIntelBusy(true);
    setError(null);
    try {
      const res = await api.aiSummarizeCommits(ws.id, selectedProviderId || null);
      setCommitSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to summarize commits");
    } finally {
      setIntelBusy(false);
    }
  }

  async function handleAIGeneratePR() {
    const src = prSourceBranch.trim() || gitStatus?.branch || "main";
    const dst = prTargetBranch.trim() || "main";
    setIntelBusy(true);
    setError(null);
    try {
      const res = await api.aiGeneratePRDescription(ws.id, src, dst, selectedProviderId || null);
      setPrTitle(res.title);
      setPrDescription(res.description);
      setPrSourceBranch(src);
      setNotice("AI generated PR title & description");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate PR description");
    } finally {
      setIntelBusy(false);
    }
  }

  async function handleRunOnboarding() {
    setLeftTab("onboard");
    setIntelBusy(true);
    setError(null);
    try {
      const res = await api.aiOnboardProject(ws.id, selectedProviderId || null);
      setOnboarding(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Project onboarding failed");
    } finally {
      setIntelBusy(false);
    }
  }

  const token = getStoredToken() || "";
  const proxyPreviewUrl = previewUrl
    ? ws.preview_public
      ? previewUrl
      : `${previewUrl}?token=${encodeURIComponent(token)}`
    : null;
  const portPublished = Boolean(previewPort && (!isDockerMode || (previewPort >= 8001 && previewPort <= 8010)));
  const tokenizedPreviewUrl =
    !useProxyPreview && previewPort && portPublished
      ? `http://${window.location.hostname}:${previewPort}/`
      : proxyPreviewUrl;
  const activeLanguage = languageOverride ?? detectLanguage(activeFile ?? "");
  const activeLangLabel =
    LANGUAGE_OPTIONS.find((l) => l.id === activeLanguage)?.label ?? activeLanguage;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
        background: "var(--bg)",
        color: "var(--text)",
      }}
    >
      {/* Quiet Focus Single-Row Top Bar */}
      <header
        style={{
          height: 44,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "0 14px",
          background: "var(--bg-elevated)",
          borderBottom: "1px solid var(--border)",
          fontSize: 12,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <button
            type="button"
            onClick={onBack}
            style={{
              height: 28,
              padding: "0 8px",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "var(--text-muted)",
              fontSize: 12,
            }}
          >
            <ArrowLeft size={13} /> Repositories
          </button>
          <span style={{ width: 1, height: 16, background: "var(--border)" }} aria-hidden="true" />
          <span style={{ color: "var(--text)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {repo?.name ?? "Workspace"}
          </span>
          <span style={{ fontFamily: "monospace", fontSize: 11, color: "var(--dim)" }}>
            ORCUS Ã‚Â· {ws.preview_subdomain}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {dirty && (
            <button
              type="button"
              onClick={() => void saveCurrentFile()}
              style={{
                height: 28,
                padding: "0 8px",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                borderRadius: 6,
                border: "none",
                background: "rgba(30, 41, 59, 0.8)",
                color: "var(--text)",
                fontSize: 12,
              }}
            >
              <Save size={13} /> Save *
            </button>
          )}
          <button
            type="button"
            style={{
              height: 28,
              width: 28,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: explorerOpen ? "rgba(30, 41, 59, 0.8)" : "transparent",
              color: explorerOpen ? "var(--text)" : "var(--text-muted)",
            }}
            onClick={() => setExplorerOpen((v) => !v)}
            title="Toggle Explorer"
            aria-label="Toggle Explorer"
          >
            <PanelLeft size={14} />
          </button>
          <button
            type="button"
            style={{
              height: 28,
              padding: "0 8px",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "var(--text-muted)",
              fontSize: 12,
            }}
            onClick={() => void handleInstallDeps()}
            disabled={installingDeps}
            title="Install requirements.txt or package.json dependencies"
          >
            <Package size={14} /> {installingDeps ? "Installing..." : "Install"}
          </button>
          {previewUrl ? (
            <>
              <button
                type="button"
                style={{
                  height: 28,
                  padding: "0 8px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  borderRadius: 6,
                  border: "none",
                  background: "rgba(30, 41, 59, 0.8)",
                  color: "#fca5a5",
                  fontSize: 12,
                }}
                onClick={() => void handleStopApp()}
              >
                <Square size={12} /> Stop
              </button>
              <a
                href={tokenizedPreviewUrl ?? "#"}
                target="_blank"
                rel="noreferrer"
                style={{
                  height: 28,
                  padding: "0 8px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  borderRadius: 6,
                  textDecoration: "none",
                  color: "var(--text)",
                  fontSize: 12,
                }}
              >
                <ExternalLink size={12} /> Preview
              </a>
            </>
          ) : (
            <button
              type="button"
              style={{
                height: 28,
                padding: "0 8px",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                borderRadius: 6,
                border: "none",
                background: "transparent",
                color: "var(--text-muted)",
                fontSize: 12,
              }}
              onClick={() => void handleRunApp()}
            >
              <Globe size={14} /> Ports
            </button>
          )}
          <button
            type="button"
            style={{
              height: 28,
              width: 28,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: terminalOpen ? "rgba(30, 41, 59, 0.8)" : "transparent",
              color: terminalOpen ? "var(--text)" : "var(--text-muted)",
            }}
            onClick={() => setTerminalOpen((v) => !v)}
            title="Toggle Terminal"
            aria-label="Toggle Terminal"
          >
            <TerminalIcon size={14} />
          </button>
          <button
            type="button"
            style={{
              height: 28,
              padding: "0 8px",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              borderRadius: 6,
              border: "none",
              background: chatOpen ? "var(--bg-panel)" : "transparent",
              color: chatOpen ? "var(--text)" : "var(--text-muted)",
              fontSize: 12,
            }}
            onClick={() => setChatOpen((v) => !v)}
            title="Toggle AI Chat Panel"
          >
            <Bot size={14} /> Chat
          </button>

          <ThemeToggleButton compact />

          <span style={{ width: 1, height: 16, background: "var(--border)", margin: "0 2px" }} aria-hidden="true" />

          {/* Single high-contrast White/Black Run Split Button */}
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => void handleRunActiveFile()}
              disabled={!activeFile || runningFile}
              title="Save and execute the active editor file in the sandbox terminal"
              style={{
                height: 28,
                padding: "0 11px",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                borderRadius: "6px 0 0 6px",
                border: "none",
                background: "var(--text)",
                color: "var(--bg)",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <Play size={12} />
              <span>{runningFile ? "Running..." : "Run"}</span>
            </button>
            <button
              type="button"
              aria-label="More run options"
              onClick={() => setRunMenuOpen((v) => !v)}
              style={{
                height: 28,
                width: 24,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "0 6px 6px 0",
                border: "none",
                borderLeft: "1px solid #d4d4d8",
                background: "var(--text)",
                color: "var(--bg)",
              }}
            >
              <ChevronDown size={12} />
            </button>

            {runMenuOpen && (
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: 34,
                  zIndex: 40,
                  width: 196,
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--bg-panel)",
                  padding: 4,
                  boxShadow: "0 16px 40px rgba(0, 0, 0, 0.75)",
                  display: "grid",
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setRunMenuOpen(false);
                    void handleRunActiveFile();
                  }}
                  style={{
                    width: "100%",
                    padding: "6px 10px",
                    borderRadius: 6,
                    border: "none",
                    background: "transparent",
                    color: "#e4e4e7",
                    fontSize: 12,
                    textAlign: "left",
                  }}
                >
                  Run active file
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunMenuOpen(false);
                    void handleAnalyzeProjectRun();
                  }}
                  style={{
                    width: "100%",
                    padding: "6px 10px",
                    borderRadius: 6,
                    border: "none",
                    background: "transparent",
                    color: "var(--text)",
                    fontSize: 12,
                    fontWeight: 600,
                    textAlign: "left",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Sparkles size={12} />
                  <span>{runPlanLoading ? "Analyzing..." : projectLaunching ? "Launching..." : "Run Project (AI)"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunMenuOpen(false);
                    void handleInstallDeps();
                  }}
                  style={{
                    width: "100%",
                    padding: "6px 10px",
                    borderRadius: 6,
                    border: "none",
                    background: "transparent",
                    color: "#e4e4e7",
                    fontSize: 12,
                    textAlign: "left",
                  }}
                >
                  Install dependencies
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunMenuOpen(false);
                    setExplorerOpen(true);
                    void handleRunOnboarding();
                  }}
                  style={{
                    width: "100%",
                    padding: "6px 10px",
                    borderRadius: 6,
                    border: "none",
                    background: "transparent",
                    color: "#a1a1aa",
                    fontSize: 12,
                    textAlign: "left",
                  }}
                >
                  Project onboarding
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {(error || notice) && (
        <div
          style={{
            padding: "5px 14px",
            fontSize: 12,
            background: error ? "#5a1d1d" : "#0e2942",
            borderBottom: "1px solid var(--border)",
            color: error ? "#f48771" : "#75beff",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{error ?? notice}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setNotice(null);
            }}
            style={{ background: "none", border: "none", color: "inherit", fontSize: 11 }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main VS Code Codespace Workbench */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: explorerOpen
            ? chatOpen
              ? "48px 265px 1fr 340px"
              : "48px 265px 1fr"
            : chatOpen
              ? "48px 0px 1fr 340px"
              : "48px 0px 1fr",
        }}
      >
        {/* 1. Far-Left Activity Bar */}
        <div
          style={{
            background: "var(--bg-elevated)",
            borderRight: "1px solid rgba(30, 41, 59, 0.8)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            paddingTop: 8,
            gap: 4,
          }}
        >
          <button
            type="button"
            title="Explorer"
            onClick={() => setLeftTab("files")}
            style={{
              width: 48,
              height: 44,
              background: "transparent",
              border: "none",
              borderLeft: leftTab === "files" ? "2px solid #0078d4" : "2px solid transparent",
              color: leftTab === "files" ? "var(--text)" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Files size={20} />
          </button>
          <button
            type="button"
            title="Search across workspace"
            onClick={() => setLeftTab("search")}
            style={{
              width: 48,
              height: 44,
              background: "transparent",
              border: "none",
              borderLeft: leftTab === "search" ? "2px solid #0078d4" : "2px solid transparent",
              color: leftTab === "search" ? "var(--text)" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Search size={20} />
          </button>
          <button
            type="button"
            title="Source Control & Pull Requests"
            onClick={() => setLeftTab("git")}
            style={{
              width: 48,
              height: 44,
              position: "relative",
              background: "transparent",
              border: "none",
              borderLeft: leftTab === "git" ? "2px solid #0078d4" : "2px solid transparent",
              color: leftTab === "git" ? "var(--text)" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <GitBranch size={20} />
            {(gitStatus?.entries.length ?? 0) > 0 && (
              <span
                style={{
                  position: "absolute",
                  bottom: 6,
                  right: 8,
                  background: "#0078d4",
                  color: "#fff",
                  borderRadius: 10,
                  fontSize: 10,
                  padding: "0 4px",
                  lineHeight: "14px",
                }}
              >
                {gitStatus?.entries.length}
              </span>
            )}
          </button>
          <button
            type="button"
            title="AI Project Onboarding"
            onClick={() => setLeftTab("onboard")}
            style={{
              width: 48,
              height: 44,
              background: "transparent",
              border: "none",
              borderLeft: leftTab === "onboard" ? "2px solid #0078d4" : "2px solid transparent",
              color: leftTab === "onboard" ? "var(--text)" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Compass size={20} />
          </button>
          <button
            type="button"
            title="Cloud Resources & Settings"
            onClick={() => setLeftTab("settings")}
            style={{
              width: 48,
              height: 44,
              background: "transparent",
              border: "none",
              borderLeft: leftTab === "settings" ? "2px solid #0078d4" : "2px solid transparent",
              color: leftTab === "settings" ? "var(--text)" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Sliders size={20} />
          </button>
          <button
            type="button"
            title="Terminal"
            onClick={() => setBottomTab("terminal")}
            style={{
              width: 48,
              height: 44,
              background: "transparent",
              border: "none",
              borderLeft: "2px solid transparent",
              color: bottomTab === "terminal" ? "var(--text)" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <TerminalIcon size={20} />
          </button>
          <button
            type="button"
            title="Ports / Preview"
            onClick={() => setBottomTab("ports")}
            style={{
              width: 48,
              height: 44,
              background: "transparent",
              border: "none",
              borderLeft: "2px solid transparent",
              color: bottomTab === "ports" ? "var(--text)" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Globe size={20} />
          </button>
          <button
            type="button"
            title="AI Project Runner"
            onClick={() => {
              if (!runPlan && projectServices.length === 0) {
                void handleAnalyzeProjectRun();
              } else {
                setBottomTab("run-project");
              }
            }}
            style={{
              width: 48,
              height: 44,
              background: "transparent",
              border: "none",
              borderLeft: "2px solid transparent",
              color: bottomTab === "run-project" ? "#a78bfa" : "var(--dim)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Sparkles size={20} />
          </button>
        </div>

        {/* 2. Primary Side Bar */}
        <div
          style={{
            borderRight: "1px solid var(--border)",
            background: "var(--bg-elevated)",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: "8px 12px",
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: 0.8,
              color: "#bbbbbb",
              borderBottom: "1px solid var(--border)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>
              {leftTab === "files"
                ? "EXPLORER"
                : leftTab === "search"
                  ? "SEARCH"
                  : leftTab === "git"
                    ? "SOURCE CONTROL"
                    : leftTab === "onboard"
                      ? "AI ONBOARDING"
                      : "CODESPACE RESOURCES"}
            </span>
            <button
              type="button"
              onClick={() => void refreshFilesAndGit()}
              title="Refresh"
              style={{ background: "none", border: "none", color: "#bbbbbb", padding: 2 }}
            >
              <RefreshCw size={13} />
            </button>
          </div>

          {leftTab === "files" && (
            <div style={{ flex: 1, overflowY: "auto", padding: 8, display: "grid", gap: 4, alignContent: "start" }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "var(--text)",
                  padding: "4px 4px 2px",
                }}
              >
                {repo?.name ?? "WORKSPACE"} [{ws.runtime}]
              </div>

              <form onSubmit={createNewFile} style={{ display: "flex", gap: 4, marginBottom: 4 }}>
                <input
                  className="input"
                  style={{
                    padding: "4px 8px",
                    fontSize: 12,
                    background: "var(--bg-panel)",
                    borderColor: "var(--border)",
                  }}
                  placeholder="new_file.py / Main.java"
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                />
                <button
                  className="btn"
                  type="submit"
                  title="Create file"
                  style={{ padding: "4px 8px", background: "var(--bg-panel)", borderColor: "var(--border)" }}
                >
                  <FilePlus size={13} />
                </button>
              </form>

              {files
                .filter((f) => f.type === "file")
                .map((file) => (
                  <div
                    key={file.path}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "3px 6px",
                      borderRadius: 4,
                      background: activeFile === file.path ? "#04395e" : "transparent",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={contextFiles.includes(file.path)}
                      onChange={() => toggleContextFile(file.path)}
                      title="Include in AI context"
                    />
                    <FileCode2 size={13} color="#75beff" />
                    <button
                      type="button"
                      onClick={() => void openFile(file.path)}
                      style={{
                        flex: 1,
                        textAlign: "left",
                        background: "none",
                        border: "none",
                        fontSize: 12,
                        color: activeFile === file.path ? "var(--text)" : "var(--text)",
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
                      style={{ background: "none", border: "none", color: "var(--dim)", padding: 2 }}
                      title="Delete file"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
            </div>
          )}

          {leftTab === "search" && (
            <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "grid", gap: 8, alignContent: "start" }}>
              <form onSubmit={handleSearch} style={{ display: "flex", gap: 4 }}>
                <input
                  className="input"
                  style={{ padding: "5px 8px", fontSize: 12, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                  placeholder="Search text in files..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button className="btn btn-primary" type="submit" style={{ padding: "5px 10px", fontSize: 12 }}>
                  {searching ? "..." : "Find"}
                </button>
              </form>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                {searchResults.length} result{searchResults.length === 1 ? "" : "s"}
              </div>
              {searchResults.map((m, idx) => (
                <button
                  key={`${m.path}-${m.line}-${idx}`}
                  type="button"
                  onClick={() => void openFile(m.path)}
                  style={{
                    textAlign: "left",
                    padding: 6,
                    borderRadius: 4,
                    background: "var(--bg-panel)",
                    border: "1px solid var(--border)",
                    display: "grid",
                    gap: 2,
                  }}
                >
                  <span style={{ fontSize: 11, color: "#75beff", fontWeight: 600 }}>
                    {m.path}:{m.line}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--text)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {m.text}
                  </span>
                </button>
              ))}
            </div>
          )}

          {leftTab === "git" && (
            <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "grid", gap: 10, alignContent: "start" }}>
              <div style={{ display: "grid", gap: 4 }}>
                <label style={{ fontSize: 11, color: "#9ca3af" }}>Current Branch</label>
                <div style={{ display: "flex", gap: 4 }}>
                  <select
                    className="select"
                    style={{ flex: 1, padding: "4px 8px", fontSize: 12, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                    value={gitStatus?.branch ?? "main"}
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
                  {branches.length > 1 && gitStatus?.branch !== "main" && (
                    <button
                      className="btn"
                      title="Delete current branch (after switching)"
                      style={{ padding: "4px 6px", fontSize: 11 }}
                      onClick={() => {
                        const target = branches.find((b) => !b.is_current)?.name;
                        if (!target) return;
                        void api
                          .gitDeleteBranch(ws.id, target)
                          .then((r) => {
                            setNotice(r.message);
                            void refreshFilesAndGit();
                          })
                          .catch((e) => setError(e instanceof Error ? e.message : "Delete failed"));
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", gap: 4 }}>
                <input
                  className="input"
                  style={{ padding: "4px 8px", fontSize: 12, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                  placeholder="new-branch"
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value)}
                />
                <button
                  className="btn"
                  style={{ padding: "4px 8px", fontSize: 12 }}
                  onClick={() => {
                    if (!newBranch.trim()) return;
                    void api.gitCreateBranch(ws.id, newBranch.trim()).then(() => {
                      setNewBranch("");
                      void refreshFilesAndGit();
                    });
                  }}
                >
                  Branch
                </button>
              </div>

              {branches.length > 1 && (
                <div style={{ display: "flex", gap: 4 }}>
                  <select
                    className="select"
                    style={{ flex: 1, padding: "4px 6px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                    value={mergeSourceBranch}
                    onChange={(e) => setMergeSourceBranch(e.target.value)}
                  >
                    <option value="">Merge branch into {gitStatus?.branch}...</option>
                    {branches
                      .filter((b) => !b.is_current)
                      .map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                  </select>
                  <button
                    className="btn"
                    style={{ padding: "4px 8px", fontSize: 11 }}
                    disabled={!mergeSourceBranch}
                    onClick={() =>
                      void api
                        .gitMergeBranch(ws.id, mergeSourceBranch)
                        .then((r) => {
                          if (r.merged) setNotice(r.message);
                          else setError(r.message);
                          void refreshFilesAndGit();
                        })
                        .catch((e) => setError(e instanceof Error ? e.message : "Merge failed"))
                    }
                  >
                    <GitMerge size={12} />
                  </button>
                </div>
              )}

              {conflicts.length > 0 && (
                <div style={{ padding: 8, borderRadius: 6, background: "#18181b", border: "1px solid #a1a1aa", display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    <AlertTriangle size={13} color="#d4d4d8" /> Merge Conflicts ({conflicts.length})
                  </div>
                  {conflicts.map((c) => (
                    <div key={c.path} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
                      <span>{c.path}</span>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button className="btn" style={{ padding: "2px 6px", fontSize: 10 }} onClick={() => void openFile(c.path)}>
                          Edit
                        </button>
                        <button
                          className="btn"
                          style={{ padding: "2px 6px", fontSize: 10 }}
                          onClick={() => void handleAIExplainConflict(c.path)}
                          disabled={intelBusy}
                        >
                          <Sparkles size={10} /> AI Fix
                        </button>
                        <button
                          className="btn btn-success"
                          style={{ padding: "2px 6px", fontSize: 10 }}
                          onClick={() =>
                            void api
                              .gitResolveConflict(ws.id, c.path, activeFile === c.path ? editorContent : c.content)
                              .then((r) => {
                                setNotice(r.message);
                                setAiConflictHelp(null);
                                void refreshFilesAndGit();
                              })
                          }
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                  {aiConflictHelp && (
                    <div style={{ padding: 6, borderRadius: 4, background: "#1e1b4b", fontSize: 11, display: "grid", gap: 4 }}>
                      <div>{aiConflictHelp.explanation}</div>
                      <button
                        className="btn btn-success"
                        style={{ padding: "3px 6px", fontSize: 10, justifyContent: "center" }}
                        onClick={() =>
                          void api
                            .gitResolveConflict(ws.id, aiConflictHelp.path, aiConflictHelp.suggested_content)
                            .then((r) => {
                              setNotice(r.message);
                              setAiConflictHelp(null);
                              void refreshFilesAndGit();
                            })
                        }
                      >
                        Apply AI Resolution
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>
                  Changes ({gitStatus?.entries.length ?? 0})
                </div>
                {(gitStatus?.entries ?? []).map((entry) => (
                  <div
                    key={entry.path}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: 12,
                      padding: "3px 0",
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                      <code>
                        {entry.index_status}
                        {entry.worktree_status}
                      </code>{" "}
                      {entry.path}
                    </span>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button
                        className="btn"
                        style={{ padding: "2px 6px", fontSize: 11 }}
                        onClick={() => void api.gitStage(ws.id, [entry.path]).then(refreshFilesAndGit)}
                      >
                        Stage
                      </button>
                      <button
                        className="btn"
                        style={{ padding: "2px 6px", fontSize: 11 }}
                        onClick={() => void api.gitUnstage(ws.id, [entry.path]).then(refreshFilesAndGit)}
                      >
                        Unstage
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ display: "flex", gap: 4 }}>
                  <input
                    className="input"
                    style={{ flex: 1, padding: "4px 8px", fontSize: 12, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                    placeholder="Commit message"
                    value={commitMsg}
                    onChange={(e) => setCommitMsg(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: "4px 8px", fontSize: 11, background: "#1e1b4b", borderColor: "#4f46e5" }}
                    onClick={() => void handleAICommitMessage()}
                    disabled={intelBusy}
                    title="Analyze diff and generate commit message with AI"
                  >
                    <Sparkles size={12} /> AI
                  </button>
                </div>
                {aiCommitInfo && (
                  <div style={{ fontSize: 11, color: "#93c5fd", background: "#0e2942", padding: 6, borderRadius: 4 }}>
                    {aiCommitInfo.rationale}
                  </div>
                )}
                <button
                  className="btn btn-primary"
                  style={{ justifyContent: "center", padding: "5px 8px", fontSize: 12 }}
                  onClick={() => {
                    if (!commitMsg.trim()) return;
                    void api
                      .gitCommit(ws.id, commitMsg.trim())
                      .then((r) => {
                        setNotice(r.message);
                        setCommitMsg("");
                        setAiCommitInfo(null);
                        void refreshFilesAndGit();
                      })
                      .catch((e) => setError(e instanceof Error ? e.message : "Commit failed"));
                  }}
                >
                  Approve &amp; Commit
                </button>
              </div>

              <div style={{ display: "flex", gap: 4 }}>
                <button
                  className="btn"
                  style={{ flex: 1, justifyContent: "center", fontSize: 11, padding: "4px 6px" }}
                  onClick={() =>
                    void api.gitFetch(ws.id).then((r) => {
                      setNotice(r.message);
                      void refreshFilesAndGit();
                    })
                  }
                >
                  <Download size={11} /> Fetch
                </button>
                <button
                  className="btn"
                  style={{ flex: 1, justifyContent: "center", fontSize: 11, padding: "4px 6px" }}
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
                  style={{ flex: 1, justifyContent: "center", fontSize: 11, padding: "4px 6px" }}
                  onClick={() => setConfirmPushOpen(true)}
                >
                  <Upload size={11} /> Push
                </button>
              </div>

              {confirmPushOpen && (
                <div
                  style={{
                    padding: 8,
                    borderRadius: 6,
                    background: "#18181b",
                    border: "1px solid #a1a1aa",
                    fontSize: 12,
                  }}
                >
                  <div>Confirm pushing local commits to origin?</div>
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

              {/* Pull Requests */}
              {repo?.id && (
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8, display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
                    <GitPullRequest size={12} color="#75beff" /> Pull Requests ({pullRequests.length})
                  </div>
                  <input
                    className="input"
                    style={{ padding: "4px 8px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                    placeholder="PR title"
                    value={prTitle}
                    onChange={(e) => setPrTitle(e.target.value)}
                  />
                  <div style={{ display: "flex", gap: 4 }}>
                    <input
                      className="input"
                      style={{ padding: "4px 6px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                      placeholder="from branch"
                      value={prSourceBranch}
                      onChange={(e) => setPrSourceBranch(e.target.value)}
                    />
                    <input
                      className="input"
                      style={{ padding: "4px 6px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                      placeholder="to (main)"
                      value={prTargetBranch}
                      onChange={(e) => setPrTargetBranch(e.target.value)}
                    />
                  </div>
                  <textarea
                    className="textarea"
                    rows={2}
                    style={{ padding: "4px 6px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                    placeholder="PR description (or click AI Generate)"
                    value={prDescription}
                    onChange={(e) => setPrDescription(e.target.value)}
                  />
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ fontSize: 11, padding: "4px 8px", background: "#1e1b4b", borderColor: "#4f46e5" }}
                      onClick={() => void handleAIGeneratePR()}
                      disabled={intelBusy}
                    >
                      <Sparkles size={11} /> AI PR
                    </button>
                    <button
                      className="btn"
                      style={{ flex: 1, fontSize: 11, justifyContent: "center", padding: "4px 8px" }}
                      onClick={() => {
                        if (!prTitle.trim() || !prSourceBranch.trim()) return;
                        void api
                          .createPullRequest(repo.id, {
                            title: prTitle.trim(),
                            description: prDescription.trim(),
                            source_branch: prSourceBranch.trim(),
                            target_branch: prTargetBranch.trim() || "main",
                          })
                          .then(() => {
                            setPrTitle("");
                            setPrDescription("");
                            setNotice("Pull request created");
                            void refreshFilesAndGit();
                          })
                          .catch((e) => setError(e instanceof Error ? e.message : "PR creation failed"));
                      }}
                    >
                      Create Pull Request
                    </button>
                  </div>
                  {pullRequests.map((pr) => (
                    <div
                      key={pr.id}
                      style={{
                        padding: 6,
                        borderRadius: 4,
                        background: "var(--bg-panel)",
                        border: "1px solid var(--border)",
                        fontSize: 11,
                        display: "grid",
                        gap: 4,
                      }}
                    >
                      <div>
                        <strong>{pr.title}</strong>{" "}
                        <span className="badge">{pr.status}</span>
                      </div>
                      <div style={{ color: "var(--text-muted)" }}>
                        {pr.source_branch} Ã¢â€ â€™ {pr.target_branch}
                      </div>
                      {pr.status === "open" && (
                        <div style={{ display: "flex", gap: 4 }}>
                          <button
                            className="btn btn-success"
                            style={{ padding: "2px 6px", fontSize: 10 }}
                            onClick={() =>
                              void api
                                .mergePullRequest(repo.id, pr.id)
                                .then(() => {
                                  setNotice(`Merged PR: ${pr.title}`);
                                  void refreshFilesAndGit();
                                })
                                .catch((e) => setError(e instanceof Error ? e.message : "Merge failed"))
                            }
                          >
                            Merge PR
                          </button>
                          <button
                            className="btn"
                            style={{ padding: "2px 6px", fontSize: 10 }}
                            onClick={() =>
                              void api.closePullRequest(repo.id, pr.id).then(refreshFilesAndGit)
                            }
                          >
                            Close
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Commit Graph & History */}
              <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8, display: "grid", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
                    <History size={12} color="#75beff" /> Commit Graph ({commits.length})
                  </span>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: "2px 6px", fontSize: 10, background: "#1e1b4b", borderColor: "#4f46e5" }}
                    onClick={() => void handleAISummarizeCommits()}
                    disabled={intelBusy}
                  >
                    <Sparkles size={10} /> Summarize
                  </button>
                </div>
                {commitSummary && (
                  <div style={{ padding: 6, borderRadius: 4, background: "#0e2942", fontSize: 11, whiteSpace: "pre-wrap" }}>
                    {commitSummary}
                  </div>
                )}
                {commits.slice(0, 8).map((c, idx) => (
                  <div
                    key={c.sha}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 11,
                      padding: "2px 0",
                      borderLeft: "2px solid #0078d4",
                      paddingLeft: 8,
                    }}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        background: idx === 0 ? "#10b981" : "#60a5fa",
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <code>{c.short_sha}</code> {c.message}
                    </span>
                  </div>
                ))}
              </div>

              {gitDiffText && (
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    fontSize: 11,
                    background: "#090d16",
                    border: "1px solid var(--border)",
                    borderRadius: 4,
                    maxHeight: 150,
                    overflow: "auto",
                  }}
                >
                  {gitDiffText}
                </pre>
              )}
            </div>
          )}

          {leftTab === "onboard" && (
            <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "grid", gap: 10, alignContent: "start", fontSize: 12 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ justifyContent: "center" }}
                onClick={() => void handleRunOnboarding()}
                disabled={intelBusy}
              >
                <Sparkles size={13} /> {intelBusy ? "Analyzing..." : "Analyze Project"}
              </button>

              {!onboarding ? (
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  Click <strong>Analyze Project</strong> to detect languages, frameworks, dependencies, architecture diagram, run steps, and config issues.
                </div>
              ) : (
                <>
                  <div style={{ padding: 8, borderRadius: 6, background: "var(--bg-panel)", border: "1px solid var(--border)", fontSize: 11 }}>
                    {onboarding.summary}
                  </div>

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Languages &amp; Frameworks</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {onboarding.languages.map((l) => (
                        <span key={l} className="badge">{l}</span>
                      ))}
                      {onboarding.frameworks.map((f) => (
                        <span key={f} className="badge badge-running">{f}</span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Folder Structure</div>
                    <div style={{ fontSize: 11, color: "var(--text)", display: "grid", gap: 2 }}>
                      {onboarding.folder_structure.map((item) => (
                        <code key={item}>{item}</code>
                      ))}
                    </div>
                  </div>

                  {onboarding.dependencies.length > 0 && (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Dependencies</div>
                      <div style={{ fontSize: 11, color: "#93c5fd", display: "grid", gap: 2 }}>
                        {onboarding.dependencies.slice(0, 12).map((d) => (
                          <code key={d}>{d}</code>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Architecture Diagram (Mermaid)</div>
                    <pre
                      style={{
                        margin: 0,
                        padding: 8,
                        fontSize: 10,
                        background: "#090d16",
                        border: "1px solid var(--border)",
                        borderRadius: 4,
                        overflow: "auto",
                      }}
                    >
                      {onboarding.architecture_mermaid}
                    </pre>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>How to Run</div>
                    <div style={{ fontSize: 11, whiteSpace: "pre-wrap", color: "var(--text)" }}>
                      {onboarding.run_instructions}
                    </div>
                  </div>

                  {onboarding.configuration_issues.length > 0 && (
                    <div style={{ padding: 8, borderRadius: 6, background: "#18181b", border: "1px solid #a1a1aa", fontSize: 11 }}>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>Configuration Issues</div>
                      {onboarding.configuration_issues.map((issue, i) => (
                        <div key={i}>Ã¢â‚¬Â¢ {issue}</div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {leftTab === "settings" && (
            <form
              onSubmit={handleSaveResources}
              style={{ flex: 1, overflowY: "auto", padding: 12, display: "grid", gap: 10, alignContent: "start" }}
            >
              <div style={{ fontSize: 12, fontWeight: 600 }}>Compute &amp; Storage Allocation</div>
              <label style={{ fontSize: 11, color: "var(--text-muted)" }}>
                CPU Cores (0.25 Ã¢â‚¬â€œ 4.0)
                <input
                  className="input"
                  type="number"
                  step="0.25"
                  min={0.25}
                  max={4}
                  value={cpuLimit}
                  onChange={(e) => setCpuLimit(Number(e.target.value))}
                  style={{ marginTop: 4, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                />
              </label>
              <label style={{ fontSize: 11, color: "var(--text-muted)" }}>
                Memory (MB: 256 Ã¢â‚¬â€œ 8192)
                <input
                  className="input"
                  type="number"
                  step={256}
                  min={256}
                  max={8192}
                  value={memoryMb}
                  onChange={(e) => setMemoryMb(Number(e.target.value))}
                  style={{ marginTop: 4, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                />
              </label>
              <label style={{ fontSize: 11, color: "var(--text-muted)" }}>
                Storage (MB: 512 Ã¢â‚¬â€œ 20480)
                <input
                  className="input"
                  type="number"
                  step={512}
                  min={512}
                  max={20480}
                  value={storageMb}
                  onChange={(e) => setStorageMb(Number(e.target.value))}
                  style={{ marginTop: 4, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                />
              </label>
              <button className="btn btn-primary" type="submit" style={{ justifyContent: "center" }}>
                Apply Resource Limits
              </button>

              <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, display: "grid", gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>Dependencies</div>
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: "center" }}
                  onClick={() => void handleInstallDeps()}
                  disabled={installingDeps}
                >
                  <Package size={13} /> {installingDeps ? "Installing..." : "Install Project Dependencies"}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* 3. Center Editor Group + Bottom Terminal/Ports Panel */}
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, background: "var(--bg)" }}>
          <div style={{ flex: 1.35, minHeight: 0, display: "flex", flexDirection: "column" }}>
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
                    theme={editorTheme}
                    beforeMount={(monaco) => {
                      monaco.editor.defineTheme("orcus-quiet", {
                        base: "vs-dark",
                        inherit: true,
                        rules: [],
                        colors: {
                          "editor.background": "#0d0f12",
                          "editorGutter.background": "#0d0f12",
                          "editorLineNumber.foreground": "#475569",
                          "editor.lineHighlightBackground": "#11161f",
                        },
                      });
                    }}
                    language={detectLanguage(activeProposal.changes[0]?.path ?? "app.py")}
                    original={activeProposal.changes[0]?.original_content ?? ""}
                    modified={activeProposal.changes[0]?.proposed_content ?? ""}
                    options={{ readOnly: true, minimap: { enabled: false }, fontSize: 13 }}
                  />
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                {/* VS Code Editor Tabs Bar */}
                <div
                  style={{
                    height: 35,
                    display: "flex",
                    alignItems: "center",
                    background: "var(--bg-elevated)",
                    borderBottom: "1px solid var(--border)",
                    overflowX: "auto",
                  }}
                >
                  {openTabs.map((tabPath) => {
                    const isActive = !appPreviewTabActive && tabPath === activeFile;
                    return (
                      <div
                        key={tabPath}
                        onClick={() => void openFile(tabPath)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          height: "100%",
                          padding: "0 12px",
                          fontSize: 12,
                          cursor: "pointer",
                          background: isActive ? "var(--bg)" : "var(--bg-elevated)",
                          color: isActive ? "var(--text)" : "var(--text-muted)",
                          borderRight: "1px solid var(--border)",
                          borderTop: isActive ? "1px solid #0078d4" : "1px solid transparent",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <FileCode2 size={13} color="#75beff" />
                        <span>
                          {tabPath}
                          {isActive && dirty ? " Ã¢â€”Â" : ""}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => closeTab(tabPath, e)}
                          style={{
                            background: "none",
                            border: "none",
                            color: "var(--text-muted)",
                            padding: 0,
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                  {appPreviewTabOpen && tokenizedPreviewUrl && (
                    <div
                      onClick={() => setAppPreviewTabActive(true)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        height: "100%",
                        padding: "0 12px",
                        fontSize: 12,
                        cursor: "pointer",
                        background: appPreviewTabActive ? "var(--bg)" : "var(--bg-elevated)",
                        color: appPreviewTabActive ? "var(--text)" : "var(--text-muted)",
                        borderRight: "1px solid var(--border)",
                        borderTop: appPreviewTabActive ? "1px solid #10b981" : "1px solid transparent",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <Globe size={13} color="#10b981" />
                      <span>App Preview</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAppPreviewTabOpen(false);
                          setAppPreviewTabActive(false);
                        }}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--text-muted)",
                          padding: 0,
                          display: "grid",
                          placeItems: "center",
                        }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>

                {/* Breadcrumbs, Language & Theme Bar */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "3px 12px",
                    background: "var(--bg)",
                    borderBottom: "1px solid var(--border)",
                    fontSize: 11,
                    color: "var(--text-muted)",
                  }}
                >
                  <span>
                    {repo?.name ?? "workspace"} &gt; {activeFile ?? "No file selected"}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span>Theme:</span>
                    <select
                      className="select"
                      style={{
                        width: 120,
                        padding: "1px 6px",
                        fontSize: 11,
                        background: "var(--bg-panel)",
                        borderColor: "var(--border)",
                      }}
                      value={editorTheme}
                      onChange={(e) => setEditorTheme(e.target.value as typeof editorTheme)}
                    >
                      {THEME_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <span>Language:</span>
                    <select
                      className="select"
                      style={{
                        width: 135,
                        padding: "1px 6px",
                        fontSize: 11,
                        background: "var(--bg-panel)",
                        borderColor: "var(--border)",
                      }}
                      value={activeLanguage}
                      onChange={(e) => setLanguageOverride(e.target.value)}
                    >
                      {LANGUAGE_OPTIONS.map((lang) => (
                        <option key={lang.id} value={lang.id}>
                          {lang.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn"
                      style={{
                        padding: "1px 8px",
                        fontSize: 11,
                        background: "var(--bg-panel)",
                        borderColor: "var(--border)",
                      }}
                      onClick={() => void createStarterFile(activeLanguage)}
                      title="Create a new starter file in the selected language"
                    >
                      + New File
                    </button>
                    {activeFile &&
                      (/\.(md|pdf|png|jpe?g|gif|webp|svg|ico|html?|csv)$/i.test(activeFile)) && (
                        <button
                          type="button"
                          className={`btn ${editorMode === "preview" ? "btn-primary" : ""}`}
                          style={{ padding: "1px 8px", fontSize: 11 }}
                          onClick={() => setEditorMode((m) => (m === "code" ? "preview" : "code"))}
                          title="Toggle rich file preview"
                        >
                          <Eye size={11} /> {editorMode === "preview" ? "Code" : "Preview"}
                        </button>
                      )}
                  </div>
                </div>

                {/* Monaco Editor, Rich File Preview, or Live App Preview Tab */}
                <div style={{ flex: 1, minHeight: 0, overflow: editorMode === "preview" && !appPreviewTabActive ? "auto" : "hidden" }}>
                  {appPreviewTabActive && tokenizedPreviewUrl ? (
                    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#111827" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "6px 12px",
                          background: "var(--bg-elevated)",
                          borderBottom: "1px solid var(--border)",
                          fontSize: 12,
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#9ca3af" }}>
                          <Globe size={13} color="#10b981" />
                          <span style={{ fontFamily: "monospace", color: "var(--text)" }}>
                            {tokenizedPreviewUrl}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {previewPort && proxyPreviewUrl && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: "2px 8px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                              onClick={() => {
                                setUseProxyPreview((v) => !v);
                                setAppPreviewReloadKey((k) => k + 1);
                              }}
                              title="Switch between Docker/Proxy preview and direct localhost port"
                            >
                              {useProxyPreview ? "Mode: Proxy" : `Mode: Direct :${previewPort}`}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: "2px 8px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                            onClick={() => setAppPreviewReloadKey((k) => k + 1)}
                          >
                            <RefreshCw size={11} /> Reload
                          </button>
                          <a
                            className="btn"
                            href={tokenizedPreviewUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ padding: "2px 8px", fontSize: 11, textDecoration: "none", background: "var(--bg-panel)", borderColor: "var(--border)" }}
                          >
                            <ExternalLink size={11} /> New Browser Tab
                          </a>
                        </div>
                      </div>
                      <iframe
                        key={appPreviewReloadKey}
                        title="ORCUS Live App Preview"
                        src={tokenizedPreviewUrl}
                        style={{ width: "100%", flex: 1, border: "none", background: "var(--text)" }}
                      />
                    </div>
                  ) : editorMode === "preview" && activeFile ? (
                    (() => {
                      const lower = activeFile.toLowerCase();
                      const rawUrl = `/api/workspaces/${ws.id}/files/raw?path=${encodeURIComponent(activeFile)}&token=${encodeURIComponent(token)}`;
                      if (lower.endsWith(".pdf")) {
                        return (
                          <iframe
                            title={activeFile}
                            src={rawUrl}
                            style={{ width: "100%", height: "100%", border: "none", background: "var(--text)" }}
                          />
                        );
                      }
                      if (/\.(png|jpe?g|gif|webp|svg|ico)$/.test(lower)) {
                        return (
                          <div style={{ height: "100%", display: "grid", placeItems: "center", padding: 20 }}>
                            <img src={rawUrl} alt={activeFile} style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 6 }} />
                          </div>
                        );
                      }
                      if (lower.endsWith(".html") || lower.endsWith(".htm")) {
                        return (
                          <iframe
                            title={activeFile}
                            srcDoc={editorContent}
                            sandbox=""
                            style={{ width: "100%", height: "100%", border: "none", background: "var(--text)" }}
                          />
                        );
                      }
                      if (lower.endsWith(".csv")) {
                        return (
                          <div style={{ padding: 16, overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                              <tbody>
                                {editorContent
                                  .trim()
                                  .split(/\r?\n/)
                                  .slice(0, 100)
                                  .map((row, rIdx) => (
                                    <tr key={rIdx} style={{ borderBottom: "1px solid var(--border)" }}>
                                      {row.split(",").map((cell, cIdx) => (
                                        <td
                                          key={cIdx}
                                          style={{
                                            padding: "6px 10px",
                                            fontWeight: rIdx === 0 ? 600 : 400,
                                            background: rIdx === 0 ? "var(--bg-panel)" : "transparent",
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
                        );
                      }
                      return (
                        <div style={{ padding: 20, maxWidth: 860 }}>
                          {renderMarkdownNodes(editorContent)}
                        </div>
                      );
                    })()
                  ) : (
                    <Editor
                      height="100%"
                      theme={editorTheme}
                      beforeMount={(monaco) => {
                        monaco.editor.defineTheme("orcus-quiet", {
                          base: "vs-dark",
                          inherit: true,
                          rules: [],
                          colors: {
                            "editor.background": "#0d0f12",
                            "editorGutter.background": "#0d0f12",
                            "editorLineNumber.foreground": "#475569",
                            "editor.lineHighlightBackground": "#11161f",
                          },
                        });
                      }}
                      path={activeFile ?? "untitled.txt"}
                      language={activeLanguage}
                      value={editorContent}
                      onChange={(val) => {
                        setEditorContent(val ?? "");
                        setDirty(true);
                      }}
                      options={{
                        minimap: { enabled: true },
                        fontSize: 13,
                        automaticLayout: true,
                        tabSize: 4,
                      }}
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Panel: Terminal & Ports / Preview */}
          <div
            style={{
              flex: 0.9,
              minHeight: 190,
              borderTop: "1px solid rgba(30, 41, 59, 0.8)",
              background: "var(--bg)",
              display: terminalOpen ? "flex" : "none",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "0 14px",
                height: 32,
                alignItems: "center",
                background: "var(--bg-elevated)",
                borderBottom: "1px solid rgba(30, 41, 59, 0.8)",
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <div style={{ display: "flex", gap: 16, height: "100%", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={() => setBottomTab("terminal")}
                  style={{
                    height: "100%",
                    background: "transparent",
                    border: "none",
                    borderBottom: bottomTab === "terminal" ? "1px solid #ffffff" : "1px solid transparent",
                    color: bottomTab === "terminal" ? "var(--text)" : "var(--text-muted)",
                    letterSpacing: 0.6,
                  }}
                >
                  TERMINAL
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab("ports")}
                  style={{
                    height: "100%",
                    background: "transparent",
                    border: "none",
                    borderBottom: bottomTab === "ports" ? "1px solid #0078d4" : "1px solid transparent",
                    color: bottomTab === "ports" ? "var(--text)" : "var(--text-muted)",
                    letterSpacing: 0.6,
                  }}
                >
                  PORTS / PREVIEW {previewUrl ? "(1)" : ""}
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab("run-project")}
                  style={{
                    height: "100%",
                    background: "transparent",
                    border: "none",
                    borderBottom: bottomTab === "run-project" ? "1px solid #8b5cf6" : "1px solid transparent",
                    color: bottomTab === "run-project" ? "var(--text)" : "var(--text-muted)",
                    letterSpacing: 0.6,
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Sparkles size={11} /> PROJECT RUNNER{" "}
                  {projectServices.some((s) => s.status === "running") ? "(LIVE)" : ""}
                </button>
              </div>

              {bottomTab === "ports" && (
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "2px 8px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                  onClick={() => void handleTogglePreviewVisibility()}
                >
                  {ws.preview_public ? <Unlock size={11} /> : <Lock size={11} />}{" "}
                  {ws.preview_public ? "Public URL" : "Private URL"}
                </button>
              )}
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
              {bottomTab === "ports" &&
                (tokenizedPreviewUrl ? (
                  <iframe
                    title="ORCUS Workspace App Preview"
                    src={tokenizedPreviewUrl}
                    style={{ width: "100%", height: "100%", border: "none", background: "var(--text)" }}
                  />
                ) : (
                  <div style={{ padding: 20, fontSize: 13, color: "var(--text-muted)" }}>
                    <div style={{ marginBottom: 12 }}>
                      No forwarded ports. Forward a port to access your running services locally.
                    </div>
                    <button className="btn btn-success" onClick={() => void handleRunApp()}>
                      Forward a Port (Run App)
                    </button>
                  </div>
                ))}
              {bottomTab === "run-project" && (
                <div
                  style={{
                    height: "100%",
                    overflowY: "auto",
                    padding: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    fontSize: 12,
                    color: "var(--text)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Sparkles size={15} color="#a78bfa" />
                      <strong style={{ color: "var(--text)" }}>
                        {runPlan ? `AI Project Runner Ã¢â‚¬â€ ${runPlan.project_type}` : "AI Project Runner"}
                      </strong>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "4px 10px", fontSize: 11, background: "var(--bg-panel)", borderColor: "var(--border)" }}
                        onClick={() => void handleAnalyzeProjectRun()}
                        disabled={runPlanLoading || projectLaunching}
                      >
                        <RefreshCw size={12} /> {runPlanLoading ? "Analyzing..." : "Re-analyze with AI"}
                      </button>
                      {projectServices.some((s) => s.status === "running") ? (
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: "4px 10px", fontSize: 11 }}
                          onClick={() => void handleStopProject()}
                        >
                          <Square size={12} /> Stop Project
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-success"
                          style={{ padding: "4px 12px", fontSize: 11 }}
                          onClick={() => void handleLaunchProject()}
                          disabled={runPlanLoading || projectLaunching || !runPlan}
                        >
                          <Play size={12} /> {projectLaunching ? "Launching..." : "Launch Entire System"}
                        </button>
                      )}
                      {tokenizedPreviewUrl && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: "4px 10px", fontSize: 11 }}
                          onClick={() => {
                            setAppPreviewTabOpen(true);
                            setAppPreviewTabActive(true);
                            setAppPreviewReloadKey((k) => k + 1);
                          }}
                        >
                          <Eye size={12} /> View App Preview
                        </button>
                      )}
                    </div>
                  </div>

                  {runPlanLoading && (
                    <div style={{ color: "#a78bfa", padding: "8px 0" }}>
                      Inspecting repository manifests, entrypoints, and dependencies with AI...
                    </div>
                  )}

                  {!runPlanLoading && !runPlan && (
                    <div style={{ color: "var(--text-muted)" }}>
                      Click <strong>Run Project (AI)</strong> to detect your project stack, install dependencies, and start all services as a working system.
                    </div>
                  )}

                  {runPlan && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      <div style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 6, padding: 10 }}>
                        <div style={{ color: "#9cdcfe", fontWeight: 600, marginBottom: 4 }}>AI Execution Plan</div>
                        <div style={{ color: "var(--text)", marginBottom: 8 }}>{runPlan.summary}</div>
                        {runPlan.env_notes.length > 0 && (
                          <div style={{ color: "#d4d4d8", fontSize: 11, marginBottom: 8 }}>
                            {runPlan.env_notes.join(" ")}
                          </div>
                        )}
                        {runPlan.install_commands.length > 0 && (
                          <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={projectInstallEnabled}
                              onChange={(e) => setProjectInstallEnabled(e.target.checked)}
                            />
                            <span>Install dependencies: <code>{runPlan.install_commands.join(" && ")}</code></span>
                          </label>
                        )}
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {runPlan.services.map((svc, idx) => (
                            <div
                              key={`${svc.name}-${idx}`}
                              style={{
                                display: "grid",
                                gridTemplateColumns: "90px 80px 1fr",
                                gap: 6,
                                alignItems: "center",
                              }}
                            >
                              <span style={{ color: svc.is_primary_preview ? "#4ade80" : "var(--text)", fontWeight: 600 }}>
                                {svc.name} {svc.is_primary_preview ? "Ã¢Ëœâ€¦" : ""}
                              </span>
                              <input
                                value={svc.cwd}
                                onChange={(e) => {
                                  const next = [...runPlan.services];
                                  next[idx] = { ...svc, cwd: e.target.value };
                                  setRunPlan({ ...runPlan, services: next });
                                }}
                                style={{
                                  background: "#111827",
                                  border: "1px solid #374151",
                                  color: "var(--text)",
                                  borderRadius: 4,
                                  padding: "3px 6px",
                                  fontSize: 11,
                                }}
                                title="Working directory"
                              />
                              <input
                                value={svc.command}
                                onChange={(e) => {
                                  const next = [...runPlan.services];
                                  next[idx] = { ...svc, command: e.target.value };
                                  setRunPlan({ ...runPlan, services: next });
                                }}
                                style={{
                                  background: "#111827",
                                  border: "1px solid #374151",
                                  color: "var(--text)",
                                  borderRadius: 4,
                                  padding: "3px 6px",
                                  fontSize: 11,
                                  fontFamily: "monospace",
                                }}
                                title="Service start command ({PORT} is auto-assigned)"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div style={{ background: "#111318", border: "1px solid var(--border)", borderRadius: 6, padding: 10, display: "flex", flexDirection: "column", minHeight: 130 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {projectServices.map((svc) => (
                              <button
                                key={svc.name}
                                type="button"
                                onClick={() => setSelectedServiceLog(svc.name)}
                                style={{
                                  padding: "2px 8px",
                                  borderRadius: 4,
                                  fontSize: 11,
                                  border: "1px solid #374151",
                                  background: selectedServiceLog === svc.name ? "#1f2937" : "transparent",
                                  color: svc.status === "running" ? "#4ade80" : "#f87171",
                                }}
                              >
                                {svc.name} ({svc.status === "running" ? `:${svc.port}` : `exited ${svc.exit_code ?? ""}`})
                              </button>
                            ))}
                          </div>
                          {(() => {
                            const activeSvc = projectServices.find((s) => s.name === selectedServiceLog) ?? projectServices[0];
                            if (activeSvc && activeSvc.status === "exited") {
                              return (
                                <button
                                  type="button"
                                  className="btn"
                                  style={{ padding: "2px 8px", fontSize: 11, background: "#312e81", borderColor: "#6366f1", color: "#fff" }}
                                  onClick={() => void handleDiagnoseService(activeSvc)}
                                  disabled={diagnoseBusy}
                                >
                                  <Sparkles size={11} /> {diagnoseBusy ? "Diagnosing..." : "AI Diagnose & Fix"}
                                </button>
                              );
                            }
                            return null;
                          })()}
                        </div>
                        {diagnoseResult && (
                          <div style={{ background: "#1e1b4b", border: "1px solid #4338ca", borderRadius: 4, padding: 8, marginBottom: 6, fontSize: 11 }}>
                            <div style={{ color: "#c7d2fe", marginBottom: 4 }}>
                              <strong>AI Diagnosis:</strong> {diagnoseResult.diagnosis}
                            </div>
                            {(diagnoseResult.suggested_command || diagnoseResult.suggested_install_commands.length > 0) && (
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: "2px 8px", fontSize: 11 }}
                                onClick={() => {
                                  if (!runPlan) return;
                                  const nextServices = runPlan.services.map((s) =>
                                    s.name === selectedServiceLog && diagnoseResult.suggested_command
                                      ? { ...s, command: diagnoseResult.suggested_command }
                                      : s
                                  );
                                  const updatedPlan: AIProjectRunPlan = {
                                    ...runPlan,
                                    install_commands:
                                      diagnoseResult.suggested_install_commands.length > 0
                                        ? diagnoseResult.suggested_install_commands
                                        : runPlan.install_commands,
                                    services: nextServices,
                                  };
                                  setRunPlan(updatedPlan);
                                  void handleLaunchProject(updatedPlan);
                                }}
                              >
                                Apply Fix & Relaunch
                              </button>
                            )}
                          </div>
                        )}
                        <pre
                          style={{
                            margin: 0,
                            flex: 1,
                            maxHeight: 150,
                            overflowY: "auto",
                            fontSize: 11,
                            color: "#a5b4fc",
                            whiteSpace: "pre-wrap",
                          }}
                        >
                          {(() => {
                            const activeSvc = projectServices.find((s) => s.name === selectedServiceLog) ?? projectServices[0];
                            if (activeSvc) {
                              return activeSvc.logs || `[${activeSvc.name}] Started on port ${activeSvc.port} (${activeSvc.command}) Ã¢â‚¬â€ waiting for output...`;
                            }
                            return projectInstallLogs || "Ready to launch. Click 'Launch Entire System' to start.";
                          })()}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 4. Right Panel: VS Code Chat / Build with Agent */}
        {chatOpen && (
          <div
            style={{
              borderLeft: "1px solid var(--border)",
              background: "var(--bg-elevated)",
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            }}
          >
            <div
              style={{
                padding: "8px 12px",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: 0.8,
                color: "#bbbbbb",
              }}
            >
              <span>CHAT</span>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                style={{ background: "none", border: "none", color: "#bbbbbb", padding: 2 }}
              >
                <X size={14} />
              </button>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              {messages.length === 0 ? (
                <div
                  style={{
                    margin: "auto",
                    textAlign: "center",
                    padding: "24px 12px",
                    color: "var(--text-muted)",
                  }}
                >
                  <Bot size={28} color="var(--text-muted)" style={{ marginBottom: 8 }} />
                  <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>
                    Build with Agent
                  </div>
                  <div style={{ fontSize: 12 }}>AI responses may be inaccurate</div>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      background: m.role === "user" ? "#094771" : "var(--bg-panel)",
                      border: "1px solid var(--border)",
                      fontSize: 12,
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: 4, color: "#75beff" }}>
                      {m.role === "user" ? "You" : "ORCUS AI"}
                    </div>
                    {m.content}
                  </div>
                ))
              )}
            </div>

            {/* Bottom Chat Composer Card */}
            <form
              onSubmit={handleSendAI}
              style={{
                margin: 10,
                padding: 10,
                borderRadius: 8,
                background: "var(--bg-panel)",
                border: "1px solid var(--border)",
                display: "grid",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                Context:{" "}
                <span style={{ color: "var(--text)" }}>
                  {contextFiles.length > 0
                    ? contextFiles.join(", ")
                    : activeFile
                      ? `${activeFile} (active)`
                      : "none"}
                </span>
              </div>
              <textarea
                className="textarea"
                rows={2}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  fontSize: 12,
                  resize: "none",
                  outline: "none",
                }}
                placeholder="Ask ORCUS AI (e.g. write a program to find sum)..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <select
                  className="select"
                  style={{
                    flex: 1,
                    fontSize: 11,
                    padding: "3px 6px",
                    background: "var(--bg)",
                    borderColor: "var(--border)",
                  }}
                  value={selectedProviderId}
                  onChange={(e) => setSelectedProviderId(e.target.value)}
                >
                  <option value="">Platform Default Tier</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.provider} / {p.model}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={aiBusy}
                  style={{ padding: "4px 10px", fontSize: 12 }}
                >
                  <Send size={12} /> {aiBusy ? "..." : "Send"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* VS Code Bottom Status Bar */}
      <div
        style={{
          height: 24,
          background: "#007acc",
          color: "var(--text)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "0 10px",
          fontSize: 11,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <GitBranch size={12} /> {gitStatus?.branch ?? "main"}
          </span>
          <button
            type="button"
            onClick={() =>
              void (ws.status === "running" ? api.stopWorkspace(ws.id) : api.restartWorkspace(ws.id)).then(
                setWs
              )
            }
            style={{
              background: "rgba(255,255,255,0.14)",
              border: "none",
              color: "var(--text)",
              padding: "1px 8px",
              borderRadius: 3,
              fontSize: 11,
            }}
          >
            Codespace: {ws.status} (click to {ws.status === "running" ? "stop" : "start"})
          </button>
          <span>
            {cpuLimit} vCPU Ã¢â‚¬Â¢ {memoryMb}MB RAM
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span>{activeLangLabel}</span>
          <span>UTF-8</span>
          <span>ORCUS Codespaces</span>
        </div>
      </div>
    </div>
  );
};

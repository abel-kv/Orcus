import React, { useRef, useState } from "react";
import { FolderUp, GitBranch, Plus, Upload, X } from "lucide-react";
import { api } from "../api/client";
import type { GitCredential } from "../types";

interface CreateRepoDrawerProps {
  open: boolean;
  gitCreds: GitCredential[];
  onClose: () => void;
  onCreated: (message: string) => Promise<void> | void;
}

interface LocalPickedFile {
  path: string;
  content_b64: string;
  size: number;
}

const IGNORED_SEGMENTS = new Set([
  ".git",
  "node_modules",
  ".venv",
  "venv",
  "__pycache__",
  "dist",
  "build",
  ".next",
]);

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function sanitizeRepoSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "local-repo";
}

export const CreateRepoDrawer: React.FC<CreateRepoDrawerProps> = ({
  open,
  gitCreds,
  onClose,
  onCreated,
}) => {
  const [tab, setTab] = useState<"new" | "import" | "local">("new");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [gitUrl, setGitUrl] = useState("");
  const [credId, setCredId] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("private");
  const [localFiles, setLocalFiles] = useState<LocalPickedFile[]>([]);
  const [localFolderLabel, setLocalFolderLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  async function handleFolderSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const list = Array.from(e.target.files ?? []);
    if (list.length === 0) return;

    const firstRel = (list[0] as File & { webkitRelativePath?: string }).webkitRelativePath || list[0].name;
    const rootSegment = firstRel.includes("/") ? firstRel.split("/")[0] : "";
    if (rootSegment && !name.trim()) {
      setName(sanitizeRepoSlug(rootSegment));
    }
    setLocalFolderLabel(rootSegment || `${list.length} file(s)`);

    const parsed: LocalPickedFile[] = [];
    for (const file of list) {
      const relRaw = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const parts = relRaw.replace(/\\/g, "/").split("/").filter(Boolean);
      const relParts = rootSegment && parts.length > 1 && parts[0] === rootSegment ? parts.slice(1) : parts;
      if (relParts.length === 0 || relParts.some((p) => IGNORED_SEGMENTS.has(p))) {
        continue;
      }
      if (file.size > 2 * 1024 * 1024) {
        continue;
      }
      const buf = await file.arrayBuffer();
      parsed.push({
        path: relParts.join("/"),
        content_b64: arrayBufferToBase64(buf),
        size: file.size,
      });
      if (parsed.length >= 400) break;
    }

    if (parsed.length === 0) {
      setError("No eligible files found (ignored .git/node_modules/.venv or files > 2 MB).");
      setLocalFiles([]);
      return;
    }
    setLocalFiles(parsed);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const repoName = sanitizeRepoSlug(name);
    if (name.trim().length < 1) {
      setError("Enter a repository name.");
      return;
    }

    setBusy(true);
    try {
      if (tab === "new") {
        await api.createRepo({
          name: repoName,
          description: description.trim(),
          visibility,
          template: "blank",
        });
        await onCreated(`Created repository ${repoName}.`);
      } else if (tab === "import") {
        if (!gitUrl.trim().startsWith("http")) {
          setError("Enter a valid http:// or https:// Git URL.");
          setBusy(false);
          return;
        }
        await api.importRepo({
          name: repoName,
          description: description.trim(),
          visibility,
          remote_url: gitUrl.trim(),
          credential_id: credId || null,
        });
        await onCreated(`Imported repository ${repoName} from Git.`);
      } else {
        if (localFiles.length === 0) {
          setError("Select a local folder or files to import.");
          setBusy(false);
          return;
        }
        await api.importLocalRepo({
          name: repoName,
          description: description.trim() || `Imported from local folder (${localFolderLabel})`,
          visibility,
          files: localFiles.map((f) => ({ path: f.path, content_b64: f.content_b64 })),
        });
        await onCreated(`Imported ${localFiles.length} file(s) into ${repoName}.`);
      }
      setName("");
      setDescription("");
      setGitUrl("");
      setLocalFiles([]);
      setLocalFolderLabel("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add repository");
    } finally {
      setBusy(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    width: "100%",
    height: 38,
    padding: "0 12px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg)",
    color: "var(--text)",
    fontSize: 13,
    outline: "none",
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-repo-title"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        display: "flex",
        justifyContent: "flex-end",
        background: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          display: "flex",
          flexDirection: "column",
          width: "100%",
          maxWidth: 440,
          height: "100%",
          background: "var(--bg)",
          borderLeft: "1px solid var(--border)",
          color: "var(--text)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 24px",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div>
            <h2 id="create-repo-title" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              Add repository
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--dim)" }}>
              Create blank, clone from Git, or import from local storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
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
            }}
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: 24,
            overflowY: "auto",
          }}
        >
          <div style={{ display: "grid", gap: 16 }}>
            {/* 3-Tab Mode Selector */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 4,
                padding: 4,
                borderRadius: 8,
                background: "var(--bg)",
                border: "1px solid var(--border)",
              }}
            >
              {(
                [
                  { id: "new", label: "Create New" },
                  { id: "import", label: "Git URL" },
                  { id: "local", label: "Local Folder" },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setError(null);
                    }}
                    style={{
                      padding: "7px 8px",
                      borderRadius: 6,
                      border: "none",
                      fontSize: 12,
                      fontWeight: active ? 600 : 500,
                      background: active ? "var(--text)" : "transparent",
                      color: active ? "var(--bg)" : "var(--text-muted)",
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {tab === "local" && (
              <div>
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  // @ts-expect-error webkitdirectory is supported by Chromium/Edge/Firefox
                  webkitdirectory=""
                  style={{ display: "none" }}
                  onChange={(e) => void handleFolderSelect(e)}
                />
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  style={{
                    width: "100%",
                    padding: "20px 16px",
                    borderRadius: 10,
                    border: "1px dashed #3f3f46",
                    background: "var(--bg)",
                    color: "var(--text)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 8,
                    textAlign: "center",
                  }}
                >
                  <FolderUp size={22} color="#c0c4cc" />
                  <span style={{ fontSize: 13, fontWeight: 500 }}>
                    {localFiles.length > 0
                      ? `Selected "${localFolderLabel}" (${localFiles.length} files)`
                      : "Choose a folder from local storage"}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--dim)" }}>
                    Automatically skips .git, node_modules, .venv, and dist
                  </span>
                </button>
              </div>
            )}

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--text)", marginBottom: 6 }}>
                Repository name
              </label>
              <input
                style={inputStyle}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tab === "local" ? "my-local-project" : "my-service"}
                required
              />
            </div>

            {tab === "import" && (
              <>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--text)", marginBottom: 6 }}>
                    HTTPS Git URL
                  </label>
                  <input
                    style={{ ...inputStyle, fontFamily: "monospace" }}
                    value={gitUrl}
                    onChange={(e) => setGitUrl(e.target.value)}
                    placeholder="https://github.com/org/repo.git"
                    required
                  />
                </div>
                {gitCreds.length > 0 && (
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--text)", marginBottom: 6 }}>
                      Git PAT Credential (optional)
                    </label>
                    <select
                      style={inputStyle}
                      value={credId}
                      onChange={(e) => setCredId(e.target.value)}
                    >
                      <option value="">None (public repo)</option>
                      {gitCreds.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label} ({c.masked_token})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--text)", marginBottom: 6 }}>
                Description
              </label>
              <input
                style={inputStyle}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional summary of this repository"
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, color: "var(--text)", marginBottom: 6 }}>
                Visibility
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {(["private", "public"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVisibility(v)}
                    style={{
                      height: 36,
                      borderRadius: 8,
                      border: `1px solid ${visibility === v ? "var(--text)" : "var(--border)"}`,
                      background: visibility === v ? "var(--border)" : "var(--bg)",
                      color: visibility === v ? "var(--text)" : "var(--text-muted)",
                      fontSize: 12,
                      fontWeight: 500,
                      textTransform: "capitalize",
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div
                style={{
                  padding: "9px 12px",
                  borderRadius: 7,
                  background: "#1c0b0e",
                  border: "1px solid #7f1d1d",
                  color: "#fca5a5",
                  fontSize: 12,
                }}
              >
                {error}
              </div>
            )}
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
              paddingTop: 18,
              borderTop: "1px solid var(--border)",
              marginTop: 20,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                height: 36,
                padding: "0 14px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--text)",
                fontSize: 13,
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              style={{
                height: 36,
                padding: "0 16px",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                borderRadius: 8,
                border: "none",
                background: "var(--text)",
                color: "var(--bg)",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {tab === "new" ? (
                <Plus size={14} />
              ) : tab === "import" ? (
                <GitBranch size={14} />
              ) : (
                <Upload size={14} />
              )}
              <span>
                {busy
                  ? "Working..."
                  : tab === "new"
                    ? "Create repository"
                    : tab === "import"
                      ? "Import from Git"
                      : "Import local folder"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

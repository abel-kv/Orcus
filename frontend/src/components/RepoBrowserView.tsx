import React, { useEffect, useState } from "react";
import { ArrowLeft, FileText, Folder, GitBranch, History, Play } from "lucide-react";
import { api } from "../api/client";
import type { RepoBranch, RepoCommit, Repository, RepoTreeEntry } from "../types";

interface RepoBrowserViewProps {
  repo: Repository;
  onBack: () => void;
  onLaunchIde: (repo: Repository, runtime: "python" | "node" | "static") => void;
}

export const RepoBrowserView: React.FC<RepoBrowserViewProps> = ({ repo, onBack, onLaunchIde }) => {
  const [branches, setBranches] = useState<RepoBranch[]>([]);
  const [ref, setRef] = useState(repo.default_branch || "HEAD");
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<RepoTreeEntry[]>([]);
  const [commits, setCommits] = useState<RepoCommit[]>([]);
  const [selectedFile, setSelectedFile] = useState<{ path: string; content: string } | null>(null);
  const [runtime, setRuntime] = useState<"python" | "node" | "static">("python");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const [br, cm] = await Promise.all([
          api.listRepoBranches(repo.id),
          api.listRepoCommits(repo.id),
        ]);
        setBranches(br);
        setCommits(cm);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load repository metadata");
      }
    })();
  }, [repo.id]);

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

  async function openBlob(path: string) {
    try {
      const res = await api.readRepoBlob(repo.id, path, ref);
      setSelectedFile({ path: res.path, content: res.content });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file");
    }
  }

  return (
    <div style={{ maxWidth: 1150, margin: "0 auto", padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button className="btn" onClick={onBack}>
            <ArrowLeft size={15} /> Dashboard
          </button>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 style={{ margin: 0 }}>{repo.name}</h2>
              <span className={`badge badge-${repo.visibility}`}>{repo.visibility}</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
              {repo.description || "Git repository hosted on ATHEON"}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <select
            className="select"
            style={{ width: 130 }}
            value={runtime}
            onChange={(e) => setRuntime(e.target.value as "python" | "node" | "static")}
          >
            <option value="python">Python</option>
            <option value="node">Node.js</option>
            <option value="static">Static Web</option>
          </select>
          <button className="btn btn-primary" onClick={() => onLaunchIde(repo, runtime)}>
            <Play size={14} /> Open in Cloud IDE
          </button>
        </div>
      </div>

      {error && (
        <div className="card" style={{ borderColor: "var(--danger)", marginBottom: 16, color: "#fca5a5" }}>
          {error}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16 }}>
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <GitBranch size={15} />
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
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{entries.length} entries</span>
          </div>

          <div style={{ display: "grid", gap: 4 }}>
            {entries.map((entry) => (
              <button
                key={entry.path}
                className="btn"
                style={{ justifyContent: "space-between", background: "#0f1522" }}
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
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: "#93c5fd" }}>
                {selectedFile.path}
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 8,
                  background: "#090d16",
                  border: "1px solid var(--border)",
                  overflowX: "auto",
                  fontSize: 12,
                  lineHeight: 1.5,
                }}
              >
                {selectedFile.content}
              </pre>
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <History size={16} color="#60a5fa" />
            <h3 style={{ margin: 0, fontSize: 15 }}>Commit History</h3>
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {commits.map((c) => (
              <div
                key={c.sha}
                style={{
                  padding: 10,
                  borderRadius: 6,
                  background: "#0f1522",
                  border: "1px solid var(--border)",
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 600 }}>{c.message}</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                  <code>{c.short_sha}</code> • {c.author_name} •{" "}
                  {new Date(c.timestamp).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

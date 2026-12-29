import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api, getStoredToken } from "../api/client";
import { useTheme } from "../lib/theme";

interface TerminalPanelProps {
  workspaceId: string;
}

export interface TerminalPanelHandle {
  runCommand: (cmd: string) => Promise<void>;
}

export const TerminalPanel = forwardRef<TerminalPanelHandle, TerminalPanelProps>(
  ({ workspaceId }, ref) => {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [commandInput, setCommandInput] = useState("");
  const [pendingConfirmCmd, setPendingConfirmCmd] = useState<string | null>(null);

  useEffect(() => {
    if (!termRef.current) return;
    termRef.current.options.theme =
      theme === "light"
        ? {
            background: "#f8fafc",
            foreground: "#0f172a",
            cursor: "#0f172a",
            selectionBackground: "#cbd5e1",
          }
        : {
            background: "#0d0f12",
            foreground: "#e2e8f0",
            cursor: "#e2e8f0",
            selectionBackground: "#334155",
          };
  }, [theme]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: "JetBrains Mono, Consolas, monospace",
      theme:
        theme === "light"
          ? {
              background: "#f8fafc",
              foreground: "#0f172a",
              cursor: "#0f172a",
              selectionBackground: "#cbd5e1",
            }
          : {
              background: "#0d0f12",
              foreground: "#e2e8f0",
              cursor: "#e2e8f0",
              selectionBackground: "#334155",
            },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(el);
    fitAddon.fit();
    termRef.current = term;

    const token = getStoredToken() || "";
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${proto}://${window.location.host}/api/workspaces/${workspaceId}/terminal/ws?token=${encodeURIComponent(token)}`;
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    let lineBuffer = "";
    socket.onmessage = (event) => {
      term.write(String(event.data));
    };
    socket.onerror = () => {
      term.writeln("\r\n[Terminal WebSocket error]");
    };

    const disposable = term.onData((data) => {
      if (data === "\r") {
        term.write("\r\n");
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(lineBuffer);
        }
        lineBuffer = "";
      } else if (data === "\u007f") {
        if (lineBuffer.length > 0) {
          lineBuffer = lineBuffer.slice(0, -1);
          term.write("\b \b");
        }
      } else {
        lineBuffer += data;
        term.write(data);
      }
    });

    const handleResize = () => fitAddon.fit();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      disposable.dispose();
      socket.close();
      term.dispose();
    };
  }, [workspaceId]);

  useImperativeHandle(ref, () => ({
    runCommand: async (cmd: string) => {
      await runQuickCommand(false, cmd);
    },
  }));

  async function runQuickCommand(confirmed = false, overrideCmd?: string) {
    const cmd = (overrideCmd ?? commandInput).trim();
    if (!cmd) return;
    try {
      const res = await api.execTerminal(workspaceId, cmd, confirmed);
      termRef.current?.writeln(`\r\n$ ${cmd}`);
      if (res.stdout) termRef.current?.write(res.stdout.replace(/\n/g, "\r\n"));
      if (res.stderr) termRef.current?.write(res.stderr.replace(/\n/g, "\r\n"));
      termRef.current?.writeln(`[exit ${res.exit_code}]`);
      setCommandInput("");
      setPendingConfirmCmd(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Command failed";
      if (msg.includes("confirmation")) {
        setPendingConfirmCmd(cmd);
      } else {
        termRef.current?.writeln(`\r\n[error: ${msg}]`);
      }
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div
        style={{
          display: "flex",
          gap: 8,
          padding: "6px 8px",
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-elevated)",
        }}
      >
        <input
          className="input"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void runQuickCommand(false);
            }
          }}
          placeholder="Run command in sandbox (e.g. python app.py, pytest, ls) — or click Run File above"
        />
        <button className="btn btn-primary" onClick={() => void runQuickCommand(false)}>
          Run
        </button>
      </div>

      {pendingConfirmCmd && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "6px 10px",
            background: "#18181b",
            borderBottom: "1px solid #a1a1aa",
            fontSize: 12,
          }}
        >
          <span>
            FR-074 Policy: Confirm potentially destructive/external command:{" "}
            <code>{pendingConfirmCmd}</code>
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-danger"
              onClick={() => void runQuickCommand(true, pendingConfirmCmd)}
            >
              Confirm &amp; Execute
            </button>
            <button className="btn" onClick={() => setPendingConfirmCmd(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div ref={containerRef} style={{ flex: 1, minHeight: 0, padding: 6, background: "var(--bg)" }} />
    </div>
  );
});

import React, { useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { api, setStoredToken } from "../api/client";
import type { User } from "../types";
import { AtheonLogo } from "./AtheonLogo";

interface AuthViewProps {
  onAuthenticated: (user: User) => void;
  initialMode?: "login" | "register";
  onBack?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthenticated,
  initialMode = "login",
  onBack,
}) => {
  const [mode, setMode] = useState<"login" | "register" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === "login") {
        const res = await api.login({ email, password });
        setStoredToken(res.access_token);
        onAuthenticated(res.user);
      } else if (mode === "register") {
        const res = await api.register({ name, email, password });
        setStoredToken(res.access_token);
        onAuthenticated(res.user);
      } else if (!resetToken) {
        const res = await api.requestPasswordReset(email);
        setInfo(res.message);
      } else {
        const res = await api.confirmPasswordReset(resetToken, password);
        setInfo(res.message);
        setMode("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "radial-gradient(circle at top, #172554 0%, #0b0f17 55%)",
      }}
    >
      <div className="card" style={{ width: "100%", maxWidth: 430, padding: 28 }}>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={{
              background: "none",
              border: "none",
              color: "#94a3b8",
              fontSize: 12,
              padding: 0,
              marginBottom: 12,
            }}
          >
            ← Back to Home
          </button>
        )}
        <button
          type="button"
          onClick={onBack}
          title="Return to ATHEON Home"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 8,
            background: "none",
            border: "none",
            padding: 0,
            textAlign: "left",
            cursor: onBack ? "pointer" : "default",
          }}
        >
          <AtheonLogo size={38} showWordmark subtitle="Build beyond boundaries" />
        </button>

        <div style={{ display: "flex", gap: 8, margin: "18px 0" }}>
          <button
            type="button"
            className={`btn ${mode === "login" ? "btn-primary" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => {
              setMode("login");
              setError(null);
              setInfo(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn ${mode === "register" ? "btn-primary" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => {
              setMode("register");
              setError(null);
              setInfo(null);
            }}
          >
            Create Account
          </button>
          <button
            type="button"
            className={`btn ${mode === "reset" ? "btn-primary" : ""}`}
            onClick={() => {
              setMode("reset");
              setError(null);
              setInfo(null);
            }}
            title="Reset password"
          >
            <KeyRound size={14} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: 12 }}>
          {mode === "register" && (
            <div>
              <label style={{ fontSize: 12, color: "var(--text-muted)" }}>Full name</label>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ada Lovelace"
                required
              />
            </div>
          )}

          <div>
            <label style={{ fontSize: 12, color: "var(--text-muted)" }}>Email address</label>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="developer@atheon.dev"
              required
            />
          </div>

          {mode === "reset" && (
            <div>
              <label style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Reset token (leave blank to request email)
              </label>
              <input
                className="input"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Paste reset token after requesting"
              />
            </div>
          )}

          {(mode !== "reset" || resetToken.trim().length > 0) && (
            <div>
              <label style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {mode === "reset" ? "New password" : "Password"}
              </label>
              <input
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                placeholder="Minimum 8 characters"
                required
              />
            </div>
          )}

          {error && (
            <div
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                background: "#450a0a",
                border: "1px solid #dc2626",
                fontSize: 12,
                color: "#fecaca",
              }}
            >
              {error}
            </div>
          )}

          {info && (
            <div
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                background: "#022c22",
                border: "1px solid #10b981",
                fontSize: 12,
                color: "#a7f3d0",
              }}
            >
              {info}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={busy} style={{ justifyContent: "center", padding: 10 }}>
            {busy
              ? "Working..."
              : mode === "login"
                ? "Sign In"
                : mode === "register"
                  ? "Create ATHEON Account"
                  : resetToken
                    ? "Confirm New Password"
                    : "Send Reset Email"}
          </button>
        </form>

        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: "1px solid var(--border)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12,
            color: "var(--text-muted)",
          }}
        >
          <ShieldCheck size={16} color="#34d399" />
          <span>Isolated sandboxes • Scoped Git credentials • Human-approved AI diffs</span>
        </div>
      </div>
    </div>
  );
};

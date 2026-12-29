import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Sun,
} from "lucide-react";
import { api, setStoredToken } from "../api/client";
import { useTheme } from "../lib/theme";
import type { User } from "../types";
import { GitHubIcon, GoogleIcon, OrcusMark } from "./OrcusMark";

const GOOGLE_CLIENT_ID =
  "405657189474-rcvpl50368km0bt3f0nv4fa3hao3q4he.apps.googleusercontent.com";

interface AuthViewProps {
  onAuthenticated: (user: User) => void;
  initialMode?: "login" | "register";
  onBack?: () => void;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (cfg: {
        client_id: string;
        scope: string;
        callback: (resp: GoogleTokenResponse) => void;
      }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
    };
  };
}

function loadGoogleScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const win = window as Window & { google?: GoogleGlobal };
    if (win.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load Google Sign-In")), {
        once: true,
      });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Sign-In script"));
    document.head.appendChild(script);
  });
}

const PILLARS = [
  {
    num: "01.",
    title: "Isolated sandboxes",
    desc: "Every branch boots in a clean ephemeral container with zero local drift.",
  },
  {
    num: "02.",
    title: "Scoped Git credentials",
    desc: "Short-lived repository tokens issued per session, never global admin keys.",
  },
  {
    num: "03.",
    title: "Human-approved diffs",
    desc: "AI suggestions stay staged as readable patches until you sign off.",
  },
];

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthenticated,
  initialMode = "login",
  onBack,
}) => {
  const { theme: tone, toggleTheme } = useTheme();
  const isLight = tone === "light";

  const [mode, setMode] = useState<"login" | "register" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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

  async function handleGoogleSignIn() {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await loadGoogleScript();
      const win = window as Window & { google?: GoogleGlobal };
      const oauth2 = win.google?.accounts?.oauth2;
      if (!oauth2) {
        throw new Error("Google OAuth client unavailable");
      }
      const tokenClient = oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: "openid email profile",
        callback: async (resp) => {
          if (resp.error || !resp.access_token) {
            setError(resp.error_description || resp.error || "Google sign-in was cancelled");
            setBusy(false);
            return;
          }
          try {
            const authRes = await api.googleLogin({ access_token: resp.access_token });
            setStoredToken(authRes.access_token);
            onAuthenticated(authRes.user);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Google authentication failed");
          } finally {
            setBusy(false);
          }
        },
      });
      tokenClient.requestAccessToken({ prompt: "select_account" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start Google Sign-In");
      setBusy(false);
    }
  }

  // Swiss Light / Dark palette tokens (pure black & grey/silver in dark mode)
  const borderCol = isLight ? "#e2e8f0" : "#27272a";
  const mutedText = isLight ? "#475569" : "#a1a1aa";
  const subtleText = isLight ? "#64748b" : "#71717a";
  const cardBg = isLight ? "#ffffff" : "#0a0a0c";
  const cardShadow = isLight
    ? "0 24px 60px -28px rgba(15, 23, 42, 0.18)"
    : "0 24px 60px -28px rgba(0, 0, 0, 0.85)";
  const inputStyle: React.CSSProperties = {
    width: "100%",
    height: 40,
    padding: "0 12px",
    borderRadius: 8,
    border: `1px solid ${isLight ? "#cbd5e1" : "#27272a"}`,
    background: isLight ? "#ffffff" : "#000000",
    color: isLight ? "#0f172a" : "#e4e4e7",
    fontSize: 14,
    outline: "none",
  };
  const labelStyle: React.CSSProperties = {
    display: "block",
    fontSize: 12,
    fontWeight: 500,
    color: isLight ? "#334155" : "#d4d4d8",
    marginBottom: 6,
  };

  return (
    <div className={`swiss-root ${isLight ? "swiss-grid-light" : "swiss-grid-dark"}`}>
      {/* Top Bar */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: `1px solid ${borderCol}`,
          background: isLight ? "rgba(255, 255, 255, 0.85)" : "rgba(0, 0, 0, 0.85)",
          backdropFilter: "blur(8px)",
          padding: "16px 24px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <OrcusMark size={24} tone={tone} />
          <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.02em" }}>ORCUS</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${isLight ? "dark" : "light"} theme`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              height: 32,
              padding: "0 10px",
              borderRadius: 6,
              border: `1px solid ${borderCol}`,
              background: isLight ? "#ffffff" : "#0a0a0c",
              color: isLight ? "#334155" : "#d4d4d8",
              fontSize: 12,
              fontWeight: 500,
            }}
          >
            {isLight ? <Moon size={14} /> : <Sun size={14} />}
            <span>{isLight ? "Dark" : "Light"}</span>
          </button>

          {onBack && (
            <button
              type="button"
              onClick={onBack}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "none",
                border: "none",
                padding: 0,
                color: mutedText,
                fontSize: 12,
              }}
            >
              <ArrowLeft size={14} />
              <span>Back to Home</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Container */}
      <main className="swiss-main">
        {/* Editorial Left Copy */}
        <div className="swiss-editorial">
          <div style={{ marginBottom: 40 }}>
            <h1 className="swiss-headline">
              Your cloud workspace, ready in seconds.
            </h1>
            <p
              style={{
                margin: 0,
                maxWidth: 448,
                fontSize: 16,
                lineHeight: 1.6,
                color: mutedText,
              }}
            >
              A calm, daylight-ready alternative to heavy dark-glow login walls—built for teams managing repositories and reviewing code every day.
            </p>
          </div>

          <div
            style={{
              borderTop: `1px solid ${borderCol}`,
              borderBottom: `1px solid ${borderCol}`,
            }}
          >
            {PILLARS.map((item, idx) => (
              <div
                key={item.num}
                style={{
                  display: "grid",
                  gridTemplateColumns: "64px 1fr",
                  gap: 16,
                  padding: "16px 0",
                  borderTop: idx > 0 ? `1px solid ${borderCol}` : undefined,
                }}
              >
                <span
                  style={{
                    fontFamily: "monospace",
                    fontSize: 12,
                    color: subtleText,
                  }}
                >
                  {item.num}
                </span>
                <div>
                  <h2 style={{ margin: "0 0 2px", fontSize: 14, fontWeight: 600 }}>{item.title}</h2>
                  <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: mutedText }}>
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Crisp Auth Card */}
        <div className="swiss-card-col">
          <div
            style={{
              borderRadius: 16,
              border: `1px solid ${borderCol}`,
              background: cardBg,
              boxShadow: cardShadow,
              padding: 32,
            }}
          >
            <div style={{ marginBottom: 22 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 600, letterSpacing: "-0.02em" }}>
                {mode === "login"
                  ? "Sign in to ORCUS"
                  : mode === "register"
                    ? "Create ORCUS account"
                    : "Reset your password"}
              </h2>
              <p style={{ margin: 0, fontSize: 12, color: subtleText }}>
                Build beyond boundaries
              </p>
            </div>

            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Authentication method"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: 4,
                borderRadius: 8,
                background: isLight ? "#f1f5f9" : "#000000",
                border: `1px solid ${borderCol}`,
                marginBottom: 18,
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setInfo(null);
                }}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: "none",
                  fontSize: 12,
                  fontWeight: mode === "login" ? 600 : 500,
                  background: mode === "login" ? "#ffffff" : "transparent",
                  color: mode === "login" ? "#000000" : mutedText,
                  boxShadow: mode === "login" && isLight ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => {
                  setMode("register");
                  setError(null);
                  setInfo(null);
                }}
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: "none",
                  fontSize: 12,
                  fontWeight: mode === "register" ? 600 : 500,
                  background: mode === "register" ? "#ffffff" : "transparent",
                  color: mode === "register" ? "#000000" : mutedText,
                  boxShadow: mode === "register" && isLight ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                Create Account
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "reset"}
                title="Reset password"
                aria-label="Reset password"
                onClick={() => {
                  setMode("reset");
                  setError(null);
                  setInfo(null);
                }}
                style={{
                  width: 36,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 6,
                  border: "none",
                  background: mode === "reset" ? "#ffffff" : "transparent",
                  color: mode === "reset" ? "#000000" : mutedText,
                  boxShadow: mode === "reset" && isLight ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                <KeyRound size={14} />
              </button>
            </div>

            {/* SSO Buttons: GitHub + Google */}
            {mode !== "reset" && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setInfo("GitHub OAuth is not configured on this server. Use Google or email sign-in.")
                    }
                    style={{
                      height: 40,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      borderRadius: 8,
                      border: `1px solid ${borderCol}`,
                      background: isLight ? "#ffffff" : "#000000",
                      color: isLight ? "#0f172a" : "#e4e4e7",
                      fontSize: 13,
                      fontWeight: 500,
                    }}
                  >
                    <GitHubIcon size={16} />
                    <span>GitHub</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogleSignIn()}
                    style={{
                      height: 40,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      borderRadius: 8,
                      border: `1px solid ${borderCol}`,
                      background: isLight ? "#ffffff" : "#000000",
                      color: isLight ? "#0f172a" : "#e4e4e7",
                      fontSize: 13,
                      fontWeight: 500,
                    }}
                  >
                    <GoogleIcon size={16} />
                    <span>Google</span>
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                  <span style={{ flex: 1, height: 1, background: borderCol }} />
                  <span style={{ fontSize: 12, color: subtleText }}>or continue with email</span>
                  <span style={{ flex: 1, height: 1, background: borderCol }} />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} style={{ display: "grid", gap: 14 }}>
              {mode === "register" && (
                <div>
                  <label htmlFor="orcus-name" style={labelStyle}>
                    Full name
                  </label>
                  <input
                    id="orcus-name"
                    style={inputStyle}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    required
                    minLength={2}
                  />
                </div>
              )}

              <div>
                <label htmlFor="orcus-email" style={labelStyle}>
                  Email
                </label>
                <input
                  id="orcus-email"
                  style={inputStyle}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@orcus.dev"
                  required
                />
              </div>

              {mode === "reset" && (
                <div>
                  <label htmlFor="orcus-reset-token" style={labelStyle}>
                    Reset Token (leave blank to request)
                  </label>
                  <input
                    id="orcus-reset-token"
                    style={inputStyle}
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste emailed reset token"
                  />
                </div>
              )}

              {(mode !== "reset" || resetToken.length > 0) && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <label htmlFor="orcus-password" style={{ ...labelStyle, marginBottom: 0 }}>
                      {mode === "reset" ? "New Password" : "Password"}
                    </label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("reset");
                          setError(null);
                          setInfo(null);
                        }}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          fontSize: 12,
                          color: mutedText,
                        }}
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div style={{ position: "relative" }}>
                    <input
                      id="orcus-password"
                      style={{ ...inputStyle, paddingRight: 36 }}
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      required
                      minLength={mode === "login" ? 1 : 8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      style={{
                        position: "absolute",
                        right: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: subtleText,
                        padding: 4,
                        display: "flex",
                      }}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div
                  style={{
                    padding: "9px 12px",
                    borderRadius: 7,
                    background: isLight ? "#fef2f2" : "#1c0b0e",
                    border: `1px solid ${isLight ? "#fecaca" : "#7f1d1d"}`,
                    color: isLight ? "#b91c1c" : "#fca5a5",
                    fontSize: 12,
                  }}
                >
                  {error}
                </div>
              )}
              {info && (
                <div
                  style={{
                    padding: "9px 12px",
                    borderRadius: 7,
                    background: isLight ? "#ecfdf5" : "#091914",
                    border: `1px solid ${isLight ? "#a7f3d0" : "#065f46"}`,
                    color: isLight ? "#047857" : "#a7f3d0",
                    fontSize: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                  <span>{info}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                style={{
                  height: 40,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  borderRadius: 8,
                  border: "none",
                  background: isLight ? "#000000" : "#ffffff",
                  color: isLight ? "#ffffff" : "#000000",
                  fontSize: 13,
                  fontWeight: 600,
                  marginTop: 4,
                }}
              >
                <span>
                  {busy
                    ? "Please wait..."
                    : mode === "login"
                      ? "Sign In"
                      : mode === "register"
                        ? "Create Account"
                        : resetToken
                          ? "Confirm New Password"
                          : "Request Password Reset"}
                </span>
                {!busy && <ArrowRight size={15} />}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};

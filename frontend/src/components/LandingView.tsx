import React, { useState } from "react";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Code2,
  Compass,
  Cpu,
  Eye,
  GitBranch,
  GitCommit,
  GitPullRequest,
  Globe,
  Play,
  Sparkles,
  Users,
} from "lucide-react";
import { AtheonLogo } from "./AtheonLogo";

interface LandingViewProps {
  onGetStarted: (initialMode: "login" | "register") => void;
}

const FrameShell: React.FC<{ title?: string; badge?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  badge,
  children,
}) => (
  <div
    style={{
      borderRadius: 12,
      padding: 12,
      background:
        "linear-gradient(135deg, rgba(30,41,59,0.45), rgba(15,23,42,0.75))",
      border: "1px solid #1e293b",
      marginBottom: 16,
    }}
  >
    <div
      style={{
        borderRadius: 9,
        background: "#070b14",
        border: "1px solid #1e293b",
        overflow: "hidden",
        boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
      }}
    >
      {(title || badge) && (
        <div
          style={{
            padding: "8px 12px",
            background: "#0b101b",
            borderBottom: "1px solid #1e293b",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 11,
            color: "#94a3b8",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ef4444" }} />
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#f59e0b" }} />
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#10b981" }} />
            {title && <span style={{ marginLeft: 6, color: "#cbd5e1", fontWeight: 600 }}>{title}</span>}
          </div>
          {badge}
        </div>
      )}
      <div style={{ padding: 14 }}>{children}</div>
    </div>
  </div>
);

export const LandingView: React.FC<LandingViewProps> = ({ onGetStarted }) => {
  const [signupEmail, setSignupEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(ellipse at top center, rgba(37, 99, 235, 0.18), transparent 55%), #070b14",
        color: "var(--text)",
      }}
    >
      {/* Top Navbar */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          background: "rgba(11, 16, 27, 0.88)",
          backdropFilter: "blur(10px)",
          borderBottom: "1px solid #1e293b",
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            padding: "14px 24px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <AtheonLogo size={36} showWordmark subtitle="Cloud IDE Studio" />

          <nav style={{ display: "flex", alignItems: "center", gap: 22, fontSize: 13, color: "#cbd5e1" }}>
            <a href="#platform" style={{ color: "inherit", textDecoration: "none" }}>
              Platform
            </a>
            <a href="#more-ways" style={{ color: "inherit", textDecoration: "none" }}>
              Features
            </a>
          </nav>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button className="btn" onClick={() => onGetStarted("login")}>
              Sign In
            </button>
            <button
              className="btn btn-primary"
              style={{
                background: "linear-gradient(135deg, #2563eb, #4f46e5)",
                borderColor: "transparent",
              }}
              onClick={() => onGetStarted("register")}
            >
              Get Started <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section style={{ maxWidth: 1140, margin: "0 auto", padding: "64px 24px 40px", textAlign: "center" }}>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "5px 14px",
            borderRadius: 999,
            background: "rgba(59, 130, 246, 0.14)",
            border: "1px solid rgba(96, 165, 250, 0.35)",
            color: "#93c5fd",
            fontSize: 12,
            fontWeight: 600,
            marginBottom: 18,
          }}
        >
          <Sparkles size={13} /> Let ATHEON handle the Codespace, Git &amp; AI Models
        </div>

        <h1
          style={{
            margin: "0 auto 16px",
            maxWidth: 800,
            fontSize: 46,
            lineHeight: 1.12,
            fontWeight: 800,
            letterSpacing: -0.8,
          }}
        >
          Build, Collaborate &amp; Ship{" "}
          <span
            style={{
              background: "linear-gradient(90deg, #60a5fa, #a78bfa)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            Beyond Boundaries
          </span>
        </h1>

        <p style={{ margin: "0 auto 28px", maxWidth: 660, fontSize: 16, lineHeight: 1.6, color: "#94a3b8" }}>
          ATHEON combines a VS Code-style Monaco editor, integrated sandbox terminal, native Git &amp;
          Pull Requests, BYOK AI diff proposals, and isolated cloud previews in one workspace.
        </p>

        <div style={{ display: "flex", justifyContent: "center", gap: 12, marginBottom: 42 }}>
          <button
            className="btn btn-primary"
            style={{
              padding: "11px 22px",
              fontSize: 14,
              background: "linear-gradient(135deg, #2563eb, #4f46e5)",
              borderColor: "transparent",
            }}
            onClick={() => onGetStarted("register")}
          >
            <Play size={14} /> Get started for free
          </button>
          <button
            className="btn"
            style={{ padding: "11px 22px", fontSize: 14, background: "#0b101b" }}
            onClick={() => onGetStarted("login")}
          >
            Sign in to Studio
          </button>
        </div>

        {/* Hero Visual Workbench Mockup */}
        <FrameShell
          title="ATHEON Studio — Codespace Workbench"
          badge={<span className="badge badge-running">● running • 2 vCPU</span>}
        >
          <div style={{ display: "grid", gridTemplateColumns: "190px 1fr 270px", textAlign: "left", gap: 12 }}>
            <div style={{ borderRight: "1px solid #1e293b", paddingRight: 10, fontSize: 12, color: "#94a3b8" }}>
              <div style={{ fontWeight: 700, color: "#e2e8f0", marginBottom: 8 }}>EXPLORER</div>
              <div style={{ padding: "4px 8px", borderRadius: 5, background: "rgba(59,130,246,0.16)", color: "#60a5fa" }}>
                app.py
              </div>
              <div style={{ padding: "4px 8px" }}>Main.java</div>
              <div style={{ padding: "4px 8px" }}>README.md</div>
              <div style={{ padding: "4px 8px" }}>design.pdf</div>
            </div>

            <div style={{ fontFamily: "Consolas, monospace", fontSize: 12, lineHeight: 1.7 }}>
              <div style={{ color: "#64748b" }}># Multi-language execution &amp; auto-save</div>
              <div>
                <span style={{ color: "#c084fc" }}>def</span>{" "}
                <span style={{ color: "#60a5fa" }}>sum_numbers</span>(nums: list[int]) -&gt; int:
              </div>
              <div style={{ paddingLeft: 18 }}>
                <span style={{ color: "#c084fc" }}>return</span> sum(nums)
              </div>
              <div style={{ marginTop: 10, padding: 8, borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b" }}>
                <span style={{ color: "#34d399" }}>$ python app.py</span>
                <div style={{ color: "#e2e8f0" }}>Result: 150 [exit 0]</div>
              </div>
            </div>

            <div style={{ borderLeft: "1px solid #1e293b", paddingLeft: 12, fontSize: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginBottom: 8 }}>
                <Bot size={14} color="#60a5fa" /> ATHEON AI (Groq / Gemini)
              </div>
              <div style={{ padding: 8, borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b", color: "#cbd5e1" }}>
                Analyzed <code>app.py</code> and prepared diff proposal.
                <div style={{ marginTop: 6, display: "flex", gap: 6 }}>
                  <span className="badge badge-running">Approve &amp; Apply</span>
                </div>
              </div>
            </div>
          </div>
        </FrameShell>
      </section>

      {/* Section 1: ATHEON Platform (2-column visual cards like GitHub screenshot) */}
      <section id="platform" style={{ maxWidth: 1140, margin: "0 auto", padding: "36px 24px" }}>
        <h2 style={{ textAlign: "center", fontSize: 30, margin: "0 0 28px" }}>ATHEON Platform</h2>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          {/* Visual Card 1: Git & Pull Requests */}
          <div className="card" style={{ background: "#0b101b", padding: 20 }}>
            <FrameShell
              title="Add authentication layer #24"
              badge={<span className="badge badge-running">Open</span>}
            >
              <div style={{ display: "grid", gap: 8, fontSize: 12 }}>
                <div style={{ color: "#94a3b8" }}>
                  <code>feature-auth</code> → <code>main</code> • 3 commits
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 8px", borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <CheckCircle2 size={13} color="#34d399" /> Add JWT auth routes
                  </span>
                  <span className="badge badge-running">Ready</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 8px", borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <CheckCircle2 size={13} color="#34d399" /> Update user profile schema
                  </span>
                  <span className="badge badge-running">Ready</span>
                </div>
                <div style={{ marginTop: 4 }}>
                  <span className="btn btn-success" style={{ padding: "4px 10px", fontSize: 11 }}>
                    <GitPullRequest size={12} /> Merge Pull Request
                  </span>
                </div>
              </div>
            </FrameShell>
            <h3 style={{ margin: "0 0 6px", fontSize: 18 }}>ATHEON Git &amp; Pull Requests</h3>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "#94a3b8" }}>
              Repository hosting, branch management, commit graphs, code review, and team collaboration.
            </p>
            <button className="btn" onClick={() => onGetStarted("register")}>
              Try Repositories
            </button>
          </div>

          {/* Visual Card 2: AI Coding Agent & Diff Review */}
          <div className="card" style={{ background: "#0b101b", padding: 20 }}>
            <FrameShell
              title="AI Diff Proposal — auth.py"
              badge={<span className="badge">BYOK: Groq / Gemini</span>}
            >
              <div style={{ fontFamily: "Consolas, monospace", fontSize: 11, display: "grid", gap: 4 }}>
                <div style={{ padding: "4px 8px", borderRadius: 4, background: "rgba(239,68,68,0.16)", color: "#fca5a5" }}>
                  - def verify_user(token): return True
                </div>
                <div style={{ padding: "4px 8px", borderRadius: 4, background: "rgba(16,185,129,0.16)", color: "#86efac" }}>
                  + def verify_user(token): return decode_jwt(token)
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <span className="btn btn-success" style={{ padding: "4px 10px", fontSize: 11 }}>
                    Approve &amp; Apply
                  </span>
                  <span className="btn btn-danger" style={{ padding: "4px 10px", fontSize: 11 }}>
                    Reject
                  </span>
                </div>
              </div>
            </FrameShell>
            <h3 style={{ margin: "0 0 6px", fontSize: 18 }}>ATHEON AI Assistant</h3>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "#94a3b8" }}>
              Context-aware AI coding agent with encrypted BYOK keys and mandatory diff approval before disk writes.
            </p>
            <button className="btn" onClick={() => onGetStarted("register")}>
              Try AI Assistant
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: More ways to use ATHEON (2-col + 3-col visual cards like GitHub screenshot) */}
      <section id="more-ways" style={{ maxWidth: 1140, margin: "0 auto", padding: "36px 24px 64px" }}>
        <h2 style={{ textAlign: "center", fontSize: 30, margin: "0 0 28px" }}>More ways to use ATHEON</h2>

        {/* Row 1: 2 Columns */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>
          <div className="card" style={{ background: "#0b101b", padding: 20 }}>
            <FrameShell title="Cloud Codespace Sandbox" badge={<span className="badge badge-running">Port 8000</span>}>
              <div style={{ display: "grid", gap: 6, fontSize: 12 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="badge">Python</span>
                  <span className="badge">Node.js</span>
                  <span className="badge">Java</span>
                  <span className="badge">C++</span>
                  <span className="badge">Go</span>
                </div>
                <div style={{ padding: 8, borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b", fontFamily: "Consolas, monospace", fontSize: 11 }}>
                  <div style={{ color: "#34d399" }}>✓ Dependencies installed</div>
                  <div style={{ color: "#60a5fa" }}>✓ Preview live: Public / Private URL</div>
                </div>
              </div>
            </FrameShell>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <Cpu size={16} color="#34d399" /> Isolated Codespaces
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: "#94a3b8" }}>
              One dedicated workspace per repository with auto-install dependencies, resource limits, and shareable previews.
            </p>
          </div>

          <div className="card" style={{ background: "#0b101b", padding: 20 }}>
            <FrameShell title="Intelligent Git & Conflict Fix" badge={<span className="badge">AI Powered</span>}>
              <div style={{ display: "grid", gap: 6, fontSize: 11 }}>
                <div style={{ padding: "6px 8px", borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b", color: "#93c5fd" }}>
                  <GitCommit size={12} style={{ verticalAlign: "middle", marginRight: 6 }} />
                  Suggested: <code>feat: implement auth and db</code>
                </div>
                <div style={{ padding: "6px 8px", borderRadius: 6, background: "rgba(245,158,11,0.12)", border: "1px solid #92400e", color: "#fcd34d" }}>
                  Conflict explained in <code>app.py</code> → <strong>Apply AI Resolution</strong>
                </div>
              </div>
            </FrameShell>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <GitBranch size={16} color="#60a5fa" /> Intelligent Git Operations
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: "#94a3b8" }}>
              AI-generated commit messages, commit summaries, PR descriptions, and 1-click merge conflict resolution.
            </p>
          </div>
        </div>

        {/* Row 2: 3 Columns */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
          <div className="card" style={{ background: "#0b101b", padding: 18 }}>
            <FrameShell title="AI Project Onboarding">
              <div style={{ display: "grid", gap: 6, fontSize: 11 }}>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  <span className="badge">Python</span>
                  <span className="badge badge-running">FastAPI</span>
                  <span className="badge badge-running">React</span>
                </div>
                <div style={{ padding: 6, borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b", fontFamily: "Consolas, monospace", color: "#93c5fd" }}>
                  Browser → API → Services → DB
                </div>
              </div>
            </FrameShell>
            <h3 style={{ margin: "0 0 6px", fontSize: 15, display: "flex", alignItems: "center", gap: 6 }}>
              <Compass size={15} color="#34d399" /> Project Onboarding
            </h3>
            <p style={{ margin: 0, fontSize: 12, color: "#94a3b8" }}>
              Detects stack, dependencies, Mermaid architecture, run steps, and config issues automatically.
            </p>
          </div>

          <div className="card" style={{ background: "#0b101b", padding: 18 }}>
            <FrameShell title="README & PDF Previews">
              <div style={{ display: "grid", gap: 6, fontSize: 11 }}>
                <div style={{ padding: 6, borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b" }}>
                  <strong style={{ color: "#60a5fa" }}>README.md</strong> • Rendered Markdown
                </div>
                <div style={{ padding: 6, borderRadius: 6, background: "#0b101b", border: "1px solid #1e293b" }}>
                  <strong style={{ color: "#f87171" }}>report.pdf</strong> • Inline PDF &amp; Image Viewer
                </div>
              </div>
            </FrameShell>
            <h3 style={{ margin: "0 0 6px", fontSize: 15, display: "flex", alignItems: "center", gap: 6 }}>
              <Eye size={15} color="#a78bfa" /> Rich File Previews
            </h3>
            <p style={{ margin: 0, fontSize: 12, color: "#94a3b8" }}>
              Preview Markdown, PDFs, images, SVGs, HTML, and CSV tables inside the Repo Browser &amp; IDE.
            </p>
          </div>

          <div className="card" style={{ background: "#0b101b", padding: 18 }}>
            <FrameShell title="Developer Community">
              <div style={{ display: "grid", gap: 6, fontSize: 11 }}>
                <div style={{ display: "flex", gap: 3 }}>
                  {["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353", "#006d32", "#26a641", "#39d353"].map((c, idx) => (
                    <span key={idx} style={{ width: 12, height: 12, borderRadius: 2, background: c }} />
                  ))}
                </div>
                <div style={{ color: "#cbd5e1" }}>
                  Followers • Friends • Allow Contribute
                </div>
              </div>
            </FrameShell>
            <h3 style={{ margin: "0 0 6px", fontSize: 15, display: "flex", alignItems: "center", gap: 6 }}>
              <Users size={15} color="#60a5fa" /> Profiles &amp; Friends
            </h3>
            <p style={{ margin: 0, fontSize: 12, color: "#94a3b8" }}>
              Follow developers, send friend requests, view contribution heatmaps, and grant project access.
            </p>
          </div>
        </div>
      </section>

      {/* Split Community CTA Banner (matches uploaded footer template) */}
      <section style={{ maxWidth: 1140, margin: "0 auto", padding: "12px 24px 56px" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            borderRadius: 12,
            border: "1px solid #1e293b",
            background: "#0b101b",
            overflow: "hidden",
          }}
        >
          <div style={{ padding: 32, borderRight: "1px solid #1e293b", display: "grid", gap: 18, alignContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "#94a3b8" }}>
              BUILT WITH ATHEON
              <span style={{ width: 8, height: 8, background: "#10b981", display: "inline-block" }} />
            </div>
            <h2 style={{ margin: 0, fontSize: 30, lineHeight: 1.2, fontWeight: 700 }}>
              Join the next-gen
              <br />
              developer community
            </h2>
          </div>

          <div style={{ padding: 32, display: "grid", gap: 20, alignContent: "space-between" }}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#94a3b8" }}>
              Every project adds something new to the community. Explore what developers are
              building across ATHEON, then create an account and contribute your own.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onGetStarted("register");
              }}
              style={{
                display: "flex",
                gap: 8,
                padding: 5,
                borderRadius: 8,
                background: "#070b14",
                border: "1px solid #1e293b",
              }}
            >
              <input
                className="input"
                type="email"
                placeholder="Enter your email"
                value={signupEmail}
                onChange={(e) => setSignupEmail(e.target.value)}
                style={{ border: "none", background: "transparent", flex: 1 }}
              />
              <button
                type="submit"
                className="btn btn-success"
                style={{ fontWeight: 600 }}
              >
                Sign up for ATHEON
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Main Footer */}
      <footer style={{ borderTop: "2px solid #10b981", background: "#0b101b" }}>
        <div style={{ maxWidth: 1140, margin: "0 auto", padding: "48px 24px 36px" }}>
          {/* Newsletter Row */}
          <div style={{ marginBottom: 40, maxWidth: 360 }}>
            <div style={{ marginBottom: 18 }}>
              <AtheonLogo size={34} showWordmark />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "#e2e8f0", marginBottom: 8 }}>
              <span style={{ width: 8, height: 8, background: "#10b981", display: "inline-block" }} />
              THE DEVELOPER NEWSLETTER
            </div>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "#94a3b8", lineHeight: 1.5 }}>
              Get tips, technical guides, and best practices. Twice a month. Right in your inbox.
            </p>
            <button
              type="button"
              className="btn btn-success"
              onClick={() => setSubscribed(true)}
            >
              {subscribed ? "Subscribed ✓" : "Subscribe"}
            </button>
          </div>

          {/* 4-Column Footer Links */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: 24,
              paddingTop: 28,
              borderTop: "1px solid #1e293b",
              fontSize: 13,
            }}
          >
            {[
              {
                heading: "PLATFORM",
                links: [
                  "Cloud IDE",
                  "Codespaces",
                  "ATHEON AI",
                  "Pull Requests",
                  "File Previews",
                  "Intelligent Git",
                  "Project Onboarding",
                ],
              },
              {
                heading: "DEVELOPERS",
                links: [
                  "OpenAPI Docs",
                  "BYOK AI Gateway",
                  "Multi-Language",
                  "Monaco Editor",
                  "xterm.js Terminal",
                  "Workspace Search",
                ],
              },
              {
                heading: "COMMUNITY",
                links: [
                  "Developer Profiles",
                  "Friends & Access",
                  "Public Repositories",
                  "Contribution Heatmaps",
                  "Usage & Audit",
                ],
              },
              {
                heading: "ATHEON",
                links: [
                  "About ATHEON",
                  "Security & Privacy",
                  "Architecture",
                  "Sign In",
                  "Create Account",
                ],
              },
            ].map((col) => (
              <div key={col.heading} style={{ display: "grid", gap: 10, alignContent: "start" }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.8, color: "#64748b" }}>
                  {col.heading}
                </div>
                {col.links.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      if (label === "Sign In") onGetStarted("login");
                      else if (label === "Create Account") onGetStarted("register");
                      else if (label === "OpenAPI Docs") window.open("http://127.0.0.1:8000/docs", "_blank");
                      else window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      textAlign: "left",
                      color: "#cbd5e1",
                      fontSize: 13,
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Legal & Locale Strip */}
        <div style={{ borderTop: "1px solid #1e293b", background: "#070b14" }}>
          <div
            style={{
              maxWidth: 1140,
              margin: "0 auto",
              padding: "16px 24px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              fontSize: 11,
              color: "#64748b",
            }}
          >
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              <span>© 2026 ATHEON STUDIO</span>
              <span>TERMS</span>
              <span>PRIVACY</span>
              <span>SECURITY</span>
              <span>STATUS</span>
            </div>
            <div
              className="badge"
              style={{ background: "#0b101b", borderColor: "#1e293b", color: "#cbd5e1", padding: "4px 10px" }}
            >
              <Globe size={12} /> English
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

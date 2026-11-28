import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Code2,
  Compass,
  FolderGit2,
  GitPullRequest,
  Home,
  Laptop,
  Search,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { Repository, User } from "../types";
import { AtheonLogo } from "./AtheonLogo";

interface NavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  user?: User;
  onNavigateDashboard: () => void;
  onNavigateProfile?: () => void;
  onNavigateFriends?: () => void;
  onSelectRepo?: (repo: Repository) => void;
  onSelectTab?: (tab: "code" | "pulls" | "insights" | "settings") => void;
  onOpenIde?: () => void;
}

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  open,
  onClose,
  user,
  onNavigateDashboard,
  onNavigateProfile,
  onNavigateFriends,
  onSelectRepo,
  onSelectTab,
  onOpenIde,
}) => {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [filter, setFilter] = useState("");
  const [showFilter, setShowFilter] = useState(false);

  useEffect(() => {
    if (!open) return;
    void api.listRepos().then(setRepos).catch(() => {});
  }, [open]);

  const filteredRepos = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return repos.slice(0, 6);
    return repos.filter((r) => r.name.toLowerCase().includes(q)).slice(0, 8);
  }, [repos, filter]);

  if (!open) return null;

  const navItemStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "8px 10px",
    borderRadius: 6,
    border: "none",
    background: "transparent",
    color: "#e2e8f0",
    fontSize: 13,
    fontWeight: 500,
    textAlign: "left",
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        background: "rgba(2, 6, 23, 0.65)",
        backdropFilter: "blur(2px)",
      }}
      onClick={onClose}
    >
      <aside
        style={{
          width: 300,
          height: "100%",
          background: "#0b101b",
          borderRight: "1px solid #1e293b",
          display: "flex",
          flexDirection: "column",
          padding: 16,
          overflowY: "auto",
          boxShadow: "8px 0 32px rgba(0,0,0,0.45)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Brand + Close */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 16,
          }}
        >
          <AtheonLogo size={30} showWordmark />
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: "#94a3b8",
              padding: 4,
              display: "grid",
              placeItems: "center",
            }}
            title="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Primary List */}
        <div style={{ display: "grid", gap: 2 }}>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              onNavigateDashboard();
            }}
          >
            <Home size={16} color="#94a3b8" /> Home
          </button>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              if (onSelectTab) onSelectTab("insights");
              else onNavigateDashboard();
            }}
          >
            <Activity size={16} color="#94a3b8" /> Activity &amp; Insights
          </button>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              if (onSelectTab) onSelectTab("pulls");
              else onNavigateDashboard();
            }}
          >
            <GitPullRequest size={16} color="#94a3b8" /> Pull requests
          </button>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              onNavigateDashboard();
            }}
          >
            <FolderGit2 size={16} color="#94a3b8" /> All repositories
          </button>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              if (onOpenIde) onOpenIde();
              else onNavigateDashboard();
            }}
          >
            <Laptop size={16} color="#94a3b8" /> Codespaces
          </button>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              if (onOpenIde) onOpenIde();
              else onNavigateDashboard();
            }}
          >
            <Bot size={16} color="#94a3b8" /> ATHEON AI
          </button>
        </div>

        <div style={{ borderTop: "1px solid #1e293b", margin: "12px 0" }} />

        {/* Community / Explore List */}
        <div style={{ display: "grid", gap: 2 }}>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              onNavigateFriends?.();
            }}
          >
            <Compass size={16} color="#94a3b8" /> Explore Developers
          </button>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              onNavigateFriends?.();
            }}
          >
            <Users size={16} color="#94a3b8" /> Friends &amp; Access
          </button>
          <button
            type="button"
            style={navItemStyle}
            onClick={() => {
              onClose();
              onNavigateProfile?.();
            }}
          >
            <UserIcon size={16} color="#94a3b8" /> Developer Profile
          </button>
        </div>

        <div style={{ borderTop: "1px solid #1e293b", margin: "12px 0" }} />

        {/* Top Repositories */}
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 4px" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8" }}>Top repositories</span>
            <button
              type="button"
              onClick={() => setShowFilter((v) => !v)}
              style={{ background: "none", border: "none", color: "#94a3b8", padding: 2 }}
              title="Filter repositories"
            >
              <Search size={14} />
            </button>
          </div>

          {showFilter && (
            <input
              className="input"
              style={{ padding: "5px 8px", fontSize: 12, background: "#070b14" }}
              placeholder="Find a repository..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              autoFocus
            />
          )}

          <div style={{ display: "grid", gap: 2 }}>
            {filteredRepos.map((r) => (
              <button
                key={r.id}
                type="button"
                style={{
                  ...navItemStyle,
                  padding: "6px 8px",
                }}
                onClick={() => {
                  onClose();
                  onSelectRepo?.(r);
                }}
              >
                <span
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: user?.avatar_color || "#3b82f6",
                    color: "#ffffff",
                    fontSize: 10,
                    fontWeight: 700,
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  {r.name.slice(0, 1).toUpperCase()}
                </span>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {user?.username || user?.name || "atheon"}/{r.name}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigateDashboard();
            }}
            style={{
              background: "none",
              border: "none",
              color: "#94a3b8",
              fontSize: 12,
              textAlign: "left",
              padding: "4px 8px",
            }}
          >
            Show more
          </button>
        </div>
      </aside>
    </div>
  );
};

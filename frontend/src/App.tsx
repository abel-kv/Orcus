import React, { useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "./api/client";
import { AuthView } from "./components/AuthView";
import { CloudIdeView } from "./components/CloudIdeView";
import { DashboardView } from "./components/DashboardView";
import { FriendsView } from "./components/FriendsView";
import { LandingView } from "./components/LandingView";
import { ProfileView } from "./components/ProfileView";
import { RepoBrowserView } from "./components/RepoBrowserView";
import type { Repository, User, Workspace } from "./types";

type ActiveView =
  | { kind: "dashboard" }
  | { kind: "profile"; userId?: string }
  | { kind: "friends" }
  | { kind: "repo"; repo: Repository }
  | { kind: "ide"; workspace: Workspace; repo?: Repository };

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [authScreen, setAuthScreen] = useState<"landing" | "login" | "register">("landing");
  const [view, setView] = useState<ActiveView>({ kind: "dashboard" });
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    void (async () => {
      try {
        const me = await api.me();
        setUser(me);
      } catch {
        setStoredToken(null);
      } finally {
        setCheckingAuth(false);
      }
    })();
  }, []);

  function handleLogout() {
    setStoredToken(null);
    setUser(null);
    setAuthScreen("landing");
    setView({ kind: "dashboard" });
  }

  async function handleLaunchIde(repo: Repository, runtime: "python" | "node" | "static") {
    setGlobalError(null);
    try {
      const ws = await api.launchWorkspace({ repository_id: repo.id, runtime });
      setView({ kind: "ide", workspace: ws, repo });
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Failed to launch workspace");
    }
  }

  if (checkingAuth) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "var(--text-muted)" }}>
        Loading ATHEON...
      </div>
    );
  }

  if (!user) {
    if (authScreen === "landing") {
      return <LandingView onGetStarted={(mode) => setAuthScreen(mode)} />;
    }
    return (
      <AuthView
        initialMode={authScreen}
        onBack={() => setAuthScreen("landing")}
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          setView({ kind: "dashboard" });
        }}
      />
    );
  }

  return (
    <>
      {globalError && (
        <div
          style={{
            position: "fixed",
            top: 16,
            right: 16,
            zIndex: 1000,
            background: "#7f1d1d",
            border: "1px solid var(--danger)",
            color: "#fecaca",
            padding: "10px 14px",
            borderRadius: 8,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <span>{globalError}</span>
          <button
            className="btn"
            style={{ padding: "2px 8px" }}
            onClick={() => setGlobalError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {view.kind === "dashboard" && (
        <DashboardView
          user={user}
          onLogout={handleLogout}
          onOpenRepo={(repo) => setView({ kind: "repo", repo })}
          onOpenWorkspace={(workspace, repo) => setView({ kind: "ide", workspace, repo })}
          onOpenProfile={() => setView({ kind: "profile" })}
          onOpenFriends={() => setView({ kind: "friends" })}
        />
      )}

      {view.kind === "profile" && (
        <ProfileView
          user={user}
          viewedUserId={view.userId}
          onBack={() => setView({ kind: "dashboard" })}
          onUserUpdated={(updated) => setUser(updated)}
          onOpenRepo={(repo) => setView({ kind: "repo", repo })}
          onOpenFriends={() => setView({ kind: "friends" })}
          onOpenUserProfile={(uid) => setView({ kind: "profile", userId: uid })}
        />
      )}

      {view.kind === "friends" && (
        <FriendsView
          user={user}
          onBackToProfile={() => setView({ kind: "profile" })}
          onBackToDashboard={() => setView({ kind: "dashboard" })}
          onOpenUserProfile={(uid) => setView({ kind: "profile", userId: uid })}
        />
      )}

      {view.kind === "repo" && (
        <RepoBrowserView
          repo={view.repo}
          user={user}
          onBack={() => setView({ kind: "dashboard" })}
          onOpenProfile={() => setView({ kind: "profile" })}
          onOpenFriends={() => setView({ kind: "friends" })}
          onSelectRepo={(r) => setView({ kind: "repo", repo: r })}
          onLaunchIde={(repo, runtime) => {
            void handleLaunchIde(repo, runtime);
          }}
        />
      )}

      {view.kind === "ide" && (
        <CloudIdeView
          workspace={view.workspace}
          repo={view.repo}
          onBack={() => setView({ kind: "dashboard" })}
        />
      )}
    </>
  );
};

export default App;

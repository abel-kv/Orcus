import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { isAvatarImage } from "./UserAvatar";
import type {
  Collaborator,
  FriendsOverview,
  PublicUser,
  Repository,
  User,
} from "../types";

interface FriendsViewProps {
  user: User;
  onBackToProfile: () => void;
  onBackToDashboard: () => void;
  onOpenUserProfile: (userId: string) => void;
}

function buildIdenticonGrid(seed: string): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const grid: boolean[][] = [];
  for (let r = 0; r < 5; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < 3; c += 1) {
      row.push(((hash >>> ((r * 3 + c) % 31)) & 1) === 1);
    }
    grid.push([row[0], row[1], row[2], row[1], row[0]]);
  }
  return grid;
}

const SmallIdenticon: React.FC<{ seed: string; color?: string }> = ({
  seed,
  color = "#7ee787",
}) => {
  if (isAvatarImage(color)) {
    return (
      <img
        src={color}
        alt={seed}
        style={{
          width: 48,
          height: 48,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
          border: "1px solid var(--border)",
        }}
      />
    );
  }
  const grid = useMemo(() => buildIdenticonGrid(seed), [seed]);
  return (
    <div
      style={{
        width: 48,
        height: 48,
        borderRadius: "50%",
        background: "#f0f6fc",
        border: "1px solid #30363d",
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
      }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 6px)", gap: 1 }}>
        {grid.flat().map((filled, idx) => (
          <div
            key={idx}
            style={{
              width: 6,
              height: 6,
              background: filled ? color : "transparent",
              borderRadius: 1,
            }}
          />
        ))}
      </div>
    </div>
  );
};

export const FriendsView: React.FC<FriendsViewProps> = ({
  user,
  onBackToProfile,
  onBackToDashboard,
  onOpenUserProfile,
}) => {
  const [tab, setTab] = useState<"friends" | "discover" | "requests" | "contribute">("friends");
  const [friendsData, setFriendsData] = useState<FriendsOverview>({
    friends: [],
    incoming_requests: [],
    outgoing_requests: [],
  });
  const [userSearch, setUserSearch] = useState("");
  const [searchResults, setSearchResults] = useState<PublicUser[]>([]);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState("");
  const [selectedFriendId, setSelectedFriendId] = useState("");
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshAll(repoIdOverride?: string) {
    try {
      const [f, u, r] = await Promise.all([
        api.listFriends(),
        api.searchUsers(userSearch),
        api.listRepos(),
      ]);
      setFriendsData(f);
      setSearchResults(u);
      setRepos(r);
      const owned = r.filter((repo) => repo.owner_id === user.id);
      const activeRepoId = repoIdOverride || selectedRepoId || owned[0]?.id || "";
      if (activeRepoId) {
        setSelectedRepoId(activeRepoId);
        const cols = await api.listRepoCollaborators(activeRepoId).catch(() => []);
        setCollaborators(cols);
      }
      if (!selectedFriendId && f.friends.length > 0) {
        setSelectedFriendId(f.friends[0].id);
      }
    } catch {
      // ignore load errors
    }
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  const myGrid = useMemo(
    () => buildIdenticonGrid(user.username || user.email || user.name),
    [user.username, user.email, user.name]
  );

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "radial-gradient(ellipse at top right, rgba(37, 99, 235, 0.12), transparent 50%), var(--bg)",
        color: "var(--text)",
      }}
    >
      <div
        style={{
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-elevated)",
          padding: "12px 24px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn" onClick={onBackToProfile}>
            <ArrowLeft size={14} /> Profile Overview
          </button>
          <button className="btn" onClick={onBackToDashboard}>
            Dashboard
          </button>
        </div>
        <div style={{ fontSize: 13, color: "var(--text-muted)" }}>ORCUS Friends &amp; Contributors</div>
      </div>

      <div
        style={{
          maxWidth: 1180,
          margin: "0 auto",
          padding: "28px 24px",
          display: "grid",
          gridTemplateColumns: "296px 1fr",
          gap: 28,
        }}
      >
        {/* Left Profile Summary Column (matches GitHub screenshot) */}
        <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div
            style={{
              width: 240,
              height: 240,
              borderRadius: "50%",
              background: "var(--bg-elevated)",
              border: "2px solid var(--border)",
              boxShadow: "0 8px 28px rgba(37, 99, 235, 0.18)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 28px)", gap: 2 }}>
              {myGrid.flat().map((filled, idx) => (
                <div
                  key={idx}
                  style={{
                    width: 28,
                    height: 28,
                    background: filled ? user.avatar_color || "#e16b7a" : "transparent",
                    borderRadius: 3,
                  }}
                />
              ))}
            </div>
          </div>

          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>{user.name}</h1>
            <div style={{ fontSize: 18, color: "#8b949e" }}>
              {user.username || user.email.split("@")[0]}
            </div>
          </div>

          {user.bio && <div style={{ fontSize: 14 }}>{user.bio}</div>}

          <button
            className="btn"
            style={{ justifyContent: "center", background: "#21262d", borderColor: "#30363d" }}
            onClick={onBackToProfile}
          >
            Edit profile
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#8b949e" }}>
            <Users size={14} />
            <span>
              <strong style={{ color: "#e6edf3" }}>{friendsData.friends.length}</strong> friends Â·{" "}
              <strong style={{ color: "#e6edf3" }}>{friendsData.incoming_requests.length}</strong>{" "}
              requests
            </span>
          </div>
        </div>

        {/* Right Friends & Network Column */}
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <div style={{ display: "flex", gap: 8, borderBottom: "1px solid #30363d", paddingBottom: 12 }}>
            <button
              className={`btn ${tab === "friends" ? "btn-primary" : ""}`}
              onClick={() => setTab("friends")}
            >
              Friends ({friendsData.friends.length})
            </button>
            <button
              className={`btn ${tab === "discover" ? "btn-primary" : ""}`}
              onClick={() => setTab("discover")}
            >
              Find Developers
            </button>
            <button
              className={`btn ${tab === "requests" ? "btn-primary" : ""}`}
              onClick={() => setTab("requests")}
            >
              Requests ({friendsData.incoming_requests.length})
            </button>
            <button
              className={`btn ${tab === "contribute" ? "btn-primary" : ""}`}
              onClick={() => setTab("contribute")}
            >
              Allow Contributions
            </button>
          </div>

          {(error || notice) && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 6,
                background: error ? "#450a0a" : "#0e4429",
                border: `1px solid ${error ? "#f85149" : "#3fb950"}`,
                fontSize: 13,
              }}
            >
              {error ?? notice}
            </div>
          )}

          {tab === "friends" && (
            <div>
              {friendsData.friends.length === 0 ? (
                <div style={{ padding: 20, color: "#8b949e", fontSize: 14 }}>
                  No friends added yet. Switch to <strong>Find Developers</strong> to search and send friend requests.
                </div>
              ) : (
                friendsData.friends.map((f) => (
                  <div
                    key={f.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "16px 0",
                      borderBottom: "1px solid #21262d",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <SmallIdenticon seed={f.username || f.email} color={f.avatar_color} />
                      <button
                        type="button"
                        onClick={() => onOpenUserProfile(f.id)}
                        style={{ background: "none", border: "none", textAlign: "left", padding: 0 }}
                      >
                        <div style={{ fontSize: 15 }}>
                          <strong style={{ color: "#58a6ff" }}>{f.name}</strong>{" "}
                          <span style={{ color: "#8b949e", marginLeft: 4 }}>
                            {f.username || f.email.split("@")[0]}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: "#8b949e", marginTop: 2 }}>
                          {f.bio || f.email}
                        </div>
                      </button>
                    </div>
                    <button
                      className="btn"
                      style={{ background: "#21262d", borderColor: "#30363d", fontSize: 12 }}
                      onClick={() => {
                        if (!f.friendship_id) return;
                        void api.rejectFriendRequest(f.friendship_id).then(() => {
                          setNotice(`Removed ${f.name}`);
                          void refreshAll();
                        });
                      }}
                    >
                      Unfriend
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "discover" && (
            <div style={{ display: "grid", gap: 12 }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void api.searchUsers(userSearch).then(setSearchResults);
                }}
                style={{ display: "flex", gap: 8 }}
              >
                <input
                  className="input"
                  placeholder="Find users by name, username, or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
                <button className="btn btn-primary" type="submit">
                  <Search size={14} /> Search
                </button>
              </form>

              {searchResults.length === 0 ? (
                <div style={{ padding: 16, color: "#8b949e", fontSize: 13 }}>No matching users found.</div>
              ) : (
                searchResults.map((u) => (
                  <div
                    key={u.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "14px 0",
                      borderBottom: "1px solid #21262d",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <SmallIdenticon seed={u.username || u.email} color={u.avatar_color} />
                      <button
                        type="button"
                        onClick={() => onOpenUserProfile(u.id)}
                        style={{ background: "none", border: "none", textAlign: "left", padding: 0 }}
                      >
                        <div style={{ fontSize: 15 }}>
                          <strong style={{ color: "#58a6ff" }}>{u.name}</strong>{" "}
                          <span style={{ color: "#8b949e", marginLeft: 4 }}>
                            {u.username || u.email.split("@")[0]}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: "#8b949e", marginTop: 2 }}>
                          {u.bio || u.email}
                        </div>
                      </button>
                    </div>

                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <button
                        className="btn"
                        onClick={() =>
                          void (u.is_following ? api.unfollowUser(u.id) : api.followUser(u.id)).then(
                            () => void refreshAll()
                          )
                        }
                      >
                        {u.is_following ? "Unfollow" : "Follow"}
                      </button>
                      {u.friendship_status === "accepted" ? (
                        <span className="badge badge-running">Friends</span>
                      ) : u.friendship_status === "pending_sent" ? (
                        <span className="badge">Request Sent</span>
                      ) : u.friendship_status === "pending_received" && u.friendship_id ? (
                        <button
                          className="btn btn-success"
                          onClick={() =>
                            void api.acceptFriendRequest(u.friendship_id!).then(() => void refreshAll())
                          }
                        >
                          Accept
                        </button>
                      ) : (
                        <button
                          className="btn btn-primary"
                          onClick={() =>
                            void api
                              .sendFriendRequest(u.id)
                              .then(() => {
                                setNotice(`Friend request sent to ${u.name}`);
                                setError(null);
                                void refreshAll();
                              })
                              .catch((err) =>
                                setError(err instanceof Error ? err.message : "Request failed")
                              )
                          }
                        >
                          <UserPlus size={14} /> Add Friend
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "requests" && (
            <div style={{ display: "grid", gap: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>Incoming Requests</div>
              {friendsData.incoming_requests.length === 0 ? (
                <div style={{ fontSize: 13, color: "#8b949e" }}>No incoming friend requests.</div>
              ) : (
                friendsData.incoming_requests.map((req) => (
                  <div
                    key={req.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "12px 0",
                      borderBottom: "1px solid #21262d",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <SmallIdenticon seed={req.user.username || req.user.email} color={req.user.avatar_color} />
                      <div>
                        <strong>{req.user.name}</strong>
                        <div style={{ fontSize: 12, color: "#8b949e" }}>{req.user.email}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        className="btn btn-success"
                        onClick={() =>
                          void api.acceptFriendRequest(req.id).then(() => {
                            setNotice(`Accepted ${req.user.name}`);
                            void refreshAll();
                          })
                        }
                      >
                        <Check size={14} /> Accept
                      </button>
                      <button
                        className="btn"
                        onClick={() =>
                          void api.rejectFriendRequest(req.id).then(() => void refreshAll())
                        }
                      >
                        <X size={14} /> Decline
                      </button>
                    </div>
                  </div>
                ))
              )}

              {friendsData.outgoing_requests.length > 0 && (
                <>
                  <div style={{ fontSize: 14, fontWeight: 600, marginTop: 12 }}>Sent Requests</div>
                  {friendsData.outgoing_requests.map((req) => (
                    <div
                      key={req.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 0",
                        borderBottom: "1px solid #21262d",
                        fontSize: 13,
                      }}
                    >
                      <span>
                        <strong>{req.user.name}</strong> ({req.user.email})
                      </span>
                      <span className="badge">Pending</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {tab === "contribute" && (
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ fontSize: 14, color: "#8b949e" }}>
                Allow accepted friends to open Codespaces, push branches, and submit Pull Requests to your repositories.
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8 }}>
                <select
                  className="select"
                  value={selectedRepoId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedRepoId(nextId);
                    void api.listRepoCollaborators(nextId).then(setCollaborators).catch(() => {});
                  }}
                >
                  {repos
                    .filter((r) => r.owner_id === user.id)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
                <select
                  className="select"
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value)}
                >
                  <option value="">Select an accepted friend...</option>
                  {friendsData.friends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.email})
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-success"
                  disabled={!selectedRepoId || !selectedFriendId}
                  onClick={() =>
                    void api
                      .addRepoCollaborator(selectedRepoId, selectedFriendId)
                      .then(() => {
                        setNotice("Contributor access granted");
                        setError(null);
                        void refreshAll(selectedRepoId);
                      })
                      .catch((err) =>
                        setError(err instanceof Error ? err.message : "Failed to grant access")
                      )
                  }
                >
                  Allow Contribute
                </button>
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Allowed Contributors</div>
                {collaborators.length === 0 ? (
                  <div style={{ fontSize: 12, color: "#8b949e" }}>No contributors added to this repository yet.</div>
                ) : (
                  collaborators.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 12px",
                        borderRadius: 6,
                        background: "#161b22",
                        border: "1px solid #30363d",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <SmallIdenticon seed={c.user.username || c.user.email} color={c.user.avatar_color} />
                        <div>
                          <strong>{c.user.name}</strong>{" "}
                          <span style={{ color: "#8b949e", fontSize: 12 }}>{c.user.email}</span>
                        </div>
                      </div>
                      <button
                        className="btn"
                        title="Revoke access"
                        onClick={() =>
                          void api
                            .removeRepoCollaborator(selectedRepoId, c.user_id)
                            .then(() => void refreshAll(selectedRepoId))
                        }
                      >
                        <Trash2 size={14} /> Revoke
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

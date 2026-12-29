import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Award,
  FolderGit2,
  GitCommit,
  Globe,
  Mail,
  MapPin,
  Pencil,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { AVATAR_LIST, isAvatarImage, UserAvatar } from "./UserAvatar";
import type { Repository, User, UserProfileDetail } from "../types";

interface ProfileViewProps {
  user: User;
  viewedUserId?: string;
  onBack: () => void;
  onUserUpdated: (user: User) => void;
  onOpenRepo: (repo: Repository) => void;
  onOpenFriends: () => void;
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
      const bit = ((hash >>> ((r * 3 + c) % 31)) & 1) === 1;
      row.push(bit);
    }
    grid.push([row[0], row[1], row[2], row[1], row[0]]);
  }
  return grid;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  viewedUserId,
  onBack,
  onUserUpdated,
  onOpenRepo,
  onOpenFriends,
  onOpenUserProfile,
}) => {
  const targetUserId = viewedUserId ?? user.id;
  const isSelf = targetUserId === user.id;

  const [detail, setDetail] = useState<UserProfileDetail | null>(null);
  const [tab, setTab] = useState<"overview" | "repos" | "followers" | "following">("overview");
  const [editing, setEditing] = useState(false);

  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username ?? user.email.split("@")[0]);
  const [bio, setBio] = useState(user.bio ?? "");
  const [location, setLocation] = useState(user.location ?? "");
  const [website, setWebsite] = useState(user.website ?? "");
  const [avatarColor, setAvatarColor] = useState(user.avatar_color ?? "#e16b7a");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadProfile() {
    try {
      const res = await api.getUserProfile(targetUserId);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load profile");
    }
  }

  useEffect(() => {
    setTab("overview");
    setEditing(false);
    void loadProfile();
  }, [targetUserId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateProfile({
        name: name.trim(),
        username: username.trim(),
        bio: bio.trim(),
        location: location.trim(),
        website: website.trim(),
        avatar_color: avatarColor,
      });
      onUserUpdated(updated);
      setEditing(false);
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSaving(false);
    }
  }

  const profileUser = detail?.user;
  const displayColor = isSelf ? avatarColor : profileUser?.avatar_color || "#e16b7a";
  const displayName = isSelf ? user.name : profileUser?.name || "Loading...";
  const displayUsername = isSelf
    ? user.username || user.email.split("@")[0]
    : profileUser?.username || profileUser?.email.split("@")[0] || "";
  const displayBio = isSelf ? user.bio : profileUser?.bio;
  const displayEmail = isSelf ? user.email : profileUser?.email || "";
  const displayLocation = isSelf ? user.location : profileUser?.location;
  const displayWebsite = isSelf ? user.website : profileUser?.website;

  const identicon = useMemo(
    () => buildIdenticonGrid(displayUsername || displayEmail || displayName),
    [displayUsername, displayEmail, displayName]
  );

  const publicRepos = detail?.public_repos ?? [];
  const events = detail?.contributions ?? [];
  const contributionDates = detail?.contribution_dates ?? [];

  const contributionData = useMemo(() => {
    const counts = new Map<string, number>();
    if (contributionDates.length > 0) {
      for (const day of contributionDates) {
        counts.set(day, (counts.get(day) ?? 0) + 1);
      }
    } else {
      for (const ev of events) {
        const day = ev.timestamp.slice(0, 10);
        counts.set(day, (counts.get(day) ?? 0) + 1);
      }
    }
    for (const r of publicRepos) {
      const day = r.created_at.slice(0, 10);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }

    const totalWeeks = 28;
    const today = new Date();
    const cells: { date: string; count: number }[][] = [];
    const totalDays = totalWeeks * 7;
    const start = new Date(today);
    start.setDate(today.getDate() - totalDays + 1);

    for (let w = 0; w < totalWeeks; w += 1) {
      const week: { date: string; count: number }[] = [];
      for (let d = 0; d < 7; d += 1) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + w * 7 + d);
        const iso = cur.toISOString().slice(0, 10);
        week.push({ date: iso, count: counts.get(iso) ?? 0 });
      }
      cells.push(week);
    }
    const totalCount = Array.from(counts.values()).reduce((a, b) => a + b, 0);
    return { cells, totalCount };
  }, [events, contributionDates, publicRepos]);

  function levelColor(count: number): string {
    if (count === 0) return "#161b22";
    if (count === 1) return "#0e4429";
    if (count <= 3) return "#006d32";
    if (count <= 6) return "#26a641";
    return "#39d353";
  }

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
          <button className="btn" onClick={onBack}>
            <ArrowLeft size={14} /> Back to Dashboard
          </button>
          {!isSelf && (
            <button className="btn" onClick={() => onOpenUserProfile(user.id)}>
              My Profile
            </button>
          )}
          <button className="btn" onClick={onOpenFriends}>
            <Users size={14} /> Friends &amp; Find Users
          </button>
        </div>
        <div style={{ fontSize: 13, color: "var(--text-muted)" }}>ORCUS Developer Profile</div>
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
        {/* Left Profile Column */}
        <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div
            style={{
              width: 240,
              height: 240,
              borderRadius: "50%",
              background: "var(--bg-elevated)",
              border: "2px solid var(--border)",
              boxShadow: "0 8px 28px rgba(15, 23, 42, 0.18)",
              display: "grid",
              placeItems: "center",
              overflow: "hidden",
            }}
          >
            {isAvatarImage(displayColor) ? (
              <UserAvatar name={displayName} avatar={displayColor} size={236} />
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 28px)", gap: 2 }}>
                {identicon.flat().map((filled, idx) => (
                  <div
                    key={idx}
                    style={{
                      width: 28,
                      height: 28,
                      background: filled ? displayColor : "transparent",
                      borderRadius: 3,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>{displayName}</h1>
            <div style={{ fontSize: 18, color: "#8b949e" }}>{displayUsername}</div>
          </div>

          {displayBio && <div style={{ fontSize: 14, color: "#e6edf3" }}>{displayBio}</div>}

          {isSelf ? (
            !editing ? (
              <button
                className="btn"
                style={{ justifyContent: "center", background: "#21262d", borderColor: "#30363d" }}
                onClick={() => setEditing(true)}
              >
                <Pencil size={13} /> Edit profile
              </button>
            ) : (
              <form
                onSubmit={handleSave}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: "#161b22",
                  border: "1px solid #30363d",
                  display: "grid",
                  gap: 8,
                }}
              >
                {error && <div style={{ fontSize: 12, color: "#f85149" }}>{error}</div>}
                <input
                  className="input"
                  placeholder="Display Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
                <textarea
                  className="textarea"
                  rows={2}
                  placeholder="Bio (e.g. student, full-stack developer)"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Website URL"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
                <div style={{ display: "grid", gap: 6 }}>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Choose Avatar:</span>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(5, 1fr)",
                      gap: 6,
                      padding: 8,
                      borderRadius: 8,
                      background: "var(--bg)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {AVATAR_LIST.map((av) => {
                      const selected = avatarColor === av;
                      return (
                        <button
                          key={av}
                          type="button"
                          onClick={() => setAvatarColor(av)}
                          title="Select avatar"
                          style={{
                            padding: 2,
                            borderRadius: "50%",
                            border: selected ? "2px solid var(--text)" : "2px solid transparent",
                            background: "transparent",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <img
                            src={av}
                            alt="Avatar option"
                            style={{ width: 38, height: 38, borderRadius: "50%", objectFit: "cover", display: "block" }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn btn-success"
                    type="submit"
                    disabled={saving}
                    style={{ flex: 1, justifyContent: "center" }}
                  >
                    {saving ? "Saving..." : "Save"}
                  </button>
                  <button className="btn" type="button" onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            )
          ) : (
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className={`btn ${profileUser?.is_following ? "" : "btn-primary"}`}
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() =>
                  void (profileUser?.is_following
                    ? api.unfollowUser(targetUserId)
                    : api.followUser(targetUserId)
                  ).then(() => void loadProfile())
                }
              >
                {profileUser?.is_following ? "Unfollow" : "Follow"}
              </button>
              {profileUser?.friendship_status === "none" && (
                <button
                  className="btn"
                  style={{ flex: 1, justifyContent: "center" }}
                  onClick={() =>
                    void api.sendFriendRequest(targetUserId).then(() => void loadProfile())
                  }
                >
                  <UserPlus size={13} /> Add Friend
                </button>
              )}
              {profileUser?.friendship_status === "accepted" && (
                <span className="badge badge-running" style={{ alignSelf: "center" }}>
                  Friends
                </span>
              )}
              {profileUser?.friendship_status === "pending_sent" && (
                <span className="badge" style={{ alignSelf: "center" }}>
                  Requested
                </span>
              )}
            </div>
          )}

          {/* Followers Â· Following Â· Friends Navigation */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#8b949e", flexWrap: "wrap" }}>
            <Users size={14} />
            <button
              type="button"
              onClick={() => setTab("followers")}
              style={{ background: "none", border: "none", color: "inherit", padding: 0 }}
            >
              <strong style={{ color: "#e6edf3" }}>{detail?.followers_count ?? 0}</strong> followers
            </button>
            <span>Â·</span>
            <button
              type="button"
              onClick={() => setTab("following")}
              style={{ background: "none", border: "none", color: "inherit", padding: 0 }}
            >
              <strong style={{ color: "#e6edf3" }}>{detail?.following_count ?? 0}</strong> following
            </button>
            <span>Â·</span>
            <button
              type="button"
              onClick={onOpenFriends}
              style={{ background: "none", border: "none", color: "inherit", padding: 0 }}
            >
              <strong style={{ color: "#e6edf3" }}>{detail?.friends_count ?? 0}</strong> friends
            </button>
          </div>

          <div style={{ display: "grid", gap: 6, fontSize: 13, color: "#8b949e" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Mail size={14} /> <span>{displayEmail}</span>
            </div>
            {displayLocation && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <MapPin size={14} /> <span>{displayLocation}</span>
              </div>
            )}
            {displayWebsite && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Globe size={14} /> <span>{displayWebsite}</span>
              </div>
            )}
          </div>

          <div style={{ borderTop: "1px solid #30363d", paddingTop: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Highlights</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <Award size={14} color="#a371f7" />
              <span
                style={{
                  border: "1px solid #a371f7",
                  color: "#d2a8ff",
                  borderRadius: 12,
                  padding: "1px 8px",
                  fontWeight: 600,
                }}
              >
                PRO
              </span>
              <span style={{ color: "#8b949e" }}>ORCUS Developer</span>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div style={{ display: "grid", gap: 20, alignContent: "start" }}>
          <div style={{ display: "flex", gap: 8, borderBottom: "1px solid #30363d", paddingBottom: 10 }}>
            <button
              className={`btn ${tab === "overview" ? "btn-primary" : ""}`}
              onClick={() => setTab("overview")}
            >
              Overview
            </button>
            <button
              className={`btn ${tab === "repos" ? "btn-primary" : ""}`}
              onClick={() => setTab("repos")}
            >
              Public Repositories ({publicRepos.length})
            </button>
            <button
              className={`btn ${tab === "followers" ? "btn-primary" : ""}`}
              onClick={() => setTab("followers")}
            >
              Followers ({detail?.followers_count ?? 0})
            </button>
            <button
              className={`btn ${tab === "following" ? "btn-primary" : ""}`}
              onClick={() => setTab("following")}
            >
              Following ({detail?.following_count ?? 0})
            </button>
          </div>

          {(tab === "overview" || tab === "repos") && (
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>
                {tab === "overview" ? "Pinned / Public Repositories" : "Public Repositories"} ({publicRepos.length})
              </div>
              {publicRepos.length === 0 ? (
                <div style={{ fontSize: 13, color: "#8b949e" }}>No public repositories yet.</div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {(tab === "overview" ? publicRepos.slice(0, 6) : publicRepos).map((repo) => (
                    <button
                      key={repo.id}
                      type="button"
                      onClick={() => onOpenRepo(repo)}
                      style={{
                        textAlign: "left",
                        padding: 14,
                        borderRadius: 10,
                        background: "var(--bg-elevated)",
                        border: "1px solid var(--border)",
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 6, color: "#60a5fa", fontWeight: 600 }}>
                          <FolderGit2 size={14} /> {repo.name}
                        </span>
                        <span className={`badge badge-${repo.visibility}`}>{repo.visibility}</span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {repo.description || "Git repository hosted on ORCUS"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "overview" && (
            <>
              <div
                style={{
                  padding: 16,
                  borderRadius: 10,
                  border: "1px solid var(--border)",
                  background: "var(--bg-elevated)",
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>
                  {contributionData.totalCount} contributions in the last 28 weeks
                </div>
                <div style={{ display: "flex", gap: 4, overflowX: "auto", paddingBottom: 4 }}>
                  {contributionData.cells.map((week, wIdx) => (
                    <div key={wIdx} style={{ display: "grid", gap: 4 }}>
                      {week.map((day) => (
                        <div
                          key={day.date}
                          title={`${day.date}: ${day.count} event(s)`}
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 2,
                            background: levelColor(day.count),
                            border: "1px solid rgba(255,255,255,0.04)",
                          }}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              {isSelf && (
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>
                    Contribution activity
                  </div>
                  <div style={{ display: "grid", gap: 10 }}>
                    {events.slice(0, 12).map((ev) => (
                      <div
                        key={ev.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "10px 14px",
                          borderRadius: 8,
                          border: "1px solid #30363d",
                          background: "#0d1117",
                          fontSize: 13,
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <GitCommit size={14} color="#3fb950" />
                          <code>{ev.action}</code>
                          <span style={{ color: "#8b949e" }}>({ev.resource_type})</span>
                        </span>
                        <span style={{ fontSize: 12, color: "#8b949e" }}>
                          {new Date(ev.timestamp).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {(tab === "followers" || tab === "following") && (
            <div style={{ display: "grid", gap: 8 }}>
              {(tab === "followers" ? detail?.followers ?? [] : detail?.following ?? []).length === 0 ? (
                <div style={{ fontSize: 13, color: "#8b949e" }}>
                  No {tab} yet.
                </div>
              ) : (
                (tab === "followers" ? detail?.followers ?? [] : detail?.following ?? []).map((person) => (
                  <div
                    key={person.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "12px 14px",
                      borderRadius: 8,
                      border: "1px solid #30363d",
                      background: "#0d1117",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(person.id)}
                      style={{
                        background: "none",
                        border: "none",
                        textAlign: "left",
                        color: "inherit",
                      }}
                    >
                      <strong>{person.name}</strong>{" "}
                      <span style={{ color: "#8b949e" }}>
                        {person.username || person.email.split("@")[0]}
                      </span>
                      {person.bio && (
                        <div style={{ fontSize: 12, color: "#8b949e" }}>{person.bio}</div>
                      )}
                    </button>
                    <button
                      className="btn"
                      onClick={() => onOpenUserProfile(person.id)}
                    >
                      View Profile
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

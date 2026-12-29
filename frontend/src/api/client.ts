import type {
  AIChatResponse,
  AICommitMessageResponse,
  AICommitSummaryResponse,
  AIConflictExplainResponse,
  AIDiffProposal,
  AIOnboardingResponse,
  AIPRDescriptionResponse,
  AIProjectRunDiagnoseResponse,
  AIProjectRunPlan,
  AIProviderConfig,
  AuditEvent,
  Collaborator,
  FriendsOverview,
  GitConflictFile,
  GitCredential,
  GitStatus,
  PublicUser,
  PullRequest,
  RepoBranch,
  RepoCommit,
  RepoDetails,
  Repository,
  RepoTreeEntry,
  UsageSummary,
  User,
  UserProfileDetail,
  Workspace,
  WorkspaceFileEntry,
  WorkspaceRunProjectResponse,
  WorkspaceSearchMatch,
} from "../types";

const TOKEN_KEY = "atheon_access_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const resp = await fetch(`/api${path}`, { ...init, headers });
  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const data = await resp.json();
      if (data?.detail) {
        detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  if (resp.status === 204) {
    return undefined as T;
  }
  return (await resp.json()) as T;
}

export const api = {
  // Auth
  register: (payload: { name: string; email: string; password: string }) =>
    request<{ access_token: string; user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ access_token: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  googleLogin: (payload: { credential?: string; access_token?: string }) =>
    request<{ access_token: string; user: User }>("/auth/google", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  me: () => request<User>("/auth/me"),
  updateProfile: (payload: {
    name?: string;
    username?: string;
    bio?: string;
    location?: string;
    website?: string;
    avatar_color?: string;
  }) => request<User>("/auth/me", { method: "PATCH", body: JSON.stringify(payload) }),
  requestPasswordReset: (email: string) =>
    request<{ message: string }>("/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  confirmPasswordReset: (token: string, new_password: string) =>
    request<{ message: string }>("/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ token, new_password }),
    }),

  // Repositories
  listRepos: () => request<Repository[]>("/repos"),
  createRepo: (payload: {
    name: string;
    description: string;
    visibility: "public" | "private";
    template: "python" | "node" | "static" | "blank";
  }) => request<Repository>("/repos", { method: "POST", body: JSON.stringify(payload) }),
  importRepo: (payload: {
    name: string;
    description: string;
    visibility: "public" | "private";
    remote_url: string;
    credential_id?: string | null;
  }) => request<Repository>("/repos/import", { method: "POST", body: JSON.stringify(payload) }),
  importLocalRepo: (payload: {
    name: string;
    description: string;
    visibility: "public" | "private";
    files: Array<{ path: string; content_b64: string }>;
  }) => request<Repository>("/repos/import-local", { method: "POST", body: JSON.stringify(payload) }),
  listRepoTree: (repoId: string, ref = "HEAD", path = "") =>
    request<RepoTreeEntry[]>(
      `/repos/${repoId}/tree?ref=${encodeURIComponent(ref)}&path=${encodeURIComponent(path)}`
    ),
  readRepoBlob: (repoId: string, path: string, ref = "HEAD") =>
    request<{ path: string; ref: string; content: string }>(
      `/repos/${repoId}/blob?path=${encodeURIComponent(path)}&ref=${encodeURIComponent(ref)}`
    ),
  listRepoBranches: (repoId: string) => request<RepoBranch[]>(`/repos/${repoId}/branches`),
  listRepoCommits: (repoId: string) => request<RepoCommit[]>(`/repos/${repoId}/commits`),
  getRepoDetails: (repoId: string, ref = "HEAD") =>
    request<RepoDetails>(`/repos/${repoId}/details?ref=${encodeURIComponent(ref)}`),
  updateRepo: (
    repoId: string,
    payload: { name?: string; description?: string; visibility?: "public" | "private"; default_branch?: string }
  ) => request<Repository>(`/repos/${repoId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteRepo: (repoId: string) => request<void>(`/repos/${repoId}`, { method: "DELETE" }),
  listPullRequests: (repoId: string) => request<PullRequest[]>(`/repos/${repoId}/pulls`),
  createPullRequest: (
    repoId: string,
    payload: { title: string; description: string; source_branch: string; target_branch: string }
  ) => request<PullRequest>(`/repos/${repoId}/pulls`, { method: "POST", body: JSON.stringify(payload) }),
  mergePullRequest: (repoId: string, prId: string) =>
    request<PullRequest>(`/repos/${repoId}/pulls/${prId}/merge`, { method: "POST" }),
  closePullRequest: (repoId: string, prId: string) =>
    request<PullRequest>(`/repos/${repoId}/pulls/${prId}/close`, { method: "POST" }),
  listGitCredentials: () => request<GitCredential[]>("/repos/credentials"),
  createGitCredential: (payload: { provider: string; label: string; token: string }) =>
    request<GitCredential>("/repos/credentials", { method: "POST", body: JSON.stringify(payload) }),

  // Workspaces
  listWorkspaces: () => request<Workspace[]>("/workspaces"),
  launchWorkspace: (payload: { repository_id: string; runtime: "python" | "node" | "static" }) =>
    request<Workspace>("/workspaces", { method: "POST", body: JSON.stringify(payload) }),
  stopWorkspace: (wsId: string) =>
    request<Workspace>(`/workspaces/${wsId}/stop`, { method: "POST" }),
  restartWorkspace: (wsId: string) =>
    request<Workspace>(`/workspaces/${wsId}/restart`, { method: "POST" }),
  deleteWorkspace: (wsId: string) =>
    request<void>(`/workspaces/${wsId}`, { method: "DELETE" }),
  listWorkspaceFiles: (wsId: string) =>
    request<WorkspaceFileEntry[]>(`/workspaces/${wsId}/files`),
  readWorkspaceFile: (wsId: string, path: string) =>
    request<{ path: string; content: string }>(
      `/workspaces/${wsId}/files/read?path=${encodeURIComponent(path)}`
    ),
  writeWorkspaceFile: (wsId: string, path: string, content: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/files/write`, {
      method: "PUT",
      body: JSON.stringify({ path, content }),
    }),
  deleteWorkspaceFile: (wsId: string, path: string) =>
    request<{ message: string }>(
      `/workspaces/${wsId}/files?path=${encodeURIComponent(path)}`,
      { method: "DELETE" }
    ),
  searchWorkspaceFiles: (wsId: string, q: string) =>
    request<WorkspaceSearchMatch[]>(`/workspaces/${wsId}/search?q=${encodeURIComponent(q)}`),
  installWorkspaceDeps: (wsId: string) =>
    request<{ exit_code: number; stdout: string; stderr: string }>(
      `/workspaces/${wsId}/install-deps`,
      { method: "POST" }
    ),
  updateWorkspaceResources: (
    wsId: string,
    payload: { cpu_limit: number; memory_limit: number; storage_limit: number }
  ) =>
    request<Workspace>(`/workspaces/${wsId}/resources`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  setPreviewVisibility: (wsId: string, isPublic: boolean) =>
    request<Workspace>(`/workspaces/${wsId}/preview-visibility`, {
      method: "POST",
      body: JSON.stringify({ public: isPublic }),
    }),
  runWorkspaceApp: (wsId: string, command?: string) =>
    request<{ running: boolean; preview_subdomain: string; preview_port: number | null; preview_url: string | null }>(
      `/workspaces/${wsId}/run`,
      { method: "POST", body: JSON.stringify(command ? { command } : {}) }
    ),
  stopWorkspaceApp: (wsId: string) =>
    request<{ running: boolean }>(`/workspaces/${wsId}/run/stop`, { method: "POST" }),
  runWorkspaceProject: (
    wsId: string,
    payload: {
      install: boolean;
      install_commands: string[];
      services: { name: string; cwd: string; command: string; is_primary_preview: boolean }[];
    }
  ) =>
    request<WorkspaceRunProjectResponse>(`/workspaces/${wsId}/run-project`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getWorkspaceProjectStatus: (wsId: string) =>
    request<WorkspaceRunProjectResponse>(`/workspaces/${wsId}/run-project/status`),
  stopWorkspaceProject: (wsId: string) =>
    request<WorkspaceRunProjectResponse>(`/workspaces/${wsId}/run-project/stop`, { method: "POST" }),
  execTerminal: (wsId: string, command: string, confirmed = false) =>
    request<{ exit_code: number; stdout: string; stderr: string }>(
      `/workspaces/${wsId}/terminal/exec`,
      { method: "POST", body: JSON.stringify({ command, confirmed }) }
    ),

  // Workspace Git
  gitStatus: (wsId: string) => request<GitStatus>(`/workspaces/${wsId}/git/status`),
  gitDiff: (wsId: string) =>
    request<{ diff: string; staged_diff: string }>(`/workspaces/${wsId}/git/diff`),
  gitStage: (wsId: string, paths: string[]) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/stage`, {
      method: "POST",
      body: JSON.stringify({ paths }),
    }),
  gitUnstage: (wsId: string, paths: string[]) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/unstage`, {
      method: "POST",
      body: JSON.stringify({ paths }),
    }),
  gitCommit: (wsId: string, message: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/commit`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  gitBranches: (wsId: string) => request<RepoBranch[]>(`/workspaces/${wsId}/git/branches`),
  gitCreateBranch: (wsId: string, name: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/branches`, {
      method: "POST",
      body: JSON.stringify({ name, checkout: true }),
    }),
  gitSwitchBranch: (wsId: string, name: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/branches/switch`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  gitDeleteBranch: (wsId: string, name: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/branches/${encodeURIComponent(name)}`, {
      method: "DELETE",
    }),
  gitMergeBranch: (wsId: string, source_branch: string) =>
    request<{ merged: boolean; conflicts: string[]; message: string }>(
      `/workspaces/${wsId}/git/merge`,
      { method: "POST", body: JSON.stringify({ source_branch }) }
    ),
  gitCommits: (wsId: string) => request<RepoCommit[]>(`/workspaces/${wsId}/git/commits`),
  gitConflicts: (wsId: string) => request<GitConflictFile[]>(`/workspaces/${wsId}/git/conflicts`),
  gitResolveConflict: (wsId: string, path: string, resolved_content: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/conflicts/resolve`, {
      method: "POST",
      body: JSON.stringify({ path, resolved_content }),
    }),
  gitFetch: (wsId: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/fetch`, { method: "POST" }),
  gitPull: (wsId: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/pull`, {
      method: "POST",
      body: JSON.stringify({ remote: "origin", confirmed: true }),
    }),
  gitPush: (wsId: string) =>
    request<{ message: string }>(`/workspaces/${wsId}/git/push`, {
      method: "POST",
      body: JSON.stringify({ remote: "origin", confirmed: true }),
    }),

  // AI & Usage
  listAIProviders: () => request<AIProviderConfig[]>("/ai/providers"),
  saveAIProvider: (payload: {
    provider: string;
    model: string;
    api_key?: string;
    is_default?: boolean;
  }) => request<AIProviderConfig>("/ai/providers", { method: "POST", body: JSON.stringify(payload) }),
  deleteAIProvider: (id: string) => request<void>(`/ai/providers/${id}`, { method: "DELETE" }),
  aiChat: (payload: {
    workspace_id: string;
    conversation_id?: string | null;
    prompt: string;
    context_files: string[];
    provider_config_id?: string | null;
  }) => request<AIChatResponse>("/ai/chat", { method: "POST", body: JSON.stringify(payload) }),
  listProposals: (wsId: string) => request<AIDiffProposal[]>(`/ai/workspaces/${wsId}/proposals`),
  approveProposal: (proposalId: string) =>
    request<AIDiffProposal>(`/ai/proposals/${proposalId}/approve`, { method: "POST" }),
  rejectProposal: (proposalId: string) =>
    request<AIDiffProposal>(`/ai/proposals/${proposalId}/reject`, { method: "POST" }),
  aiCommitMessage: (wsId: string, provider_config_id?: string | null) =>
    request<AICommitMessageResponse>(`/ai/workspaces/${wsId}/git/commit-message`, {
      method: "POST",
      body: JSON.stringify({ provider_config_id: provider_config_id || null }),
    }),
  aiExplainConflict: (wsId: string, path: string, provider_config_id?: string | null) =>
    request<AIConflictExplainResponse>(`/ai/workspaces/${wsId}/git/explain-conflict`, {
      method: "POST",
      body: JSON.stringify({ path, provider_config_id: provider_config_id || null }),
    }),
  aiSummarizeCommits: (wsId: string, provider_config_id?: string | null) =>
    request<AICommitSummaryResponse>(`/ai/workspaces/${wsId}/git/summarize-commits`, {
      method: "POST",
      body: JSON.stringify({ provider_config_id: provider_config_id || null }),
    }),
  aiGeneratePRDescription: (
    wsId: string,
    source_branch: string,
    target_branch: string,
    provider_config_id?: string | null
  ) =>
    request<AIPRDescriptionResponse>(`/ai/workspaces/${wsId}/git/pr-description`, {
      method: "POST",
      body: JSON.stringify({
        source_branch,
        target_branch,
        provider_config_id: provider_config_id || null,
      }),
    }),
  aiOnboardProject: (wsId: string, provider_config_id?: string | null) =>
    request<AIOnboardingResponse>(`/ai/workspaces/${wsId}/onboard`, {
      method: "POST",
      body: JSON.stringify({ provider_config_id: provider_config_id || null }),
    }),
  aiProjectRunPlan: (wsId: string, provider_config_id?: string | null) =>
    request<AIProjectRunPlan>(`/ai/workspaces/${wsId}/run-plan`, {
      method: "POST",
      body: JSON.stringify({ provider_config_id: provider_config_id || null }),
    }),
  aiDiagnoseProjectRun: (
    wsId: string,
    payload: {
      service_name: string;
      command: string;
      logs: string;
      provider_config_id?: string | null;
    }
  ) =>
    request<AIProjectRunDiagnoseResponse>(`/ai/workspaces/${wsId}/diagnose-run`, {
      method: "POST",
      body: JSON.stringify({
        service_name: payload.service_name,
        command: payload.command,
        logs: payload.logs,
        provider_config_id: payload.provider_config_id || null,
      }),
    }),
  usageSummary: () => request<UsageSummary>("/usage/summary"),
  auditEvents: () => request<AuditEvent[]>("/usage/audit"),

  // Social, Friends & Collaborators
  searchUsers: (q = "") => request<PublicUser[]>(`/users/search?q=${encodeURIComponent(q)}`),
  getUserProfile: (userId: string) => request<UserProfileDetail>(`/users/${userId}/profile`),
  followUser: (userId: string) =>
    request<{ message: string }>(`/users/${userId}/follow`, { method: "POST" }),
  unfollowUser: (userId: string) =>
    request<{ message: string }>(`/users/${userId}/follow`, { method: "DELETE" }),
  listFriends: () => request<FriendsOverview>("/friends"),
  sendFriendRequest: (user_id: string) =>
    request<unknown>("/friends/request", { method: "POST", body: JSON.stringify({ user_id }) }),
  acceptFriendRequest: (friendshipId: string) =>
    request<{ message: string }>(`/friends/${friendshipId}/accept`, { method: "POST" }),
  rejectFriendRequest: (friendshipId: string) =>
    request<{ message: string }>(`/friends/${friendshipId}/reject`, { method: "POST" }),
  listRepoCollaborators: (repoId: string) =>
    request<Collaborator[]>(`/repos/${repoId}/collaborators`),
  addRepoCollaborator: (repoId: string, user_id: string) =>
    request<Collaborator>(`/repos/${repoId}/collaborators`, {
      method: "POST",
      body: JSON.stringify({ user_id, role: "contributor" }),
    }),
  removeRepoCollaborator: (repoId: string, userId: string) =>
    request<void>(`/repos/${repoId}/collaborators/${userId}`, { method: "DELETE" }),
};

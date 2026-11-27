export interface User {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

export interface Repository {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  visibility: "public" | "private";
  remote_url: string | null;
  default_branch: string;
  created_at: string;
  updated_at: string;
}

export interface GitCredential {
  id: string;
  provider: string;
  label: string;
  masked_token: string;
  scope: string;
  created_at: string;
}

export interface RepoTreeEntry {
  name: string;
  path: string;
  type: "blob" | "tree";
  size: number | null;
}

export interface RepoBranch {
  name: string;
  is_default: boolean;
  is_current: boolean;
}

export interface RepoCommit {
  sha: string;
  short_sha: string;
  author_name: string;
  author_email: string;
  message: string;
  timestamp: string;
}

export interface Workspace {
  id: string;
  user_id: string;
  repository_id: string;
  status: "stopped" | "starting" | "running" | "error";
  runtime: "python" | "node" | "static";
  sandbox_id: string | null;
  preview_subdomain: string;
  preview_port: number | null;
  idle_timeout_seconds: number;
  created_at: string;
  last_active_at: string;
  stopped_at: string | null;
}

export interface WorkspaceFileEntry {
  name: string;
  path: string;
  type: "file" | "dir";
  size: number;
}

export interface GitStatusEntry {
  path: string;
  index_status: string;
  worktree_status: string;
}

export interface GitStatus {
  branch: string;
  clean: boolean;
  ahead: number;
  behind: number;
  entries: GitStatusEntry[];
}

export interface AIProviderConfig {
  id: string;
  provider: string;
  credential_source: "platform" | "byok";
  masked_credential: string | null;
  model: string;
  enabled: boolean;
  is_default: boolean;
  created_at: string;
}

export interface AIDiffFileChange {
  path: string;
  original_content: string;
  proposed_content: string;
}

export interface AIDiffProposal {
  id: string;
  task_id: string;
  workspace_id: string;
  target_files: string[];
  changes: AIDiffFileChange[];
  diff_content: string;
  summary: string;
  approval_status: "pending" | "approved" | "rejected" | "applied";
  applied_at: string | null;
  created_at: string;
}

export interface AIMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  context_files: string[];
  created_at: string;
}

export interface AIChatResponse {
  conversation_id: string;
  assistant_message: AIMessage;
  provider: string;
  model: string;
  credential_source: string;
  input_tokens: number;
  output_tokens: number;
  proposal: AIDiffProposal | null;
}

export interface UsageSummary {
  total_compute_seconds: number;
  total_input_tokens: number;
  total_output_tokens: number;
  platform_tokens_used_today: number;
  platform_daily_token_quota: number;
  platform_requests_used_today: number;
  platform_daily_request_quota: number;
  workspace_count: number;
  max_workspaces_per_user: number;
}

export interface AuditEvent {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata_json: string;
  timestamp: string;
}

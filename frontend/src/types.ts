export interface User {
  id: string;
  name: string;
  username?: string | null;
  bio?: string;
  location?: string;
  website?: string;
  avatar_color?: string;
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

export interface RepoLanguageStat {
  name: string;
  percent: number;
  color: string;
}

export interface RepoContributorStat {
  name: string;
  username?: string | null;
  avatar_color: string;
  role: string;
}

export interface RepoDetails {
  readme_content: string | null;
  languages: RepoLanguageStat[];
  contributors: RepoContributorStat[];
  commit_count: number;
  branch_count: number;
}

export interface WorkspaceResource {
  cpu_limit: number;
  memory_limit: number;
  storage_limit: number;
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
  preview_public?: boolean;
  idle_timeout_seconds: number;
  created_at: string;
  last_active_at: string;
  stopped_at: string | null;
  resource_limits?: WorkspaceResource | null;
}

export interface WorkspaceSearchMatch {
  path: string;
  line: number;
  text: string;
}

export interface PullRequest {
  id: string;
  repository_id: string;
  author_id: string;
  title: string;
  description: string;
  source_branch: string;
  target_branch: string;
  status: "open" | "merged" | "closed";
  created_at: string;
  merged_at: string | null;
}

export interface GitConflictFile {
  path: string;
  content: string;
}

export interface AICommitMessageResponse {
  commit_message: string;
  rationale: string;
  changed_files: string[];
}

export interface AIConflictExplainResponse {
  path: string;
  explanation: string;
  suggested_content: string;
}

export interface AICommitSummaryResponse {
  summary: string;
  commit_count: number;
}

export interface AIPRDescriptionResponse {
  title: string;
  description: string;
}

export interface AIOnboardingResponse {
  languages: string[];
  frameworks: string[];
  folder_structure: string[];
  dependencies: string[];
  architecture_mermaid: string;
  run_instructions: string;
  configuration_issues: string[];
  summary: string;
}

export interface AIProjectServiceSpec {
  name: string;
  cwd: string;
  command: string;
  is_primary_preview: boolean;
  health_path?: string;
}

export interface AIProjectRunPlan {
  project_type: string;
  summary: string;
  install_commands: string[];
  services: AIProjectServiceSpec[];
  env_notes: string[];
}

export interface AIProjectRunDiagnoseResponse {
  diagnosis: string;
  suggested_command: string | null;
  suggested_install_commands: string[];
}

export interface WorkspaceProjectServiceStatus {
  name: string;
  cwd: string;
  command: string;
  port: number;
  pid?: number | null;
  status: "running" | "exited";
  exit_code?: number | null;
  is_primary_preview: boolean;
  logs: string;
}

export interface WorkspaceRunProjectResponse {
  running: boolean;
  preview_subdomain: string;
  preview_port: number | null;
  preview_url: string | null;
  install_logs: string;
  services: WorkspaceProjectServiceStatus[];
}

export interface PublicUser {
  id: string;
  name: string;
  username?: string | null;
  bio: string;
  location?: string;
  website?: string;
  avatar_color: string;
  email: string;
  created_at?: string | null;
  friendship_status: "none" | "pending_sent" | "pending_received" | "accepted";
  friendship_id?: string | null;
  is_following?: boolean;
}

export interface UserProfileDetail {
  user: PublicUser;
  followers_count: number;
  following_count: number;
  friends_count: number;
  public_repos: Repository[];
  contributions: AuditEvent[];
  contribution_dates?: string[];
  followers: PublicUser[];
  following: PublicUser[];
}

export interface FriendshipItem {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
  user: PublicUser;
  created_at: string;
}

export interface FriendsOverview {
  friends: PublicUser[];
  incoming_requests: FriendshipItem[];
  outgoing_requests: FriendshipItem[];
}

export interface Collaborator {
  id: string;
  repository_id: string;
  user_id: string;
  role: string;
  user: PublicUser;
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

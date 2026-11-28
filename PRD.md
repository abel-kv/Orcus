# Product Requirements Document (PRD)

## ATHEON: AI-Native Cloud Development and Repository Management Platform

*Build beyond boundaries*

**Document version:** 1.1\
**Status:** Updated product specification\
**Date:** 27 November 2026\
**Working product name:** ATHEON
------------------------------------------------------------------------

## 1. Executive Summary

The proposed product is an AI-native cloud development platform that
combines Git-based repository hosting, browser-based development
environments, AI-assisted software engineering, and collaboration tools
in one workspace.

Developers will be able to create or import repositories, launch
isolated cloud workspaces, edit and run code in a browser-based IDE, and
perform Git operations such as clone, branch, commit, pull, push, merge,
and review without needing to configure a local development environment.

An integrated AI assistant will understand repository context and help
users explain code, generate and modify files, diagnose errors, write
tests, review changes, generate documentation, and assist with Git
workflows. The platform will support multiple AI providers through a
backend gateway, including user-supplied API keys (BYOK) and locally
hosted models where infrastructure permits.

The product is intended to serve students, independent developers, and
software teams. The initial release should validate the core workflow:
**open a repository → launch a cloud IDE → develop with AI → test →
commit and push**
## 2. Product Vision
All runtime data for the ATHEON system is stored locally under d:\Atheon\backend\data\ (configured in 
config.py
):

SQLite Database: 
atheon.db
Stores users, password-reset tokens, repository metadata, encrypted Git PATs, workspace records & resource limits, encrypted BYOK AI provider configs, AI conversations/messages/diff proposals, pull requests, usage records, and audit events.
Hosted Bare Git Repositories: d:\Atheon\backend\data\repos\
Contains bare Git repositories (<repo_id>.git/) created or imported via ATHEON.
Active Workspace Clones / Sandbox Files: d:\Atheon\backend\data\workspaces\
Contains the working directory (<workspace_id>/) for each repository's Codespace/workspace, including your edited source files, installed dependencies, and local .git working tree.
Browser Session Token: Stored in your browser's localStorage under the key atheon_access_token (see 
client.ts
).
Make software development accessible from any device by bringing
repositories, development environments, AI assistance, and collaboration
into a single cloud platform.

### 2.1 Product positioning

**An AI-native cloud development and repository platform that helps
developers move from a development task to tested, reviewable,
version-controlled code in one place.**

### 2.2 Product principles

1.  **Cloud-first:** Projects and workspaces should be accessible
    through a browser.
2.  **Git-native:** Use standard Git workflows and maintain
    compatibility with existing Git repositories.
3.  **AI as a workflow participant:** AI should assist across planning,
    coding, debugging, testing, reviewing, and documentation---not only
    chat.
4.  **Human control:** Users must be able to inspect and approve
    consequential AI changes and Git actions.
5.  **Provider flexibility:** Avoid dependence on a single AI provider.
6.  **Secure isolation:** User code and terminal processes must be
    isolated from other users and platform services.
7.  **Progressive complexity:** Beginners should find the platform
    approachable, while experienced developers retain control.

## 3. Problem Statement

Developers often use separate tools for repository hosting, code
editing, cloud execution, AI assistance, debugging, testing, and
collaboration. Setting up a local development environment can also be
time-consuming, particularly for students, new developers, and people
using low-powered devices.

Existing platforms provide parts of this experience, but the proposed
product aims to make the full development lifecycle available through
one consistent interface, with repository-aware AI and an integrated Git
workflow.

### 3.1 User problems

-   Setting up language runtimes, dependencies, and project tools can be
    difficult.
-   Local machines may not have enough resources to run development
    workloads.
-   Developers switch between repository hosting, IDEs, terminals, AI
    tools, and deployment services.
-   General AI chat tools may lack sufficient context about the complete
    repository.
-   Git operations and merge conflicts can be difficult for
    inexperienced developers.
-   Understanding an unfamiliar codebase takes time.
-   Tests and documentation are often written late or inconsistently.

## 4. Goals and Non-Goals

### 4.1 Product goals

-   Provide a browser-based IDE with persistent cloud workspaces.
-   Allow users to create repositories and import existing Git
    repositories.
-   Support core Git operations from within the workspace.
-   Provide repository-aware AI chat and controlled AI code-editing
    capabilities.
-   Enable users to run and debug supported applications in isolated
    environments.
-   Support multiple AI providers and user-managed API keys.
-   Provide a foundation for collaboration, code review, and deployment
    integrations.
-   Make the platform useful for both learning and professional
    development.

### 4.2 Initial non-goals

The first release will not attempt to:

-   Replicate every GitHub feature or ecosystem.
-   Train or host a proprietary foundation model.
-   Guarantee unlimited free AI inference or compute.
-   Support every programming language, framework, and build system.
-   Provide production-grade Kubernetes-scale orchestration from day
    one.
-   Automatically merge or deploy AI-generated changes without explicit
    user authorization.
-   Replace specialist IDEs for every advanced workflow.

## 5. Target Users and Personas

### Persona A: Student / Beginner Developer

**Needs** - Start coding without complex installation. - Use templates
for common languages and frameworks. - Understand unfamiliar code and
errors. - Learn Git through guided workflows. - Share projects with
teammates or instructors.

**Success outcome:** Can open a project, run it, get useful AI
explanations, and submit changes from a browser.

### Persona B: Independent / Professional Developer

**Needs** - Fast, reproducible development environments. -
Repository-aware code assistance. - Branching, commits, reviews, and
testing. - Access to preferred AI providers and models. - Reliable
workspace persistence.

**Success outcome:** Can complete a development task with less context
switching and a clear, reviewable Git history.

### Persona C: Development Team

**Needs** - Shared repositories and workspaces. - Access controls and
collaboration. - Consistent development environments. - Code review and
automated checks. - Visibility into usage and resource consumption.

**Success outcome:** Team members can work in consistent environments
and review changes through a controlled workflow.

## 6. Product Scope and Release Strategy

### 6.1 MVP scope

The MVP should focus on a complete, demonstrable vertical workflow
rather than a large number of disconnected features.

**MVP capabilities**
1. User registration, login, password reset, and account management.
2. Dashboard with repositories (`public` and `private` visibility) and recent workspaces.
3. Create a platform-hosted Git repository.
4. Import or clone an existing Git repository via HTTPS URL or user-provided personal access token (PAT).
5. Custom React IDE shell built around Monaco Editor, file explorer, and `xterm.js` terminal.
6. Hardened, isolated workspace sandbox (`gVisor` or `Firecracker`) with initial runtimes (Python, Node.js/TypeScript, and static web apps).
7. Run and preview a supported web application via an isolated per-workspace preview URL.
8. Core Git operations: status, diff, stage/unstage, branch, commit, pull, and push using scoped short-lived credentials.
9. Hybrid AI gateway supporting both a quota-limited platform-managed default tier and Bring Your Own Key (BYOK) in MVP.
10. AI chat with user-selected repository context and reviewable diff proposals requiring explicit approval before application.
11. Workspace persistence, configurable quotas, and automatic idle workspace shutdown.
12. Token/compute usage tracking and security-relevant audit events.

### 6.2 Later releases

**Release 2 -- AI engineering workflow** - Multi-file AI agent. -
AI-generated commit messages. - Error diagnosis and suggested fixes. -
Test generation and execution. - AI code review. - README and
documentation generation. - Merge conflict explanations and assistance.

**Release 3 -- Collaboration and delivery** - Organizations and teams. -
Role-based access control. - Pull/merge requests. - Real-time
collaborative editing. - CI/CD integrations. - Deployment
integrations. - Team-level AI knowledge and project context.

**Release 4 -- Advanced platform** - Multiple cooperating AI agents. -
Voice-based coding instructions. - Visual database tools. - Advanced
security and dependency scanning. - Usage-based billing and enterprise
administration. - More advanced workspace orchestration and autoscaling.

## 7. Functional Requirements

Priority definitions: - **P0:** Required for MVP. - **P1:** Important
follow-up capability. - **P2:** Future enhancement.

### 7.1 Identity and account management

  -----------------------------------------------------------------------
  ID                      Requirement             Priority
  ----------------------- ----------------------- -----------------------
  FR-001                  Users can register and  P0
                          sign in securely.       

  FR-002                  Users can sign out and  P0
                          manage basic profile    
                          information.            

  FR-003                  Users can reset         P0
                          forgotten passwords via 
                          verified email flow.    

  FR-004                  Users can configure     P0
                          account-level AI        
                          provider and model      
                          preferences.            

  FR-005                  Users can configure     P2
                          multi-factor            
                          authentication.         
  -----------------------------------------------------------------------

### 7.2 Dashboard and repositories

  -----------------------------------------------------------------------
  ID                      Requirement             Priority
  ----------------------- ----------------------- -----------------------
  FR-010                  Display repositories    P0
                          owned by or accessible  
                          to the user (enforcing  
                          public/private          
                          visibility).            

  FR-011                  Create a repository     P0
                          with name, description, 
                          and public/private      
                          visibility setting.     

  FR-012                  Import or clone a       P0
                          repository from a       
                          supported Git remote    
                          URL (HTTPS or           
                          user-provided PAT in    
                          MVP; OAuth in P1).      

  FR-013                  Display repository      P0
                          files and folders.      

  FR-014                  Display branches, tags, P0
                          and commit history.     

  FR-015                  Support repository      P1
                          search and filtering.   

  FR-016                  Support repository      P1
                          README and settings     
                          pages.                  

  FR-017                  Support issues,         P2
                          releases, and           
                          contribution views.     
  -----------------------------------------------------------------------

### 7.3 Cloud IDE and workspaces

  -----------------------------------------------------------------------
  ID                      Requirement             Priority
  ----------------------- ----------------------- -----------------------
  FR-020                  Launch a hardened,      P0
                          isolated workspace for  
                          a selected repository.  

  FR-021                  Provide a browser-based P0
                          Monaco Editor inside a  
                          custom React IDE shell  
                          with syntax             
                          highlighting.           

  FR-022                  Provide file creation,  P0
                          editing, renaming, and  
                          deletion.               

  FR-023                  Provide an integrated   P0
                          xterm.js terminal       
                          connected to the        
                          user's workspace.       

  FR-024                  Support a defined       P0
                          initial set of runtimes 
                          (Python,                
                          Node.js/TypeScript, and 
                          static web).            

  FR-025                  Allow users to run      P0
                          supported applications. 

  FR-026                  Provide an isolated,    P0
                          per-workspace preview   
                          URL for supported web   
                          applications.           

  FR-027                  Persist workspace files P0
                          and relevant            
                          configuration.          

  FR-028                  Allow users to stop and P0
                          restart workspaces and  
                          view workspace          
                          lifecycle state.        

  FR-029                  Display detailed live   P1
                          workspace CPU, memory,  
                          and storage usage.      

  FR-030                  Support configurable    P1
                          CPU, memory, and        
                          storage tiers.          

  FR-031                  Support custom          P2
                          development container   
                          configuration.          
  -----------------------------------------------------------------------

### 7.4 Git integration

Git operations should use standard Git behavior and preserve
compatibility with ordinary Git remotes.

  -----------------------------------------------------------------------
  ID                      Requirement             Priority
  ----------------------- ----------------------- -----------------------
  FR-040                  Clone a repository into P0
                          a workspace.            

  FR-041                  Display Git status and  P0
                          changed files.          

  FR-042                  Display line-level      P0
                          diffs.                  

  FR-043                  Stage and unstage       P0
                          files.                  

  FR-044                  Create commits with     P0
                          user-provided messages. 

  FR-045                  Fetch and pull changes  P0
                          from a remote.          

  FR-046                  Push commits to an      P0
                          authorized remote.      

  FR-047                  Create, switch, and     P0
                          delete local branches   
                          safely.                 

  FR-048                  Display commit history. P0

  FR-049                  Explain merge conflicts P1
                          and show affected       
                          files.                  

  FR-050                  Assist with conflict    P1
                          resolution while        
                          preserving user         
                          approval.               

  FR-051                  Create and manage       P1
                          pull/merge requests.    

  FR-052                  Generate commit         P1
                          messages and pull       
                          request descriptions    
                          with AI.                
  -----------------------------------------------------------------------

### 7.5 AI assistant and agent

  -----------------------------------------------------------------------
  ID                      Requirement             Priority
  ----------------------- ----------------------- -----------------------
  FR-060                  Provide an AI chat      P0
                          interface in the IDE.   

  FR-061                  Allow users to include  P0
                          selected files or       
                          repository context in a 
                          prompt.                 

  FR-062                  Explain code,           P0
                          functions, errors, and  
                          project structure.      

  FR-063                  Generate code           P0
                          suggestions.            

  FR-064                  Present AI-proposed     P0
                          file changes as         
                          reviewable diffs.       

  FR-065                  Require user approval   P0
                          before applying         
                          proposed file           
                          modifications.          

  FR-066                  Provide a               P0
                          provider/model          
                          selection layer with    
                          quota-limited default   
                          tier.                   

  FR-067                  Support user-provided   P0
                          API keys (BYOK)         
                          securely.               

  FR-068                  Route requests to an    P1
                          alternative provider    
                          when configured and     
                          permitted by policy.    

  FR-069                  Diagnose terminal       P1
                          errors using relevant   
                          logs and source         
                          context.                

  FR-070                  Generate unit tests and P1
                          execute them with user  
                          approval.               

  FR-071                  Review changes for      P1
                          bugs, maintainability,  
                          and common security     
                          issues.                 

  FR-072                  Generate README and     P1
                          technical               
                          documentation.          

  FR-073                  Support multi-step      P1
                          agents that can inspect 
                          and edit multiple       
                          files.                  

  FR-074                  Require confirmation    P0
                          for destructive         
                          commands, external      
                          network actions,        
                          commits, pushes, and    
                          deployments according   
                          to policy.              
  -----------------------------------------------------------------------

### 7.6 Collaboration

  ID       Requirement                                            Priority
  -------- ------------------------------------------------------ ----------
  FR-080   Share repository access with other users.              P1
  FR-081   Define viewer, contributor, and administrator roles.   P1
  FR-082   Display contributor and activity information.          P1
  FR-083   Support comments on reviews or changes.                P2
  FR-084   Support real-time collaborative editing.               P2

### 7.7 Usage and administration

  -----------------------------------------------------------------------
  ID                      Requirement             Priority
  ----------------------- ----------------------- -----------------------
  FR-090                  Track workspace runtime P0
                          and resource            
                          consumption.            

  FR-091                  Track AI provider,      P0
                          model, and token usage  
                          for platform and BYOK   
                          requests where          
                          available.              

  FR-092                  Enforce configurable    P0
                          usage quotas and rate   
                          limits.                 

  FR-093                  Automatically stop or   P0
                          suspend idle workspaces 
                          according to policy.    

  FR-094                  Provide administrative  P1
                          controls for users and  
                          workspace health.       

  FR-095                  Maintain                P0
                          security-relevant audit 
                          events.                 
  -----------------------------------------------------------------------

## 8. Key User Workflows

### 8.1 Create a new project

1.  User signs in.
2.  User selects **Create Repository**.
3.  User enters a name, description, visibility, and optional template.
4.  Platform creates the Git repository.
5.  User selects **Open in Cloud IDE**.
6.  Workspace manager provisions an isolated environment.
7.  Editor opens with the project files and terminal.
8.  User writes and runs code.

**Expected result:** A repository and working cloud environment are
available without local setup.

### 8.2 Import and develop an existing repository

1.  User selects **Import Repository**.
2.  User provides an authorized Git remote URL or selects a connected
    provider.
3.  Platform validates access and clones the repository.
4.  Platform detects project configuration and suggests an environment.
5.  User launches the workspace.
6.  User edits files and runs the application.
7.  User reviews changes in the Git panel.
8.  User commits and pushes changes.

**Expected result:** An existing Git project can be developed and
synchronized from the browser.

### 8.3 AI-assisted development task

Example prompt: "Add password reset functionality to the existing
application."

**MVP workflow (chat + user-selected context):**

1.  User selects relevant files/context and submits the task to AI chat.
2.  AI analyzes the provided context and explains the recommended
    approach.
3.  AI proposes code modifications for the target files.
4.  Monaco diff view presents proposed edits for review.
5.  User accepts, rejects, or requests revisions before any file changes
    are written.
6.  User runs tests or checks in the workspace terminal.
7.  User manually stages, commits, and pushes approved changes.

**Release 2 workflow (multi-step agent):**

1.  AI autonomously searches/inspects relevant repository files and
    proposes a multi-file implementation plan.
2.  User approves the plan, reviews multi-file diffs, and approves
    automated test execution before committing.

**Expected result:** AI-generated changes are transparent, testable, and
under user control.

### 8.4 AI-assisted debugging

1.  Application fails or produces an error.
2.  User selects **Explain and Fix**.
3.  Platform provides the relevant error output and selected source
    context to AI.
4.  AI explains the likely cause and proposes a fix.
5.  User reviews the diff.
6.  User applies the fix and reruns the application or tests.

**Expected result:** Users receive actionable debugging guidance without
losing control of their code.

## 9. User Experience and Interface Requirements

### 9.1 Main application areas

**A. Developer dashboard** - Recent repositories. - Recent workspaces. -
Create/import repository actions. - Workspace status. - AI usage
summary. - Team projects, when enabled.

**B. Cloud IDE** - Top toolbar: project name, branch, run, debug, save
state, and Git actions. - Left sidebar: file explorer, search, source
control, and extensions/settings. - Main area: editor and optional split
editors. - Bottom panel: terminal, logs, tests, and problems. - Right
panel: AI chat, agent, review, and documentation modes.

**C. Repository page** - Source browser. - README preview. - Branch and
commit history. - Pull/merge requests when enabled. - Issues and project
settings in later releases.

### 9.2 UX principles

-   Keep common actions discoverable.
-   Clearly distinguish local workspace changes from remote repository
    state.
-   Show progress during workspace provisioning and AI tasks.
-   Make AI changes reviewable and reversible.
-   Display errors with useful recovery guidance.
-   Preserve editor state and workspace files across sessions.
-   Provide keyboard shortcuts for frequent IDE and Git actions.

## 10. Technical Architecture

### 10.1 Proposed high-level architecture

``` text
                    Web Browser
        (React + TypeScript + Monaco + xterm.js)
                         |
          HTTPS / WebSocket / Preview Proxy
                         |
                    FastAPI Backend
        __________________|____________________
       |          |          |          |       |
   Identity   Repository  Workspace    AI    Usage &
   Service     Service    Manager    Gateway  Audit
       |          |          |          |
   Email/SMTP  Git Engine    |     Provider Adapters
               (Git CLI)     |      /    |     \
                  |       Hardened   Gemini Groq Ollama
                  |       Sandbox    Other providers
               Git Hosting (gVisor / Firecracker)
               (Gitea/Forgejo)
                         |
   PostgreSQL / Redis / Object Storage
                         |
                 Isolated Workspaces
              (Sandboxed VMs/Containers + Persistent Volumes)
```

### 10.2 Recommended technology stack

  -----------------------------------------------------------------------
  Layer                   Selected / Suggested    Purpose
                          technology              
  ----------------------- ----------------------- -----------------------
  Frontend                React + TypeScript      Dashboard and custom
                                                  IDE shell

  Editor                  Monaco Editor           Code editing and
                                                  inline/side-by-side AI
                                                  diff review

  Terminal UI             xterm.js                Browser terminal

  Backend                 Python + FastAPI        APIs, auth, Git proxy,
                                                  and orchestration

  Database                PostgreSQL              Users, repositories
                                                  metadata, permissions,
                                                  usage

  Cache / queue           Redis                   Caching, task
                                                  coordination, rate
                                                  limits, idle timers

  Git                     Native Git CLI          Clone, commit, branch,
                                                  pull, push, merge

  Git hosting             Gitea or Forgejo        Self-hosted repository
                                                  management

  Workspace runtime       gVisor or Firecracker   Hardened, isolated
                          (P0 baseline)           execution sandboxes

  Preview routing         Reverse proxy           Isolated per-workspace
                          (Caddy/Nginx/Traefik)   wildcard preview URLs

  AI orchestration        Provider adapter layer  Model routing, quota
                                                  checks, and BYOK

  Local inference         Ollama                  Optional self-hosted
                                                  models

  Email / notifications   SMTP / transactional    Password reset (FR-003)
                          email provider          and account alerts

  Object storage          S3-compatible storage / Backups and workspace
                          MinIO                   artifacts

  Realtime                WebSockets              Terminal, LSP, file
                                                  sync, and AI streaming

  Deployment              Linux server and        Hosting and operations
                          container/VM            
                          orchestration           
  -----------------------------------------------------------------------

Technology choices beyond the locked MVP decisions (Monaco Editor,
hardened workspace sandboxing, hybrid AI gateway) should be validated
through a short technical spike before implementation.

### 10.3 Architectural decisions

-   Use Monaco Editor inside a custom React IDE shell so AI diff
    reviews, file context selection, and approval gates remain directly
    under platform control (communicating with workspace file/LSP
    services over authenticated WebSockets).
-   Keep Git repositories as standard Git repositories and use native Git
    commands rather than reimplementing Git protocol behavior.
-   Separate repository hosting from workspace execution.
-   Never store long-lived user PATs, external Git credentials, or
    Gitea admin tokens inside workspace containers; authenticate
    workspace Git operations using short-lived, repository-scoped tokens
    or a control-plane credential proxy.
-   Enforce hardened workspace isolation (`gVisor` or `Firecracker`) in
    P0 rather than relying on unhardened shared-kernel Docker alone.
-   Keep AI provider integrations behind a common backend interface and
    never expose provider API keys to browser code.
-   Use persistent volumes or equivalent storage for workspace data,
    paired with automatic idle shutdown timers.
-   Keep workspace sandboxes isolated from the control plane, cloud
    metadata endpoints, and other users.
-   Route workspace preview URLs through a dedicated wildcard preview
    origin separated from the platform's authentication cookies.
-   Use asynchronous jobs for workspace provisioning, indexing, and
    long-running AI tasks.
-   Make AI actions and diff proposals auditable and reversible.

## 11. AI Provider Strategy

The platform will support a **hybrid AI access model in the MVP**
through a provider-neutral backend gateway: a quota-limited,
platform-managed default tier for immediate onboarding alongside P0
Bring Your Own Key (BYOK) support.

### 11.1 Provider categories

-   Platform-managed default tier: configured backend provider(s) with
    strict per-user rate and token quotas.
-   BYOK cloud API providers: Gemini, Groq, OpenRouter, OpenAI,
    Anthropic, Mistral, and other supported providers.
-   Local inference: Ollama or another compatible local inference
    server.
-   Embedding providers (Release 2+): provider-hosted or self-hosted
    embedding models for repository-wide search.

Provider availability, pricing, model capabilities, data retention, and
free-tier quotas vary and must be checked before enabling a provider.

### 11.2 Model routing

The AI gateway should select a model based on: - User preference (BYOK
vs. platform default). - Task type. - Provider availability. -
Context-window requirements. - Configured usage limits and remaining
platform quota. - Whether the user permits external processing of
repository content.

The platform must not promise automatic fallback unless the user has
configured another eligible provider and the fallback is permitted by
their data policy.

### 11.3 Bring Your Own Key (BYOK)

Users may add their own provider credentials starting in the MVP (P0).

Requirements: - Encrypt keys at rest using a managed encryption key. -
Restrict decryption access to the backend AI gateway service. - Never
return stored secrets to the frontend after saving. - Mask credentials
in the UI. - Allow users to rotate or revoke keys. - Keep usage and
error information without logging secret values. - Do not commit keys to
repositories or include them in AI context. - Clearly identify when
source code is sent to an external provider.

## 12. Data Model -- Initial Entities

The following is a conceptual starting point, not a final normalized
schema. Entities marked *(Release 3)* are deferred past the MVP.

  -----------------------------------------------------------------------
  Entity                              Important fields
  ----------------------------------- -----------------------------------
  User                                id, name, email, password_hash,
                                      email_verified_at, created_at

  PasswordResetToken                  id, user_id, token_hash,
                                      expires_at, used_at

  Organization *(Release 3)*          id, name, owner_id, created_at

  OrganizationMember *(Release 3)*    id, organization_id, user_id, role

  Repository                          id, owner_id, organization_id,
                                      name, description, visibility
                                      (public/private), remote_url

  ExternalGitCredential               id, user_id, provider,
                                      encrypted_token, scope,
                                      expires_at, created_at

  RepositoryPermission *(Release 3)*  id, repository_id, user_id, role

  Workspace                           id, user_id, repository_id, status,
                                      runtime, preview_subdomain,
                                      preview_port, idle_timeout_seconds,
                                      created_at, last_active_at

  WorkspaceResource                   id, workspace_id, cpu_limit,
                                      memory_limit, storage_limit

  AIProviderConfig                    id, user_id, provider,
                                      credential_source (platform/byok),
                                      encrypted_credential, model,
                                      enabled

  AIConversation                      id, user_id, workspace_id,
                                      created_at

  AIMessage                           id, conversation_id, role, content,
                                      created_at

  AITask                              id, user_id, workspace_id, status,
                                      task_type, created_at

  AIDiffProposal                      id, task_id, workspace_id,
                                      target_files, diff_content,
                                      approval_status, applied_at,
                                      created_at

  UsageRecord                         id, user_id, workspace_id,
                                      provider, model, credential_source,
                                      input_tokens, output_tokens,
                                      compute_seconds

  AuditEvent                          id, user_id, action, resource_type,
                                      resource_id, timestamp
  -----------------------------------------------------------------------

Secrets, raw repository contents, and sensitive terminal output should
not be stored in general-purpose logs or chat history by default.

## 13. Non-Functional Requirements

### 13.1 Performance

-   Dashboard should load promptly under normal network conditions.
-   Monaco Editor interactions should feel responsive for supported
    project sizes.
-   Terminal input and output should be streamed with low perceived
    latency.
-   Workspace startup time should be measured and optimized (initial
    pilot guardrail: < 30 seconds for warm/cached base images).
-   Idle workspaces should automatically stop after a configurable
    inactivity window (initial pilot default: 20 minutes).
-   AI responses should stream where supported.
-   Large repository indexing should run asynchronously.

Exact production service-level targets should be finalized after pilot
benchmarking and infrastructure selection.

### 13.2 Availability and reliability

-   Persist repository data and workspace files.
-   Provide recoverable workspace states after service restarts.
-   Handle interrupted AI requests and workspace provisioning safely.
-   Use backups and test restoration procedures.
-   Display clear service and workspace status.

### 13.3 Scalability

-   Separate control-plane services from user execution environments.
-   Provision workspaces on demand.
-   Enforce per-user and per-organization resource quotas.
-   Support horizontal scaling of stateless API services.
-   Use queues for long-running jobs.
-   Monitor compute, storage, network, and AI usage.

### 13.4 Compatibility

-   Support modern desktop browsers.
-   Support standard Git remotes and common Git workflows.
-   Provide an initial, documented list of supported language runtimes.
-   Avoid proprietary repository formats.

### 13.5 Accessibility

-   Support keyboard navigation for core workflows.
-   Provide readable contrast and scalable text.
-   Label controls and status messages clearly.
-   Avoid relying on color alone to communicate Git or task states.

## 14. Security, Privacy, and Trust

Security is a foundational requirement because users will execute
arbitrary code and may store private repositories and credentials.

### 14.1 Workspace isolation

-   Each user's workspace must run in a hardened isolated sandbox
    (`gVisor` or `Firecracker`) from the MVP onward.
-   Do not run untrusted user code in the API server process.
-   Restrict container/VM capabilities and host filesystem access.
-   Apply CPU, memory, process, storage, and execution limits, plus
    automatic idle shutdown.
-   Apply network egress policies and rate controls to deter abuse and
    malicious outbound traffic.
-   Prevent access to cloud instance metadata and internal control-plane
    services.
-   Isolate workspace preview URLs (`FR-026`) on dedicated per-workspace
    subdomains/origins separate from the platform's authentication
    domain (preventing session-cookie theft), and gate private
    workspace previews behind authenticated access.

### 14.2 Repository and account security

-   Enforce repository-level authorization (`public` vs. `private`
    visibility and ownership) on every API, Git, and workspace
    operation.
-   Use secure authentication and session handling, including signed,
    time-limited password reset tokens (`FR-003`).
-   Use least-privilege service credentials and issue short-lived,
    repository-scoped Git tokens (or a credential proxy) to workspaces
    instead of storing long-lived PATs or Gitea admin keys inside
    sandboxes.
-   Protect encrypted Git credentials and BYOK keys at rest.
-   Record security-relevant actions.

### 14.3 AI safety and data privacy

-   Treat repository files, issues, comments, and terminal output as
    untrusted input.
-   Defend against prompt injection in repository content.
-   Restrict AI tools to authorized workspace operations.
-   Require approval for destructive or external actions.
-   Make AI file changes visible as diffs.
-   Do not send private code to external AI providers without clear user
    awareness and applicable consent.
-   Provide provider-specific data handling information.
-   Avoid retaining sensitive prompts and source snippets longer than
    necessary.

## 15. Success Metrics

The initial product should be evaluated on activation, successful
development workflows, reliability, and user trust.

  -----------------------------------------------------------------------
  Metric                              Definition
  ----------------------------------- -----------------------------------
  Registration completion             Percentage of users who complete
                                      account setup

  First workspace success             Percentage of new users who
                                      successfully launch a workspace

  Time to first run                   Time from workspace creation to
                                      first successful application run

  Git workflow completion             Percentage of users who
                                      successfully commit and push a
                                      change

  AI task acceptance                  Percentage of AI-proposed changes
                                      accepted or partially accepted

  AI task success                     Percentage of AI tasks that reach
                                      the user's stated completion
                                      criteria

  Workspace reliability               Successful workspace launches and
                                      recoveries

  Active usage                        Weekly and monthly active
                                      developers

  Cost per active user                Workspace compute, storage, and AI
                                      costs per active user

  Retention                           Users returning after initial use
  -----------------------------------------------------------------------

Baselines and numeric targets should be established after testing with
an initial cohort.

## 16. Risks and Mitigations

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  Cloud compute costs     High operating cost     Idle shutdown, quotas,
  increase                                        resource tiers, usage
                                                  monitoring

  Untrusted code escapes  Severe security         Hardened sandboxing,
  isolation               incident                least privilege,
                                                  network restrictions,
                                                  security testing

  AI provider quota       Interrupted AI          Usage limits,
  exhaustion              workflows               user-configured
                                                  fallback, local
                                                  inference option

  AI generates incorrect  Bugs and user distrust  Diff review, tests,
  code                                            explicit approval,
                                                  rollback

  Large repositories are  Poor user experience    Incremental indexing,
  slow to index                                   background jobs,
                                                  selective context
                                                  retrieval

  Git conflicts or remote Lost time or failed     Clear status, standard
  failures                synchronization         Git behavior, recovery
                                                  guidance

  Workspace data loss     Loss of user work       Persistent storage,
                                                  backups, recovery
                                                  testing

  Product scope becomes   Delayed MVP             Strict release
  too broad                                       priorities and
                                                  measurable acceptance
                                                  criteria

  Provider policy changes Feature or cost         Provider abstraction
                          disruption              and regular policy
                                                  review
  -----------------------------------------------------------------------

## 17. MVP Acceptance Criteria

The MVP is ready for a controlled pilot when all of the following are
demonstrated:

1.  A user can register, sign in, reset a forgotten password via email,
    and access a dashboard.
2.  A user can create a `public` or `private` repository on the platform.
3.  A user can import an accessible Git repository via HTTPS URL or PAT.
4.  A user can launch a hardened, isolated workspace (`gVisor` or
    `Firecracker`) for that repository.
5.  The Monaco Editor IDE shell can edit, save, and manage files.
6.  The integrated `xterm.js` terminal can execute supported development
    commands.
7.  A supported application (Python, Node.js/TypeScript, or static web)
    can run and be previewed on an isolated per-workspace preview URL
    that does not leak platform session cookies.
8.  The user can view Git status and diffs.
9.  The user can stage, commit, pull, and push changes to an authorized
    remote using short-lived scoped credentials.
10. The AI assistant can answer questions using selected repository
    context via both the quota-limited platform default tier and a
    user-supplied BYOK key.
11. AI-proposed file modifications are shown as diffs in the IDE and
    require user approval before application.
12. Workspace files persist across both manual stop/restart and automatic
    idle shutdown cycles.
13. Sandbox isolation and authorization checks prevent access to host
    filesystems, cloud metadata endpoints, control-plane internals, or
    another user's private repository or workspace.
14. Resource limits, AI/compute usage tracking, and idle auto-stop
    policies are active and enforced.
15. BYOK API keys and Git credentials are encrypted at rest and never
    exposed to the browser, workspace environment, or application logs.

## 18. Decisions Locked and Open Questions

### 18.1 Decisions locked for v1.1

-   **Product identity:** Working name is **ATHEON**, positioned as an
    AI-native cloud development and repository management platform.
-   **Browser IDE:** Monaco Editor inside a custom React + TypeScript
    IDE shell (rather than OpenVSCode Server) to preserve full control
    over AI diff review and approval UX.
-   **Workspace isolation & lifecycle:** Hardened sandboxing (`gVisor`
    or `Firecracker`) and automatic idle workspace shutdown are required
    in the MVP (P0).
-   **AI access & billing:** Hybrid MVP model combining a
    quota-limited platform-managed default tier with P0 Bring Your Own
    Key (BYOK) support.
-   **Collaboration timing:** Multi-user real-time editing and
    organizations/RBAC remain deferred to Release 3.

### 18.2 Remaining open questions

The following implementation and operational choices should be confirmed
before detailed sprint planning:

1.  **Deployment model:** Single-server pilot, self-hosted distribution,
    or managed multi-node cloud service?
2.  **Exact sandbox engine:** Between `gVisor` and `Firecracker`, which
    fits the target host OS/hypervisor constraints best?
3.  **Exact initial runtime versions:** Which specific Python, Node.js,
    and package-manager versions ship in the MVP base images?
4.  **External Git OAuth vs. PAT-only:** Confirm whether GitHub/GitLab
    OAuth import stays in P1 while MVP relies on HTTPS URLs and PATs.
5.  **Pilot numeric quotas:** What exact per-user CPU, RAM, storage,
    idle timeout, and free AI token caps apply to the pilot cohort?
6.  **Primary audience for pilot:** Will the initial pilot target
    students/beginners, independent developers, or both?

## 19. Suggested MVP Build Order

A practical implementation sequence is:

1.  Define the data model, authentication, email password reset, and
    repository visibility rules.
2.  Integrate Gitea/Forgejo and validate create/import/clone workflows
    with encrypted external credentials.
3.  Build the dashboard and repository browser.
4.  Provision one hardened isolated sandbox (`gVisor` or `Firecracker`)
    per workspace with persistent volumes and a scoped Git credential
    proxy.
5.  Integrate the custom React IDE shell (Monaco Editor + `xterm.js`)
    and isolated wildcard preview proxy.
6.  Implement Git status, diff, stage, commit, pull, and push.
7.  Add resource quotas and automatic idle workspace shutdown.
8.  Build the hybrid AI provider gateway (platform default tier + BYOK
    encryption) and usage tracking.
9.  Add repository-context AI chat.
10. Add AI-proposed edits with Monaco diff review and explicit approval.
11. Add monitoring, audit events, and sandbox/preview security testing.
12. Run a pilot with a small group of users and calibrate numeric SLAs
    and quotas.

## 20. Conclusion

The proposed platform aims to unify repository hosting, cloud-based
development, Git version control, and AI-assisted software engineering.
Its differentiating value should come from a repository-aware AI agent
that participates in the complete development workflow while keeping
developers in control of changes and actions.

The recommended strategy is to begin with a reliable cloud IDE and Git
workflow, then introduce AI capabilities that are grounded in the
repository and integrated with testing, review, and documentation. A
focused MVP will provide a practical foundation for a larger developer
platform.

------------------------------------------------------------------------

**End of document**

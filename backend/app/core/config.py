"""Application configuration and runtime directories."""

from __future__ import annotations

import base64
import hashlib
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_DATA_DIR = BASE_DIR / "data"


def _derive_fernet_key(secret: str) -> bytes:
    """Derive a deterministic 32-byte URL-safe base64 Fernet key from a secret."""
    digest = hashlib.sha256(secret.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


class Settings(BaseSettings):
    """Central configuration loaded from environment variables or defaults."""

    model_config = SettingsConfigDict(
        env_prefix="ATHEON_",
        env_file=".env",
        extra="ignore",
    )

    app_name: str = "ORCUS"
    environment: str = "development"
    debug: bool = False

    # Persistence
    data_dir: Path = Field(default=DEFAULT_DATA_DIR)
    database_url: str = Field(
        default=f"sqlite:///{(DEFAULT_DATA_DIR / 'atheon.db').as_posix()}"
    )

    # Security & Encryption
    jwt_secret: str = "dev-insecure-jwt-secret-change-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24
    password_reset_expire_minutes: int = 30
    encryption_secret: str = "dev-insecure-encryption-secret-change-in-production"
    google_client_id: str = "405657189474-rcvpl50368km0bt3f0nv4fa3hao3q4he.apps.googleusercontent.com"

    # Git Hosting (local bare repos by default; optional Gitea/Forgejo URL)
    git_hosting_mode: str = "local"  # "local" | "gitea"
    gitea_base_url: str | None = None
    gitea_admin_token: str | None = None

    # Workspace Sandbox & Lifecycle
    sandbox_backend: str = "local"  # "local" | "docker" | "gvisor" | "firecracker"
    workspace_idle_timeout_seconds: int = 1200  # 20 minutes per PRD 13.1
    workspace_default_cpu_limit: float = 1.0
    workspace_default_memory_mb: int = 1024
    workspace_default_storage_mb: int = 2048
    max_workspaces_per_user: int = 5
    preview_base_domain: str = "localhost"

    # Hybrid AI Gateway
    platform_ai_provider: str = "mock"  # "mock" | "gemini" | "openai" | "groq" | "ollama"
    platform_ai_model: str = "atheon-dev-assistant"
    platform_ai_api_key: str | None = None
    ollama_base_url: str = "http://localhost:11434"
    platform_daily_token_quota: int = 50_000
    platform_daily_request_quota: int = 100

    # Email / SMTP (for FR-003 password reset)
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str = "noreply@atheon.local"

    # CORS
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    @property
    def repos_dir(self) -> Path:
        return self.data_dir / "repos"

    @property
    def workspaces_dir(self) -> Path:
        return self.data_dir / "workspaces"

    @property
    def fernet_key(self) -> bytes:
        return _derive_fernet_key(self.encryption_secret)

    def ensure_directories(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.repos_dir.mkdir(parents=True, exist_ok=True)
        self.workspaces_dir.mkdir(parents=True, exist_ok=True)


settings = Settings()

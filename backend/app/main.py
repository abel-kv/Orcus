"""ORCUS FastAPI entrypoint with DB bootstrap and background idle workspace reaper."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import ai, auth, repos, social, usage, workspaces
from app.core.config import settings
from app.db import models  # noqa: F401
from app.db.base import Base, SessionLocal, engine
from app.services.workspace_service import workspace_manager


async def _idle_reaper_loop() -> None:
    while True:
        await asyncio.sleep(60)
        db = SessionLocal()
        try:
            workspace_manager.reap_idle_workspaces(db)
        finally:
            db.close()


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings.ensure_directories()
    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "sqlite":
        with engine.begin() as conn:
            cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(workspaces)").fetchall()]
            if cols and "preview_public" not in cols:
                conn.exec_driver_sql(
                    "ALTER TABLE workspaces ADD COLUMN preview_public BOOLEAN NOT NULL DEFAULT 0"
                )
            u_cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(users)").fetchall()]
            if u_cols:
                for col_name, col_def in [
                    ("username", "VARCHAR(64)"),
                    ("bio", "TEXT NOT NULL DEFAULT ''"),
                    ("location", "VARCHAR(120) NOT NULL DEFAULT ''"),
                    ("website", "VARCHAR(255) NOT NULL DEFAULT ''"),
                    ("avatar_color", "VARCHAR(32) NOT NULL DEFAULT '#e16b7a'"),
                ]:
                    if col_name not in u_cols:
                        conn.exec_driver_sql(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}")

    # Re-anchor repository & workspace local_path across OS environments (e.g., Windows -> Linux Docker)
    db = SessionLocal()
    try:
        repos = db.query(models.Repository).all()
        for repo in repos:
            expected_repo_path = settings.repos_dir / f"{repo.id}.git"
            if not Path(repo.local_path).exists() and expected_repo_path.exists():
                repo.local_path = str(expected_repo_path)
        workspaces = db.query(models.Workspace).all()
        for ws in workspaces:
            expected_ws_path = settings.workspaces_dir / ws.id
            if not Path(ws.local_path).exists() and expected_ws_path.exists():
                ws.local_path = str(expected_ws_path)
        db.commit()
    finally:
        db.close()

    reaper_task = asyncio.create_task(_idle_reaper_loop())
    try:
        yield
    finally:
        reaper_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await reaper_task


app = FastAPI(
    title="ORCUS API",
    version="0.1.0",
    description="AI-Native Cloud Development and Repository Management Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "orcus-api"}


app.include_router(auth.router, prefix="/api")
app.include_router(repos.router, prefix="/api")
app.include_router(social.router, prefix="/api")
app.include_router(workspaces.router, prefix="/api")
app.include_router(ai.router, prefix="/api")
app.include_router(usage.router, prefix="/api")

"""ATHEON FastAPI entrypoint with DB bootstrap and background idle workspace reaper."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import ai, auth, repos, usage, workspaces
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
    reaper_task = asyncio.create_task(_idle_reaper_loop())
    try:
        yield
    finally:
        reaper_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await reaper_task


app = FastAPI(
    title="ATHEON API",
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
    return {"status": "ok", "service": "atheon-api"}


app.include_router(auth.router, prefix="/api")
app.include_router(repos.router, prefix="/api")
app.include_router(workspaces.router, prefix="/api")
app.include_router(ai.router, prefix="/api")
app.include_router(usage.router, prefix="/api")

"""FastAPI application entry point (modular monolith)."""
from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from .core.config import BASE_DIR, settings
from .core.database import Base, SessionLocal, engine
from .domain.mastery import MODEL_VERSION
from .routers import account, analytics, attempts, auth, knowledge, library, planning, questions, tutor
from .services.seed import init_seed


class SPAStaticFiles(StaticFiles):
    """Serve index.html for client-side routes such as /graph and /knowledge."""

    async def get_response(self, path, scope):  # type: ignore[override]
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            if exc.status_code == 404 and not path.startswith("api/"):
                return await super().get_response("index.html", scope)
            raise


def _prepare_database() -> None:
    if settings.auto_create:
        Base.metadata.create_all(bind=engine)
    if settings.auto_create or settings.seed_on_start:
        with SessionLocal() as db:
            init_seed(db)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _prepare_database()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Astra MVP API", version="0.1.0", lifespan=lifespan)

    origins = os.getenv("ASTRA_CORS_ORIGINS", "*")
    allow_origins = [o.strip() for o in origins.split(",") if o.strip()] or ["*"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allow_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    api_prefix = "/api"
    app.include_router(auth.router, prefix=api_prefix)
    app.include_router(account.router, prefix=api_prefix)
    app.include_router(knowledge.router, prefix=api_prefix)
    app.include_router(questions.questions_router, prefix=api_prefix)
    app.include_router(questions.practice_router, prefix=api_prefix)
    app.include_router(attempts.router, prefix=api_prefix)
    app.include_router(planning.router, prefix=api_prefix)
    app.include_router(analytics.router, prefix=api_prefix)
    app.include_router(tutor.router, prefix=api_prefix)
    app.include_router(library.router, prefix=api_prefix)

    @app.get("/api/health")
    def health():
        return {
            "status": "ok",
            "model_version": MODEL_VERSION,
            "community_url": settings.community_url,
        }

    # Serve the built frontend in production (Docker). In dev, Vite proxies /api.
    dist_dir = Path(BASE_DIR).parent / "frontend" / "dist"
    if dist_dir.is_dir():
        app.mount("/", SPAStaticFiles(directory=str(dist_dir), html=True), name="frontend")

    return app


app = create_app()

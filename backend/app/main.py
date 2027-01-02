"""FastAPI application entry point (modular monolith)."""
from __future__ import annotations

import logging
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from .core.config import BASE_DIR, settings
from .core.database import Base, SessionLocal, engine, get_db
from .domain.mastery import MODEL_VERSION
from .routers import (
    account,
    admin,
    analytics,
    attempts,
    auth,
    graphs,
    integrations,
    knowledge,
    library,
    placement,
    planning,
    public,
    questions,
    search,
    tutor,
)
from .services.seed import init_seed

logger = logging.getLogger("astra")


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

    origins = os.getenv("ASTRA_CORS_ORIGINS", "")
    allow_origins = [o.strip() for o in origins.split(",") if o.strip() and o.strip() != "*"]
    if not allow_origins:
        allow_origins = ["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"]
    if settings.app_url and settings.app_url not in allow_origins:
        allow_origins = allow_origins + [settings.app_url]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allow_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_id_and_error_log(request: Request, call_next):
        """Attach a request id to every response and log server errors with it."""
        request_id = (request.headers.get("x-request-id") or uuid.uuid4().hex[:16]).strip()[:64]
        try:
            response = await call_next(request)
        except Exception:
            logger.exception(
                "Unhandled error request_id=%s method=%s path=%s",
                request_id,
                request.method,
                request.url.path,
            )
            return JSONResponse(
                status_code=500,
                content={"detail": "internal_error", "request_id": request_id},
                headers={"X-Request-ID": request_id},
            )
        if response.status_code >= 500:
            logger.error(
                "Server error request_id=%s method=%s path=%s status=%s",
                request_id,
                request.method,
                request.url.path,
                response.status_code,
            )
        response.headers["X-Request-ID"] = request_id
        return response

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
    app.include_router(graphs.router, prefix=api_prefix)
    app.include_router(placement.router, prefix=api_prefix)
    app.include_router(search.router, prefix=api_prefix)
    app.include_router(public.router, prefix=api_prefix)
    app.include_router(admin.router, prefix=api_prefix)
    app.include_router(integrations.router, prefix=api_prefix)

    @app.api_route("/api/health", methods=["GET", "HEAD"])
    def health(db: Session = Depends(get_db)):
        """Liveness and database readiness. Returns 503 when the database is unreachable."""
        base = {
            "model_version": MODEL_VERSION,
            "community_url": settings.community_url,
        }
        try:
            db.execute(text("SELECT 1"))
        except Exception:
            logger.exception("Health check: database is unreachable")
            return JSONResponse(status_code=503, content={"status": "degraded", "db": "error", **base})
        return {"status": "ok", "db": "ok", **base}

    # Serve the built frontend in production (Docker). In dev, Vite proxies /api.
    dist_dir = Path(BASE_DIR).parent / "frontend" / "dist"
    if dist_dir.is_dir():
        app.mount("/", SPAStaticFiles(directory=str(dist_dir), html=True), name="frontend")

    return app


app = create_app()

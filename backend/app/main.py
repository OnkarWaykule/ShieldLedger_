from __future__ import annotations

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the ShieldLedger FastAPI application."""
    cfg = settings or get_settings()
    configure_logging(cfg.debug)

    app = FastAPI(
        title=cfg.app_name,
        version="0.1.0",
        description="ShieldLedger Fraud Detection & Personal Finance Intelligence API",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def security_headers_middleware(request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if request.url.path.startswith(cfg.api_v1_prefix):
            response.headers["Cache-Control"] = "no-store"
        return response

    register_exception_handlers(app)
    app.include_router(api_v1_router, prefix=cfg.api_v1_prefix)
    return app


app = create_app()

"""
╔═══════════════════════════════════════════════════════════╗
║  ExamAI — FastAPI + python-socketio Backend               ║
║  Replaces server/index.js (Express + Socket.IO)           ║
╚═══════════════════════════════════════════════════════════╝

Run:
    cd backend
    uvicorn main:socket_app --reload --port 5001

Or via npm:
    npm run server:python
"""

from __future__ import annotations

import asyncio
import datetime
import re
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import socketio  # type: ignore[import-untyped]
from app.config import get_settings
from app.database import close_db, connect_db, connection, transactional
from app.deadlines import monitor_deadlines
from app.notifications import monitor_notifications
from app.logger import logger
from app.routers.attempts import router as attempts_router
from app.routers.auth import router as auth_router
from app.routers.academics import router as academics_router
from app.routers.identity import router as identity_router
from app.routers.exams import router as exams_router
from app.routers.practice import router as practice_router
from app.routers.proctor import router as proctor_router
from app.routers.results import router as results_router
from app.routers.study import router as study_router
from app.routers.settings import router as settings_router
from app.routers.users import router as users_router
from app.socket_manager import sio
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg import IntegrityError, OperationalError
from psycopg_pool import PoolTimeout
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

settings = get_settings()

limiter = Limiter(
    key_func=get_remote_address,
    default_limits=[f"{settings.rate_limit_max}/15minutes"],
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    keys = (settings.jwt_secret, settings.jwt_refresh_secret)
    if keys[0] == keys[1] or any(re.fullmatch(r"[0-9a-fA-F]{32,}", key) is None for key in keys):
        raise RuntimeError("Configure two distinct hexadecimal JWT secrets of at least 32 characters")
    try:
        await connect_db()
        await bootstrap()
        workers = [asyncio.create_task(task()) for task in (monitor_deadlines, monitor_notifications)]
        try:
            yield
        finally:
            for worker in workers:
                worker.cancel()
            await asyncio.gather(*workers, return_exceptions=True)
    finally:
        await close_db()


@transactional
async def bootstrap():
    from app.models.settings import PlatformSettings

    async with connection() as conn:
        await conn.execute("SELECT pg_advisory_xact_lock(491383)")
    if await PlatformSettings.count() == 0:
        await PlatformSettings().insert()
    from app.models.user import User, UserRole

    if await User.count() == 0:
        if not (
            settings.bootstrap_admin_name
            and settings.bootstrap_admin_email
            and settings.bootstrap_admin_password
        ):
            raise RuntimeError(
                "Empty database: set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_PASSWORD"
            )
        admin = User(
            name=settings.bootstrap_admin_name,
            email=settings.bootstrap_admin_email.lower(),
            password=settings.bootstrap_admin_password,
            role=UserRole.superadmin,
        )
        admin.hash_password()
        await admin.insert()
        logger.info("Created initial administrator account", email=admin.email)

    logger.info(
        "🚀 ExamAI Python backend started", port=settings.port, env=settings.node_env
    )


app = FastAPI(
    title="ExamAI API",
    description="Secure Online Examination Platform — Python/FastAPI Backend",
    version="2.0.0",
    lifespan=lifespan,
    docs_url="/api/docs" if not settings.is_production else None,
    redoc_url="/api/redoc" if not settings.is_production else None,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.client_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Request-ID"],
)

app.add_middleware(GZipMiddleware, minimum_size=1000)


class ResponseHeaders:
    """Set headers directly on the outgoing response, including streamed assets."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        request_id = Headers(scope=scope).get("X-Request-ID") or str(uuid.uuid4())
        start = time.monotonic()
        path = scope["path"]

        async def send_response(message: Message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                if path.startswith("/api/"):
                    headers["Cache-Control"] = "no-store"
                elif message["status"] == 200 and re.fullmatch(
                    r"/assets/[^/]+-[A-Za-z0-9_-]{8}\.(js|css)", path
                ):
                    # Only content-hashed Vite files can be reused across deployments.
                    headers["Cache-Control"] = "public, max-age=31536000, immutable"
                headers["X-Request-ID"] = request_id
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["Permissions-Policy"] = "display-capture=()"
                headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
                logger.debug(
                    "HTTP",
                    method=scope["method"],
                    path=path,
                    status=message["status"],
                    duration_ms=round((time.monotonic() - start) * 1000, 2),
                    request_id=request_id,
                )
            await send(message)

        await self.app(scope, receive, send_response)


app.add_middleware(ResponseHeaders)


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    code = (exc.headers or {}).get("X-Error-Code", "HTTP_ERROR")
    return JSONResponse(
        status_code=exc.status_code,
        headers=exc.headers,
        content={
            "success": False,
            "message": exc.detail if isinstance(exc.detail, str) else "Request failed",
            "code": code,
        },
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    msg = first.get("msg", "Validation error")
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "message": msg,
            "code": "VALIDATION_ERROR",
        },
    )


@app.exception_handler(IntegrityError)
async def constraint_error(request: Request, exc: IntegrityError):
    return JSONResponse(
        status_code=409,
        content={
            "success": False,
            "message": "Conflicting or referenced record",
            "code": "CONFLICT",
        },
    )


@app.exception_handler(OperationalError)
@app.exception_handler(PoolTimeout)
async def unavailable(request: Request, exc: Exception):
    return JSONResponse(
        status_code=503,
        content={
            "success": False,
            "message": "Database unavailable",
            "code": "DATABASE_UNAVAILABLE",
        },
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled exception", error=str(exc), path=request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "message": "An unexpected error occurred",
            "code": "INTERNAL_ERROR",
        },
    )


app.include_router(auth_router, prefix="/api")
app.include_router(academics_router, prefix="/api")
app.include_router(identity_router, prefix="/api")
app.include_router(exams_router, prefix="/api")
app.include_router(attempts_router, prefix="/api")
app.include_router(users_router, prefix="/api")
app.include_router(results_router, prefix="/api")
app.include_router(practice_router, prefix="/api")
app.include_router(proctor_router, prefix="/api")
app.include_router(settings_router, prefix="/api")
app.include_router(study_router, prefix="/api")


@app.get("/api/health", tags=["system"])
async def health():
    async with connection() as conn:
        await conn.execute("SELECT 1")
    return {
        "status": "ok",
        "timestamp": datetime.datetime.now(datetime.UTC).isoformat(),
        "database": "connected",
        "version": "2.0.0",
    }


_CLIENT_BUILD = Path(__file__).resolve().parents[1] / "dist" / "client"
if settings.is_production and _CLIENT_BUILD.is_dir():
    _ASSETS_DIR = _CLIENT_BUILD / "assets"
    if _ASSETS_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_ASSETS_DIR)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("socket.io"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (_CLIENT_BUILD / full_path).resolve()
        if not candidate.is_relative_to(_CLIENT_BUILD):
            raise HTTPException(404, "Not found")
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(_CLIENT_BUILD / "index.html"))


socket_app = socketio.ASGIApp(
    socketio_server=sio,
    other_asgi_app=app,
    socketio_path="/socket.io",
)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:socket_app",
        host="0.0.0.0",
        port=settings.port,
        reload=settings.is_development,
        log_level=settings.log_level.lower(),
    )

"""RigVerse API + static hosting of the built React app (single container)."""
from __future__ import annotations

import asyncio
import logging
import mimetypes
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text

from . import models  # noqa: F401  (registers tables)
from .config import get_settings
from .database import Base, SessionLocal, engine, wait_for_db
from .routes import auth, dashboards, exercises, plans, privacy, progress, research, sessions
from .seed import seed_demo, seed_templates
from .upgrade import add_missing_columns

settings = get_settings()
log = logging.getLogger("animated")
VERSION = "1.0.0"
CLEANUP_SECONDS = 600

mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/octet-stream", ".task")


def _close_stale_sessions() -> None:
    with SessionLocal() as db:
        closed = sessions.close_stale_sessions(db)
    if closed:
        log.info("Marked %d abandoned session(s) as stopped", closed)


async def _cleanup_loop() -> None:
    while True:
        await asyncio.sleep(CLEANUP_SECONDS)
        try:
            await asyncio.to_thread(_close_stale_sessions)
        except Exception:  # noqa: BLE001  (for example a locked database: the next round tries again)
            log.exception("Could not close abandoned sessions")


@asynccontextmanager
async def lifespan(_: FastAPI):
    wait_for_db()
    Base.metadata.create_all(engine)  # prototype: no migration tool; see documentation/LIMITATIONS.md
    add_missing_columns(engine)
    with SessionLocal() as db:
        seed_templates(db)
        if settings.seed_demo:
            seed_demo(db)
    _close_stale_sessions()
    cleanup = asyncio.create_task(_cleanup_loop())
    yield
    cleanup.cancel()
    with suppress(asyncio.CancelledError):
        await cleanup


app = FastAPI(title="RigVerse", version=VERSION, lifespan=lifespan,
              docs_url="/api/docs" if settings.enable_docs else None,
              openapi_url="/api/openapi.json" if settings.enable_docs else None, redoc_url=None)

if settings.cors_list:
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type", "Authorization"])

# 'wasm-unsafe-eval' is required by MediaPipe's WebAssembly; the model file may come from storage.googleapis.com
# when it was not bundled at build time. Raw camera frames never leave the browser.
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; "
       "connect-src 'self' https://storage.googleapis.com; worker-src 'self' blob:; "
       "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'")
DOCS_CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
            "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https://fastapi.tiangolo.com; "
            "frame-ancestors 'none'")


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    cl = request.headers.get("content-length")
    if cl and cl.isdigit() and int(cl) > settings.max_body_bytes:
        return JSONResponse({"detail": "Request too large"}, status_code=413)
    response = await call_next(request)
    h = response.headers
    h["X-Content-Type-Options"] = "nosniff"
    h["X-Frame-Options"] = "DENY"
    h["Referrer-Policy"] = "no-referrer"
    h["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=(), payment=()"
    h["Cross-Origin-Opener-Policy"] = "same-origin"
    if settings.csp_enabled:
        h["Content-Security-Policy"] = DOCS_CSP if request.url.path.startswith("/api/docs") else CSP
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        h["Strict-Transport-Security"] = "max-age=31536000"
    if request.url.path.startswith("/api/"):
        h["Cache-Control"] = "no-store"
    return response


for r in (auth, dashboards, exercises, plans, privacy, progress, research, sessions):
    app.include_router(r.router)


@app.get("/api/health", tags=["meta"])
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:  # noqa: BLE001
        db_ok = False
    return JSONResponse({"status": "ok" if db_ok else "degraded", "database": db_ok, "version": VERSION},
                        status_code=200 if db_ok else 503)


# ----- static single-page app ---------------------------------------------------------------------------------
DIST = Path(settings.frontend_dist).resolve()
NO_FALLBACK = ("models/", "mediapipe/", "assets/", "audio/")  # a missing file must be a 404, never index.html


def _file(path: Path, cache: str) -> FileResponse:
    return FileResponse(path, headers={"Cache-Control": cache})


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    if full_path.startswith("api/") or full_path == "api":
        return JSONResponse({"detail": "Not found"}, status_code=404)
    index = DIST / "index.html"
    if not index.exists():
        return JSONResponse({"detail": "Frontend not built. Run `npm run build` in frontend/ or use the Docker image.",
                             "api_docs": "/api/docs"}, status_code=200 if full_path in ("", "/") else 404)
    if full_path:
        try:
            target = (DIST / full_path).resolve()
            target.relative_to(DIST)  # blocks ../ traversal
        except (ValueError, OSError):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        if target.is_file():
            if full_path.startswith("assets/"):
                return _file(target, "public, max-age=31536000, immutable")
            return _file(target, "public, max-age=86400" if full_path.startswith(("models/", "mediapipe/", "audio/")) else "no-cache")
        if full_path.startswith(NO_FALLBACK) or "." in full_path.rsplit("/", 1)[-1]:
            return JSONResponse({"detail": "Not found"}, status_code=404)
    return _file(index, "no-cache")

"""
Mr.Food FastAPI Backend — main application entry point.
Handles: middleware registration, router mounting, startup migration, static files.
"""

import logging
import os
import sys
import threading
import time
from datetime import datetime, timedelta
from urllib.parse import urlparse

# ---------------------------------------------------------------------------
# Env validation — fail fast before any heavy imports
# ---------------------------------------------------------------------------

REQUIRED_ENV = {
    "DATABASE_URL": "PostgreSQL connection url",
    "GROQ_API_KEY": "Groq api key",
    "SECRET_KEY": "Secret key (min 32 characters)",
}
missing = [f"  {k} -> {v}" for k, v in REQUIRED_ENV.items() if not os.environ.get(k)]
if missing:
    print("=" * 60, file=sys.stderr)
    print("ERROR: The following environment variables are missing:", file=sys.stderr)
    print("\n".join(missing), file=sys.stderr)
    print("=" * 60, file=sys.stderr)
    sys.exit(1)

# ---------------------------------------------------------------------------
# Standard imports
# ---------------------------------------------------------------------------

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from client_ip import client_ip
from sqlalchemy import text
from starlette.middleware.base import BaseHTTPMiddleware

import database
import models
import redis_client as rc
from access_log import AccessLogMiddleware, silence_uvicorn_access_log
from body_limit import BodySizeLimitMiddleware
from routers import (
    admin,
    calorie,
    calorie_photo,
    chefbot,
    food_suggest,
    leaderboard,
    promo,
    recipe,
    user,
)

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)
# uvicorn's access log shows the proxy IP; AccessLogMiddleware replaces it.
silence_uvicorn_access_log()

# ---------------------------------------------------------------------------
# SlowAPI rate limiter
# ---------------------------------------------------------------------------

limiter = Limiter(key_func=client_ip)

# ---------------------------------------------------------------------------
# FastAPI application
# ---------------------------------------------------------------------------

app = FastAPI(
    title="Mr.Food API",
    version="2.0.0",
    description="Mr.Food backend",
    docs_url="/docs"
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """
    FastAPI normally returns a list of error objects for 422 Unprocessable Entity.
    The frontend's translateApiMessage() expects a plain string in the `detail` field.
    This handler picks the first validation error message and returns it as a string
    so the UI can display it correctly.
    """
    errors = exc.errors()
    # Each error dict has a "msg" key with a human-readable message.
    # Strip the "Value error, " prefix that Pydantic v2 adds to @field_validator messages.
    first_msg: str = errors[0].get("msg", "Invalid input.") if errors else "Invalid input."
    first_msg = first_msg.removeprefix("Value error, ")
    return JSONResponse(status_code=422, content={"detail": first_msg})

# ---------------------------------------------------------------------------
# Security headers middleware
# ---------------------------------------------------------------------------

ENVIRONMENT = os.environ.get("ENVIRONMENT", "production").lower()
IS_PRODUCTION = ENVIRONMENT == "production"


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response: Response = await call_next(request)
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline' cdn.jsdelivr.net; "
            "style-src 'self' 'unsafe-inline' cdn.jsdelivr.net; "
            "img-src 'self' data: blob:; "
            "connect-src 'self'; "
            "font-src 'self' cdn.jsdelivr.net"
        )
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "geolocation=(), microphone=(), camera=()"
        )
        return response


app.add_middleware(SecurityHeadersMiddleware)


# ---------------------------------------------------------------------------
# HTTPS redirect middleware (production only)
# ---------------------------------------------------------------------------

class HTTPSRedirectMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if IS_PRODUCTION:
            # Render.com forwards via X-Forwarded-Proto
            forwarded_proto = request.headers.get("x-forwarded-proto", "https")
            if forwarded_proto == "http":
                url = request.url.replace(scheme="https")
                return RedirectResponse(url=str(url), status_code=301)
        return await call_next(request)


app.add_middleware(HTTPSRedirectMiddleware)

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------

ALLOWED_ORIGINS = os.environ.get(
    "ALLOWED_ORIGINS",""
).split(",")

# ---------------------------------------------------------------------------
# CSRF protection: Origin check for state-changing requests
# ---------------------------------------------------------------------------
# The session cookie is SameSite=Lax (the frontend reaches this API through a
# rewrite on its own domain), which already blocks most CSRF. This check is a
# second layer: browsers always send an Origin header on cross-site POST / PUT /
# PATCH / DELETE requests and a page cannot fake it, so unknown origins are
# rejected here as well.
#
# Requests without an Origin header (curl, Postman, server-to-server) are let
# through: CSRF only works through a victim's browser, which always sends it.

_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
_TRUSTED_ORIGINS = {
    o.strip().rstrip("/").lower() for o in ALLOWED_ORIGINS if o.strip()
}


class OriginCheckMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method in _UNSAFE_METHODS:
            origin = request.headers.get("origin")
            if origin is not None:
                origin_norm = origin.strip().rstrip("/").lower()
                # Same-origin requests (e.g. Swagger UI at /docs on the backend itself)
                own_host = (request.headers.get("host") or "").lower()
                same_origin = urlparse(origin_norm).netloc == own_host and own_host != ""
                if origin_norm not in _TRUSTED_ORIGINS and not same_origin:
                    logger.warning(
                        "Blocked %s %s from untrusted origin %r",
                        request.method, request.url.path, origin,
                    )
                    return JSONResponse(
                        status_code=403,
                        content={"detail": "Request origin is not allowed."},
                    )
        return await call_next(request)


# Added before CORSMiddleware so CORS stays the outer layer (preflight
# OPTIONS requests are answered by CORS and never reach this check).
app.add_middleware(OriginCheckMiddleware)

# ---------------------------------------------------------------------------
# Request body size limit
# ---------------------------------------------------------------------------
# The largest legitimate request is a food photo: the frontend compresses it to
# at most ~4 MB of base64 (schemas._MAX_IMAGE_B64_LEN). 5 MB leaves room for the
# JSON wrapper. Raise this together with the photo limits if those ever grow.
# Added right before CORSMiddleware so CORS stays outside it and the 413 answer
# still carries CORS headers (the frontend can read the error).

MAX_BODY_BYTES = int(os.environ.get("MAX_BODY_BYTES", str(5 * 1024 * 1024)))
app.add_middleware(BodySizeLimitMiddleware, max_bytes=MAX_BODY_BYTES)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in ALLOWED_ORIGINS],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Added last = outermost: logs every request, including CORS/413/403 answers.
app.add_middleware(AccessLogMiddleware)

# ---------------------------------------------------------------------------
# Database initialisation & startup migration
# ---------------------------------------------------------------------------

def init_database() -> None:
    """Create every table and index in its final form (no-op for tables that already exist).

    Schema changes after the first deployment are NOT applied by create_all();
    apply them manually (SQL) or with Alembic. Failures are not swallowed: if the
    database is unreachable the app should not start.
    """
    logger.info("Initialising database schema…")
    models.Base.metadata.create_all(bind=database.engine)

    # Small idempotent migrations for columns added after the first deployment
    # (create_all() never alters an existing table).
    with database.engine.begin() as conn:
        conn.execute(text(
            "ALTER TABLE otp_tokens "
            "ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0"
        ))

        conn.execute(text(
            "ALTER TABLE users "
            "ADD COLUMN IF NOT EXISTS is_twofa_active BOOLEAN NOT NULL DEFAULT false"
        ))

        # Sessions: sessions.id now stores SHA-256(cookie token) (64 hex chars)
        # instead of the raw token. Widen the column, then hash the rows that still
        # hold a raw token. Hashing (instead of deleting) keeps everyone logged in:
        # their existing cookie hashes to the new id. Both steps are idempotent.
        id_len = conn.execute(text(
            "SELECT character_maximum_length FROM information_schema.columns "
            "WHERE table_name = 'sessions' AND column_name = 'id'"
        )).scalar()
        if id_len is not None and id_len < 64:
            conn.execute(text("ALTER TABLE sessions ALTER COLUMN id TYPE VARCHAR(64)"))
        hashed = conn.execute(text(
            "UPDATE sessions "
            "SET id = encode(sha256(convert_to(id, 'UTF8')), 'hex') "
            "WHERE length(id) <> 64"
        )).rowcount
        if hashed:
            logger.info("Hashed %d existing session token(s).", hashed)
    logger.info("Database schema ready.")


init_database()

# ---------------------------------------------------------------------------
# Background: cleanup old limit records, expired sessions/OTPs, unverified accounts
# ---------------------------------------------------------------------------

def _cleanup_old_limits() -> None:
    while True:
        try:
            with database.SessionLocal() as session:
                cutoff = (datetime.utcnow() + timedelta(hours=3)).date() - timedelta(days=3)
                for model in [
                    models.UsageLimit,
                    models.ChefBotLimit,
                    models.FoodSuggestLimit,
                    models.CaloriePhotoLimit,
                ]:
                    session.query(model).filter(model.date < cutoff).delete()
                # Expired sessions
                session.query(models.Session).filter(
                    models.Session.expires_at < datetime.utcnow()
                ).delete()
                # Old OTP tokens. Kept for a day (not just until they expire) because
                # the "max codes per hour" limit counts recently created tokens.
                session.query(models.OTPToken).filter(
                    models.OTPToken.created_at < datetime.utcnow() - timedelta(days=1)
                ).delete()
                # Accounts that never verified their email within 24 hours
                # (ORM delete so relationship cascades run; admins are never touched)
                stale_users = (
                    session.query(models.User)
                    .filter(
                        models.User.is_verified == False,  # noqa: E712
                        models.User.role != "admin",
                        models.User.created_at < datetime.utcnow() - timedelta(hours=24),
                    )
                    .all()
                )
                for stale in stale_users:
                    session.delete(stale)
                session.commit()
                if stale_users:
                    rc.cache_delete(rc.LEADERBOARD_KEY)  # cached top-30 may list them
                    logger.info("Deleted %d unverified account(s) older than 24h.", len(stale_users))
                logger.debug("Old limit/session/OTP cleanup done.")
        except Exception as exc:
            logger.error("Cleanup thread error: %s", exc)
        time.sleep(43200)


threading.Thread(target=_cleanup_old_limits, daemon=True, name="cleanup").start()

# ---------------------------------------------------------------------------
# Register routers
# ---------------------------------------------------------------------------

app.include_router(user.router)
app.include_router(recipe.router)
app.include_router(calorie.router)
app.include_router(chefbot.router)
app.include_router(food_suggest.router)
app.include_router(calorie_photo.router)
app.include_router(leaderboard.router)
app.include_router(promo.router)
app.include_router(admin.router)

# ---------------------------------------------------------------------------
# Static / Frontend files — serve PWA without touching any frontend code
# ---------------------------------------------------------------------------

@app.head("/")
def head_index():
    return Response(status_code=200)

@app.get("/")
def head_index():
    return Response(status_code=200)

@app.get("/logo.png")
def serve_logo():
    return FileResponse("logo.png", media_type="image/png")

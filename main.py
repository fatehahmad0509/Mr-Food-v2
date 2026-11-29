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
from slowapi.util import get_remote_address
from sqlalchemy import text
from starlette.middleware.base import BaseHTTPMiddleware

import database
import models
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

# ---------------------------------------------------------------------------
# SlowAPI rate limiter
# ---------------------------------------------------------------------------

limiter = Limiter(key_func=get_remote_address)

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

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in ALLOWED_ORIGINS],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Database initialisation & startup migration
# ---------------------------------------------------------------------------

def run_startup_migration() -> None:
    """Create all tables and apply safe ALTER TABLE migrations."""
    logger.info("Running startup DB migration…")
    try:
        # Create all tables defined in models
        models.Base.metadata.create_all(bind=database.engine)

        with database.engine.connect() as conn:
            # Migrate is_plus → role (safe no-op if column already exists / dropped)
            try:
                conn.execute(text(
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(32) "
                    "NOT NULL DEFAULT 'user'"
                ))
                # Migrate existing is_plus=True → role='plus'
                conn.execute(text(
                    "UPDATE users SET role = 'plus' "
                    "WHERE role = 'user' AND is_plus = TRUE"
                ))
            except Exception:
                pass  # Column may not exist on fresh install

            # Legacy columns / indexes for existing deployments
            for stmt in [
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR",
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR",
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS goal VARCHAR",
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_calorie_goal INTEGER",
                "CREATE INDEX IF NOT EXISTS ix_users_username ON users (username)",
                "CREATE INDEX IF NOT EXISTS ix_users_email ON users (email)",
                "CREATE INDEX IF NOT EXISTS ix_sessions_user_id ON sessions (user_id)",
                "CREATE INDEX IF NOT EXISTS ix_sessions_expires_at ON sessions (expires_at)",
                "CREATE INDEX IF NOT EXISTS ix_recipes_user_id_created_at ON recipes (user_id, created_at)",
                "CREATE INDEX IF NOT EXISTS ix_calorie_logs_user_id_date ON calorie_logs (user_id, date)",
                "CREATE INDEX IF NOT EXISTS ix_otp_tokens_user_action ON otp_tokens (user_id, action)",
                "CREATE INDEX IF NOT EXISTS ix_otp_tokens_expires_at ON otp_tokens (expires_at)",
                "CREATE INDEX IF NOT EXISTS ix_usage_limits_user_date ON usage_limits (user_id, date)",
                "CREATE INDEX IF NOT EXISTS ix_chefbot_limits_user_date ON chefbot_limits (user_id, date)",
                "CREATE INDEX IF NOT EXISTS ix_food_suggest_limits_user_date ON food_suggest_limits (user_id, date)",
                "CREATE INDEX IF NOT EXISTS ix_calorie_photo_limits_user_date ON calorie_photo_limits (user_id, date)",
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE",
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE",
            ]:
                try:
                    conn.execute(text(stmt))
                except Exception as exc:
                    logger.debug("Migration stmt skipped (%s): %s", exc, stmt)

            conn.commit()
        logger.info("DB migration complete.")
    except Exception as exc:
        logger.error("DB migration failed (non-critical): %s", exc)


run_startup_migration()


def ensure_case_insensitive_username_index() -> None:
    """Unique index on lower(username) so 'Ali' and 'ali' cannot both exist.

    Runs on its own autocommit connection so a failure here (e.g. existing
    case-duplicate usernames) cannot poison the migration transaction above.
    """
    try:
        with database.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            conn.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ux_users_username_lower ON users (lower(username))"
            ))
        logger.info("Case-insensitive username index ready.")
    except Exception as exc:
        logger.error(
            "Could not create ux_users_username_lower (case-duplicate usernames exist?): %s", exc
        )


ensure_case_insensitive_username_index()

# ---------------------------------------------------------------------------
# Background: cleanup old limit records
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
                # Expired OTP tokens
                session.query(models.OTPToken).filter(
                    models.OTPToken.expires_at < datetime.utcnow()
                ).delete()
                session.commit()
                logger.debug("Old limit/session/OTP cleanup done.")
        except Exception as exc:
            logger.error("Cleanup thread error: %s", exc)
        time.sleep(86400)  # once per day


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

import os
import json
import logging
from typing import Any, Optional

logger = logging.getLogger(__name__)

REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379")

# Try to import redis; if unavailable the whole module degrades gracefully
try:
    import redis as redis_sync
    _redis_client: Optional[redis_sync.Redis] = redis_sync.from_url(
        REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=2,
        socket_timeout=2,
    )
    # Ping to verify connection at startup
    _redis_client.ping()
    logger.info("Redis connection established: %s", REDIS_URL)
except Exception as exc:
    logger.warning("Redis unavailable — cache disabled. Reason: %s", exc)
    _redis_client = None


# ---------------------------------------------------------------------------
# Low-level helpers
# ---------------------------------------------------------------------------

def _get_client() -> Optional["redis_sync.Redis"]:
    return _redis_client


def cache_get(key: str) -> Optional[Any]:
    """Return parsed JSON value or None on miss/error."""
    client = _get_client()
    if client is None:
        return None
    try:
        raw = client.get(key)
        if raw is None:
            return None
        return json.loads(raw)
    except Exception as exc:
        logger.debug("Redis GET error for key %r: %s", key, exc)
        return None


def cache_set(key: str, value: Any, ttl: int) -> None:
    """Serialise value as JSON and set with TTL (seconds)."""
    client = _get_client()
    if client is None:
        return
    try:
        client.setex(key, ttl, json.dumps(value, default=str))
    except Exception as exc:
        logger.debug("Redis SET error for key %r: %s", key, exc)


def cache_delete(key: str) -> None:
    """Delete a key; swallow errors."""
    client = _get_client()
    if client is None:
        return
    try:
        client.delete(key)
    except Exception as exc:
        logger.debug("Redis DEL error for key %r: %s", key, exc)


def cache_delete_pattern(pattern: str) -> None:
    """Delete all keys matching a glob pattern (SCAN-based)."""
    client = _get_client()
    if client is None:
        return
    try:
        cursor = 0
        while True:
            cursor, keys = client.scan(cursor, match=pattern, count=100)
            if keys:
                client.delete(*keys)
            if cursor == 0:
                break
    except Exception as exc:
        logger.debug("Redis SCAN/DEL error for pattern %r: %s", pattern, exc)


# ---------------------------------------------------------------------------
# Named cache helpers — TTLs in seconds
# ---------------------------------------------------------------------------

LEADERBOARD_KEY = "leaderboard:top30"
LEADERBOARD_TTL = 50 * 60          # 50 minutes

RECIPE_HISTORY_TTL = 10 * 60       # 10 minutes
CALORIE_LOG_TTL = 10 * 60          # 10 minutes
USER_ME_TTL = 5 * 60               # 5 minutes
OTP_TTL = 10 * 60                  # 10 minutes


def recipe_history_key(user_id: int) -> str:
    return f"recipe_history:{user_id}"


def calorie_log_key(user_id: int) -> str:
    return f"calorie_log:{user_id}"


def user_me_key(user_id: int) -> str:
    return f"user_me:{user_id}"


def invalidate_user_progress(user_id: int) -> None:
    """Call after any change to a user's xp / level / streak.

    Clears the cached /user/me payload and the leaderboard so the UI and
    ranking reflect the change immediately instead of after the TTL.
    """
    cache_delete(user_me_key(user_id))
    cache_delete(LEADERBOARD_KEY)


def otp_key(user_id: int, action: str) -> str:
    return f"otp:{user_id}:{action}"


# ---------------------------------------------------------------------------
# OTP helpers (stored in Redis for fast TTL management)
# ---------------------------------------------------------------------------

def store_otp(user_id: int, action: str, token_hash: str, new_value: Optional[str] = None) -> None:
    key = otp_key(user_id, action)
    payload = {"token_hash": token_hash, "new_value": new_value}
    cache_set(key, payload, OTP_TTL)


def get_otp(user_id: int, action: str) -> Optional[dict]:
    return cache_get(otp_key(user_id, action))


def delete_otp(user_id: int, action: str) -> None:
    cache_delete(otp_key(user_id, action))

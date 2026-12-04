"""
ChefBot endpoints.

Routes:
  POST /api/chefbot
  GET  /api/chefbot/limit
"""

import logging
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from slowapi import Limiter
from slowapi.util import get_remote_address

import ai
import auth
import usage_limits as limits
import models
import redis_client as rc
import schemas
from database import SessionLocal

logger = logging.getLogger(__name__)
router = APIRouter()
limiter = Limiter(key_func=get_remote_address)


def _get_turkey_date():
    return (datetime.utcnow() + timedelta(hours=3)).date()


def _check_streak(user: models.User) -> None:
    today = _get_turkey_date()
    if user.last_recipe_date is None:
        return
    days_missed = (today - user.last_recipe_date).days - 1
    if days_missed > 0:
        user.streak = 0


@router.post("/api/chefbot")
@limiter.limit("30/minute")
def chefbot(
    request: Request,
    req: schemas.ChefBotRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    current_user = auth.lock_user_row(db, current_user.id)
    today = _get_turkey_date()

    if current_user.role == "admin":
        raise HTTPException(status_code=403, detail="Admin users can't use this feature.")

    user_id = current_user.id
    # Daily limit: free=5, plus=50
    chefbot_limit = 50 if current_user.role == "plus" else 5

    # Check the limit AND increment it now (under the user row lock); commit releases the lock.
    limits.reserve_usage(
        db, models.ChefBotLimit, user_id, today, chefbot_limit,
        f"You have reached your daily ChefBot message limit ({chefbot_limit}), try again tomorrow.",
    )

    # --- release the DB connection before the slow AI call ---
    db.close()

    # --- AI call (no DB connection held) ---
    reply = ai.run_chefbot(req.messages, req.language)
    if reply is None:
        limits.refund_usage(models.ChefBotLimit, user_id, today)
        raise HTTPException(status_code=500, detail="An error has occured, please try again.")

    # --- persist results ---
    db2 = SessionLocal()
    try:
        new_xp, new_level, new_streak, goal = limits.apply_progress(db2, user_id, 10)
        rc.invalidate_user_progress(user_id)

        return {
            "reply": reply,
            "xp": new_xp,
            "level": new_level,
            "streak": new_streak,
            "daily_calorie_goal": goal,
        }
    except Exception:
        db2.rollback()
        limits.refund_usage(models.ChefBotLimit, user_id, today)
        raise
    finally:
        db2.close()


@router.get("/api/chefbot/limit")
@limiter.limit("30/minute")
def get_chefbot_limit(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data
    today = _get_turkey_date()
    chefbot_limit = 50 if current_user.role == "plus" else 5
    limit = (
        db.query(models.ChefBotLimit)
        .filter(
            models.ChefBotLimit.user_id == current_user.id,
            models.ChefBotLimit.date == today,
        )
        .first()
    )
    used = limit.count if limit else 0
    return {"used": used, "limit": chefbot_limit, "role": current_user.role}

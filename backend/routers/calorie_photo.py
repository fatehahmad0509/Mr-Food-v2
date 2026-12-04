"""
Calorie photo analysis endpoints.

Routes:
  POST /api/calorie-photo/analyze
  GET  /api/calorie-photo/limit
"""

import logging
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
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


@router.post("/api/calorie-photo/analyze", response_model=schemas.CaloriePhotoResponse)
@limiter.limit("10/minute")
def analyze_calorie_photo(
    request: Request,
    req: schemas.CaloriePhotoRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    current_user = auth.lock_user_row(db, current_user.id)
    today = _get_turkey_date()

    if current_user.role == "admin":
        raise HTTPException(status_code=403, detail="Admin users can't use this feature.")

    user_id = current_user.id
    daily_limit = 10 if current_user.role == "plus" else 1
    limit_detail = (
        f"You have reached your daily calorie analyze limit ({daily_limit}). "
        + (
            "With your Plus membership, you can perform 10 analyses."
            if current_user.role == "plus"
            else "Upgrade to a Plus membership to perform 10 analyses."
        )
    )

    # Check the limit AND increment it now (under the user row lock); commit releases the lock.
    used_after = limits.reserve_usage(
        db, models.CaloriePhotoLimit, user_id, today, daily_limit, limit_detail,
    )

    # --- release the DB connection before the slow AI call ---
    db.close()

    # --- AI call (no DB connection held) ---
    result = ai.analyze_food_photo(req.image, req.details or "", req.language)
    if not result:
        limits.refund_usage(models.CaloriePhotoLimit, user_id, today)
        raise HTTPException(
            status_code=500,
            detail="An error has occured, please try again.",
        )

    # AI could not find any food — give the use back and return
    if result.get("error"):
        limits.refund_usage(models.CaloriePhotoLimit, user_id, today)
        return schemas.CaloriePhotoResponse(
            error="No food detected in the image. Please upload a clear food photo.",
            used=used_after - 1,
            limit=daily_limit,
        )

    # --- persist results ---
    db2 = SessionLocal()
    try:
        new_xp, new_level, new_streak, goal = limits.apply_progress(db2, user_id, 15)
        rc.invalidate_user_progress(user_id)

        return schemas.CaloriePhotoResponse(
            food_name=result.get("food_name"),
            total_calories=result.get("total_calories"),
            protein=result.get("protein"),
            carbs=result.get("carbs"),
            fat=result.get("fat"),
            portion_size=result.get("portion_size"),
            description=result.get("description"),
            used=used_after,
            limit=daily_limit,
            xp=new_xp,
            level=new_level,
            streak=new_streak,
            daily_calorie_goal=goal,
        )
    except Exception:
        db2.rollback()
        limits.refund_usage(models.CaloriePhotoLimit, user_id, today)
        raise
    finally:
        db2.close()


@router.get("/api/calorie-photo/limit")
@limiter.limit("30/minute")
def get_calorie_photo_limit(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data
    today = _get_turkey_date()
    daily_limit = 10 if current_user.role == "plus" else 1
    limit_record = (
        db.query(models.CaloriePhotoLimit)
        .filter(
            models.CaloriePhotoLimit.user_id == current_user.id,
            models.CaloriePhotoLimit.date == today,
        )
        .first()
    )
    used = limit_record.count if limit_record else 0
    return {"used": used, "limit": daily_limit, "role": current_user.role}

"""
Calorie log endpoints.

Routes:
  POST /api/calorie/log
  GET  /api/calorie/log
"""

import logging
from datetime import datetime, timedelta
from typing import List

from fastapi import APIRouter, Depends, Request
from slowapi import Limiter
from slowapi.util import get_remote_address

import auth
import models
import redis_client as rc
import schemas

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


@router.post("/api/calorie/log", response_model=schemas.CalorieLogResponse)
@limiter.limit("30/minute")
def save_calorie_log(
    request: Request,
    req: schemas.CalorieLogRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    current_user = auth.lock_user_row(db, current_user.id)
    today = _get_turkey_date()

    bmr = round(req.bmr, 2)
    active_calories = round(req.active_calories, 2)
    intake_calories = round(req.intake_calories, 2)
    deficit = round((bmr + active_calories) - intake_calories, 2)

    # Overwrite the existing log for the same day (upsert)
    existing = (
        db.query(models.CalorieLog)
        .filter(
            models.CalorieLog.user_id == current_user.id,
            models.CalorieLog.date == today,
        )
        .first()
    )

    if existing:
        existing.bmr = bmr
        existing.active_calories = active_calories
        existing.intake_calories = intake_calories
        existing.deficit = deficit
        log = existing
    else:
        log = models.CalorieLog(
            user_id=current_user.id,
            date=today,
            bmr=bmr,
            active_calories=active_calories,
            intake_calories=intake_calories,
            deficit=deficit,
        )
        db.add(log)

    # Update streak
    _check_streak(current_user)
    if current_user.last_recipe_date != today:
        current_user.streak = (current_user.streak or 0) + 1
        current_user.last_recipe_date = today

    db.commit()
    db.refresh(log)

    # Invalidate cache
    rc.cache_delete(rc.calorie_log_key(current_user.id))
    rc.invalidate_user_progress(current_user.id)

    return schemas.CalorieLogResponse(
        id=log.id,
        date=str(today),
        bmr=bmr,
        active_calories=active_calories,
        intake_calories=intake_calories,
        deficit=deficit,
        xp=current_user.xp,
        level=current_user.level,
        streak=current_user.streak,
        daily_calorie_goal=current_user.daily_calorie_goal,
    )


@router.get("/api/calorie/log", response_model=List[schemas.CalorieLogResponse])
@limiter.limit("30/minute")
def get_calorie_logs(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data

    # Try cache
    cached = rc.cache_get(rc.calorie_log_key(current_user.id))
    if cached is not None:
        return cached

    logs = (
        db.query(models.CalorieLog)
        .filter(models.CalorieLog.user_id == current_user.id)
        .order_by(models.CalorieLog.date.desc())
        .limit(90)
        .all()
    )

    result = [
        schemas.CalorieLogResponse(
            id=log.id,
            date=str(log.date),
            bmr=log.bmr,
            active_calories=log.active_calories,
            intake_calories=log.intake_calories,
            deficit=log.deficit,
        )
        for log in logs
    ]

    result_dicts = [r.model_dump() for r in result]
    rc.cache_set(rc.calorie_log_key(current_user.id), result_dicts, rc.CALORIE_LOG_TTL)

    return result

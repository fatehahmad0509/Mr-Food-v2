"""
Food suggestion endpoints — data sourced from foods.json.

Routes:
  GET /api/food-suggest/limit
  GET /api/food-suggest
"""

import json
import logging
import os
import random
from datetime import datetime, timedelta
from functools import lru_cache
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi import Request
import auth
import models
import redis_client as rc
import schemas
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)

logger = logging.getLogger(__name__)
router = APIRouter()

FOODS_JSON_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "foods.json")


@lru_cache(maxsize=1)
def _load_foods() -> dict:
    """Load and cache foods.json at module level."""
    try:
        with open(FOODS_JSON_PATH, encoding="utf-8") as f:
            return json.load(f)
    except Exception as exc:
        logger.error("Failed to load foods.json: %s", exc)
        return {"foods": []}


def _get_turkey_date():
    return (datetime.utcnow() + timedelta(hours=3)).date()


@router.get("/api/food-suggest/limit")
@limiter.limit("30/minute")
def get_food_suggest_limit(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data
    today = _get_turkey_date()
    daily_limit = 20 if current_user.role == "plus" else 2
    limit_record = (
        db.query(models.FoodSuggestLimit)
        .filter(
            models.FoodSuggestLimit.user_id == current_user.id,
            models.FoodSuggestLimit.date == today,
        )
        .first()
    )
    used = limit_record.count if limit_record else 0
    return {"used": used, "limit": daily_limit, "role": current_user.role}


@router.get("/api/food-suggest", response_model=schemas.FoodSuggestResponse)
@limiter.limit("30/minute")
def suggest_random_food(
    request: Request,
    is_diet: str = "false",
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    current_user = auth.lock_user_row(db, current_user.id)
    today = _get_turkey_date()
    daily_limit = 20 if current_user.role == "plus" else 2
    diet_filter = is_diet.lower() == "true"

    limit_record = (
        db.query(models.FoodSuggestLimit)
        .filter(
            models.FoodSuggestLimit.user_id == current_user.id,
            models.FoodSuggestLimit.date == today,
        )
        .first()
    )
    used = limit_record.count if limit_record else 0

    if used >= daily_limit:
        raise HTTPException(
            status_code=429,
            detail=f"You have reached your daily food suggest limit ({daily_limit}), try again tomorrow.",
        )

    # Filter from JSON
    all_foods = _load_foods().get("foods", [])
    filtered = [f for f in all_foods if f.get("is_diet") == diet_filter]

    if not filtered:
        raise HTTPException(status_code=404, detail="No suitable meal record found.")

    food = random.choice(filtered)

    # Update limit
    if limit_record:
        limit_record.count += 1
    else:
        db.add(models.FoodSuggestLimit(user_id=current_user.id, date=today, count=1))

    # XP
    current_user.xp = (current_user.xp or 0) + 5
    current_user.level = (current_user.xp // 100) + 1

    db.commit()
    rc.invalidate_user_progress(current_user.id)

    return schemas.FoodSuggestResponse(
        id=food["id"],
        food_name=food["food_name"],
        is_diet=food["is_diet"],
        used=used + 1,
        limit=daily_limit,
        xp=current_user.xp,
        level=current_user.level,
        streak=current_user.streak,
        daily_calorie_goal=current_user.daily_calorie_goal,
    )

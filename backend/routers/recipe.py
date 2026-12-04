"""
Recipe endpoints.

Routes:
  POST /api/recipe/generate
  GET  /api/recipe/history
  GET  /api/recipe/limit
"""

import logging
from datetime import datetime, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.orm import Session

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


@router.post("/api/recipe/generate", response_model=schemas.RecipeResponse)
@limiter.limit("20/minute")
def generate_new_recipe(
    request: Request,
    req: schemas.RecipeRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    current_user = auth.lock_user_row(db, current_user.id)
    today = _get_turkey_date()

    # Admin cannot use app features
    if current_user.role == "admin":
        raise HTTPException(status_code=403, detail="Admin users can't use this feature..")

    user_id = current_user.id
    # Daily limit: free=2, plus=20
    daily_limit = 20 if current_user.role == "plus" else 2

    # Check the limit AND increment it now (still under the user row lock),
    # so parallel requests cannot all pass the check. Commit releases the lock.
    limits.reserve_usage(
        db, models.UsageLimit, user_id, today, daily_limit,
        f"You have reached your daily recipe generating limit ({daily_limit}), try again tomorrow.",
    )

    # --- release the DB connection before the slow AI call ---
    db.close()

    # --- AI call (no DB connection held) ---
    recipe_data = ai.generate_recipe(req.food_name, req.is_diet, req.language)
    if not recipe_data:
        limits.refund_usage(models.UsageLimit, user_id, today)
        raise HTTPException(
            status_code=500,
            detail="An error has occured, please try again.",
        )

    # --- persist results ---
    db2 = SessionLocal()
    try:
        # Take the user row lock BEFORE inserting the recipe. Inserting first would
        # take a shared FK lock on the user row, and two parallel requests would then
        # deadlock when both try to upgrade it to an exclusive lock.
        auth.lock_user_row(db2, user_id)

        recipe = models.Recipe(
            user_id=user_id,
            name=recipe_data.get("name", req.food_name),
            ingredients=recipe_data.get("ingredients", []),
            steps=recipe_data.get("steps", []),
            calories=recipe_data.get("estimated_calories"),
            is_diet=req.is_diet,
        )
        db2.add(recipe)
        db2.flush()

        xp_gain = 20 if req.is_diet else 10
        new_xp, new_level, new_streak, goal = limits.apply_progress(db2, user_id, xp_gain)
        db2.refresh(recipe)

        rc.cache_delete(rc.recipe_history_key(user_id))
        rc.invalidate_user_progress(user_id)

        return schemas.RecipeResponse(
            id=recipe.id,
            name=recipe.name,
            ingredients=recipe.ingredients,
            steps=recipe.steps,
            calories=recipe.calories,
            is_diet=recipe.is_diet,
            created_at=recipe.created_at,
            xp=new_xp,
            level=new_level,
            streak=new_streak,
            daily_calorie_goal=goal,
        )
    except Exception:
        db2.rollback()
        limits.refund_usage(models.UsageLimit, user_id, today)
        raise
    finally:
        db2.close()


@router.get("/api/recipe/history", response_model=List[schemas.RecipeResponse])
@limiter.limit("30/minute")
def get_history(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data

    # Try cache
    cached = rc.cache_get(rc.recipe_history_key(current_user.id))
    if cached is not None:
        return cached

    recipes = (
        db.query(models.Recipe)
        .filter(models.Recipe.user_id == current_user.id)
        .order_by(models.Recipe.created_at.desc())
        .limit(50)
        .all()
    )

    # Normalise again on read: rows saved before AI output was validated may hold
    # objects/numbers in these lists, and one such row must not break the whole page.
    result = [
        schemas.RecipeResponse(
            id=r.id,
            name=r.name,
            ingredients=ai.to_text_list(r.ingredients),
            steps=ai.to_text_list(r.steps, max_len=2000),
            calories=r.calories,
            is_diet=r.is_diet,
            created_at=r.created_at,
        )
        for r in recipes
    ]

    result_dicts = [r.model_dump() for r in result]
    rc.cache_set(rc.recipe_history_key(current_user.id), result_dicts, rc.RECIPE_HISTORY_TTL)

    return result


@router.get("/api/recipe/limit")
@limiter.limit("30/minute")
def get_recipe_limit(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data
    today = _get_turkey_date()
    daily_limit = 20 if current_user.role == "plus" else 2
    limit_record = (
        db.query(models.UsageLimit)
        .filter(
            models.UsageLimit.user_id == current_user.id,
            models.UsageLimit.date == today,
        )
        .first()
    )
    used = limit_record.count if limit_record else 0
    return {"used": used, "limit": daily_limit, "role": current_user.role}

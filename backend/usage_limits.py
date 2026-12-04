"""
Daily-limit helpers shared by the AI endpoints (recipe, chefbot, calorie photo).

Flow used by every endpoint:
  1. lock_user_row()            -> concurrent requests of the same user queue up
  2. reserve_usage()            -> check the limit AND increment, then commit
                                   (the commit releases the lock BEFORE the slow AI call)
  3. AI call                    -> no DB connection held
  4. refund_usage()             -> only if the AI call failed / produced nothing
  5. apply_progress()           -> xp / streak written from the *current* DB values

Because step 2 increments inside the lock, a second parallel request sees the
already-increased counter and is rejected with 429.
"""

import logging
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

import auth
from database import SessionLocal

logger = logging.getLogger(__name__)


def turkey_date():
    return (datetime.utcnow() + timedelta(hours=3)).date()


def reserve_usage(db: Session, model, user_id: int, today, daily_limit: int, detail: str) -> int:
    """Check the daily limit and increment it. MUST be called while holding the user row lock.

    Commits the transaction (which releases the lock). Returns the new used count.
    Raises HTTP 429 (without incrementing) when the limit is already reached.
    """
    record = (
        db.query(model)
        .filter(model.user_id == user_id, model.date == today)
        .first()
    )
    used = record.count if record else 0
    if used >= daily_limit:
        raise HTTPException(status_code=429, detail=detail)

    if record:
        record.count = used + 1
    else:
        db.add(model(user_id=user_id, date=today, count=1))
    db.commit()
    return used + 1


def refund_usage(model, user_id: int, today) -> None:
    """Give one reserved use back (AI failed). Never raises, never goes below 0."""
    db = SessionLocal()
    try:
        db.query(model).filter(
            model.user_id == user_id,
            model.date == today,
        ).update(
            {model.count: func.greatest(model.count - 1, 0)},
            synchronize_session=False,
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.error("Could not refund usage for user %s: %s", user_id, exc)
    finally:
        db.close()


def apply_progress(db: Session, user_id: int, xp_gain: int):
    """Add XP and update the streak using the CURRENT row values (row-locked).

    Returns (xp, level, streak, daily_calorie_goal). Commits.
    """
    user = auth.lock_user_row(db, user_id)
    today = turkey_date()

    streak = user.streak or 0
    last = user.last_recipe_date
    if last is not None and (today - last).days - 1 > 0:
        streak = 0
    if last != today:
        streak += 1
        last = today

    user.xp = (user.xp or 0) + xp_gain
    user.level = (user.xp // 100) + 1
    user.streak = streak
    user.last_recipe_date = last
    result = (user.xp, user.level, user.streak, user.daily_calorie_goal)
    db.commit()
    return result

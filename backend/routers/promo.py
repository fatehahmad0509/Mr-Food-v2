"""
Promo code endpoints.

Routes:
  POST /api/promo/redeem
"""

import logging
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from fastapi import Request
import auth
import models
import redis_client as rc
import schemas

logger = logging.getLogger(__name__)
router = APIRouter()
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)


def _get_turkey_date():
    return (datetime.utcnow() + timedelta(hours=3)).date()


@router.post("/api/promo/redeem", response_model=schemas.PromoRedeemResponse)
@limiter.limit("30/minute")
def redeem_promo(
    request: Request,
    req: schemas.PromoRedeemRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    current_user = auth.lock_user_row(db, current_user.id)
    code_str = req.code.strip().upper()

    # Lock the promo row too, so remaining_uses cannot be over-spent by two users at once
    promo = (
        db.query(models.PromoCode)
        .filter(models.PromoCode.code == code_str)
        .with_for_update()
        .first()
    )
    if not promo:
        return schemas.PromoRedeemResponse(ok=False, message="Invalid promo code.")
    if not promo.is_active:
        return schemas.PromoRedeemResponse(ok=False, message="This code has expired.")
    if promo.remaining_uses <= 0:
        return schemas.PromoRedeemResponse(ok=False, message="This code has expired.")

    already_used = (
        db.query(models.RedeemedCode)
        .filter(
            models.RedeemedCode.user_id == current_user.id,
            models.RedeemedCode.promo_code_id == promo.id,
        )
        .first()
    )
    if already_used:
        return schemas.PromoRedeemResponse(ok=False, message="You have already used this code.")

    if promo.reward_type == "xp":
        current_user.xp = (current_user.xp or 0) + promo.reward_value
        current_user.level = (current_user.xp // 100) + 1
        promo.remaining_uses -= 1
        db.add(models.RedeemedCode(user_id=current_user.id, promo_code_id=promo.id))
        db.commit()
        rc.invalidate_user_progress(current_user.id)
        return schemas.PromoRedeemResponse(
            ok=True,
            message=f"Congratulations! You won {promo.reward_value} XP!",
            reward_type="xp",
            reward_value=promo.reward_value,
            xp=current_user.xp,
            level=current_user.level,
            streak=current_user.streak,
            daily_calorie_goal=current_user.daily_calorie_goal,
        )

    elif promo.reward_type == "limit_reset":
        today = _get_turkey_date()
        for limit_model in [
            models.UsageLimit,
            models.ChefBotLimit,
            models.FoodSuggestLimit,
            models.CaloriePhotoLimit,
        ]:
            record = (
                db.query(limit_model)
                .filter(
                    limit_model.user_id == current_user.id,
                    limit_model.date == today,
                )
                .first()
            )
            if record:
                db.delete(record)
        promo.remaining_uses -= 1
        db.add(models.RedeemedCode(user_id=current_user.id, promo_code_id=promo.id))
        db.commit()
        rc.invalidate_user_progress(current_user.id)
        return schemas.PromoRedeemResponse(
            ok=True,
            message="Congratulations! Your daily limits has been reset!",
            reward_type="limit_reset",
            reward_value=0,
            xp=current_user.xp,
            level=current_user.level,
            streak=current_user.streak,
            daily_calorie_goal=current_user.daily_calorie_goal,
        )

    return schemas.PromoRedeemResponse(ok=False, message="The reward type for this code is undefined.")

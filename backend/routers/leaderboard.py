"""
Leaderboard endpoint.

Routes:
  GET /api/leaderboard
"""

import logging
from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy import and_, func, or_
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


@router.get("/api/leaderboard", response_model=schemas.LeaderboardResponse)
@limiter.limit("30/minute")
def get_leaderboard(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data

    # One ordering for both the list and the user's own rank: XP high to low,
    # ties broken by account id (older accounts first). Without the tiebreak, which
    # tied users make the top 30 is arbitrary and the rank card could repeat a
    # number already shown in the list. NULL xp counts as 0.
    xp_col = func.coalesce(models.User.xp, 0)

    # Try cache for top-30 list
    cached_top30 = rc.cache_get(rc.LEADERBOARD_KEY)

    if cached_top30 is not None:
        top_30_data = [schemas.LeaderboardUser(**u) for u in cached_top30]
    else:
        # Only non-admin users appear on leaderboard
        top_users = (
            db.query(models.User)
            .filter(models.User.role != "admin")
            .order_by(xp_col.desc(), models.User.id.asc())
            .limit(30)
            .all()
        )
        top_30_data = [
            schemas.LeaderboardUser(
                rank=i + 1,
                username=u.username,
                xp=u.xp or 0,
                level=u.level or 1,
            )
            for i, u in enumerate(top_users)
        ]
        rc.cache_set(
            rc.LEADERBOARD_KEY,
            [u.model_dump() for u in top_30_data],
            rc.LEADERBOARD_TTL,
        )

    # Current user rank: users that come before them in the ordering above
    my_xp = current_user.xp or 0
    user_rank = (
        db.query(func.count(models.User.id))
        .filter(
            models.User.role != "admin",
            or_(
                xp_col > my_xp,
                and_(xp_col == my_xp, models.User.id < current_user.id),
            ),
        )
        .scalar()
        + 1
    )

    total_users = (
        db.query(func.count(models.User.id))
        .filter(models.User.role != "admin")
        .scalar()
    )

    # Decide from the list actually returned, not from the live rank: the top-30
    # may come from the cache and be older than the rank. Otherwise a user ranked
    # in the top 30 but missing from a stale cached list would show up nowhere.
    in_top_30 = any(u.username == current_user.username for u in top_30_data)

    return schemas.LeaderboardResponse(
        top_30=top_30_data,
        current_user=schemas.LeaderboardUser(
            rank=user_rank,
            username=current_user.username,
            xp=current_user.xp or 0,
            level=current_user.level or 1,
        ),
        total_users=total_users,
        in_top_30=in_top_30,
    )

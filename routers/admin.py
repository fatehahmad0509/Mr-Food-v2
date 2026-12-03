"""
Admin panel endpoints — accessible only by role='admin' users.

Routes:
  GET    /api/admin/users
  GET    /api/admin/users/{user_id}
  DELETE /api/admin/users/{user_id}
  PUT    /api/admin/users/{user_id}/role
  GET    /api/admin/stats
  GET    /api/admin/sessions
  DELETE /api/admin/sessions/{session_id}
  POST   /api/admin/promo
  DELETE /api/admin/promo/{code}
"""

import logging
from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi import Request
from sqlalchemy import func
from sqlalchemy.orm import Session

import auth
import models
import redis_client as rc
import schemas
from database import get_db

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/admin", tags=["admin"])
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)


# ---------------------------------------------------------------------------
# Dependency: admin + db together
# ---------------------------------------------------------------------------

def get_admin_and_db(
    request_obj=Depends(auth.get_admin_user),
    db: Session = Depends(get_db),
):
    """Returns (admin_user, db) — reuses the same session as auth."""
    return request_obj, db


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------

@router.get("/users", response_model=List[schemas.AdminUserListItem])
@limiter.limit("30/minute")
def list_users(
    request: Request,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    admin_and_db=Depends(get_admin_and_db),
):
    _, db = admin_and_db
    offset = (page - 1) * limit
    users = (
        db.query(models.User)
        .order_by(models.User.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [
        schemas.AdminUserListItem(
            id=u.id,
            username=u.username,
            email=u.email,
            full_name=u.full_name,
            role=u.role,
            xp=u.xp or 0,
            level=u.level or 1,
            streak=u.streak or 0,
            is_banned=bool(u.is_banned),
            created_at=u.created_at,
        )
        for u in users
    ]


@router.get("/users/{user_id}", response_model=schemas.AdminUserDetail)
@limiter.limit("30/minute")
def get_user_detail(
    request: Request,
    user_id: int,
    admin_and_db=Depends(get_admin_and_db),
):
    _, db = admin_and_db
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    return schemas.AdminUserDetail(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        xp=user.xp or 0,
        level=user.level or 1,
        streak=user.streak or 0,
        created_at=user.created_at,
        goal=user.goal,
        daily_calorie_goal=user.daily_calorie_goal,
        last_recipe_date=user.last_recipe_date,
    )


@router.delete("/users/{user_id}")
@limiter.limit("30/minute")
def delete_user(
    request: Request,
    user_id: int,
    admin_and_db=Depends(get_admin_and_db),
):
    admin_user, db = admin_and_db
    if admin_user.id == user_id:
        raise HTTPException(status_code=400, detail="You can't delete your own account.")

    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="Admin user can't be deleted.")

    # Invalidate caches
    rc.cache_delete(rc.user_me_key(user_id))
    rc.cache_delete(rc.recipe_history_key(user_id))
    rc.cache_delete(rc.calorie_log_key(user_id))

    db.delete(user)
    db.commit()
    rc.cache_delete(rc.LEADERBOARD_KEY)
    return {"ok": True, "message": f"User '{user.username}' deleted."}


@router.put("/users/{user_id}/role")
@limiter.limit("30/minute")
def update_user_role(
    request: Request,
    user_id: int,
    update: schemas.AdminRoleUpdate,
    admin_and_db=Depends(get_admin_and_db),
):
    admin_user, db = admin_and_db
    # Same rules as delete / ban: an admin can't lock themselves out, and another
    # admin can't be demoted (demoting first would also bypass the delete / ban
    # protection for admins). Admin roles are only changed in the database.
    if admin_user.id == user_id:
        raise HTTPException(status_code=400, detail="You can't change your own role.")

    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.role == "admin" and update.role != "admin":
        raise HTTPException(status_code=400, detail="Admin user's role can't be changed.")

    old_role = user.role
    user.role = update.role
    db.commit()

    rc.cache_delete(rc.user_me_key(user_id))
    rc.cache_delete(rc.LEADERBOARD_KEY)
    return {"ok": True, "user_id": user_id, "old_role": old_role, "new_role": update.role}


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

@router.get("/stats", response_model=schemas.AdminStatsResponse)
@limiter.limit("30/minute")
def get_stats(request: Request, admin_and_db=Depends(get_admin_and_db)):
    _, db = admin_and_db
    now = datetime.utcnow()

    total_users = db.query(func.count(models.User.id)).scalar() or 0
    plus_users = (
        db.query(func.count(models.User.id))
        .filter(models.User.role == "plus")
        .scalar() or 0
    )
    admin_users = (
        db.query(func.count(models.User.id))
        .filter(models.User.role == "admin")
        .scalar() or 0
    )
    total_recipes = db.query(func.count(models.Recipe.id)).scalar() or 0
    total_calorie_logs = db.query(func.count(models.CalorieLog.id)).scalar() or 0
    active_sessions = (
        db.query(func.count(models.Session.id))
        .filter(models.Session.expires_at > now)
        .scalar() or 0
    )
    active_promos = (
        db.query(func.count(models.PromoCode.id))
        .filter(
            models.PromoCode.is_active == True,
            models.PromoCode.remaining_uses > 0,
        )
        .scalar() or 0
    )

    return schemas.AdminStatsResponse(
        total_users=total_users,
        plus_users=plus_users,
        admin_users=admin_users,
        total_recipes=total_recipes,
        total_calorie_logs=total_calorie_logs,
        active_sessions=active_sessions,
        active_promo_codes=active_promos,
    )


# ---------------------------------------------------------------------------
# Sessions
# ---------------------------------------------------------------------------

@router.get("/sessions", response_model=List[schemas.AdminSessionItem])
@limiter.limit("30/minute")
def list_sessions(request: Request, admin_and_db=Depends(get_admin_and_db)):
    _, db = admin_and_db
    now = datetime.utcnow()
    rows = (
        db.query(models.Session, models.User.username)
        .join(models.User, models.Session.user_id == models.User.id)
        .filter(models.Session.expires_at > now)
        .order_by(models.Session.created_at.desc())
        .limit(200)
        .all()
    )
    return [
        schemas.AdminSessionItem(
            id=row.Session.id,
            user_id=row.Session.user_id,
            username=row.username,
            created_at=row.Session.created_at,
            expires_at=row.Session.expires_at,
            ip_address=row.Session.ip_address,
            user_agent=row.Session.user_agent,
        )
        for row in rows
    ]


@router.delete("/sessions/{session_id}")
@limiter.limit("30/minute")
def terminate_session(
    request: Request,
    session_id: str,
    admin_and_db=Depends(get_admin_and_db),
):
    _, db = admin_and_db
    session = db.query(models.Session).filter(models.Session.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    db.delete(session)
    db.commit()
    return {"ok": True, "message": "Session terminated."}


# ---------------------------------------------------------------------------
# Promo codes
# ---------------------------------------------------------------------------

@router.post("/promo")
@limiter.limit("30/minute")
def create_promo(
    request: Request,
    promo: schemas.AdminPromoCreate,
    admin_and_db=Depends(get_admin_and_db),
):
    _, db = admin_and_db
    code_str = promo.code.strip().upper()
    if db.query(models.PromoCode).filter(models.PromoCode.code == code_str).first():
        raise HTTPException(status_code=400, detail="This code already exists.")

    new_promo = models.PromoCode(
        code=code_str,
        reward_type=promo.reward_type,
        reward_value=promo.reward_value,
        remaining_uses=promo.remaining_uses,
        is_active=True,
    )
    db.add(new_promo)
    db.commit()
    db.refresh(new_promo)
    return {
        "ok": True,
        "id": new_promo.id,
        "code": new_promo.code,
        "reward_type": new_promo.reward_type,
        "reward_value": new_promo.reward_value,
        "remaining_uses": new_promo.remaining_uses,
    }


@router.delete("/promo/{code}")
@limiter.limit("30/minute")
def delete_promo(
    request: Request,
    code: str,
    admin_and_db=Depends(get_admin_and_db),
):
    _, db = admin_and_db
    code_str = code.strip().upper()
    promo = db.query(models.PromoCode).filter(models.PromoCode.code == code_str).first()
    if not promo:
        raise HTTPException(status_code=404, detail="Promo code not found.")
    db.delete(promo)
    db.commit()
    return {"ok": True, "message": f"Promo code '{code_str}' deleted."}



@router.put("/users/{user_id}/ban")
@limiter.limit("30/minute")
def ban_user(
    request: Request,
    user_id: int,
    admin_and_db=Depends(get_admin_and_db),
):
    admin_user, db = admin_and_db
    if admin_user.id == user_id:
        raise HTTPException(status_code=400, detail="You can't ban yourself.")
    
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="Admin user can't be banned.")
    
    user.is_banned = True
    auth.delete_all_user_sessions(db, user_id)
    db.commit()
    rc.cache_delete(rc.user_me_key(user_id))
    return {"ok": True, "message": f"'{user.username}' blocked and all of their sessions has been terminated."}


@router.put("/users/{user_id}/unban")
@limiter.limit("30/minute")
def unban_user(
    request: Request,
    user_id: int,
    admin_and_db=Depends(get_admin_and_db),
):
    _, db = admin_and_db
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    
    user.is_banned = False
    db.commit()
    rc.cache_delete(rc.user_me_key(user_id))
    return {"ok": True, "message": f"'{user.username}' ban has been removed."}

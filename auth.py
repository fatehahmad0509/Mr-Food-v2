import os
import uuid
import logging
from datetime import datetime, timedelta
from typing import Optional, Tuple

from fastapi import Cookie, Depends, HTTPException, Request, Response, status
from passlib.context import CryptContext
from sqlalchemy.orm import Session

import models
from database import get_db

logger = logging.getLogger(__name__)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

SESSION_COOKIE_NAME = os.environ.get("SESSION_COOKIE_NAME", "mrfood_session")
SESSION_EXPIRE_DAYS = int(os.environ.get("SESSION_EXPIRE_DAYS", "7"))
IS_PRODUCTION = os.environ.get("ENVIRONMENT", "production").lower() == "production"


# ---------------------------------------------------------------------------
# Password utilities
# ---------------------------------------------------------------------------

def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


# ---------------------------------------------------------------------------
# Session management
# ---------------------------------------------------------------------------

def create_session(
    db: Session,
    user_id: int,
    request: Request,
) -> str:
    """Create a new session record and return the session_id (UUID string)."""
    session_id = str(uuid.uuid4())
    expires_at = datetime.utcnow() + timedelta(days=SESSION_EXPIRE_DAYS)
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent", "")[:512]

    session = models.Session(
        id=session_id,
        user_id=user_id,
        expires_at=expires_at,
        ip_address=ip,
        user_agent=ua,
    )
    db.add(session)
    db.commit()
    return session_id


def set_session_cookie(response: Response, session_id: str) -> None:
    """Attach the HttpOnly session cookie to a response."""
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_id,
        max_age=SESSION_EXPIRE_DAYS * 86400,
        httponly=True,
        samesite="none",
        secure=IS_PRODUCTION,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/", httponly=True, samesite="none", secure=IS_PRODUCTION)


def delete_session(db: Session, session_id: str) -> None:
    db.query(models.Session).filter(models.Session.id == session_id).delete()
    db.commit()


def delete_all_user_sessions(db: Session, user_id: int) -> None:
    db.query(models.Session).filter(models.Session.user_id == user_id).delete()
    db.commit()


# ---------------------------------------------------------------------------
# FastAPI dependencies
# ---------------------------------------------------------------------------

def _resolve_session(
    session_id: Optional[str],
    db: Session,
) -> models.User:
    """Core resolution — raises 401 if session is invalid/expired."""
    if not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session not found. Please log in.",
        )

    now = datetime.utcnow()
    session: Optional[models.Session] = (
        db.query(models.Session)
        .filter(
            models.Session.id == session_id,
            models.Session.expires_at > now,
        )
        .first()
    )

    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The session has expired or is invalid. Please log in again.",
        )

    user: Optional[models.User] = (
        db.query(models.User).filter(models.User.id == session.user_id).first()
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found.",
        )
    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your email address has not been verified.",
        )
    if user.is_banned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been blocked. Please contact the support team.",
        )
    
    return user


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> models.User:
    """Dependency: returns the authenticated User or raises 401."""
    session_id = request.cookies.get(SESSION_COOKIE_NAME)
    return _resolve_session(session_id, db)


def get_current_user_with_db(
    request: Request,
    db: Session = Depends(get_db),
) -> Tuple[models.User, Session]:
    """Dependency: returns (User, db_session) tuple."""
    session_id = request.cookies.get(SESSION_COOKIE_NAME)
    user = _resolve_session(session_id, db)
    return user, db


def get_admin_user(
    request: Request,
    db: Session = Depends(get_db),
) -> models.User:
    """Dependency: returns User only if role == 'admin'."""
    session_id = request.cookies.get(SESSION_COOKIE_NAME)
    user = _resolve_session(session_id, db)
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission for this action.",
        )
    return user


def get_session_id_from_request(request: Request) -> Optional[str]:
    return request.cookies.get(SESSION_COOKIE_NAME)


def lock_user_row(db: Session, user_id: int) -> models.User:
    """Lock the user's row until the transaction ends and return fresh values.

    Every endpoint that checks a daily limit or changes xp/streak calls this
    first. Concurrent requests from the same user then run one after another,
    so the "check count, then increment" steps can no longer interleave.
    """
    return (
        db.query(models.User)
        .filter(models.User.id == user_id)
        .with_for_update()
        .populate_existing()
        .one()
    )

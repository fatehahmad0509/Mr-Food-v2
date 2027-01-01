import hashlib
import os
import secrets
import logging
from datetime import datetime, timedelta
from typing import Optional, Tuple

from fastapi import Cookie, Depends, HTTPException, Request, Response, status
from passlib.context import CryptContext
from sqlalchemy.orm import Session

import models
from client_ip import client_ip
from database import get_db

logger = logging.getLogger(__name__)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

SESSION_COOKIE_NAME = os.environ.get("SESSION_COOKIE_NAME", "mrfood_session")
SESSION_EXPIRE_DAYS = int(os.environ.get("SESSION_EXPIRE_DAYS", "7"))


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
# The browser cookie holds a random token; the database only stores its SHA-256
# hash (sessions.id). A leaked database or the admin "sessions" list therefore
# can't be turned back into a working cookie. SHA-256 (not bcrypt) is enough
# because the token is 256 bits of randomness, so it can't be brute-forced.

def hash_session_token(token: str) -> str:
    """Return the value stored in sessions.id for a cookie token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(
    db: Session,
    user_id: int,
    request: Request,
) -> str:
    """Create a new session record and return the RAW token for the cookie.

    Only the hash of the token is written to the database.
    """
    token = secrets.token_urlsafe(32)
    expires_at = datetime.utcnow() + timedelta(days=SESSION_EXPIRE_DAYS)
    ip = client_ip(request)
    ua = request.headers.get("user-agent", "")[:512]

    session = models.Session(
        id=hash_session_token(token),
        user_id=user_id,
        expires_at=expires_at,
        ip_address=ip,
        user_agent=ua,
    )
    db.add(session)
    db.commit()
    return token


def set_session_cookie(response: Response, session_id: str) -> None:
    """Attach the HttpOnly session cookie to a response.

    SameSite=Lax: the frontend proxies /api/* to this backend through a rewrite on its
    own domain, so the browser treats every API call as same-site (first-party) and
    the cookie is stored for the frontend domain. If the frontend ever calls the
    backend URL directly (cross-site), Lax cookies are not sent and login breaks.
    """
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_id,
        max_age=SESSION_EXPIRE_DAYS * 86400,
        httponly=True,
        samesite="lax",
        secure=True,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/", httponly=True, samesite="lax", secure=True)


def delete_session(db: Session, token: str) -> None:
    """Delete the session belonging to a raw cookie token."""
    db.query(models.Session).filter(
        models.Session.id == hash_session_token(token)
    ).delete()
    db.commit()


def delete_all_user_sessions(db: Session, user_id: int) -> None:
    db.query(models.Session).filter(models.Session.user_id == user_id).delete()
    db.commit()


# ---------------------------------------------------------------------------
# FastAPI dependencies
# ---------------------------------------------------------------------------

def _resolve_session(
    session_token: Optional[str],
    db: Session,
) -> models.User:
    """Core resolution — raises 401 if session is invalid/expired.

    `session_token` is the raw cookie value; it is hashed before the lookup.
    """
    if not session_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session not found. Please log in.",
        )

    now = datetime.utcnow()
    session: Optional[models.Session] = (
        db.query(models.Session)
        .filter(
            models.Session.id == hash_session_token(session_token),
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

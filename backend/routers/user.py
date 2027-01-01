"""
User management and authentication endpoints.

Routes:
  POST /api/register
  POST /api/login
  POST /api/logout
  GET  /api/user/me
  PUT  /api/user/profile
  DELETE /api/user/me

  POST /api/user/change-email/request
  POST /api/user/change-email/verify
  POST /api/user/change-username/request
  POST /api/user/change-username/verify
  POST /api/user/change-password/request
  POST /api/user/change-password/verify

  POST /api/auth/forgot-password
  POST /api/auth/reset-password
"""

import logging
import secrets
import string
import threading
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from passlib.context import CryptContext
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import auth
import mail
import models
import redis_client as rc
import schemas
from database import get_db
from slowapi import Limiter
from client_ip import client_ip

limiter = Limiter(key_func=client_ip)

logger = logging.getLogger(__name__)
router = APIRouter()

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

OTP_TTL_MINUTES = 10
OTP_MAX_ATTEMPTS = 5             # wrong guesses allowed per code, then the code is burned
OTP_MAX_REQUESTS_PER_HOUR = 5    # new codes per user and action per hour
# => at most 25 guesses per hour against a 1,000,000-value code space

OTP_REQUEST_LIMIT_MSG = "Too many codes requested. Please try again later."
OTP_ATTEMPTS_EXCEEDED_MSG = "Too many failed attempts. Please request a new code."


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_turkey_date():
    from datetime import date, timezone
    return (datetime.utcnow() + timedelta(hours=3)).date()


def _generate_otp() -> str:
    # secrets (CSPRNG) instead of random
    return "".join(secrets.choice(string.digits) for _ in range(6))


def _hash_otp(otp: str) -> str:
    return pwd_context.hash(otp)


def _verify_otp(otp: str, hashed: str) -> bool:
    return pwd_context.verify(otp, hashed)


def _send_login_notification_async(email: str, username: str, ip: str, ua: str) -> None:
    """Send the login notification in the background so login is never blocked by mail/geo lookups."""
    def _run() -> None:
        try:
            mail.send_login_notification(email, username, ip, ua)
        except Exception as exc:
            logger.error("Login notification failed: %s", exc)

    threading.Thread(target=_run, daemon=True, name="login-notify").start()


def _send_email_changed_notice_async(old_email: str, username: str, new_email: str) -> None:
    """Notify the previous address about an email change, without blocking the request."""
    def _run() -> None:
        try:
            mail.send_email_changed_notice(old_email, username, new_email)
        except Exception as exc:
            logger.error("Email-changed notice failed: %s", exc)

    threading.Thread(target=_run, daemon=True, name="email-changed-notify").start()


def _check_streak(user: models.User) -> None:
    today = _get_turkey_date()
    if user.last_recipe_date is None:
        return
    days_missed = (today - user.last_recipe_date).days - 1
    if days_missed > 0:
        user.streak = 0


def _store_otp_db(
    db: Session,
    user_id: int,
    action: str,
    otp_code: str,
    new_value: Optional[str] = None,
) -> None:
    """Hash OTP and store in DB (and Redis if available).

    Raises HTTP 429 when the user already requested OTP_MAX_REQUESTS_PER_HOUR codes
    for this action in the last hour. Without this cap an attacker could request a
    fresh code after every OTP_MAX_ATTEMPTS wrong guesses and keep guessing forever.
    """
    # Serialise code requests of the same user so the count below can't be raced
    auth.lock_user_row(db, user_id)

    recent = (
        db.query(func.count(models.OTPToken.id))
        .filter(
            models.OTPToken.user_id == user_id,
            models.OTPToken.action == action,
            models.OTPToken.created_at >= datetime.utcnow() - timedelta(hours=1),
        )
        .scalar()
    )
    if recent >= OTP_MAX_REQUESTS_PER_HOUR:
        db.rollback()  # release the row lock
        raise HTTPException(status_code=429, detail=OTP_REQUEST_LIMIT_MSG)

    # Invalidate older codes for the same action. They are marked as used instead of
    # deleted, so they still count towards the hourly limit above.
    db.query(models.OTPToken).filter(
        models.OTPToken.user_id == user_id,
        models.OTPToken.action == action,
        models.OTPToken.used == False,  # noqa: E712
    ).update({models.OTPToken.used: True}, synchronize_session=False)

    hashed = _hash_otp(otp_code)
    token = models.OTPToken(
        user_id=user_id,
        action=action,
        token_hash=hashed,
        new_value=new_value,
        expires_at=datetime.utcnow() + timedelta(minutes=OTP_TTL_MINUTES),
    )
    db.add(token)
    db.commit()

    # Also cache in Redis for fast lookup
    rc.store_otp(user_id, action, hashed, new_value)


def _verify_otp_db(
    db: Session,
    user_id: int,
    action: str,
    otp_code: str,
) -> Optional[models.OTPToken]:
    """Return OTPToken if valid, else raise HTTPException.

    Every wrong guess is counted on the token; after OTP_MAX_ATTEMPTS wrong guesses
    the token is burned and the user has to request a new code.
    """
    now = datetime.utcnow()
    token: Optional[models.OTPToken] = (
        db.query(models.OTPToken)
        .filter(
            models.OTPToken.user_id == user_id,
            models.OTPToken.action == action,
            models.OTPToken.used == False,  # noqa: E712
            models.OTPToken.expires_at > now,
        )
        .order_by(models.OTPToken.created_at.desc())
        # Row lock: parallel guesses are counted one by one and a valid code
        # can't be consumed twice by two simultaneous requests.
        .with_for_update()
        .first()
    )
    if not token:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expired or invalid token.",
        )

    if not _verify_otp(otp_code, token.token_hash):
        token.attempts = (token.attempts or 0) + 1
        burned = token.attempts >= OTP_MAX_ATTEMPTS
        if burned:
            token.used = True
            rc.delete_otp(user_id, action)
        # Commit BEFORE raising, otherwise the request session is closed
        # without a commit and the attempt counter would be rolled back.
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=OTP_ATTEMPTS_EXCEEDED_MSG if burned else "Expired or invalid token.",
        )

    # Mark as used
    token.used = True
    db.commit()
    rc.delete_otp(user_id, action)
    return token


# ---------------------------------------------------------------------------
# Register / Login / Logout
# ---------------------------------------------------------------------------

@router.post("/api/register/resend-otp")
@limiter.limit("3/minute")
def resend_register_otp(
    request: Request,
    req: schemas.ForgotPasswordRequest,  # only the email field is needed
    db: Session = Depends(get_db),
):
    user = db.query(models.User).filter(models.User.email == req.email).first()
    if not user:
        return {"ok": True, "message": "The code has been sent."}
    if user.is_verified:
        return {"ok": True, "message": "This account is already verified."}

    otp = _generate_otp()
    _store_otp_db(db, user.id, "register_verify", otp)
    mail.send_register_otp(user.email, user.username, otp)
    return {"ok": True, "message": "The code has been sent."}



@router.post("/api/register", status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
def register(
    request: Request,
    response: Response,
    user_in: schemas.UserCreate,
    db: Session = Depends(get_db),
):
    if db.query(models.User).filter(func.lower(models.User.username) == user_in.username.lower()).first():
        raise HTTPException(status_code=400, detail="Username is already taken.")
    if db.query(models.User).filter(models.User.email == user_in.email).first():
        raise HTTPException(status_code=400, detail="This email address is already registered.")

    new_user = models.User(
        username=user_in.username,
        password_hash=auth.get_password_hash(user_in.password),
        full_name=user_in.full_name,
        email=user_in.email,
        goal=user_in.goal,
        daily_calorie_goal=user_in.daily_calorie_goal,
        is_verified=False,
    )
    db.add(new_user)
    try:
        db.commit()
    except IntegrityError:
        # A concurrent registration won the race for the same username/email
        db.rollback()
        raise HTTPException(status_code=400, detail="Username or email is already taken.")
    db.refresh(new_user)

    otp = _generate_otp()
    _store_otp_db(db, new_user.id, "register_verify", otp)
    sent = mail.send_register_otp(new_user.email, new_user.username, otp)
    if not sent:
        db.delete(new_user)
        db.commit()
        raise HTTPException(status_code=500, detail="An error has occured, please try again.")

    return {"ok": True, "message": "The code has been sent."}


@router.post("/api/register/verify", status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
def register_verify(
    request: Request,
    response: Response,
    req: schemas.RegisterVerify,
    db: Session = Depends(get_db),
):
    user = db.query(models.User).filter(models.User.email == req.email).first()
    if not user or user.is_verified:
        raise HTTPException(status_code=400, detail="Invalid request.")

    _verify_otp_db(db, user.id, "register_verify", req.otp_code)
    user.is_verified = True
    db.commit()
    # The cached top-30 does not know about the new account yet
    rc.cache_delete(rc.LEADERBOARD_KEY)

    session_id = auth.create_session(db, user.id, request)
    auth.set_session_cookie(response, session_id)
    return {"ok": True, "username": user.username, "role": user.role}



def _check_credentials(db: Session, login_req: schemas.LoginRequest) -> models.User:
    username = login_req.username.strip()
    user = (
        db.query(models.User)
        .filter(func.lower(models.User.username) == username.lower())
        .first()
    )
    if not user or not auth.verify_password(login_req.password, user.password_hash):
        raise HTTPException(status_code=400, detail="Incorrect username or password.")
    if not user.is_verified:
        raise HTTPException(status_code=403, detail="Your email address hasn't been verified. Please check your email.")
    if user.is_banned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been blocked. Please contact the support team.",
        )
    return user


@router.post("/api/login")
@limiter.limit("5/minute")
def login(
    request: Request,
    response: Response,
    login_req: schemas.LoginRequest,
    db: Session = Depends(get_db),
):
    user = _check_credentials(db, login_req)

    if user.is_twofa_active and user.email:
        otp = _generate_otp()
        _store_otp_db(db, user.id, "login_2fa", otp)
        if not mail.send_login_2fa_otp(user.email, user.username, otp):
            raise HTTPException(status_code=500, detail="An error has occured, please try again.")
        return {"ok": True, "twofa_required": True}

    return _finish_login(request, response, db, user)


@router.post("/api/login/2fa")
@limiter.limit("5/minute")
def login_2fa(
    request: Request,
    response: Response,
    req: schemas.Login2FARequest,
    db: Session = Depends(get_db),
):
    # Password is re-checked so no half-authenticated state is kept on the server
    user = _check_credentials(db, req)
    _verify_otp_db(db, user.id, "login_2fa", req.otp_code)
    return _finish_login(request, response, db, user)


def _finish_login(request: Request, response: Response, db: Session, user: models.User) -> dict:
    _check_streak(user)
    db.commit()

    session_id = auth.create_session(db, user.id, request)
    auth.set_session_cookie(response, session_id)

    if user.email:
        ip = client_ip(request)
        ua = request.headers.get("user-agent", "")
        _send_login_notification_async(user.email, user.username, ip, ua)

    return {"ok": True, "username": user.username, "role": user.role}


@router.post("/api/logout")
@limiter.limit("30/minute")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    session_id = auth.get_session_id_from_request(request)
    if session_id:
        auth.delete_session(db, session_id)
    auth.clear_session_cookie(response)
    return {"ok": True}


# ---------------------------------------------------------------------------
# User profile
# ---------------------------------------------------------------------------

@router.get("/api/user/me", response_model=schemas.UserMeResponse)
@limiter.limit("30/minute")
def get_user_me(request: Request, auth_data=Depends(auth.get_current_user_with_db)):
    current_user, db = auth_data

    # Try cache first
    cached = rc.cache_get(rc.user_me_key(current_user.id))
    if cached:
        return cached

    _check_streak(current_user)
    db.commit()

    data = {
        "username": current_user.username,
        "email": current_user.email or "",
        "full_name": current_user.full_name or "",
        "goal": current_user.goal or "",
        "daily_calorie_goal": current_user.daily_calorie_goal,
        "role": current_user.role,
        "xp": current_user.xp or 0,
        "level": current_user.level or 1,
        "streak": current_user.streak or 0,
        "is_twofa_active": bool(current_user.is_twofa_active),
    }
    rc.cache_set(rc.user_me_key(current_user.id), data, rc.USER_ME_TTL)
    return data


@router.post("/api/user/2fa")
@limiter.limit("5/minute")
def set_twofa(
    request: Request,
    req: schemas.TwoFAToggleRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    """Turn login 2FA on/off. Password is required so a stolen session can't disable it."""
    current_user, db = auth_data
    if not auth.verify_password(req.password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="The current password is incorrect.")
    if req.enabled and not current_user.email:
        raise HTTPException(status_code=400, detail="An email address is required to enable 2FA.")
    current_user.is_twofa_active = req.enabled
    db.commit()
    rc.cache_delete(rc.user_me_key(current_user.id))
    return {"ok": True, "is_twofa_active": current_user.is_twofa_active}


@router.put("/api/user/profile")
@limiter.limit("30/minute")
def update_profile(
    request: Request,
    update: schemas.ProfileUpdate,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    if update.full_name is not None:
        current_user.full_name = update.full_name
    if update.goal is not None:
        current_user.goal = update.goal
    if update.daily_calorie_goal is not None:
        current_user.daily_calorie_goal = update.daily_calorie_goal
    db.commit()
    rc.cache_delete(rc.user_me_key(current_user.id))
    return {
        "ok": True,
        "full_name": current_user.full_name,
        "goal": current_user.goal,
        "daily_calorie_goal": current_user.daily_calorie_goal,
    }


@router.delete("/api/user/me")
@limiter.limit("5/minute")
def delete_account(
    req: schemas.DeleteAccountVerify,
    request: Request,
    response: Response,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    if not auth.verify_password(req.password, current_user.password_hash):
        raise HTTPException(status_code=403, detail="Incorrect password.")

    _verify_otp_db(db, current_user.id, "delete_account", req.otp_code)

    rc.cache_delete(rc.user_me_key(current_user.id))
    rc.cache_delete(rc.recipe_history_key(current_user.id))
    rc.cache_delete(rc.calorie_log_key(current_user.id))

    db.delete(current_user)
    db.commit()
    rc.cache_delete(rc.LEADERBOARD_KEY)  # the cached top-30 may still list them
    auth.clear_session_cookie(response)
    return {"ok": True, "message": "Your account has been permanently deleted."}


# ---------------------------------------------------------------------------
# Change email (OTP-verified)
# ---------------------------------------------------------------------------

@router.post("/api/user/change-email/request")
@limiter.limit("5/minute")
def change_email_request(
    request: Request,
    req: schemas.ChangeEmailRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    """Start an email change.

    - The current password is required, so a stolen session alone can't take over
      the account by moving it to the attacker's address.
    - The code is sent to the NEW address, which proves the user owns it.
    - After the change, the OLD address gets a notice (see change_email_verify).
    """
    current_user, db = auth_data
    if not current_user.email:
        raise HTTPException(
            status_code=400,
            detail="To change your email address, you must have an existing email address.",
        )
    if not auth.verify_password(req.password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="The current password is incorrect.")
    # Check new email not taken
    if db.query(models.User).filter(
        models.User.email == req.new_email,
        models.User.id != current_user.id,
    ).first():
        raise HTTPException(status_code=400, detail="This email address is already registered.")

    otp = _generate_otp()
    _store_otp_db(db, current_user.id, "change_email", otp, new_value=req.new_email)

    # Sent to the NEW address: only its owner can read the code
    sent = mail.send_change_email_otp(req.new_email, current_user.username, otp)
    if not sent:
        raise HTTPException(status_code=500, detail="An error has occured, please try again.")
    return {"ok": True, "message": "The code has been sent."}


@router.post("/api/user/change-email/verify")
@limiter.limit("5/minute")
def change_email_verify(
    request: Request,
    req: schemas.ChangeEmailVerify,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    token = _verify_otp_db(db, current_user.id, "change_email", req.otp_code)

    # The "already taken" check at request time can be outdated by now (10 min OTP window):
    # someone else may have registered or switched to this address in the meantime.
    if db.query(models.User).filter(
        models.User.email == token.new_value,
        models.User.id != current_user.id,
    ).first():
        raise HTTPException(status_code=400, detail="This email address is already registered.")

    old_email = current_user.email
    new_email = token.new_value
    username = current_user.username
    current_user.email = new_email
    try:
        db.commit()
    except IntegrityError:
        # Two users verified the same new address at the same moment; the DB unique index decided.
        db.rollback()
        raise HTTPException(status_code=400, detail="This email address is already registered.")
    rc.cache_delete(rc.user_me_key(current_user.id))

    # Tell the old address, so the real owner notices a change they didn't make
    if old_email and old_email != new_email:
        _send_email_changed_notice_async(old_email, username, new_email)

    return {"ok": True, "message": "Your email address has been successfully updated."}


# ---------------------------------------------------------------------------
# Change username             
# ---------------------------------------------------------------------------

@router.put("/api/user/change-username")
@limiter.limit("5/minute")
def change_username(
    request: Request,
    req: schemas.ChangeUsernameRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    if db.query(models.User).filter(
        func.lower(models.User.username) == req.new_username.lower(),
        models.User.id != current_user.id,
    ).first():
        raise HTTPException(status_code=400, detail="Username is already taken.")
    
    current_user.username = req.new_username
    try:
        db.commit()
    except IntegrityError:
        # Two users claimed the same name at the same moment; the check above passed
        # for both, the unique index (ux_users_username_lower) let only one win.
        db.rollback()
        raise HTTPException(status_code=400, detail="Username is already taken.")
    rc.cache_delete(rc.user_me_key(current_user.id))
    rc.cache_delete(rc.LEADERBOARD_KEY)  # the cached top-30 still shows the old name
    return {"ok": True, "new_username": req.new_username}


# ---------------------------------------------------------------------------
# Change password (OTP-verified, logged-in user)
# ---------------------------------------------------------------------------

@router.post("/api/user/change-password/request")
@limiter.limit("5/minute")
def change_password_request(
    request: Request,
    req: schemas.ChangePasswordRequest,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    if not current_user.email:
        raise HTTPException(
            status_code=400,
            detail="You must have a registered email address to change your password.",
        )
    if not auth.verify_password(req.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="The current password is incorrect.")

    otp = _generate_otp()
    _store_otp_db(db, current_user.id, "change_password", otp)

    sent = mail.send_change_password_otp(current_user.email, current_user.username, otp)
    if not sent:
        raise HTTPException(status_code=500, detail="An error has occured, please try")
    return {"ok": True, "message": "The code has been sent."}


@router.post("/api/user/change-password/verify")
@limiter.limit("5/minute")
def change_password_verify(
    request: Request,
    response: Response,
    req: schemas.ChangePasswordVerify,
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    user_id = current_user.id
    _verify_otp_db(db, user_id, "change_password", req.otp_code)
    current_user.password_hash = auth.get_password_hash(req.new_password)

    # Password change succeeded: end EVERY session of this account (including the current one),
    # so a stolen session cannot outlive the old password. This call also commits the new hash,
    # so the password update and the session deletion happen in one transaction.
    auth.delete_all_user_sessions(db, user_id)
    auth.clear_session_cookie(response)

    rc.cache_delete(rc.user_me_key(user_id))
    return {
        "ok": True,
        "message": "Password updated succesfully.",
        "redirect_to": "/login",
    }


# ---------------------------------------------------------------------------
# Forgot / Reset password (unauthenticated)
# ---------------------------------------------------------------------------

@router.post("/api/auth/forgot-password")
@limiter.limit("5/minute")
def forgot_password(request: Request, req: schemas.ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == req.email).first()
    # Always return success to prevent user enumeration
    if not user:
        return {"ok": True, "message": "The code has been sent."}

    otp = _generate_otp()
    try:
        _store_otp_db(db, user.id, "forgot_password", otp)
    except HTTPException as exc:
        if exc.status_code != 429:
            raise
        # Hourly code limit reached. Answer exactly like the success case so this
        # endpoint still can't be used to find out which emails are registered.
        logger.warning("forgot-password code limit reached for user %s", user.id)
        return {"ok": True, "message": "The code has been sent."}
    mail.send_forgot_password_otp(user.email, user.username, otp)
    return {"ok": True, "message": "The code has been sent."}


@router.post("/api/auth/reset-password")
@limiter.limit("5/minute")
def reset_password(request: Request, req: schemas.ResetPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == req.email).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired code.")

    _verify_otp_db(db, user.id, "forgot_password", req.otp_code)
    user.password_hash = auth.get_password_hash(req.new_password)

    # Invalidate all sessions after password reset
    auth.delete_all_user_sessions(db, user.id)
    rc.cache_delete(rc.user_me_key(user.id))

    db.commit()
    return {
        "ok": True,
        "message": "Password updated successfully. Please log in.",
        "redirect_to": "/login",
    }


@router.post("/api/user/delete-account/request")
@limiter.limit("5/minute")
def delete_account_request(
    request: Request,
    req: schemas.DeleteAccountRequest,  
    auth_data=Depends(auth.get_current_user_with_db),
):
    current_user, db = auth_data
    if not auth.verify_password(req.password, current_user.password_hash):
        raise HTTPException(status_code=403, detail="Incorrect password.")
    if not current_user.email:
        raise HTTPException(status_code=400, detail="No registered email address found.")

    otp = _generate_otp()
    _store_otp_db(db, current_user.id, "delete_account", otp)
    sent = mail.send_delete_account_otp(current_user.email, current_user.username, otp)
    if not sent:
        raise HTTPException(status_code=500, detail="An error has occured, please try again.")
    return {"ok": True, "message": "The link has been sent."}

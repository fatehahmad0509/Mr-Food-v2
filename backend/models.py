from sqlalchemy import (
    Column, Integer, String, Boolean, Date, DateTime,
    ForeignKey, Index, Float, Text, func
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from datetime import datetime

from database import Base


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------

class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        # 'Ali' and 'ali' cannot both exist
        Index("ux_users_username_lower", func.lower(Column("username")), unique=True),
    )

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=True, index=True)
    password_hash = Column(String, nullable=False)
    full_name = Column(String(255), nullable=True)
    goal = Column(String(64), nullable=True)          # weight_gain / weight_loss / maintain
    daily_calorie_goal = Column(Integer, nullable=True)
    # Role: "user" | "plus" | "admin"
    role = Column(String(32), nullable=False, default="user", server_default="user")
    xp = Column(Integer, default=0)
    level = Column(Integer, default=1)
    streak = Column(Integer, default=0)
    last_recipe_date = Column(Date, nullable=True)
    is_verified = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    is_banned = Column(Boolean, default=False, nullable=False, server_default="false")
    # Email OTP required at login when true
    is_twofa_active = Column(Boolean, default=False, nullable=False, server_default="false")

    # Relationships
    sessions = relationship("Session", back_populates="user", cascade="all, delete-orphan")
    limits = relationship("UsageLimit", back_populates="user", cascade="all, delete-orphan")
    chefbot_limits = relationship("ChefBotLimit", back_populates="user", cascade="all, delete-orphan")
    food_suggest_limits = relationship("FoodSuggestLimit", back_populates="user", cascade="all, delete-orphan")
    calorie_photo_limits = relationship("CaloriePhotoLimit", back_populates="user", cascade="all, delete-orphan")
    recipes = relationship("Recipe", back_populates="user", cascade="all, delete-orphan")
    calorie_logs = relationship("CalorieLog", back_populates="user", cascade="all, delete-orphan")
    otp_tokens = relationship("OTPToken", back_populates="user", cascade="all, delete-orphan")
    redeemed_codes = relationship("RedeemedCode", back_populates="user", cascade="all, delete-orphan")


# ---------------------------------------------------------------------------
# Sessions
# ---------------------------------------------------------------------------

class Session(Base):
    __tablename__ = "sessions"
    __table_args__ = (
        Index("ix_sessions_user_id", "user_id"),
        Index("ix_sessions_expires_at", "expires_at"),
    )

    # SHA-256 hex of the cookie token (see auth.hash_session_token). No default on
    # purpose: a session row must always be created through auth.create_session().
    id = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    ip_address = Column(String(45), nullable=True)
    user_agent = Column(String(512), nullable=True)

    user = relationship("User", back_populates="sessions")


# ---------------------------------------------------------------------------
# OTP Tokens
# ---------------------------------------------------------------------------

class OTPToken(Base):
    __tablename__ = "otp_tokens"
    __table_args__ = (
        Index("ix_otp_tokens_user_action", "user_id", "action"),
        Index("ix_otp_tokens_expires_at", "expires_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    action = Column(String(64), nullable=False)   # change_email / change_username / change_password / forgot_password
    token_hash = Column(String(255), nullable=False)
    new_value = Column(String(255), nullable=True)   # Stores new email / new username for verification
    expires_at = Column(DateTime, nullable=False)
    used = Column(Boolean, default=False)
    # Wrong guesses for this code; the code is burned after OTP_MAX_ATTEMPTS
    attempts = Column(Integer, default=0, nullable=False, server_default="0")
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="otp_tokens")


# ---------------------------------------------------------------------------
# Recipes
# ---------------------------------------------------------------------------

class Recipe(Base):
    __tablename__ = "recipes"
    __table_args__ = (
        Index("ix_recipes_user_id_created_at", "user_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    ingredients = Column(JSONB, nullable=False, default=list)
    steps = Column(JSONB, nullable=False, default=list)
    calories = Column(String(64), nullable=True)
    is_diet = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="recipes")


# ---------------------------------------------------------------------------
# Calorie Logs
# ---------------------------------------------------------------------------

class CalorieLog(Base):
    __tablename__ = "calorie_logs"
    __table_args__ = (
        Index("ix_calorie_logs_user_id_date", "user_id", "date"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    bmr = Column(Float, nullable=False)
    active_calories = Column(Float, nullable=False)
    intake_calories = Column(Float, nullable=False)
    deficit = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="calorie_logs")


# ---------------------------------------------------------------------------
# Usage / Limit tables
# ---------------------------------------------------------------------------

class UsageLimit(Base):
    __tablename__ = "usage_limits"
    __table_args__ = (Index("ix_usage_limits_user_date", "user_id", "date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    count = Column(Integer, default=0)

    user = relationship("User", back_populates="limits")


class ChefBotLimit(Base):
    __tablename__ = "chefbot_limits"
    __table_args__ = (Index("ix_chefbot_limits_user_date", "user_id", "date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    count = Column(Integer, default=0)

    user = relationship("User", back_populates="chefbot_limits")


class FoodSuggestLimit(Base):
    __tablename__ = "food_suggest_limits"
    __table_args__ = (Index("ix_food_suggest_limits_user_date", "user_id", "date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    count = Column(Integer, default=0)

    user = relationship("User", back_populates="food_suggest_limits")


class CaloriePhotoLimit(Base):
    __tablename__ = "calorie_photo_limits"
    __table_args__ = (Index("ix_calorie_photo_limits_user_date", "user_id", "date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    count = Column(Integer, default=0)

    user = relationship("User", back_populates="calorie_photo_limits")


# ---------------------------------------------------------------------------
# Promo Codes
# ---------------------------------------------------------------------------

class PromoCode(Base):
    __tablename__ = "promo_codes"
    __table_args__ = (Index("ix_promo_codes_code", "code"),)

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(64), unique=True, nullable=False)
    reward_type = Column(String(32), nullable=False)   # "xp" or "limit_reset"
    reward_value = Column(Integer, default=0)
    remaining_uses = Column(Integer, default=1)
    is_active = Column(Boolean, default=True)

    redeemed_by = relationship("RedeemedCode", back_populates="promo_code", cascade="all, delete-orphan")


class RedeemedCode(Base):
    __tablename__ = "redeemed_codes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    promo_code_id = Column(Integer, ForeignKey("promo_codes.id", ondelete="CASCADE"), nullable=False)
    redeemed_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="redeemed_codes")
    promo_code = relationship("PromoCode", back_populates="redeemed_by")

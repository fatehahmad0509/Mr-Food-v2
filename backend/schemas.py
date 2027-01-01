from __future__ import annotations

import math
import re
from datetime import date, datetime
from typing import List, Optional

from email_validator import EmailNotValidError, validate_email
from pydantic import BaseModel, field_validator

# Languages the AI can answer in (must match the frontend languages)
SUPPORTED_LANGUAGES = ("tr", "en", "ru", "az")

# Only ASCII letters, digits, underscore and hyphen — no Cyrillic/lookalikes
_USERNAME_RE = re.compile(r"^[A-Za-z0-9_-]+$")


def normalize_email(value: str) -> str:
    """Trim and lowercase an email address so lookups and uniqueness checks are case-insensitive."""
    v = (value or "").strip().lower()
    if len(v) > 50:
        raise ValueError("Email address must be at most 50 characters long.")
    try:
        # Syntax check only (local part, '@', domain with a dot); no DNS lookup.
        validate_email(v, check_deliverability=False)
    except EmailNotValidError:
        raise ValueError("Please enter a valid email address.")
    return v


def normalize_language(value: Optional[str]) -> str:
    """Return a supported language code ("tr-TR" -> "tr"), falling back to English."""
    code = (value or "en").strip().lower()[:2]
    return code if code in SUPPORTED_LANGUAGES else "en"


def _validate_username(v: str) -> str:
    v = v.strip()
    if len(v) < 3:
        raise ValueError("The username must be at least 3 characters long.")
    if len(v) > 50:
        raise ValueError("The username must be at most 50 characters long.")
    if not _USERNAME_RE.match(v):
        raise ValueError(
            "The username may only contain Latin letters (A-Z, a-z), digits, underscores and hyphens."
        )
    return v


def _validate_password(v: str) -> str:
    if len(v) < 6:
        raise ValueError("The password must be at least 6 characters long.")
    if len(v) > 50:
        raise ValueError("The password must be at most 50 characters long.")
    return v


def _validate_otp(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Verification code cannot be empty.")
    if len(v) != 6:
        raise ValueError("Verification code must be 6 characters.")
    if not v.isdigit():
        raise ValueError("Verification code must only contain digits")
    return v


# ---------------------------------------------------------------------------
# Auth / User
# ---------------------------------------------------------------------------

class UserCreate(BaseModel):
    username: str
    password: str
    full_name: str
    email: str
    goal: str
    daily_calorie_goal: int

    @field_validator("email")
    @classmethod
    def email_not_empty(cls, v: str) -> str:
        return normalize_email(v)

    @field_validator("daily_calorie_goal")
    @classmethod
    def calorie_goal_range(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("The daily calorie target must be greater than 0.")
        if v > 4000:
            raise ValueError("The daily calorie target must be at most 4000 kcal.")
        return v

    @field_validator("full_name")
    @classmethod
    def full_name_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Full name cannot be left blank.")
        if len(v) > 60:
            raise ValueError("Full name must be at most 60 characters long.")
        return v

    @field_validator("goal")
    @classmethod
    def goal_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("The target cannot be empty.")
        if len(v) > 15:
            raise ValueError("The goal must be at most 15 characters long.")
        return v

    @field_validator("username")
    @classmethod
    def username_valid(cls, v: str) -> str:
        return _validate_username(v)

    @field_validator("password")
    @classmethod
    def password_valid(cls, v: str) -> str:
        return _validate_password(v)


class LoginRequest(BaseModel):
    username: str
    password: str


class Login2FARequest(LoginRequest):
    otp_code: str

    @field_validator("otp_code")
    @classmethod
    def otp_valid(cls, v: str) -> str:
        return _validate_otp(v)


class RegisterVerify(BaseModel):
    email: str
    otp_code: str

    @field_validator("email")
    @classmethod
    def email_normalized(cls, v: str) -> str:
        return normalize_email(v)

    @field_validator("otp_code")
    @classmethod
    def otp_valid(cls, v: str) -> str:
        return _validate_otp(v)


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    goal: Optional[str] = None
    daily_calorie_goal: Optional[int] = None

    @field_validator("full_name")
    @classmethod
    def full_name_check(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if len(v) > 60:
            raise ValueError("Full name must be at most 60 characters long.")
        return v

    @field_validator("goal")
    @classmethod
    def goal_check(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if not v:
            raise ValueError("The goal cannot be empty.")
        if len(v) > 15:
            raise ValueError("The goal must be at most 15 characters long.")
        return v

    @field_validator("daily_calorie_goal")
    @classmethod
    def calorie_goal_range(cls, v: Optional[int]) -> Optional[int]:
        if v is None:
            return v
        if v <= 0:
            raise ValueError("The daily calorie target must be greater than 0.")
        if v > 4000:
            raise ValueError("The daily calorie target must be at most 4000 kcal.")
        return v


class UserMeResponse(BaseModel):
    username: str
    email: Optional[str] = ""
    full_name: Optional[str] = ""
    goal: Optional[str] = ""
    daily_calorie_goal: Optional[int] = None
    role: str = "user"
    xp: int = 0
    level: int = 1
    streak: int = 0
    is_twofa_active: bool = False

    model_config = {"from_attributes": True}


class TwoFAToggleRequest(BaseModel):
    enabled: bool
    password: str


class DeleteAccountRequest(BaseModel):
    password: str


# ---------------------------------------------------------------------------
# OTP / Sensitive changes
# ---------------------------------------------------------------------------

class ChangeEmailRequest(BaseModel):
    new_email: str
    password: str   # current password, re-checked before an email change

    @field_validator("new_email")
    @classmethod
    def email_normalized(cls, v: str) -> str:
        return normalize_email(v)


class ChangeEmailVerify(BaseModel):
    otp_code: str

    @field_validator("otp_code")
    @classmethod
    def otp_valid(cls, v: str) -> str:
        return _validate_otp(v)


class ChangeUsernameRequest(BaseModel):
    new_username: str

    @field_validator("new_username")
    @classmethod
    def username_valid(cls, v: str) -> str:
        return _validate_username(v)


class ChangePasswordRequest(BaseModel):
    current_password: str


class ChangePasswordVerify(BaseModel):
    otp_code: str
    new_password: str

    @field_validator("otp_code")
    @classmethod
    def otp_valid(cls, v: str) -> str:
        return _validate_otp(v)

    @field_validator("new_password")
    @classmethod
    def password_valid(cls, v: str) -> str:
        return _validate_password(v)


class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def email_normalized(cls, v: str) -> str:
        return normalize_email(v)


class ResetPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def email_normalized(cls, v: str) -> str:
        return normalize_email(v)
    otp_code: str

    @field_validator("otp_code")
    @classmethod
    def otp_valid(cls, v: str) -> str:
        return _validate_otp(v)

    new_password: str

    @field_validator("new_password")
    @classmethod
    def password_valid(cls, v: str) -> str:
        return _validate_password(v)


# ---------------------------------------------------------------------------
# Recipe
# ---------------------------------------------------------------------------

class RecipeRequest(BaseModel):
    food_name: str
    is_diet: bool = False
    language: str = "en"  # language the AI must answer in

    @field_validator("food_name")
    @classmethod
    def food_name_valid(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Food name cannot be empty.")
        if len(v) > 150:
            raise ValueError("Food name must be at most 150 characters long.")
        return v

    @field_validator("language")
    @classmethod
    def valid_language(cls, v: str) -> str:
        return normalize_language(v)


class RecipeResponse(BaseModel):
    id: int
    name: str
    ingredients: Optional[List[str]] = []
    steps: Optional[List[str]] = []
    calories: Optional[str] = None
    is_diet: bool = False
    created_at: Optional[datetime] = None
    xp: Optional[int] = None
    level: Optional[int] = None
    streak: Optional[int] = None
    daily_calorie_goal: Optional[int] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Calorie Log
# ---------------------------------------------------------------------------

_MAX_CALORIE_VALUE = 10_000.0


def _validate_calorie_float(label: str, v: float) -> float:
    if math.isnan(v) or math.isinf(v):
        raise ValueError(f"{label} must be a valid number.")
    if v < 0:
        raise ValueError(f"{label} cannot be negative.")
    if v > _MAX_CALORIE_VALUE:
        raise ValueError(f"{label} must be at most {int(_MAX_CALORIE_VALUE)} kcal.")
    return v


class CalorieLogRequest(BaseModel):
    bmr: float
    active_calories: float
    intake_calories: float

    @field_validator("bmr")
    @classmethod
    def bmr_valid(cls, v: float) -> float:
        return _validate_calorie_float("BMR", v)

    @field_validator("active_calories")
    @classmethod
    def active_valid(cls, v: float) -> float:
        return _validate_calorie_float("Active calories", v)

    @field_validator("intake_calories")
    @classmethod
    def intake_valid(cls, v: float) -> float:
        return _validate_calorie_float("Intake calories", v)


class CalorieLogResponse(BaseModel):
    id: int
    date: str
    bmr: float
    active_calories: float
    intake_calories: float
    deficit: float
    xp: Optional[int] = None
    level: Optional[int] = None
    streak: Optional[int] = None
    daily_calorie_goal: Optional[int] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# ChefBot
# ---------------------------------------------------------------------------

_MAX_CHEFBOT_MSG_LEN = 2_000
_MAX_CHEFBOT_HISTORY = 20   # keep the last N messages to cap token usage


class ChefBotMessage(BaseModel):
    role: str    # "user" | "assistant"
    content: str

    @field_validator("content")
    @classmethod
    def content_valid(cls, v: str) -> str:
        if len(v) > _MAX_CHEFBOT_MSG_LEN:
            raise ValueError(
                f"Each message must be at most {_MAX_CHEFBOT_MSG_LEN} characters long."
            )
        return v


class ChefBotRequest(BaseModel):
    messages: List[ChefBotMessage]
    language: str = "en"  # language the AI must answer in

    @field_validator("messages")
    @classmethod
    def messages_valid(cls, v: List[ChefBotMessage]) -> List[ChefBotMessage]:
        # Silently trim to the last N messages so old history can't balloon the prompt
        return v[-_MAX_CHEFBOT_HISTORY:]

    @field_validator("language")
    @classmethod
    def valid_language(cls, v: str) -> str:
        return normalize_language(v)


# ---------------------------------------------------------------------------
# Food Suggest
# ---------------------------------------------------------------------------

class FoodSuggestResponse(BaseModel):
    id: int
    food_name: str
    is_diet: bool
    used: int
    limit: int
    xp: Optional[int] = None
    level: Optional[int] = None
    streak: Optional[int] = None
    daily_calorie_goal: Optional[int] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Calorie Photo
# ---------------------------------------------------------------------------

# 4 MB limit on the base64 string itself (the size the vision API accepts)
_MAX_IMAGE_B64_LEN = 4 * 1024 * 1024
_MAX_DETAILS_LEN = 500


class CaloriePhotoRequest(BaseModel):
    image: str              # base64 or data-URL
    details: Optional[str] = ""
    language: str = "en"    # language the AI must answer in

    @field_validator("image")
    @classmethod
    def image_size_valid(cls, v: str) -> str:
        if len(v) > _MAX_IMAGE_B64_LEN:
            raise ValueError("Image is too large. Please upload an image smaller than 4 MB.")
        return v

    @field_validator("details")
    @classmethod
    def details_valid(cls, v: Optional[str]) -> Optional[str]:
        if v and len(v) > _MAX_DETAILS_LEN:
            raise ValueError(f"Details must be at most {_MAX_DETAILS_LEN} characters long.")
        return v

    @field_validator("language")
    @classmethod
    def valid_language(cls, v: str) -> str:
        return normalize_language(v)


class CaloriePhotoResponse(BaseModel):
    food_name: Optional[str] = None
    total_calories: Optional[str] = None
    protein: Optional[str] = None
    carbs: Optional[str] = None
    fat: Optional[str] = None
    portion_size: Optional[str] = None
    description: Optional[str] = None
    error: Optional[str] = None
    used: int = 0
    limit: int = 1
    xp: Optional[int] = None
    level: Optional[int] = None
    streak: Optional[int] = None
    daily_calorie_goal: Optional[int] = None

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Leaderboard
# ---------------------------------------------------------------------------

class LeaderboardUser(BaseModel):
    rank: int
    username: str
    xp: int
    level: int

    model_config = {"from_attributes": True}


class LeaderboardResponse(BaseModel):
    top_30: List[LeaderboardUser]
    current_user: LeaderboardUser
    total_users: int
    in_top_30: bool


# ---------------------------------------------------------------------------
# Promo
# ---------------------------------------------------------------------------

PROMO_CODE_MAX_LEN = 10


def normalize_promo_code(value: str) -> str:
    """Trim + uppercase a promo code; shared by redeem and admin create so both accept the same codes."""
    v = (value or "").strip().upper()
    if not v:
        raise ValueError("Promo code cannot be empty.")
    if len(v) > PROMO_CODE_MAX_LEN:
        raise ValueError("Promo code must be at most 10 characters long.")
    return v


class PromoRedeemRequest(BaseModel):
    code: str

    @field_validator("code")
    @classmethod
    def code_valid(cls, v: str) -> str:
        return normalize_promo_code(v)


class PromoRedeemResponse(BaseModel):
    ok: bool
    message: str
    reward_type: Optional[str] = None
    reward_value: Optional[int] = None
    xp: Optional[int] = None
    level: Optional[int] = None
    streak: Optional[int] = None
    daily_calorie_goal: Optional[int] = None


# ---------------------------------------------------------------------------
# Admin
# ---------------------------------------------------------------------------

class AdminUserListItem(BaseModel):
    id: int
    username: str
    email: Optional[str] = None
    full_name: Optional[str] = None
    role: str
    xp: int
    level: int
    streak: int
    is_banned: bool = False
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class AdminUserDetail(AdminUserListItem):
    goal: Optional[str] = None
    daily_calorie_goal: Optional[int] = None
    last_recipe_date: Optional[date] = None


class AdminRoleUpdate(BaseModel):
    role: str

    @field_validator("role")
    @classmethod
    def valid_role(cls, v: str) -> str:
        if v not in ("user", "plus", "admin"):
            raise ValueError("Invalid role. Possible values: user, plus, admin")
        return v


class AdminPromoCreate(BaseModel):
    code: str
    reward_type: str
    reward_value: int = 0
    remaining_uses: int = 1

    @field_validator("code")
    @classmethod
    def code_valid(cls, v: str) -> str:
        # Same rule as redeem: a longer code could be created but never redeemed
        return normalize_promo_code(v)

    @field_validator("reward_type")
    @classmethod
    def valid_reward_type(cls, v: str) -> str:
        if v not in ("xp", "limit_reset"):
            raise ValueError("Invalid reward type.")
        return v

    @field_validator("reward_value")
    @classmethod
    def reward_value_valid(cls, v: int) -> int:
        if v < 0:
            raise ValueError("Reward value cannot be negative.")
        return v

    @field_validator("remaining_uses")
    @classmethod
    def remaining_uses_valid(cls, v: int) -> int:
        if v < 1:
            raise ValueError("Remaining uses must be at least 1.")
        return v


class AdminSessionItem(BaseModel):
    id: str
    user_id: int
    username: str
    created_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None


class AdminStatsResponse(BaseModel):
    total_users: int
    plus_users: int
    admin_users: int
    total_recipes: int
    total_calorie_logs: int
    active_sessions: int
    active_promo_codes: int


class DeleteAccountVerify(BaseModel):
    password: str
    otp_code: str

    @field_validator("otp_code")
    @classmethod
    def otp_valid(cls, v: str) -> str:
        return _validate_otp(v)

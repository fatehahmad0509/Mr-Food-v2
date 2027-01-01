"""
Mail sending via Brevo (formerly Sendinblue).
All public functions accept plain Python args and are synchronous-safe.
"""

import os
import json
import logging
import urllib.request
import urllib.error
from typing import Optional
from datetime import datetime
from html import escape as _html_escape

logger = logging.getLogger(__name__)


def _h(value) -> str:
    """HTML-escape any user-controlled value before it goes into an email template."""
    return _html_escape(str(value or ""), quote=True)

BREVO_API_KEY = os.environ.get("BREVO_API_KEY", "")
MAIL_FROM = os.environ.get("MAIL_FROM", "noreply@mrfood.app")
MAIL_FROM_NAME = os.environ.get("MAIL_FROM_NAME", "Mr.Food")

BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email"


# ---------------------------------------------------------------------------
# Low-level sender
# ---------------------------------------------------------------------------

def send_login_notification(to_email: str, username: str, ip_address: str, user_agent: str) -> bool:
    # ip-api lookup removed: IP address is sent directly without routing to any
    # third-party geolocation service.
    html = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>New Login Notification</title></head>
<body style="font-family:Arial,sans-serif;background:#f4f4f4;margin:0;padding:0;">
  <table width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f4f4">
    <tr><td align="center" style="padding:40px 0;">
      <table width="480" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
             style="border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,.12);">
        <tr>
          <td style="background:linear-gradient(135deg,#FF6B35,#FF8C61);
                     border-radius:12px 12px 0 0;padding:28px 32px;text-align:center;">
            <h1 style="margin:0;color:#fff;font-size:24px;">🍽️ Mr.Food</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <h2 style="color:#333;margin-top:0;">New Login Notification</h2>
            <p style="color:#555;line-height:1.6;">
              Hello <strong>{_h(username)}</strong>, a new login was made to your account.
            </p>
            <table width="100%" style="background:#fff8f5;border-radius:8px;padding:16px;margin:16px 0;">
              <tr>
                <td style="color:#888;font-size:13px;padding:6px 0;">🌐 IP Address</td>
                <td style="color:#333;font-weight:bold;text-align:right;">{_h(ip_address)}</td>
              </tr>
              <tr>
                <td style="color:#888;font-size:13px;padding:6px 0;">🕐 Time</td>
                <td style="color:#333;font-weight:bold;text-align:right;">{datetime.utcnow().strftime('%d.%m.%Y %H:%M')} UTC</td>
              </tr>
            </table>
            <p style="color:#e74c3c;font-size:13px;">
              ⚠️ If this login was not you, change your password immediately.
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#f9f9f9;border-radius:0 0 12px 12px;
                     padding:16px 32px;text-align:center;">
            <p style="margin:0;color:#bbb;font-size:12px;">© 2026 Mr.Food.</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""

    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — New Login to Your Account",
        html_body=html,
    )

def send_register_otp(to_email: str, username: str, otp_code: str) -> bool:
    html = _otp_template(
        title="Verify Your Email Address",
        intro=f"Hello <strong>{_h(username)}</strong>, welcome to Mr.Food! "
              "Use the code below to activate your account.",
        otp_code=otp_code,
        note="This code is valid for 10 minutes.",
    )
    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Email Verification",
        html_body=html,
    )

def send_login_2fa_otp(to_email: str, username: str, otp_code: str) -> bool:
    html = _otp_template(
        title="Login Verification",
        intro=f"Hello <strong>{_h(username)}</strong>, use the code below to finish signing in.",
        otp_code=otp_code,
        note="This code is valid for 10 minutes. If this wasn't you, change your password immediately.",
    )
    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Login Verification Code",
        html_body=html,
    )

def _send_via_brevo(to_email: str, to_name: str, subject: str, html_body: str) -> bool:
    """POST to Brevo transactional email API. Returns True on success."""
    if not BREVO_API_KEY:
        logger.error("BREVO_API_KEY is not set — cannot send email.")
        return False

    payload = {
        "sender": {"name": MAIL_FROM_NAME, "email": MAIL_FROM},
        "to": [{"email": to_email, "name": to_name}],
        "subject": subject,
        "htmlContent": html_body,
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        BREVO_SEND_URL,
        data=data,
        headers={
            "api-key": BREVO_API_KEY,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            status_code = resp.status
            if status_code in (200, 201, 202):
                logger.info("Email sent to %s (subject: %s)", to_email, subject)
                return True
            body = resp.read().decode()
            logger.error("Brevo returned %s: %s", status_code, body)
            return False
    except urllib.error.HTTPError as exc:
        body = exc.read().decode() if exc.fp else ""
        logger.error("Brevo HTTP error %s: %s", exc.code, body)
        return False
    except Exception as exc:
        logger.error("Failed to send email: %s", exc)
        return False


# ---------------------------------------------------------------------------
# HTML templates
# ---------------------------------------------------------------------------

def _otp_template(title: str, intro: str, otp_code: str, note: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>{title}</title></head>
<body style="font-family:Arial,sans-serif;background:#f4f4f4;margin:0;padding:0;">
  <table width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f4f4">
    <tr><td align="center" style="padding:40px 0;">
      <table width="480" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
             style="border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,.12);">
        <tr>
          <td style="background:linear-gradient(135deg,#FF6B35,#FF8C61);
                     border-radius:12px 12px 0 0;padding:28px 32px;text-align:center;">
            <h1 style="margin:0;color:#fff;font-size:24px;letter-spacing:1px;">🍽️ Mr.Food</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <h2 style="color:#333;margin-top:0;">{title}</h2>
            <p style="color:#555;line-height:1.6;">{intro}</p>
            <div style="background:#fff8f5;border:2px dashed #FF6B35;border-radius:8px;
                        padding:20px;text-align:center;margin:24px 0;">
              <p style="margin:0 0 8px;color:#888;font-size:13px;">Your Verification Code</p>
              <span style="font-size:36px;font-weight:bold;color:#FF6B35;
                           letter-spacing:8px;">{otp_code}</span>
            </div>
            <p style="color:#888;font-size:13px;">{note}</p>
            <p style="color:#888;font-size:12px;margin-top:24px;">
              If you did not request this email, please ignore it.
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#f9f9f9;border-radius:0 0 12px 12px;
                     padding:16px 32px;text-align:center;">
            <p style="margin:0;color:#bbb;font-size:12px;">
              © 2026 Mr.Food. All rights reserved.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def send_change_email_otp(to_email: str, username: str, otp_code: str) -> bool:
    """Sent to the NEW address to prove the user owns it."""
    html = _otp_template(
        title="Confirm Your New Email Address",
        intro=f"Hello <strong>{_h(username)}</strong>, use the 6-digit verification code below "
              "to confirm this address as the new email of your Mr.Food account.",
        otp_code=otp_code,
        note="This code is valid for 10 minutes and can only be used once.",
    )
    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Email Change Verification",
        html_body=html,
    )


def send_email_changed_notice(to_email: str, username: str, new_email: str) -> bool:
    """Sent to the OLD address after the email of the account was changed."""
    html = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Your Email Address Was Changed</title></head>
<body style="font-family:Arial,sans-serif;background:#f4f4f4;margin:0;padding:0;">
  <table width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f4f4">
    <tr><td align="center" style="padding:40px 0;">
      <table width="480" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
             style="border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,.12);">
        <tr>
          <td style="background:linear-gradient(135deg,#FF6B35,#FF8C61);
                     border-radius:12px 12px 0 0;padding:28px 32px;text-align:center;">
            <h1 style="margin:0;color:#fff;font-size:24px;">🍽️ Mr.Food</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <h2 style="color:#333;margin-top:0;">Your Email Address Was Changed</h2>
            <p style="color:#555;line-height:1.6;">
              Hello <strong>{_h(username)}</strong>, the email address of your Mr.Food account
              was changed to <strong>{_h(new_email)}</strong>.
              This address will no longer receive messages about your account.
            </p>
            <p style="color:#e74c3c;font-size:13px;">
              ⚠️ If you did not make this change, contact the support team immediately.
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#f9f9f9;border-radius:0 0 12px 12px;
                     padding:16px 32px;text-align:center;">
            <p style="margin:0;color:#bbb;font-size:12px;">© 2026 Mr.Food.</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""

    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Your Email Address Was Changed",
        html_body=html,
    )


def send_change_username_otp(to_email: str, username: str, otp_code: str) -> bool:
    html = _otp_template(
        title="Change Your Username",
        intro=f"Hello <strong>{_h(username)}</strong>, use the 6-digit verification code below "
              "to change your username.",
        otp_code=otp_code,
        note="This code is valid for 10 minutes and can only be used once.",
    )
    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Username Change Verification",
        html_body=html,
    )


def send_change_password_otp(to_email: str, username: str, otp_code: str) -> bool:
    html = _otp_template(
        title="Change Your Password",
        intro=f"Hello <strong>{_h(username)}</strong>, use the 6-digit verification code below "
              "to change your password.",
        otp_code=otp_code,
        note="This code is valid for 10 minutes and can only be used once.",
    )
    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Password Change Verification",
        html_body=html,
    )


def send_forgot_password_otp(to_email: str, username: str, otp_code: str) -> bool:
    html = _otp_template(
        title="Forgot Password",
        intro=f"Hello <strong>{_h(username)}</strong>, use the 6-digit code below "
              "to reset your account password.",
        otp_code=otp_code,
        note="This code is valid for 10 minutes. If you did not make this request, "
             "you can ignore this email.",
    )
    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Password Reset",
        html_body=html,
    )


def send_delete_account_otp(to_email: str, username: str, otp_code: str) -> bool:
    html = _otp_template(
        title="Account Deletion Verification",
        intro=f"Hello <strong>{_h(username)}</strong>, use the code below to permanently delete "
              "your account. This action cannot be undone.",
        otp_code=otp_code,
        note="This code is valid for 10 minutes. If you did not make this request, "
             "change your password immediately.",
    )
    return _send_via_brevo(
        to_email=to_email,
        to_name=username,
        subject="Mr.Food — Account Deletion Verification",
        html_body=html,
    )

"""The one place that sends an email — new-user notices, password-reset links, anything else that
needs one later. Goes through Mailtrap's Sending API (not SMTP): one HTTPS POST, no extra
dependency, matches the plain-httpx pattern already used for every other provider in this app (see
app/providers/*). Callers never see Mailtrap directly; they call send_email() (or a template
function below it) and get back whether it went out.

Deliberately never raises: a flaky email provider must not turn into a failed account creation or
a password-reset request that leaks whether an email exists (that endpoint replies the same way
whether or not an account was found, and whether or not the send actually succeeded). Failures are
logged instead, so an operator can see them without a caller depending on it.
"""

import logging

import httpx

from app.config import settings

logger = logging.getLogger("email_service")


def configured() -> bool:
    return bool(settings.mailtrap_api_token)


def send_email(*, to_email: str, subject: str, html: str, text: str, to_name: str | None = None, category: str | None = None) -> bool:
    """Sends one email. Returns True once Mailtrap has accepted it, False on any failure (logged, not
    raised) — including when MAILTRAP_API_TOKEN isn't set, which is expected in a from-scratch local
    dev setup and shouldn't crash whatever triggered the email."""
    if not configured():
        logger.warning("EMAIL_NOT_CONFIGURED to=%s subject=%r — MAILTRAP_API_TOKEN not set, email not sent", to_email, subject)
        return False

    payload = {
        "from": {"email": settings.mail_from_email, "name": settings.mail_from_name},
        "to": [{"email": to_email, **({"name": to_name} if to_name else {})}],
        "subject": subject,
        "text": text,
        "html": html,
    }
    if category:
        payload["category"] = category

    url = f"https://{settings.mailtrap_host}/api/send"
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                url,
                json=payload,
                headers={"Authorization": f"Bearer {settings.mailtrap_api_token}", "Content-Type": "application/json"},
            )
        resp.raise_for_status()
    except httpx.HTTPError:
        logger.exception("EMAIL_SEND_FAILED to=%s subject=%r", to_email, subject)
        return False
    logger.info("EMAIL_SENT to=%s subject=%r", to_email, subject)
    return True


# ---------- templates ----------
# Plain, inline-styled HTML (no external assets, no CSS files — most inboxes strip <style> blocks
# and nothing here needs to look fancier than a short transactional notice).


def _wrap(body_html: str) -> str:
    return (
        '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5;max-width:480px">'
        f"{body_html}"
        '<p style="margin-top:32px;color:#888;font-size:12px">Hi &amp; Hello — Intime IT Services</p>'
        "</div>"
    )


def send_new_account_email(*, to_email: str, to_name: str, tenant_name: str) -> bool:
    """An Admin added a new User (app/routers/users.py::create_member) — they already set the
    person's password directly, so this is a notice the account exists, not a set-password link."""
    login_url = f"{settings.frontend_base_url}/login"
    html = _wrap(
        f"<p>Hi {to_name},</p>"
        f"<p>An account has been created for you at <strong>{tenant_name}</strong> on Hi &amp; Hello.</p>"
        f"<p>Your administrator has your password. Sign in here:</p>"
        f'<p><a href="{login_url}" style="color:#2563eb">{login_url}</a></p>'
    )
    text = f"Hi {to_name},\n\nAn account has been created for you at {tenant_name} on Hi & Hello.\nYour administrator has your password. Sign in at {login_url}"
    return send_email(to_email=to_email, to_name=to_name, subject=f"Your {tenant_name} account is ready", html=html, text=text, category="account")


def send_admin_welcome_email(*, to_email: str, to_name: str, company_name: str) -> bool:
    """A company just signed up (app/routers/auth.py::register) — the Admin has no password yet and
    the tenant is still `onboarding`; a separate application (the Super Admin) activates it and
    delivers that password on its own schedule. This welcome email carries neither — no login link,
    no password — it is deliberately just a receipt, separate from however the password arrives."""
    html = _wrap(
        f"<p>Hi {to_name},</p>"
        f"<p>Thanks for registering <strong>{company_name}</strong> with Hi &amp; Hello — we've received it.</p>"
        f"<p>Your company is now under verification. Once it's approved, you'll receive your login details separately.</p>"
    )
    text = (
        f"Hi {to_name},\n\nThanks for registering {company_name} with Hi & Hello — we've received it.\n"
        f"Your company is now under verification. Once it's approved, you'll receive your login details separately."
    )
    return send_email(to_email=to_email, to_name=to_name, subject=f"We've received your {company_name} registration", html=html, text=text, category="welcome")


def send_password_reset_email(*, to_email: str, to_name: str, token: str) -> bool:
    """app/routers/auth.py::forgot_password. The link carries the raw token (never stored — only its
    hash is, see app/models/user.py::PasswordResetToken), valid once, for settings.password_reset_token_hours."""
    reset_url = f"{settings.frontend_base_url}/reset-password?token={token}"
    hours = settings.password_reset_token_hours
    html = _wrap(
        f"<p>Hi {to_name},</p>"
        f"<p>We received a request to reset your Hi &amp; Hello password. This link works once and expires in {hours} hour(s):</p>"
        f'<p><a href="{reset_url}" style="color:#2563eb">{reset_url}</a></p>'
        f"<p>If you didn't ask for this, you can ignore this email — your password won't change.</p>"
    )
    text = (
        f"Hi {to_name},\n\nWe received a request to reset your Hi & Hello password. This link works once "
        f"and expires in {hours} hour(s):\n{reset_url}\n\nIf you didn't ask for this, you can ignore this email."
    )
    return send_email(to_email=to_email, to_name=to_name, subject="Reset your Hi & Hello password", html=html, text=text, category="password_reset")

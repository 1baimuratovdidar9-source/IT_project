"""Registration, login, logout and current user."""
from __future__ import annotations

import logging
import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..core.database import get_db
from ..core.rate_limit import client_key, enforce_limit
from ..core.security import hash_password, hash_token, new_token, token_expiry, verify_password
from ..core.timeutil import as_utc, iso, utcnow
from ..deps import get_current_user, get_current_token
from ..models import AuthToken, EmailToken, User
from ..schemas import EmailIn, LoginIn, PasswordResetConfirmIn, RegisterIn
from ..services import email as email_service

logger = logging.getLogger("astra")

router = APIRouter(prefix="/auth", tags=["auth"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

_COOKIE_NAME = "astra_session"


def _cookie_secure() -> bool:
    return settings.app_url.startswith("https://")


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=_cookie_secure(),
        max_age=settings.token_ttl_days * 86400,
        path="/",
    )


def _clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=_COOKIE_NAME, path="/")


def _require_email() -> None:
    if not email_service.is_enabled():
        raise HTTPException(status_code=503, detail="email_not_configured")


def _email_limits(request: Request, scope: str, email: str) -> None:
    """Limit letters per IP and per address, with a short cooldown between repeats."""
    window = settings.email_rate_window_seconds
    enforce_limit(client_key(request, scope), settings.email_rate_limit, window)
    enforce_limit(client_key(request, f"{scope}-email", email), settings.email_rate_limit, window)
    enforce_limit(client_key(request, f"{scope}-cooldown", email), 1, settings.email_cooldown_seconds)


def _issue_email_token(db: Session, user: User, purpose: str, ttl: timedelta) -> str:
    """Create one-time token and drop earlier unused tokens of the same purpose."""
    for old in db.execute(
        select(EmailToken).where(
            EmailToken.user_id == user.id,
            EmailToken.purpose == purpose,
            EmailToken.used_at.is_(None),
        )
    ).scalars():
        db.delete(old)
    token = new_token()
    db.add(
        EmailToken(
            user_id=user.id,
            token_hash=hash_token(token),
            purpose=purpose,
            expires_at=utcnow() + ttl,
        )
    )
    return token


def _send_verify_email(db: Session, user: User) -> None:
    token = _issue_email_token(db, user, "verify", timedelta(hours=email_service.VERIFY_TTL_HOURS))
    db.commit()
    subject, text = email_service.verify_message(user, token)
    email_service.send_email(user.email, subject, text)


def user_view(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "ui_language": user.ui_language,
        "content_language": user.content_language,
        "theme": user.theme,
        "consent_aggregate": user.consent_aggregate,
        "email_verified": user.email_verified_at is not None,
        "email_verified_at": iso(user.email_verified_at) if user.email_verified_at is not None else None,
        "placement_done": user.placement_done_at is not None,
        "placement_done_at": iso(user.placement_done_at) if user.placement_done_at is not None else None,
        "created_at": iso(user.created_at),
    }


def issue_token(db: Session, user: User) -> str:
    token = new_token()
    db.add(
        AuthToken(
            user_id=user.id,
            token_hash=hash_token(token),
            expires_at=token_expiry(settings.token_ttl_days),
        )
    )
    return token


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    enforce_limit(
        client_key(request, "register"),
        settings.auth_rate_limit,
        settings.auth_rate_window_seconds,
    )
    email = body.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="invalid_email")
    if db.execute(select(User.id).where(User.email == email)).first():
        raise HTTPException(status_code=409, detail="email_taken")
    user = User(
        email=email,
        password_hash=hash_password(body.password),
        name=body.name.strip(),
    )
    db.add(user)
    db.flush()
    token = issue_token(db, user)
    db.commit()
    if email_service.is_enabled():
        try:
            _send_verify_email(db, user)
        except Exception:
            logger.exception("Verification email failed on register")
    if settings.use_cookies and not request.headers.get("authorization"):
        _set_session_cookie(response, token)
    return {"token": token, "user": user_view(user)}


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    enforce_limit(
        client_key(request, "login"),
        settings.auth_rate_limit,
        settings.auth_rate_window_seconds,
    )
    enforce_limit(
        client_key(request, "login-email", email),
        settings.auth_rate_limit,
        settings.auth_rate_window_seconds,
    )
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="bad_credentials")
    token = issue_token(db, user)
    db.commit()
    if settings.use_cookies and not request.headers.get("authorization"):
        _set_session_cookie(response, token)
    return {"token": token, "user": user_view(user)}


@router.post("/password-reset/request")
def password_reset_request(body: EmailIn, request: Request, db: Session = Depends(get_db)):
    """Send a reset link. The answer is the same for known and unknown addresses."""
    _require_email()
    email = body.email.strip().lower()
    _email_limits(request, "reset", email)
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if user is not None:
        token = _issue_email_token(
            db, user, "reset", timedelta(minutes=email_service.RESET_TTL_MINUTES)
        )
        db.commit()
        subject, text = email_service.password_reset_message(user, token)
        try:
            email_service.send_email(user.email, subject, text)
        except Exception:
            logger.exception("Password reset email failed")
    return {"ok": True}


@router.post("/password-reset/confirm")
def password_reset_confirm(body: PasswordResetConfirmIn, db: Session = Depends(get_db)):
    """Set a new password and sign out all other sessions."""
    record = db.execute(
        select(EmailToken).where(
            EmailToken.token_hash == hash_token(body.token.strip()),
            EmailToken.purpose == "reset",
        )
    ).scalar_one_or_none()
    if (
        record is None
        or record.used_at is not None
        or as_utc(record.expires_at) <= utcnow()
    ):
        raise HTTPException(status_code=400, detail="reset_token_invalid")
    user = db.get(User, record.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="reset_token_invalid")
    user.password_hash = hash_password(body.new_password)
    record.used_at = utcnow()
    for session_token in db.execute(
        select(AuthToken).where(AuthToken.user_id == user.id)
    ).scalars():
        db.delete(session_token)
    db.commit()
    return {"ok": True}


@router.post("/verify-email/request")
def verify_email_request(
    request: Request,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_email()
    _email_limits(request, "verify", current.email)
    if current.email_verified_at is None:
        try:
            _send_verify_email(db, current)
        except Exception:
            logger.exception("Verification email failed")
            raise HTTPException(status_code=502, detail="email_failed")
    return {"ok": True}


@router.get("/verify-email")
def verify_email(token: str = "", db: Session = Depends(get_db)):
    """Confirm the address from the link in the letter. The link works once."""
    record = db.execute(
        select(EmailToken).where(
            EmailToken.token_hash == hash_token(token.strip()),
            EmailToken.purpose == "verify",
        )
    ).scalar_one_or_none()
    if (
        record is None
        or record.used_at is not None
        or as_utc(record.expires_at) <= utcnow()
    ):
        raise HTTPException(status_code=400, detail="verify_token_invalid")
    user = db.get(User, record.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="verify_token_invalid")
    record.used_at = utcnow()
    if user.email_verified_at is None:
        user.email_verified_at = utcnow()
    db.commit()
    return {"ok": True, "email": user.email}


@router.post("/logout")
def logout(
    response: Response,
    current: User = Depends(get_current_user),
    raw_token: str = Depends(get_current_token),
    db: Session = Depends(get_db),
):
    token = db.execute(
        select(AuthToken).where(
            AuthToken.token_hash == hash_token(raw_token), AuthToken.user_id == current.id
        )
    ).scalar_one_or_none()
    if token is not None:
        db.delete(token)
        db.commit()
    if settings.use_cookies:
        _clear_session_cookie(response)
    return {"ok": True}


@router.get("/me")
def me(current: User = Depends(get_current_user)):
    return {"user": user_view(current)}

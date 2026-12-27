"""Registration, login, logout and current user."""
from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..core.database import get_db
from ..core.rate_limit import client_key, enforce_limit
from ..core.security import hash_password, hash_token, new_token, token_expiry, verify_password
from ..core.timeutil import iso
from ..deps import get_current_user, get_current_token
from ..models import AuthToken, User
from ..schemas import LoginIn, RegisterIn

router = APIRouter(prefix="/auth", tags=["auth"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def user_view(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "ui_language": user.ui_language,
        "content_language": user.content_language,
        "theme": user.theme,
        "consent_aggregate": user.consent_aggregate,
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
def register(body: RegisterIn, request: Request, db: Session = Depends(get_db)):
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
    return {"token": token, "user": user_view(user)}


@router.post("/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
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
    return {"token": token, "user": user_view(user)}


@router.post("/logout")
def logout(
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
    return {"ok": True}


@router.get("/me")
def me(current: User = Depends(get_current_user)):
    return {"user": user_view(current)}

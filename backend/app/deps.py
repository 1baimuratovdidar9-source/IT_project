"""Auth dependency: resolve the current user from a session cookie or Bearer token."""
from __future__ import annotations

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .core.config import settings
from .core.database import get_db
from .core.security import hash_token
from .core.timeutil import as_utc, utcnow
from .models import AuthToken, User

_bearer = HTTPBearer(auto_error=False)
_COOKIE_NAME = "astra_session"


def _extract_token(request: Request, credentials: HTTPAuthorizationCredentials | None) -> str | None:
    if credentials is not None and credentials.credentials:
        return credentials.credentials
    if settings.use_cookies:
        token = request.cookies.get(_COOKIE_NAME)
        if token:
            return token
    return None


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    raw = _extract_token(request, credentials)
    if not raw:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="not_authenticated")
    row = db.execute(
        select(AuthToken, User)
        .join(User, User.id == AuthToken.user_id)
        .where(AuthToken.token_hash == hash_token(raw))
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token")
    token, user = row
    if as_utc(token.expires_at) <= utcnow():
        db.delete(token)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="token_expired")
    return user


def get_current_token(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> str:
    return _extract_token(request, credentials) or ""
"""Owner-only endpoints for the feedback inbox.

Access is protected by the ``ASTRA_ADMIN_TOKEN`` secret: the caller sends it in
the ``X-Admin-Token`` header. When the secret is not set, the endpoints stay closed.
"""
from __future__ import annotations

import hmac

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..core.database import get_db
from ..core.timeutil import iso
from ..models import FeedbackMessage

router = APIRouter(prefix="/admin", tags=["admin"])


def require_admin(x_admin_token: str = Header(default="")) -> None:
    expected = settings.admin_token.strip()
    if not expected:
        raise HTTPException(status_code=503, detail="admin_not_configured")
    if not hmac.compare_digest(x_admin_token.strip().encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="wrong_admin_token")


@router.get("/feedback", dependencies=[Depends(require_admin)])
def list_feedback(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    """Return feedback messages, newest first."""
    total = db.execute(select(func.count(FeedbackMessage.id))).scalar_one()
    rows = (
        db.execute(
            select(FeedbackMessage)
            .order_by(FeedbackMessage.created_at.desc(), FeedbackMessage.id.desc())
            .limit(limit)
        )
        .scalars()
        .all()
    )
    return {
        "total": int(total),
        "messages": [
            {
                "id": row.id,
                "name": row.name,
                "email": row.email,
                "page": row.page,
                "message": row.message,
                "created_at": iso(row.created_at),
            }
            for row in rows
        ],
    }


@router.delete(
    "/feedback/{message_id}",
    dependencies=[Depends(require_admin)],
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_feedback(message_id: int, db: Session = Depends(get_db)):
    row = db.get(FeedbackMessage, message_id)
    if row is None:
        raise HTTPException(status_code=404, detail="feedback_not_found")
    db.delete(row)
    db.commit()
    return None

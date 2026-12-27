"""Analytics endpoint."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..deps import get_current_user
from ..domain.analytics import overview
from ..domain.blind_spots import blind_spots_report
from ..domain.error_report import errors_report
from ..models import User

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/overview")
def analytics_overview(
    days: int = Query(default=28, ge=1, le=90),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return overview(db, current, days=days)


@router.get("/blind-spots")
def analytics_blind_spots(
    limit: int = Query(default=20, ge=1, le=100),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Unchecked or weak prerequisites that other skills rely on."""
    return blind_spots_report(db, current, limit=limit)


@router.get("/errors")
def analytics_errors(
    error_type: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return errors_report(db, current, error_type=error_type, limit=limit)

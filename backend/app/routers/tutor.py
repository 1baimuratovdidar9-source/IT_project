"""AI tutor endpoints: status, streamed answers and dialogue history."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..core.database import get_db
from ..core.rate_limit import enforce_limit
from ..core.timeutil import iso, utcnow
from ..deps import get_current_user
from ..models import TutorMessage, User
from ..schemas import TutorAskIn
from ..services import tutor

router = APIRouter(prefix="/tutor", tags=["tutor"])


def _used_today(db: Session, user_id: int) -> int:
    day_start = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    return int(
        db.execute(
            select(func.count(TutorMessage.id)).where(
                TutorMessage.user_id == user_id,
                TutorMessage.role == "user",
                TutorMessage.created_at >= day_start,
            )
        ).scalar_one()
    )


@router.get("/status")
def tutor_status(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    limit = tutor.daily_limit()
    used = _used_today(db, current.id)
    return {
        "enabled": tutor.is_enabled(),
        "daily_limit": limit,
        "used_today": used,
        "remaining": max(0, limit - used),
    }


@router.get("/history")
def tutor_history(
    skill_id: int | None = None,
    question_id: int | None = None,
    topic_id: int | None = None,
    limit: int = 20,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if skill_id is None and question_id is None and topic_id is None:
        raise HTTPException(status_code=422, detail="context_required")
    query = select(TutorMessage).where(TutorMessage.user_id == current.id)
    if question_id is not None:
        query = query.where(TutorMessage.question_id == question_id)
    elif skill_id is not None:
        query = query.where(
            TutorMessage.skill_id == skill_id, TutorMessage.question_id.is_(None)
        )
    else:
        query = query.where(
            TutorMessage.topic_id == topic_id,
            TutorMessage.skill_id.is_(None),
            TutorMessage.question_id.is_(None),
        )
    rows = list(
        db.execute(query.order_by(TutorMessage.id.desc()).limit(max(1, min(limit, 100)))).scalars()
    )
    return {
        "messages": [
            {
                "id": row.id,
                "mode": row.mode,
                "role": row.role,
                "content": row.content,
                "created_at": iso(row.created_at),
            }
            for row in reversed(rows)
        ]
    }


@router.post("/ask")
async def tutor_ask(
    body: TutorAskIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not tutor.is_enabled():
        raise HTTPException(status_code=503, detail="tutor_not_configured")
    if _used_today(db, current.id) >= tutor.daily_limit():
        raise HTTPException(status_code=429, detail="tutor_limit_reached")
    enforce_limit(
        f"tutor:{current.id}",
        settings.tutor_rate_limit,
        settings.tutor_rate_window_seconds,
    )

    prepared = tutor.prepare(db, current, body)
    messages = tutor.build_messages(db, current, prepared)
    try:
        client, upstream = await tutor.open_stream(messages)
    except tutor.TutorError:
        raise HTTPException(status_code=502, detail="tutor_unavailable")

    user_id = current.id
    # The request session is closed before the stream finishes, so the final
    # save uses a fresh session on the same engine.
    bind = db.get_bind()
    db.add(
        TutorMessage(
            user_id=user_id,
            skill_id=prepared.skill_id,
            question_id=prepared.question_id,
            topic_id=prepared.topic_id,
            mode=prepared.mode,
            role="user",
            content=prepared.user_content,
        )
    )
    db.commit()

    async def generate():
        parts: list[str] = []
        try:
            async for piece in tutor.iter_text(upstream):
                parts.append(piece)
                yield piece
        except tutor.TutorError:
            pass
        finally:
            await upstream.aclose()
            await client.aclose()
            answer = "".join(parts).strip()
            if answer:
                with Session(bind=bind, autoflush=False, expire_on_commit=False) as session:
                    session.add(
                        TutorMessage(
                            user_id=user_id,
                            skill_id=prepared.skill_id,
                            question_id=prepared.question_id,
                            topic_id=prepared.topic_id,
                            mode=prepared.mode,
                            role="assistant",
                            content=answer,
                        )
                    )
                    session.commit()

    return StreamingResponse(generate(), media_type="text/plain; charset=utf-8")

"""Attempt recording and attempt history."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.timeutil import iso
from ..deps import get_current_user
from ..domain.errors import ERROR_TYPES, MAX_NOTE_LENGTH, NOTE_REQUIRED
from ..domain.hypotheses import build_hypothesis
from ..models import Attempt, Question, QuestionSkill, Skill, User
from ..schemas import AttemptIn, ErrorReasonIn
from ..services.attempt_service import AttemptError, record_attempt
from ..services.localization import correct_answer_text, translator
from ..services.question_access import get_accessible_question
from ..services.views import state_view

router = APIRouter(tags=["attempts"])


def attempt_view(attempt: Attempt) -> dict:
    return {
        "id": attempt.id,
        "question_id": attempt.question_id,
        "submitted_answer": attempt.submitted_answer,
        "is_correct": attempt.is_correct,
        "validation_code": attempt.validation_code,
        "hints_used": attempt.hints_used,
        "solution_seen": attempt.solution_seen,
        "confidence": attempt.confidence,
        "time_spent_seconds": attempt.time_spent_seconds,
        "suggested_error_type": attempt.suggested_error_type,
        "error_type": attempt.error_type,
        "error_note": attempt.error_note,
        "created_at": iso(attempt.created_at),
    }


@router.post("/questions/{question_id}/attempts", status_code=status.HTTP_201_CREATED)
def submit_attempt(
    question_id: int,
    body: AttemptIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    question = get_accessible_question(db, question_id, current)
    try:
        attempt, result, updates = record_attempt(
            db,
            current,
            question,
            answer=body.answer,
            hints_used=body.hints_used,
            solution_seen=body.solution_seen,
            confidence=body.confidence,
            time_spent_seconds=body.time_spent_seconds,
        )
    except AttemptError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    tr = translator(current)
    return {
        "attempt": attempt_view(attempt),
        "validation": {"code": result.code, "is_correct": result.is_correct},
        "correct_answer": correct_answer_text(question, tr),
        "explanation": tr.question(question)["explanation"],
        "skill_updates": updates,
        "needs_reason": not result.is_correct,
    }


@router.post("/attempts/{attempt_id}/reason")
def set_error_reason(
    attempt_id: int,
    body: ErrorReasonIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Save the learner's own reason for a wrong answer. A reason is optional."""
    attempt = db.execute(
        select(Attempt).where(Attempt.id == attempt_id, Attempt.user_id == current.id)
    ).scalar_one_or_none()
    if attempt is None:
        raise HTTPException(status_code=404, detail="attempt_not_found")
    if attempt.is_correct:
        raise HTTPException(status_code=422, detail="attempt_is_correct")
    if body.error_type not in ERROR_TYPES:
        raise HTTPException(status_code=422, detail="validation")
    note = (body.note or "").strip()[:MAX_NOTE_LENGTH]
    if body.error_type == NOTE_REQUIRED and not note:
        raise HTTPException(status_code=422, detail="validation")
    attempt.error_type = body.error_type
    attempt.error_note = note or None
    db.commit()
    db.refresh(attempt)
    return {"attempt": attempt_view(attempt)}


@router.get("/attempts/{attempt_id}/hypothesis")
def attempt_hypothesis(
    attempt_id: int,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """A checkable guess: the wrong answer may come from a weak prerequisite skill."""
    attempt = db.execute(
        select(Attempt).where(Attempt.id == attempt_id, Attempt.user_id == current.id)
    ).scalar_one_or_none()
    if attempt is None:
        raise HTTPException(status_code=404, detail="attempt_not_found")
    return {"hypothesis": build_hypothesis(db, current, attempt)}


@router.get("/attempts")
def list_attempts(
    limit: int = Query(default=30, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Attempt, Question)
        .join(Question, Question.id == Attempt.question_id)
        .where(Attempt.user_id == current.id)
        .order_by(Attempt.created_at.desc(), Attempt.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    tr = translator(current)
    question_ids = [question.id for _, question in rows]
    titles: dict[int, str] = {}
    if question_ids:
        mapping_rows = db.execute(
            select(QuestionSkill.question_id, Skill.title, Skill.slug)
            .join(Skill, Skill.id == QuestionSkill.skill_id)
            .where(QuestionSkill.question_id.in_(question_ids))
            .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
        ).all()
        for qid, title, slug in mapping_rows:
            titles.setdefault(qid, tr.skill_title_by_slug(slug, title))

    items = []
    for attempt, question in rows:
        data = attempt_view(attempt)
        data.update(
            {
                "prompt": tr.question(question)["prompt"],
                "question_type": question.type,
                "skill_title": titles.get(question.id, ""),
                "correct_answer": correct_answer_text(question, tr),
            }
        )
        items.append(data)
    return {"attempts": items, "count": len(items)}

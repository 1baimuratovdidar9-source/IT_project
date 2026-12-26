"""Attempt recording and attempt history."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.timeutil import iso
from ..deps import get_current_user
from ..domain import validators
from ..models import Attempt, Question, QuestionSkill, Skill, User
from ..schemas import AttemptIn
from ..services.attempt_service import AttemptError, record_attempt
from ..services.localization import translator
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
    localized = tr.question(question)
    correct_answer = validators.display_answer(question.type, question.answer_spec, localized["options"])
    if tr.en:
        correct_answer = correct_answer.replace(",", ".")
    return {
        "attempt": attempt_view(attempt),
        "validation": {"code": result.code, "is_correct": result.is_correct},
        "correct_answer": correct_answer,
        "explanation": localized["explanation"],
        "skill_updates": updates,
    }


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
        localized = tr.question(question)
        correct_answer = validators.display_answer(question.type, question.answer_spec, localized["options"])
        if tr.en:
            correct_answer = correct_answer.replace(",", ".")
        data = attempt_view(attempt)
        data.update(
            {
                "prompt": localized["prompt"],
                "question_type": question.type,
                "skill_title": titles.get(question.id, ""),
                "correct_answer": correct_answer,
            }
        )
        items.append(data)
    return {"attempts": items, "count": len(items)}

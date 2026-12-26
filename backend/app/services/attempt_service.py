"""Record an attempt, validate the answer, update derived learner state."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, utcnow
from ..domain import validators
from ..domain.errors import suggest_error_type
from ..domain.mastery import recompute_skill_state
from ..models import Attempt, LearnerSkillState, Question, QuestionSkill, User
from .views import state_view


class AttemptError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def record_attempt(
    db: Session,
    user: User,
    question: Question,
    *,
    answer: str,
    hints_used: bool = False,
    solution_seen: bool = False,
    confidence: str | None = None,
    time_spent_seconds: int | None = None,
    created_at: datetime | None = None,
    now: datetime | None = None,
    commit: bool = True,
) -> tuple[Attempt, validators.ValidationResult, list[dict]]:
    result = validators.validate_answer(question.type, question.answer_spec, question.options, answer)
    if result.code == "unsupported_type":
        raise AttemptError("question type cannot be validated", status_code=422)
    if result.code == "invalid_format":
        # An empty or malformed input is not learning evidence; ask the learner to retry.
        raise AttemptError("invalid_answer_format", status_code=422)

    at = created_at or utcnow()
    attempt = Attempt(
        user_id=user.id,
        question_id=question.id,
        submitted_answer=(answer or "").strip(),
        is_correct=result.is_correct,
        validation_code=result.code,
        hints_used=bool(hints_used),
        solution_seen=bool(solution_seen),
        confidence=confidence,
        time_spent_seconds=time_spent_seconds,
        suggested_error_type=(
            None
            if result.is_correct
            else suggest_error_type(time_spent_seconds, bool(hints_used), bool(solution_seen))
        ),
        created_at=at,
    )
    db.add(attempt)
    db.flush()

    mapping_skill_ids = [
        row[0]
        for row in db.execute(
            select(QuestionSkill.skill_id).where(QuestionSkill.question_id == question.id)
        ).all()
    ]
    recompute_at = as_utc(now or utcnow())
    updates: list[dict] = []
    for skill_id in mapping_skill_ids:
        recompute_skill_state(db, user.id, skill_id, now=recompute_at)
        state = db.execute(
            select(LearnerSkillState).where(
                LearnerSkillState.user_id == user.id, LearnerSkillState.skill_id == skill_id
            )
        ).scalar_one()
        updates.append(state_view(skill_id, state, recompute_at))

    if commit:
        db.commit()
    return attempt, result, updates

"""Evidence-based mastery baseline (model version: mastery-baseline-v1).

Every number here is a transparent starting rule, not a calibrated scientific model.
The pure function ``estimate_from_events`` does the math; the DB helpers replay attempts.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Iterable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, utcnow
from ..models import Attempt, LearnerSkillState, Question, QuestionSkill, ReviewItem

MODEL_VERSION = "mastery-baseline-v1"

ASSISTANCE_FACTOR = {"none": 1.0, "hint": 0.5, "solution": 0.25}
DIFFICULTY_FACTOR = {1: 0.8, 2: 1.0, 3: 1.1, 4: 1.2}
REVIEW_INTERVALS = (1, 3, 7, 14, 30, 60)
SUFFICIENCY_LIMITED = 1.5
SUFFICIENCY_SUFFICIENT = 3.0
ESTABLISHED_MASTERY = 0.8
REASSESS_AFTER_DAYS = 90

UNASSESSED = "UNASSESSED"
PROVISIONAL = "PROVISIONAL"
DEVELOPING = "DEVELOPING"
ESTABLISHED = "ESTABLISHED"
REQUIRES_REASSESSMENT = "REQUIRES_REASSESSMENT"


@dataclass(frozen=True)
class EvidenceEvent:
    created_at: datetime
    is_correct: bool
    hints_used: bool = False
    solution_seen: bool = False
    difficulty: int = 2
    weight: float = 1.0
    prior_on_question: int = 0

    @property
    def independent(self) -> bool:
        return not self.hints_used and not self.solution_seen

    @property
    def quality(self) -> float:
        """Weight of this attempt as evidence, before skill mapping weight."""
        if self.solution_seen:
            assistance = ASSISTANCE_FACTOR["solution"]
        elif self.hints_used:
            assistance = ASSISTANCE_FACTOR["hint"]
        else:
            assistance = ASSISTANCE_FACTOR["none"]
        repetition = 1.0 / (1.0 + self.prior_on_question)
        difficulty = DIFFICULTY_FACTOR.get(self.difficulty, 1.0)
        return assistance * repetition * difficulty


def sufficiency_for(evidence_mass: float) -> str:
    if evidence_mass >= SUFFICIENCY_SUFFICIENT:
        return "sufficient"
    if evidence_mass >= SUFFICIENCY_LIMITED:
        return "limited"
    return "insufficient"


def effective_status(status: str, last_independent_at: datetime | None, now: datetime) -> str:
    """Apply the staleness rule at read time. Inactivity never changes mastery itself."""
    if status in (DEVELOPING, ESTABLISHED) and last_independent_at is not None:
        if (now - as_utc(last_independent_at)) > timedelta(days=REASSESS_AFTER_DAYS):
            return REQUIRES_REASSESSMENT
    return status


def estimate_from_events(events: Iterable[EvidenceEvent], now: datetime | None = None) -> dict:
    now = now or utcnow()
    ordered = sorted(events, key=lambda e: (as_utc(e.created_at),))
    positive = 0.0
    negative = 0.0
    attempts_count = 0
    correct_count = 0
    independent_attempts = 0
    last_attempt_at: datetime | None = None
    last_independent_at: datetime | None = None

    review: dict | None = None

    for event in ordered:
        at = as_utc(event.created_at)
        q = event.quality * event.weight
        if event.is_correct:
            positive += q
            correct_count += 1
        else:
            negative += q
        attempts_count += 1
        last_attempt_at = at

        if event.independent:
            independent_attempts += 1
            last_independent_at = at
            if review is None:
                if event.is_correct:
                    review = {
                        "stage": 1,
                        "interval_days": REVIEW_INTERVALS[0],
                        "due_at": at + timedelta(days=REVIEW_INTERVALS[0]),
                        "last_reviewed_at": None,
                        "last_independent_correct_at": at,
                    }
            else:
                due = review["due_at"]
                if at >= due:
                    review["last_reviewed_at"] = at
                    if event.is_correct:
                        stage = min(review["stage"] + 1, len(REVIEW_INTERVALS))
                        interval = REVIEW_INTERVALS[stage - 1]
                        review.update(
                            stage=stage,
                            interval_days=interval,
                            due_at=at + timedelta(days=interval),
                            last_independent_correct_at=at,
                        )
                    else:
                        review.update(
                            stage=1,
                            interval_days=REVIEW_INTERVALS[0],
                            due_at=at + timedelta(days=REVIEW_INTERVALS[0]),
                        )
                elif not event.is_correct:
                    # An independent mistake pulls the review back to the start.
                    review.update(
                        stage=1,
                        interval_days=REVIEW_INTERVALS[0],
                        due_at=at + timedelta(days=REVIEW_INTERVALS[0]),
                        last_reviewed_at=at,
                    )

    evidence_mass = positive + negative
    mastery = (positive / evidence_mass) if evidence_mass > 0 else None
    uncertainty = 1.0 / (1.0 + evidence_mass)
    sufficiency = sufficiency_for(evidence_mass)

    if attempts_count == 0:
        status = UNASSESSED
    elif evidence_mass < SUFFICIENCY_LIMITED:
        status = PROVISIONAL
    elif mastery is not None and mastery >= ESTABLISHED_MASTERY:
        status = ESTABLISHED
    else:
        status = DEVELOPING

    status = effective_status(status, last_independent_at, now)

    return {
        "mastery": round(mastery, 4) if mastery is not None else None,
        "evidence_mass": round(evidence_mass, 4),
        "sufficiency": sufficiency,
        "uncertainty": round(uncertainty, 4),
        "status": status,
        "attempts_count": attempts_count,
        "correct_count": correct_count,
        "independent_attempts": independent_attempts,
        "last_attempt_at": last_attempt_at,
        "last_independent_at": last_independent_at,
        "review": review,
        "model_version": MODEL_VERSION,
    }


def collect_events(db: Session, user_id: int, skill_id: int) -> list[EvidenceEvent]:
    rows = db.execute(
        select(Attempt, Question, QuestionSkill)
        .join(Question, Question.id == Attempt.question_id)
        .join(QuestionSkill, QuestionSkill.question_id == Question.id)
        .where(Attempt.user_id == user_id, QuestionSkill.skill_id == skill_id)
        .order_by(Attempt.created_at, Attempt.id)
    ).all()

    prior_counts: dict[int, int] = {}
    events: list[EvidenceEvent] = []
    for attempt, question, mapping in rows:
        prior = prior_counts.get(question.id, 0)
        prior_counts[question.id] = prior + 1
        events.append(
            EvidenceEvent(
                created_at=as_utc(attempt.created_at),
                is_correct=attempt.is_correct,
                hints_used=attempt.hints_used,
                solution_seen=attempt.solution_seen,
                difficulty=question.difficulty,
                weight=mapping.weight,
                prior_on_question=prior,
            )
        )
    return events


def apply_estimate_to_state(state: LearnerSkillState, estimate: dict, now: datetime) -> None:
    state.mastery = estimate["mastery"]
    state.evidence_mass = estimate["evidence_mass"]
    state.sufficiency = estimate["sufficiency"]
    state.uncertainty = estimate["uncertainty"]
    state.status = estimate["status"]
    state.attempts_count = estimate["attempts_count"]
    state.correct_count = estimate["correct_count"]
    state.independent_attempts = estimate["independent_attempts"]
    state.last_attempt_at = estimate["last_attempt_at"]
    state.last_independent_at = estimate["last_independent_at"]
    state.model_version = MODEL_VERSION
    state.updated_at = now


def apply_review_to_item(item: ReviewItem, review: dict | None) -> bool:
    """Returns True if a review row should exist."""
    if review is None:
        return False
    item.stage = review["stage"]
    item.interval_days = review["interval_days"]
    item.due_at = review["due_at"]
    item.last_reviewed_at = review["last_reviewed_at"]
    item.last_independent_correct_at = review["last_independent_correct_at"]
    item.model_version = MODEL_VERSION
    return True


def recompute_skill_state(db: Session, user_id: int, skill_id: int, now: datetime | None = None) -> LearnerSkillState:
    """Recompute one skill state and review item from stored attempts. Attempts are read-only."""
    now = now or utcnow()
    events = collect_events(db, user_id, skill_id)
    estimate = estimate_from_events(events, now=now)

    state = db.execute(
        select(LearnerSkillState).where(
            LearnerSkillState.user_id == user_id, LearnerSkillState.skill_id == skill_id
        )
    ).scalar_one_or_none()
    if state is None:
        state = LearnerSkillState(user_id=user_id, skill_id=skill_id)
        db.add(state)
    apply_estimate_to_state(state, estimate, now)

    item = db.execute(
        select(ReviewItem).where(ReviewItem.user_id == user_id, ReviewItem.skill_id == skill_id)
    ).scalar_one_or_none()
    review = estimate["review"]
    if review is None:
        if item is not None:
            db.delete(item)
    else:
        if item is None:
            item = ReviewItem(user_id=user_id, skill_id=skill_id, model_version=MODEL_VERSION)
            db.add(item)
        apply_review_to_item(item, review)
    db.flush()
    return state


def recompute_all_user(db: Session, user_id: int, now: datetime | None = None) -> int:
    """Rebuild every derived state and review item for a user from the attempt history."""
    now = now or utcnow()
    skill_ids = [
        row[0]
        for row in db.execute(
            select(QuestionSkill.skill_id)
            .join(Question, Question.id == QuestionSkill.question_id)
            .join(Attempt, Attempt.question_id == Question.id)
            .where(Attempt.user_id == user_id)
            .distinct()
        ).all()
    ]
    db.execute(delete(LearnerSkillState).where(LearnerSkillState.user_id == user_id))
    db.execute(delete(ReviewItem).where(ReviewItem.user_id == user_id))
    db.flush()
    for skill_id in skill_ids:
        recompute_skill_state(db, user_id, skill_id, now=now)
    return len(skill_ids)


def blank_state(skill_id: int) -> dict:
    """State for a skill that the learner has never attempted."""
    return {
        "skill_id": skill_id,
        "mastery": None,
        "evidence_mass": 0.0,
        "sufficiency": "insufficient",
        "uncertainty": 1.0,
        "status": UNASSESSED,
        "attempts_count": 0,
        "correct_count": 0,
        "independent_attempts": 0,
        "last_attempt_at": None,
        "last_independent_at": None,
        "model_version": MODEL_VERSION,
    }

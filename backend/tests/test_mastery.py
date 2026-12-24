"""Acceptance rules for evidence, mastery baseline, states and review schedule."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.domain.mastery import (
    DEVELOPING,
    ESTABLISHED,
    MODEL_VERSION,
    PROVISIONAL,
    REQUIRES_REASSESSMENT,
    UNASSESSED,
    EvidenceEvent,
    effective_status,
    estimate_from_events,
)

T0 = datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc)


def ev(days: float = 0, correct: bool = True, **kwargs) -> EvidenceEvent:
    return EvidenceEvent(created_at=T0 + timedelta(days=days), is_correct=correct, **kwargs)


def test_1_skill_without_attempts_is_unassessed_not_weak():
    estimate = estimate_from_events([])
    assert estimate["status"] == UNASSESSED
    assert estimate["mastery"] is None
    assert estimate["evidence_mass"] == 0
    assert estimate["uncertainty"] == 1.0
    assert estimate["sufficiency"] == "insufficient"


def test_2_answer_after_solution_is_weaker_evidence_than_independent_retrieval():
    independent = ev(correct=True, solution_seen=False)
    seen = ev(correct=True, solution_seen=True)
    assert independent.quality == 1.0
    assert seen.quality == 0.25

    independent_est = estimate_from_events([independent])
    seen_est = estimate_from_events([seen])
    assert independent_est["evidence_mass"] > seen_est["evidence_mass"]

    # A wrong answer after seeing the solution also weighs less.
    wrong_independent = estimate_from_events([ev(correct=False)])
    wrong_seen = estimate_from_events([ev(correct=False, solution_seen=True)])
    assert wrong_seen["evidence_mass"] < wrong_independent["evidence_mass"]


def test_hint_reduces_evidence_weight():
    assert ev(correct=True, hints_used=True).quality == 0.5
    assert ev(correct=True, hints_used=True, solution_seen=True).quality == 0.25


def test_3_repeating_same_question_has_diminishing_evidence():
    first = ev(prior_on_question=0)
    second = ev(prior_on_question=1)
    third = ev(prior_on_question=2)
    assert first.quality == 1.0
    assert second.quality == 0.5
    assert third.quality == 1 / 3
    total_three = estimate_from_events([first, second, third])["evidence_mass"]
    assert total_three < 3 * first.quality
    assert estimate_from_events([first])["evidence_mass"] < estimate_from_events([first, second])["evidence_mass"]


def test_4_missed_review_does_not_reduce_mastery():
    events = [ev(0, correct=True, difficulty=3), ev(0, correct=True, difficulty=3)]
    at_start = estimate_from_events(events, now=T0 + timedelta(days=1))
    long_after = estimate_from_events(events, now=T0 + timedelta(days=200))
    assert at_start["mastery"] == long_after["mastery"]
    assert at_start["evidence_mass"] == long_after["evidence_mass"]
    assert at_start["status"] == ESTABLISHED
    # Inactivity never changes mastery; it only asks for a recheck later.
    assert long_after["status"] == REQUIRES_REASSESSMENT


def test_review_schedule_moves_on_success_and_never_penalises_missed_due_date():
    events = [ev(0, correct=True)]
    est = estimate_from_events(events, now=T0 + timedelta(days=30))
    review = est["review"]
    assert review["stage"] == 1
    assert review["interval_days"] == 1
    assert review["due_at"] == T0 + timedelta(days=1)
    # A correct attempt after a long gap advances only one stage.
    events.append(ev(30, correct=True))
    est = estimate_from_events(events, now=T0 + timedelta(days=31))
    assert est["review"]["stage"] == 2
    assert est["review"]["interval_days"] == 3
    assert est["review"]["due_at"] == T0 + timedelta(days=33)


def test_review_wrong_answer_restarts_interval_and_hint_does_not_move_schedule():
    events = [ev(0, correct=True), ev(1, correct=True)]  # stage 2, due day 4
    est = estimate_from_events(events, now=T0 + timedelta(days=2))
    assert est["review"]["stage"] == 2
    assert est["review"]["due_at"] == T0 + timedelta(days=4)

    hint_attempt = ev(1.5, correct=True, hints_used=True)
    est_hint = estimate_from_events(events + [hint_attempt], now=T0 + timedelta(days=2))
    assert est_hint["review"]["due_at"] == est["review"]["due_at"]
    assert est_hint["review"]["stage"] == est["review"]["stage"]

    wrong = ev(4, correct=False)
    est_wrong = estimate_from_events(events + [wrong], now=T0 + timedelta(days=4))
    assert est_wrong["review"]["stage"] == 1
    assert est_wrong["review"]["interval_days"] == 1
    assert est_wrong["review"]["due_at"] == T0 + timedelta(days=5)


def test_5_difficulty_affects_evidence_value():
    easy = estimate_from_events([ev(correct=True, difficulty=1)])
    hard = estimate_from_events([ev(correct=True, difficulty=4)])
    assert hard["evidence_mass"] > easy["evidence_mass"]
    assert easy["evidence_mass"] == 0.8
    assert hard["evidence_mass"] == 1.2


def test_6_single_mistake_does_not_create_a_confident_low_rating():
    estimate = estimate_from_events([ev(correct=False, difficulty=2)])
    assert estimate["status"] == PROVISIONAL
    assert estimate["sufficiency"] == "insufficient"
    assert estimate["mastery"] == 0.0
    assert estimate["evidence_mass"] < 1.5
    # Mastery is an estimate with low confidence, not a verdict.
    assert estimate["uncertainty"] > 0.4


def test_status_progression():
    one = estimate_from_events([ev(0, correct=True, difficulty=2)], now=T0 + timedelta(days=1))
    assert one["status"] == PROVISIONAL
    assert one["sufficiency"] == "insufficient"

    two = estimate_from_events(
        [ev(0, correct=True, difficulty=2), ev(0, correct=False, difficulty=2)],
        now=T0 + timedelta(days=1),
    )
    assert two["sufficiency"] == "limited"
    assert two["mastery"] == 0.5
    assert two["status"] == DEVELOPING

    strong = estimate_from_events(
        [
            ev(0, correct=True, difficulty=2),
            ev(0, correct=True, difficulty=2),
            ev(0, correct=True, difficulty=2),
        ],
        now=T0 + timedelta(days=1),
    )
    assert strong["mastery"] > 0.99
    assert strong["sufficiency"] == "sufficient"
    assert strong["status"] == ESTABLISHED


def test_effective_status_requires_reassessment_only_after_90_days_of_inactivity():
    last = T0
    assert effective_status(ESTABLISHED, last, T0 + timedelta(days=89)) == ESTABLISHED
    assert effective_status(ESTABLISHED, last, T0 + timedelta(days=91)) == REQUIRES_REASSESSMENT
    assert effective_status(DEVELOPING, last, T0 + timedelta(days=91)) == REQUIRES_REASSESSMENT
    assert effective_status(PROVISIONAL, last, T0 + timedelta(days=200)) == PROVISIONAL
    assert effective_status(UNASSESSED, None, T0) == UNASSESSED


def test_recalculate_from_history_preserves_attempts_and_reproduces_state(session_factory):
    from sqlalchemy import func, select

    from app.domain.mastery import recompute_all_user
    from app.models import Attempt, LearnerSkillState, Question, User
    from app.services.attempt_service import record_attempt

    with session_factory() as db:
        from app.core.security import hash_password

        user = User(email="recalc@example.com", password_hash=hash_password("password123"), name="Тест")
        db.add(user)
        db.commit()

        skill_id = db.execute(
            select(Question.id, Question.external_key).where(Question.external_key == "math-proto-0")
        ).one()
        question = db.get(Question, skill_id[0])
        record_attempt(db, user, question, answer="0,75", created_at=T0, now=T0)
        record_attempt(db, user, question, answer="0,75", created_at=T0 + timedelta(days=1), now=T0 + timedelta(days=1))
        record_attempt(db, user, question, answer="0,5", created_at=T0 + timedelta(days=2), now=T0 + timedelta(days=2))

        attempts_before = db.execute(select(func.count(Attempt.id)).where(Attempt.user_id == user.id)).scalar_one()
        state_before = db.execute(
            select(LearnerSkillState).where(LearnerSkillState.user_id == user.id)
        ).scalar_one()
        snapshot = (state_before.mastery, state_before.evidence_mass, state_before.status, state_before.attempts_count)

        count = recompute_all_user(db, user.id, now=T0 + timedelta(days=2))
        db.commit()

        attempts_after = db.execute(select(func.count(Attempt.id)).where(Attempt.user_id == user.id)).scalar_one()
        state_after = db.execute(
            select(LearnerSkillState).where(LearnerSkillState.user_id == user.id)
        ).scalar_one()
        assert attempts_before == attempts_after == 3
        assert count == 1
        assert (state_after.mastery, state_after.evidence_mass, state_after.status, state_after.attempts_count) == snapshot
        assert state_after.model_version == MODEL_VERSION
        assert state_after.independent_attempts == 3

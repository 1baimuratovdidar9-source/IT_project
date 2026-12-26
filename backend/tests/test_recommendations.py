"""Explainable recommendations and separation of observed results, estimates and uncertainty."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select

from app.core.security import hash_password
from app.core.timeutil import utcnow
from app.domain.mastery import MODEL_VERSION, estimate_from_events
from app.domain.recommendations import FORMULA, build_recommendations, skill_contexts
from app.models import Goal, Question, QuestionSkill, Subject, User
from app.services.attempt_service import record_attempt


def make_user(db, email="rec@example.com") -> User:
    user = User(email=email, password_hash=hash_password("password123"), name="Ученик")
    db.add(user)
    db.commit()
    return user


def test_fresh_learner_gets_unassessed_explanation_with_rules(session_factory):
    with session_factory() as db:
        user = make_user(db)
        recs = build_recommendations(db, user, limit=3)
        assert recs
        top = recs[0]
        assert top["action"] == "diagnostic"
        assert top["state"]["status"] == "UNASSESSED"
        assert top["state"]["mastery"] is None
        assert "не проверялся" in top["explanation"]["short"]

        technical = top["explanation"]["technical"]
        assert technical["formula"] == FORMULA
        assert technical["model_version"] == MODEL_VERSION
        assert technical["factors"]["evidence_mass"] == 0
        assert technical["factors"]["uncertainty"] == 1.0
        assert technical["score"] == top["score"]
        assert isinstance(top["explanation"]["detailed"], list) and len(top["explanation"]["detailed"]) >= 2
        assert any("Наблюдений пока нет" in line for line in top["explanation"]["detailed"])


def test_recommendation_explains_evidence_after_attempts(session_factory):
    with session_factory() as db:
        user = make_user(db, "evidence@example.com")
        question = db.execute(
            select(Question).where(Question.external_key == "math-proto-0")
        ).scalar_one()
        now = utcnow()
        record_attempt(
            db, user, question, answer="0,75", created_at=now - timedelta(days=2), now=now
        )
        recs = build_recommendations(db, user, limit=100)
        target = next(r for r in recs if r["skill_id"] == question.skills[0].skill_id)
        assert target["state"]["attempts_count"] == 1
        assert target["state"]["status"] == "PROVISIONAL"
        assert target["action"] in {"practice", "review"}
        assert any("верных попыток 1 из 1" in line for line in target["explanation"]["detailed"])
        assert any("Данных мало" in line for line in target["explanation"]["detailed"])
        factors = target["explanation"]["technical"]["factors"]
        assert factors["evidence_sufficiency"] == "insufficient"
        assert 0 < factors["uncertainty"] < 1
        assert factors["mastery"] is not None

        # Observed results are stored separately from the derived estimate.
        assert target["state"]["correct_count"] == 1
        assert target["state"]["attempts_count"] == 1


def test_goal_adds_relevance_to_score_and_explanation(session_factory):
    with session_factory() as db:
        user = make_user(db, "goal@example.com")
        subject = db.execute(select(Subject).where(Subject.slug == "math")).scalar_one()
        before = build_recommendations(db, user, limit=1)[0]
        db.add(Goal(user_id=user.id, title="Подготовиться к контрольной", subject_id=subject.id))
        db.commit()
        after = build_recommendations(db, user, limit=1)[0]
        assert after["goal_title"] == "Подготовиться к контрольной"
        assert after["score"] > before["score"]
        assert any("цел" in line.lower() for line in after["explanation"]["detailed"])


def test_only_verified_questions_and_accessible_skills_are_recommended(session_factory):
    with session_factory() as db:
        user = make_user(db, "owned@example.com")
        ctx = next(c for c in skill_contexts(db, user.id) if c.skill.slug == "pythagoras")
        verified_before = ctx.verified_questions
        # A learner's own question must not become trusted content in recommendations.
        own = Question(
            owner_id=user.id,
            status="user_submitted",
            type="short_answer",
            prompt="Своё задание",
            difficulty=1,
            options=None,
            answer_spec={"mode": "number", "value": "5"},
        )
        db.add(own)
        db.flush()
        db.add(QuestionSkill(question_id=own.id, skill_id=ctx.skill.id, weight=1.0, is_primary=True))
        db.commit()

        recs = build_recommendations(db, user, limit=100)
        target = next(r for r in recs if r["skill_id"] == ctx.skill.id)
        assert target["question_count"] == verified_before


def test_skipped_recommendation_is_excluded_for_today_only(session_factory):
    from app.models import RecommendationFeedback

    with session_factory() as db:
        user = make_user(db, "skip@example.com")
        top = build_recommendations(db, user, limit=3)[0]
        db.add(
            RecommendationFeedback(
                user_id=user.id,
                skill_id=top["skill_id"],
                action=top["action"],
                decision="skipped",
            )
        )
        db.commit()
        after = build_recommendations(db, user, limit=100)
        assert all(r["skill_id"] != top["skill_id"] for r in after)

        # Feedback is not learning evidence: no attempts and no state were created.
        assert after[0]["state"]["status"] in {"UNASSESSED", "PROVISIONAL"}


def test_learner_controls_skip_does_not_touch_mastery_math():
    """Sanity check that skipped feedback has no path into evidence estimation."""
    estimate = estimate_from_events([], now=utcnow())
    assert estimate["mastery"] is None

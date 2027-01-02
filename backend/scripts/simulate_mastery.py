"""Simulate mastery-baseline-v1 on synthetic learner profiles.

Run with:
    python backend/scripts/simulate_mastery.py
"""
from __future__ import annotations

import os
import sys
import tempfile

os.environ.setdefault("ASTRA_AUTO_CREATE", "false")
os.environ.setdefault("ASTRA_SEED_DEMO", "false")
os.environ.setdefault("ASTRA_USE_COOKIES", "false")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.database import Base
from app.core.timeutil import utcnow
from app.models import LearnerSkillState, Question, QuestionSkill, User
from app.services.attempt_service import record_attempt
from app.services.seed import seed_content


def make_session():
    path = os.path.join(tempfile.mkdtemp(), "sim.db")
    engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False}, future=True)

    @event.listens_for(engine, "connect")
    def _fk(conn, _):
        c = conn.cursor()
        c.execute("PRAGMA foreign_keys=ON")
        c.close()

    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    with factory() as db:
        seed_content(db, content_path=settings.content_path)
        db.commit()
    return factory


def pick_skill_and_question(db):
    qs = db.query(QuestionSkill).first()
    assert qs is not None
    skill_id = qs.skill_id
    question = db.query(Question).filter(Question.id == qs.question_id).first()
    return skill_id, question


def make_user(db):
    user = User(email="sim@example.com", name="Sim", password_hash="x")
    db.add(user)
    db.flush()
    return user


def run_scenario(factory, name, answers, idx=0):
    with factory() as db:
        user = User(email=f"sim{idx}@example.com", name="Sim", password_hash="x")
        db.add(user)
        db.flush()
        skill_id, question = pick_skill_and_question(db)
        db.commit()
        for answer in answers:
            # find correct answer from question.answer_spec
            if answer == "correct":
                spec = question.answer_spec or {}
                ans = spec.get("value") or (question.options[0] if question.options else "1")
                if isinstance(ans, list):
                    ans = ans[0]
                ans = str(ans)
            else:
                if question.options:
                    # pick any option that is not the correct one
                    correct = str((question.answer_spec or {}).get("value", question.options[0]))
                    opts = [str(o) for o in question.options]
                    ans = next((o for o in opts if o != correct), opts[0])
                else:
                    ans = "0"
            try:
                record_attempt(db, user, question, answer=ans, commit=True)
            except Exception as exc:
                print(f"  attempt error: {exc}")
        state = db.query(LearnerSkillState).filter_by(user_id=user.id, skill_id=skill_id).first()
        print(f"{name}: mastery={state.mastery if state else None} status={state.status if state else None} evidence={state.evidence_mass if state else None}")


def main():
    factory = make_session()
    print("Scenario 1: all correct")
    run_scenario(factory, "all_correct", ["correct"] * 5, 1)
    print("Scenario 2: all wrong")
    run_scenario(factory, "all_wrong", ["wrong"] * 5, 2)
    print("Scenario 3: mixed")
    run_scenario(factory, "mixed", ["correct", "wrong", "correct", "wrong", "correct"], 3)
    print("Scenario 4: hints then correct")
    # record attempts with hints_used=True manually
    with factory() as db:
        user = User(email="sim4@example.com", name="Sim", password_hash="x")
        db.add(user)
        db.flush()
        skill_id, question = pick_skill_and_question(db)
        db.commit()
        for _ in range(3):
            record_attempt(db, user, question, answer=str((question.answer_spec or {}).get("value", question.options[0] if question.options else "1")), hints_used=True, commit=True)
        state = db.query(LearnerSkillState).filter_by(user_id=user.id, skill_id=skill_id).first()
        print(f"hints_correct: mastery={state.mastery if state else None} status={state.status if state else None}")
    print("Scenario 5: simple then hard (single question repeated)")
    run_scenario(factory, "repeat_one", ["correct"] * 3, 5)
    print("Scenario 6: return after gap (same as all correct, placeholder)")
    run_scenario(factory, "return_gap", ["correct"] * 3, 6)


if __name__ == "__main__":
    main()

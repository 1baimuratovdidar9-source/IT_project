"""Adaptive daily session: review -> weak spots -> new step -> check.

The session is computed from existing data on request. It never changes mastery by itself:
mastery is still derived only from recorded attempts.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, iso, utcnow
from ..models import LearnerSkillState, ReviewItem, User
from ..services.localization import translator
from ..services.question_access import practice_queue, serialize_question
from .mastery import ESTABLISHED, effective_status
from .recommendations import ACTION_REVIEW, build_recommendations, skill_contexts, skipped_today

SESSION_LIMIT = 6


def _reason(step: str, lang: str) -> str:
    texts = {
        "review": ("Review: it is time to revisit this skill.", "Повторение: пора вернуться к этому навыку."),
        "new": ("New step: a first step in this skill.", "Новый шаг: первое знакомство с навыком."),
        "check": ("Check: make sure the knowledge is still there.", "Проверка: убедимся, что знание сохранилось."),
    }
    en_text, ru_text = texts.get(step, ("Practice: the skill needs practice.", "Практика: навыку нужна тренировка."))
    return en_text if lang == "en" else ru_text


def today_session(
    db: Session,
    user: User,
    now: datetime | None = None,
    limit: int = SESSION_LIMIT,
) -> dict:
    now = as_utc(now or utcnow())
    contexts = skill_contexts(db, user.id)
    if not contexts:
        return {"date": now.date().isoformat(), "items": [], "generated_at": iso(now)}

    tr = translator(user)
    context_by_id = {c.skill.id: c for c in contexts}
    skill_ids = list(context_by_id)
    skipped = skipped_today(db, user.id, now)

    states = {
        st.skill_id: st
        for st in db.execute(
            select(LearnerSkillState).where(
                LearnerSkillState.user_id == user.id, LearnerSkillState.skill_id.in_(skill_ids)
            )
        ).scalars()
    }
    due = [
        review
        for review in db.execute(
            select(ReviewItem).where(ReviewItem.user_id == user.id, ReviewItem.skill_id.in_(skill_ids))
        ).scalars()
        if review.skill_id not in skipped and as_utc(review.due_at) <= now
    ]
    due.sort(key=lambda review: as_utc(review.due_at))

    used_questions: set[int] = set()
    used_skills: set[int] = set()
    items: list[dict] = []

    def add_item(step: str, skill_id: int, reason: str) -> bool:
        if len(items) >= limit or skill_id in used_skills or skill_id not in context_by_id:
            return False
        ctx = context_by_id[skill_id]
        question = next(
            (
                candidate
                for candidate in practice_queue(db, user, skill_id, count=5, source="verified")
                if candidate.id not in used_questions
            ),
            None,
        )
        if question is None:
            return False
        used_questions.add(question.id)
        used_skills.add(skill_id)
        items.append(
            {
                "step": step,
                "reason": reason,
                "skill_id": skill_id,
                "skill_title": tr.skill_title(ctx.skill),
                "topic_title": tr.topic_title(ctx.topic),
                "question": serialize_question(question, db, include_answer=False, tr=tr),
            }
        )
        return True

    # 1. Review: due reviews, most overdue first.
    added = 0
    for review in due:
        if added >= 2 or len(items) >= limit:
            break
        if add_item("review", review.skill_id, _reason("review", tr.lang)):
            added += 1

    # 2. Weak spots: recommendations that are not reviews.
    added = 0
    for rec in build_recommendations(db, user, limit=12, now=now):
        if added >= 2 or len(items) >= limit:
            break
        if rec["action"] == ACTION_REVIEW:
            continue
        if add_item("weak", rec["skill_id"], rec["explanation"]["short"]):
            added += 1

    # 3. New step: a skill that has not been attempted yet.
    for ctx in contexts:
        if len(items) >= limit:
            break
        state = states.get(ctx.skill.id)
        if ctx.skill.id in skipped or ctx.skill.id in used_skills:
            continue
        if state is None or state.attempts_count == 0:
            if add_item("new", ctx.skill.id, _reason("new", tr.lang)):
                break

    # 4. Check: a skill that was established before.
    for ctx in contexts:
        if len(items) >= limit:
            break
        state = states.get(ctx.skill.id)
        if state is None or ctx.skill.id in skipped or ctx.skill.id in used_skills:
            continue
        if effective_status(state.status, state.last_independent_at, now) == ESTABLISHED:
            if add_item("check", ctx.skill.id, _reason("check", tr.lang)):
                break

    return {
        "date": now.date().isoformat(),
        "items": items,
        "generated_at": iso(now),
    }

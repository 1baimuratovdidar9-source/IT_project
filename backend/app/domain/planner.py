"""Today plan: due reviews plus top recommendations, minus what the learner skipped today."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, iso, utcnow
from ..models import Goal, ReviewItem, Subject, Topic, User
from ..services.localization import translator
from .mastery import effective_status
from .recommendations import (
    ACTION_REVIEW,
    build_recommendations,
    skill_contexts,
    skipped_today,
)


def today_plan(db: Session, user: User, now: datetime | None = None) -> dict:
    now = as_utc(now or utcnow())
    tr = translator(user)
    contexts = {c.skill.id: c for c in skill_contexts(db, user.id)}
    skipped = skipped_today(db, user.id, now)

    reviews: list[dict] = []
    if contexts:
        rows = db.execute(
            select(ReviewItem).where(
                ReviewItem.user_id == user.id, ReviewItem.skill_id.in_(list(contexts.keys()))
            )
        ).scalars()
        for item in rows:
            if item.skill_id in skipped:
                continue
            due_at = as_utc(item.due_at)
            if due_at > now:
                continue
            ctx = contexts[item.skill_id]
            reviews.append(
                {
                    "skill_id": item.skill_id,
                    "skill_title": tr.skill_title(ctx.skill),
                    "topic_title": tr.topic_title(ctx.topic),
                    "action": ACTION_REVIEW,
                    "due_at": iso(due_at),
                    "overdue_days": int(max(0, (now - due_at).total_seconds() // 86400)),
                    "interval_days": item.interval_days,
                    "stage": item.stage,
                    "question_count": ctx.verified_questions,
                }
            )
    reviews.sort(key=lambda x: x["due_at"] or "")
    reviews = reviews[:3]

    review_skill_ids = {r["skill_id"] for r in reviews}
    recommendations = [
        rec
        for rec in build_recommendations(db, user, limit=6, now=now)
        if rec["skill_id"] not in review_skill_ids
    ][:3]

    goals_rows = db.execute(
        select(Goal, Subject)
        .outerjoin(Subject, Subject.id == Goal.subject_id)
        .where(Goal.user_id == user.id, Goal.status == "active")
        .order_by(Goal.created_at)
    ).all()
    goals = [
        {
            "id": goal.id,
            "title": goal.title,
            "subject_id": goal.subject_id,
            "subject_title": tr.subject_title(subject) if subject is not None else None,
            "target_date": goal.target_date.isoformat() if goal.target_date else None,
            "status": goal.status,
        }
        for goal, subject in goals_rows
    ]

    return {
        "date": now.date().isoformat(),
        "reviews": reviews,
        "recommendations": recommendations,
        "goals": goals,
        "generated_at": iso(now),
    }


def focus_skill_topic(db: Session, topic_id: int) -> Topic | None:
    return db.get(Topic, topic_id)

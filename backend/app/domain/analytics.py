"""Read-only analytics: observed history, estimated states and uncertainty stay separate."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, iso, utcnow
from ..models import (
    Attempt,
    Concept,
    LearnerSkillState,
    Question,
    QuestionSkill,
    Skill,
    SkillGroup,
    Subject,
    Topic,
    User,
)
from ..services.localization import translator
from .mastery import blank_state, effective_status
from .recommendations import accessible_subject_filter, build_recommendations, skill_contexts


def _day_start(day) -> datetime:
    return datetime.combine(day, time.min, tzinfo=timezone.utc)


def overview(db: Session, user: User, days: int = 14, now: datetime | None = None) -> dict:
    now = as_utc(now or utcnow())
    today = now.date()
    tr = translator(user)

    attempt_rows = db.execute(
        select(Attempt, Question.id, Question.prompt, Question.difficulty, Question.external_key)
        .join(Question, Question.id == Attempt.question_id)
        .where(Attempt.user_id == user.id)
        .order_by(Attempt.created_at.desc(), Attempt.id.desc())
    ).all()

    total = len(attempt_rows)
    correct = sum(1 for row in attempt_rows if row[0].is_correct)
    active_days = {as_utc(row[0].created_at).date() for row in attempt_rows}

    contexts = skill_contexts(db, user.id)
    context_by_skill = {c.skill.id: c for c in contexts}
    contexts_all_ids = [c.skill.id for c in contexts]

    states_rows = list(
        db.execute(
            select(LearnerSkillState).where(
                LearnerSkillState.user_id == user.id,
                LearnerSkillState.skill_id.in_(contexts_all_ids) if contexts_all_ids else False,
            )
        ).scalars()
    )
    states = {st.skill_id: st for st in states_rows}

    def state_data(skill_id: int) -> dict:
        st = states.get(skill_id)
        if st is None:
            return blank_state(skill_id)
        return {
            "mastery": st.mastery,
            "evidence_mass": st.evidence_mass,
            "sufficiency": st.sufficiency,
            "uncertainty": st.uncertainty,
            "status": effective_status(st.status, st.last_independent_at, now),
            "attempts_count": st.attempts_count,
            "correct_count": st.correct_count,
            "independent_attempts": st.independent_attempts,
            "last_attempt_at": st.last_attempt_at,
            "last_independent_at": st.last_independent_at,
        }

    total_skills = len(contexts)
    assessed = [c for c in contexts if state_data(c.skill.id)["attempts_count"] > 0]

    status_counts: dict[str, int] = defaultdict(int)
    for ctx in contexts:
        status_counts[state_data(ctx.skill.id)["status"]] += 1

    # Aggregates by subject and topic. Unassessed skills are never counted as zero.
    by_subject: dict[int, dict] = {}
    by_topic: dict[int, dict] = {}
    for ctx in contexts:
        data = state_data(ctx.skill.id)
        for bucket, key, title in (
            (by_subject, ctx.subject.id, tr.subject_title(ctx.subject)),
            (by_topic, ctx.topic.id, tr.topic_title(ctx.topic)),
        ):
            entry = bucket.setdefault(
                key,
                {
                    "id": key,
                    "title": title,
                    "subject_id": ctx.subject.id,
                    "subject_title": tr.subject_title(ctx.subject),
                    "skills_total": 0,
                    "skills_assessed": 0,
                    "mastery_sum": 0.0,
                    "mastery_count": 0,
                },
            )
            entry["skills_total"] += 1
            if data["attempts_count"] > 0:
                entry["skills_assessed"] += 1
                if data["mastery"] is not None:
                    entry["mastery_sum"] += data["mastery"]
                    entry["mastery_count"] += 1

    def finish(bucket: dict[int, dict]) -> list[dict]:
        result = []
        for entry in bucket.values():
            count = entry["mastery_count"]
            result.append(
                {
                    "id": entry["id"],
                    "title": entry["title"],
                    "subject_id": entry["subject_id"],
                    "subject_title": entry["subject_title"],
                    "skills_total": entry["skills_total"],
                    "skills_assessed": entry["skills_assessed"],
                    "coverage": round(entry["skills_assessed"] / entry["skills_total"], 3)
                    if entry["skills_total"]
                    else 0.0,
                    "avg_mastery": round(entry["mastery_sum"] / count, 4) if count else None,
                }
            )
        return result

    topics_list = sorted(finish(by_topic), key=lambda x: (x["subject_id"], x["id"]))
    subjects_list = finish(by_subject)

    # Attempts per day for the requested window.
    window_start = _day_start(today - timedelta(days=days - 1))
    per_day: dict[str, dict] = {}
    for offset in range(days):
        day = today - timedelta(days=days - 1 - offset)
        per_day[day.isoformat()] = {"date": day.isoformat(), "attempts": 0, "correct": 0}
    for attempt, *_ in attempt_rows:
        at = as_utc(attempt.created_at)
        if at >= window_start:
            key = at.date().isoformat()
            if key in per_day:
                per_day[key]["attempts"] += 1
                if attempt.is_correct:
                    per_day[key]["correct"] += 1

    # Recent attempts with primary skill title.
    primary_titles: dict[int, str] = {}
    question_ids = [row[1] for row in attempt_rows[:15]]
    if question_ids:
        mapping_rows = db.execute(
            select(QuestionSkill.question_id, Skill.title, QuestionSkill.is_primary, Skill.slug)
            .join(Skill, Skill.id == QuestionSkill.skill_id)
            .where(QuestionSkill.question_id.in_(question_ids))
            .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
        ).all()
        for qid, title, _primary, slug in mapping_rows:
            primary_titles.setdefault(qid, tr.skill_title_by_slug(slug, title))

    recent = []
    for attempt, qid, prompt, difficulty, external_key in attempt_rows[:15]:
        recent.append(
            {
                "id": attempt.id,
                "question_id": qid,
                "prompt": tr.question_text(external_key, prompt),
                "skill_title": primary_titles.get(qid, ""),
                "is_correct": attempt.is_correct,
                "hints_used": attempt.hints_used,
                "solution_seen": attempt.solution_seen,
                "difficulty": difficulty,
                "created_at": iso(attempt.created_at),
                "submitted_answer": attempt.submitted_answer,
            }
        )

    needing_attention = [
        {
            "skill_id": rec["skill_id"],
            "skill_title": rec["skill_title"],
            "topic_title": rec["topic_title"],
            "action": rec["action"],
            "mastery": rec["state"]["mastery"],
            "status": rec["state"]["status"],
            "evidence_mass": rec["state"]["evidence_mass"],
            "explanation_short": rec["explanation"]["short"],
        }
        for rec in build_recommendations(db, user, limit=5, now=now)
    ]

    # Current streak: consecutive active days ending today (or yesterday).
    streak_cursor = today if today in active_days else today - timedelta(days=1)
    active_streak = 0
    while streak_cursor in active_days:
        active_streak += 1
        streak_cursor -= timedelta(days=1)

    # Fixed 120-day history for the active-day strip. The count gives the colour shade.
    attempt_counts: dict = defaultdict(int)
    for attempt, *_ in attempt_rows:
        attempt_counts[as_utc(attempt.created_at).date()] += 1
    active_history = []
    for offset in range(120):
        day = today - timedelta(days=119 - offset)
        active_history.append(
            {"date": day.isoformat(), "active": day in active_days, "attempts": attempt_counts.get(day, 0)}
        )

    return {
        "observed": {
            "attempts_total": total,
            "correct_total": correct,
            "accuracy": round(correct / total, 4) if total else None,
            "active_days": len(active_days),
            "active_streak": active_streak,
            "active_history": active_history,
            "last_attempt_at": iso(as_utc(attempt_rows[0][0].created_at)) if attempt_rows else None,
        },
        "estimated": {
            "model_version": states_rows[0].model_version if states_rows else "mastery-baseline-v1",
            "skills_total": total_skills,
            "skills_assessed": len(assessed),
            "evidence_coverage": round(len(assessed) / total_skills, 3) if total_skills else 0.0,
            "status_counts": dict(status_counts),
        },
        "subjects": subjects_list,
        "topics": topics_list,
        "activity": [per_day[key] for key in sorted(per_day)],
        "recent_attempts": recent,
        "needing_attention": needing_attention,
    }

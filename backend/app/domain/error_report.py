"""Error report: how often each reason appears, by week and in recent mistakes."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, iso, utcnow
from ..models import Attempt, Question, QuestionSkill, Skill, User
from ..services.localization import correct_answer_text, translator
from .errors import ERROR_TYPE_CODES

UNCLASSIFIED = "unknown"
REPORT_CODES = (*ERROR_TYPE_CODES, UNCLASSIFIED)
WEEKS = 8


def _week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def errors_report(
    db: Session,
    user: User,
    error_type: str | None = None,
    limit: int = 20,
    now: datetime | None = None,
) -> dict:
    now = as_utc(now or utcnow())
    today = now.date()
    tr = translator(user)

    rows = db.execute(
        select(Attempt, Question)
        .join(Question, Question.id == Attempt.question_id)
        .where(Attempt.user_id == user.id, Attempt.is_correct.is_(False))
        .order_by(Attempt.created_at.desc(), Attempt.id.desc())
    ).all()

    def code_of(attempt: Attempt) -> str:
        return attempt.error_type if attempt.error_type in ERROR_TYPE_CODES else UNCLASSIFIED

    counts: dict[str, int] = defaultdict(int)
    for attempt, _question in rows:
        counts[code_of(attempt)] += 1

    week_starts = [_week_start(today) - timedelta(days=7 * offset) for offset in range(WEEKS - 1, -1, -1)]
    weeks: dict[date, dict[str, int]] = {start: {code: 0 for code in REPORT_CODES} for start in week_starts}
    for attempt, _question in rows:
        bucket = weeks.get(_week_start(as_utc(attempt.created_at).date()))
        if bucket is not None:
            bucket[code_of(attempt)] += 1

    weeks_out = [
        {
            "week_start": start.isoformat(),
            "total": sum(weeks[start].values()),
            "counts": {code: count for code, count in weeks[start].items() if count},
        }
        for start in week_starts
    ]

    filtered = rows
    if error_type:
        filtered = (
            [(attempt, question) for attempt, question in rows if code_of(attempt) == error_type]
            if error_type in REPORT_CODES
            else []
        )

    recent_rows = filtered[: max(1, min(limit, 100))]
    question_ids = [question.id for _attempt, question in recent_rows]
    skill_titles: dict[int, str] = {}
    if question_ids:
        mapping = db.execute(
            select(QuestionSkill.question_id, Skill.title, Skill.slug)
            .join(Skill, Skill.id == QuestionSkill.skill_id)
            .where(QuestionSkill.question_id.in_(question_ids))
            .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
        ).all()
        for qid, title, slug in mapping:
            skill_titles.setdefault(qid, tr.skill_title_by_slug(slug, title))

    recent = []
    for attempt, question in recent_rows:
        recent.append(
            {
                "id": attempt.id,
                "question_id": question.id,
                "prompt": tr.question(question)["prompt"],
                "skill_title": skill_titles.get(question.id, ""),
                "submitted_answer": attempt.submitted_answer,
                "correct_answer": correct_answer_text(question, tr),
                "error_type": code_of(attempt),
                "error_note": attempt.error_note,
                "created_at": iso(attempt.created_at),
            }
        )

    return {
        "total_wrong": len(rows),
        "total_classified": len(rows) - counts.get(UNCLASSIFIED, 0),
        "types": [{"code": code, "count": counts.get(code, 0)} for code in REPORT_CODES],
        "weeks": weeks_out,
        "recent": recent,
    }

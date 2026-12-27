"""Question access rules, serialization and practice queue."""
from __future__ import annotations

from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, iso, utcnow
from ..domain.validators import build_numeric_choices
from ..models import (
    Attempt,
    Concept,
    Question,
    QuestionSkill,
    Skill,
    SkillGroup,
    Subject,
    Topic,
    User,
)

AVAILABLE_FILTER = lambda user: or_(Question.status == "verified", Question.owner_id == user.id)


def get_question(db: Session, question_id: int) -> Question:
    question = db.get(Question, question_id)
    if question is None:
        raise HTTPException(status_code=404, detail="question_not_found")
    return question


def can_access(question: Question, user: User) -> bool:
    return question.status == "verified" or question.owner_id == user.id


def get_accessible_question(db: Session, question_id: int, user: User) -> Question:
    question = get_question(db, question_id)
    if not can_access(question, user):
        raise HTTPException(status_code=404, detail="question_not_found")
    return question


def skill_subject_row(db: Session, skill_id: int):
    """Return (Skill, SkillGroup, Concept, Topic, Subject) or None."""
    return db.execute(
        select(Skill, SkillGroup, Concept, Topic, Subject)
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(Skill.id == skill_id)
    ).first()


def require_accessible_skill(db: Session, skill_id: int, user: User):
    row = skill_subject_row(db, skill_id)
    if row is None:
        raise HTTPException(status_code=404, detail="skill_not_found")
    _skill, _group, _concept, _topic, subject = row
    if not (subject.is_builtin or subject.owner_id == user.id):
        raise HTTPException(status_code=404, detail="skill_not_found")
    return row


def serialize_question(
    question: Question, db: Session, include_answer: bool = False, tr=None
) -> dict:
    mapping_rows = db.execute(
        select(QuestionSkill, Skill.title, Skill.slug)
        .join(Skill, Skill.id == QuestionSkill.skill_id)
        .where(QuestionSkill.question_id == question.id)
        .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
    ).all()
    localized = tr.question(question) if tr is not None else None
    choices = build_numeric_choices(
        question.type, question.answer_spec, question.external_key or question.id
    )
    if tr is not None and tr.en:
        choices = [choice.replace(",", ".") for choice in choices]
    data = {
        "id": question.id,
        "owner_id": question.owner_id,
        "status": question.status,
        "type": question.type,
        "prompt": localized["prompt"] if localized else question.prompt,
        "hint": localized["hint"] if localized else (question.hint or ""),
        "options": localized["options"] if localized else (question.options or []),
        "choices": choices,
        "difficulty": question.difficulty,
        "language": tr.lang if tr is not None else question.language,
        "skills": [
            {
                "skill_id": mapping.skill_id,
                "skill_title": tr.skill_title_by_slug(slug, title) if tr is not None else title,
                "weight": mapping.weight,
                "is_primary": mapping.is_primary,
            }
            for mapping, title, slug in mapping_rows
        ],
        "created_at": iso(question.created_at),
    }
    if include_answer:
        data["explanation"] = localized["explanation"] if localized else question.explanation
        data["answer_spec"] = question.answer_spec
    return data


def question_attempts_count(db: Session, question_id: int) -> int:
    return int(
        db.execute(
            select(func.count(Attempt.id)).where(Attempt.question_id == question_id)
        ).scalar_one()
    )


def practice_queue(
    db: Session,
    user: User,
    skill_id: int,
    count: int = 5,
    source: str = "verified",
) -> list[Question]:
    require_accessible_skill(db, skill_id, user)
    if source == "mine":
        source_filter = and_(Question.owner_id == user.id, Question.status == "user_submitted")
    elif source == "all":
        source_filter = AVAILABLE_FILTER(user)
    else:
        source_filter = Question.status == "verified"

    attempt_count = func.count(Attempt.id)
    last_attempt = func.max(Attempt.created_at)
    rows = db.execute(
        select(Question)
        .join(QuestionSkill, QuestionSkill.question_id == Question.id)
        .outerjoin(
            Attempt,
            and_(Attempt.question_id == Question.id, Attempt.user_id == user.id),
        )
        .where(QuestionSkill.skill_id == skill_id, source_filter)
        .group_by(Question.id)
        .order_by(attempt_count.asc(), last_attempt.asc().nullsfirst(), Question.difficulty.asc(), Question.id.asc())
        .limit(max(1, min(count, 20)))
    ).scalars().all()
    return list(rows)

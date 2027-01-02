"""Knowledge structure: tree with learner states, CRUD for own content, relations, recalculate."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ...core.database import get_db
from ...core.timeutil import as_utc, iso, utcnow
from ...deps import get_current_user
from ...domain.blind_spots import blind_spot_map
from ...domain.mastery import MODEL_VERSION, recompute_all_user
from ...models import (
    Attempt,
    Concept,
    KnowledgeRelation,
    LearnerSkillState,
    Question,
    QuestionSkill,
    ReviewItem,
    Skill,
    SkillGroup,
    Subject,
    TheoryCard,
    Topic,
    User,
)
from ...schemas import (
    ConceptCreate,
    NamedUpdate,
    SkillCreate,
    SkillGroupCreate,
    SkillUpdate,
    SubjectCreate,
    SubjectUpdate,
    TheoryCreate,
    TheoryUpdate,
    TopicCreate,
)
from ...services.localization import translator
from ...services.question_access import require_accessible_skill, serialize_question
from ...services.views import state_view

router = APIRouter(prefix="/knowledge", tags=["knowledge"])


# --- ownership helpers ---------------------------------------------------------------------


def _subject_of_skill(db: Session, skill_id: int) -> Subject | None:
    row = db.execute(
        select(Subject)
        .join(Topic, Topic.subject_id == Subject.id)
        .join(Concept, Concept.topic_id == Topic.id)
        .join(SkillGroup, SkillGroup.concept_id == Concept.id)
        .join(Skill, Skill.skill_group_id == SkillGroup.id)
        .where(Skill.id == skill_id)
    ).first()
    return row[0] if row else None


def _subject_of_group(db: Session, group_id: int) -> Subject | None:
    row = db.execute(
        select(Subject)
        .join(Topic, Topic.subject_id == Subject.id)
        .join(Concept, Concept.topic_id == Topic.id)
        .join(SkillGroup, SkillGroup.concept_id == Concept.id)
        .where(SkillGroup.id == group_id)
    ).first()
    return row[0] if row else None


def _subject_of_concept(db: Session, concept_id: int) -> Subject | None:
    row = db.execute(
        select(Subject)
        .join(Topic, Topic.subject_id == Subject.id)
        .join(Concept, Concept.topic_id == Topic.id)
        .where(Concept.id == concept_id)
    ).first()
    return row[0] if row else None


def _subject_of_topic(db: Session, topic_id: int) -> Subject | None:
    row = db.execute(
        select(Subject)
        .join(Topic, Topic.subject_id == Subject.id)
        .where(Topic.id == topic_id)
    ).first()
    return row[0] if row else None


def _require_owned(subject: Subject | None, user: User) -> Subject:
    if subject is None:
        raise HTTPException(status_code=404, detail="not_found")
    if subject.is_builtin or subject.owner_id != user.id:
        raise HTTPException(status_code=403, detail="built_in_content_is_read_only")
    return subject


def _can_read_subject(subject: Subject | None, user: User) -> bool:
    return subject is not None and (subject.is_builtin or subject.owner_id == user.id)


def _next_position(db: Session, model, parent_field, parent_id: int) -> int:
    value = db.execute(
        select(func.max(model.position)).where(parent_field == parent_id)
    ).scalar_one()
    return (value or 0) + 1 if value is not None else 0


def _skill_ids_in_subject(db: Session, subject_id: int) -> list[int]:
    return [
        row[0]
        for row in db.execute(
            select(Skill.id)
            .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
            .join(Concept, Concept.id == SkillGroup.concept_id)
            .join(Topic, Topic.id == Concept.topic_id)
            .where(Topic.subject_id == subject_id)
        ).all()
    ]


def _skill_ids_in_topic(db: Session, topic_id: int) -> list[int]:
    return [
        row[0]
        for row in db.execute(
            select(Skill.id)
            .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
            .join(Concept, Concept.id == SkillGroup.concept_id)
            .where(Concept.topic_id == topic_id)
        ).all()
    ]


def _skill_ids_in_concept(db: Session, concept_id: int) -> list[int]:
    return [
        row[0]
        for row in db.execute(
            select(Skill.id)
            .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
            .where(SkillGroup.concept_id == concept_id)
        ).all()
    ]


def _skill_ids_in_group(db: Session, group_id: int) -> list[int]:
    return [
        row[0]
        for row in db.execute(select(Skill.id).where(Skill.skill_group_id == group_id)).all()
    ]


def _ensure_no_questions(db: Session, skill_ids: list[int]) -> None:
    if not skill_ids:
        return
    count = db.execute(
        select(func.count(func.distinct(QuestionSkill.question_id))).where(
            QuestionSkill.skill_id.in_(skill_ids)
        )
    ).scalar_one()
    if count:
        raise HTTPException(status_code=409, detail="structure_has_questions")


# --- tree ----------------------------------------------------------------------------------


def _question_counts(db: Session, user_id: int) -> tuple[dict[int, int], dict[int, int]]:
    verified = dict(
        db.execute(
            select(QuestionSkill.skill_id, func.count(func.distinct(Question.id)))
            .join(Question, Question.id == QuestionSkill.question_id)
            .where(Question.status == "verified")
            .group_by(QuestionSkill.skill_id)
        ).all()
    )
    own = dict(
        db.execute(
            select(QuestionSkill.skill_id, func.count(func.distinct(Question.id)))
            .join(Question, Question.id == QuestionSkill.question_id)
            .where(Question.owner_id == user_id, Question.status == "user_submitted")
            .group_by(QuestionSkill.skill_id)
        ).all()
    )
    return verified, own
__all__ = [n for n in globals() if not n.startswith("__")]

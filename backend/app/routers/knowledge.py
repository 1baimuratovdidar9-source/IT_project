"""Knowledge structure: tree with learner states, CRUD for own content, relations, recalculate."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.timeutil import as_utc, iso, utcnow
from ..deps import get_current_user
from ..domain.blind_spots import blind_spot_map
from ..domain.mastery import MODEL_VERSION, recompute_all_user
from ..models import (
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
from ..schemas import (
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
from ..services.localization import translator
from ..services.question_access import require_accessible_skill, serialize_question
from ..services.views import state_view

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


@router.get("/tree")
def tree(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = utcnow()
    tr = translator(current)
    verified_counts, own_counts = _question_counts(db, current.id)
    blind_spot_ids = set(blind_spot_map(db, current, now=now).keys())
    states = {
        st.skill_id: st
        for st in db.execute(
            select(LearnerSkillState).where(LearnerSkillState.user_id == current.id)
        ).scalars()
    }

    subject_rows = list(
        db.execute(
            select(Subject)
            .where((Subject.is_builtin.is_(True)) | (Subject.owner_id == current.id))
            .order_by(Subject.is_builtin.desc(), Subject.position, Subject.id)
        ).scalars()
    )
    subject_ids = [s.id for s in subject_rows]
    if subject_ids:
        topic_rows = list(
            db.execute(
                select(Topic).where(Topic.subject_id.in_(subject_ids)).order_by(Topic.position, Topic.id)
            ).scalars()
        )
    else:
        topic_rows = []
    topic_ids = [t.id for t in topic_rows]
    if topic_ids:
        concept_rows = list(
            db.execute(
                select(Concept).where(Concept.topic_id.in_(topic_ids)).order_by(Concept.position, Concept.id)
            ).scalars()
        )
    else:
        concept_rows = []
    concept_ids = [c.id for c in concept_rows]
    if concept_ids:
        group_rows = list(
            db.execute(
                select(SkillGroup).where(SkillGroup.concept_id.in_(concept_ids)).order_by(SkillGroup.position, SkillGroup.id)
            ).scalars()
        )
    else:
        group_rows = []
    group_ids = [g.id for g in group_rows]
    if group_ids:
        skill_rows = list(
            db.execute(
                select(Skill).where(Skill.skill_group_id.in_(group_ids)).order_by(Skill.position, Skill.id)
            ).scalars()
        )
    else:
        skill_rows = []

    topics_by_subject: dict[int, list[Topic]] = {}
    for topic in topic_rows:
        topics_by_subject.setdefault(topic.subject_id, []).append(topic)
    concepts_by_topic: dict[int, list[Concept]] = {}
    for concept in concept_rows:
        concepts_by_topic.setdefault(concept.topic_id, []).append(concept)
    groups_by_concept: dict[int, list[SkillGroup]] = {}
    for group in group_rows:
        groups_by_concept.setdefault(group.concept_id, []).append(group)
    skills_by_group: dict[int, list[Skill]] = {}
    for skill in skill_rows:
        skills_by_group.setdefault(skill.skill_group_id, []).append(skill)

    subjects_out = []
    for subject in subject_rows:
        subject_title, subject_description = tr.subject(subject)
        topics_out = []
        for topic in topics_by_subject.get(subject.id, []):
            topic_title, topic_description = tr.topic(topic)
            concepts_out = []
            for concept in concepts_by_topic.get(topic.id, []):
                concept_title, concept_description = tr.concept(concept)
                groups_out = []
                for group in groups_by_concept.get(concept.id, []):
                    skills_out = []
                    for skill in skills_by_group.get(group.id, []):
                        skill_title, skill_description = tr.skill(skill)
                        skills_out.append(
                            {
                                "id": skill.id,
                                "title": skill_title,
                                "description": skill_description,
                                "parent_skill_id": skill.parent_skill_id,
                                "verified_questions": int(verified_counts.get(skill.id, 0)),
                                "own_questions": int(own_counts.get(skill.id, 0)),
                                "is_blind_spot": skill.id in blind_spot_ids,
                                "state": state_view(skill.id, states.get(skill.id), now),
                            }
                        )
                    groups_out.append({"id": group.id, "title": tr.group(group), "skills": skills_out})
                concepts_out.append(
                    {
                        "id": concept.id,
                        "title": concept_title,
                        "description": concept_description,
                        "skill_groups": groups_out,
                    }
                )
            topics_out.append(
                {
                    "id": topic.id,
                    "title": topic_title,
                    "description": topic_description,
                    "grade": topic.grade,
                    "concepts": concepts_out,
                }
            )
        subjects_out.append(
            {
                "id": subject.id,
                "title": subject_title,
                "description": subject_description,
                "language": subject.language,
                "is_builtin": subject.is_builtin,
                "editable": (not subject.is_builtin) and subject.owner_id == current.id,
                "topics": topics_out,
            }
        )

    return {"subjects": subjects_out, "model_version": MODEL_VERSION, "generated_at": iso(now)}


@router.get("/relations")
def relations(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tr = translator(current)
    rows = db.execute(
        select(KnowledgeRelation).where(KnowledgeRelation.is_confirmed.is_(True))
    ).scalars().all()
    skill_ids = {r.skill_id for r in rows} | {r.related_skill_id for r in rows}
    titles = {
        s.id: tr.skill_title(s)
        for s in db.execute(select(Skill).where(Skill.id.in_(skill_ids))).scalars()
    } if skill_ids else {}
    return {
        "relations": [
            {
                "id": relation.id,
                "skill_id": relation.skill_id,
                "skill_title": titles.get(relation.skill_id, ""),
                "related_skill_id": relation.related_skill_id,
                "related_skill_title": titles.get(relation.related_skill_id, ""),
                "type": relation.relation_type,
            }
            for relation in rows
        ]
    }


@router.get("/skills/{skill_id}")
def skill_detail(skill_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    skill, group, concept, topic, subject = require_accessible_skill(db, skill_id, current)
    tr = translator(current)
    now = utcnow()
    state = db.execute(
        select(LearnerSkillState).where(
            LearnerSkillState.user_id == current.id, LearnerSkillState.skill_id == skill_id
        )
    ).scalar_one_or_none()
    review = db.execute(
        select(ReviewItem).where(ReviewItem.user_id == current.id, ReviewItem.skill_id == skill_id)
    ).scalar_one_or_none()
    verified_count, own_count = _question_counts(db, current.id)

    # A relation points from a prerequisite skill to the skill that relies on it.
    # For this skill we return the skills it depends on (incoming relations).
    relation_rows = db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.related_skill_id == skill_id, KnowledgeRelation.is_confirmed.is_(True)
        )
    ).scalars().all()
    prerequisites = []
    for rel in relation_rows:
        target = db.get(Skill, rel.skill_id)
        if target is not None:
            prerequisites.append({"skill_id": target.id, "title": tr.skill_title(target), "type": rel.relation_type})

    # Outgoing relations: the skills that rely on this one.
    unlock_rows = db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.skill_id == skill_id, KnowledgeRelation.is_confirmed.is_(True)
        )
    ).scalars().all()
    unlocks = []
    for rel in unlock_rows:
        target = db.get(Skill, rel.related_skill_id)
        if target is not None:
            unlocks.append({"skill_id": target.id, "title": tr.skill_title(target), "type": rel.relation_type})

    # Distinct only over ids: DISTINCT over Question includes JSON columns, which
    # PostgreSQL cannot compare for equality.
    question_ids = (
        select(QuestionSkill.question_id)
        .join(Question, Question.id == QuestionSkill.question_id)
        .where(QuestionSkill.skill_id == skill_id, (Question.status == "verified") | (Question.owner_id == current.id))
        .distinct()
    )
    questions = list(
        db.execute(
            select(Question)
            .where(Question.id.in_(question_ids))
            .order_by(Question.difficulty, Question.id)
        ).scalars()
    )

    review_view = None
    if review is not None:
        due_at = as_utc(review.due_at)
        review_view = {
            "stage": review.stage,
            "interval_days": review.interval_days,
            "due_at": iso(due_at),
            "is_due": due_at <= now,
            "overdue_days": int(max(0, (now - due_at).total_seconds() // 86400)),
            "last_reviewed_at": iso(review.last_reviewed_at),
        }

    skill_title, skill_description = tr.skill(skill)
    subject_title, _ = tr.subject(subject)
    topic_title, _ = tr.topic(topic)
    concept_title, _ = tr.concept(concept)
    return {
        "skill": {
            "id": skill.id,
            "title": skill_title,
            "description": skill_description,
            "parent_skill_id": skill.parent_skill_id,
        },
        "path": {
            "subject": {"id": subject.id, "title": subject_title, "is_builtin": subject.is_builtin},
            "topic": {"id": topic.id, "title": topic_title},
            "concept": {"id": concept.id, "title": concept_title},
            "skill_group": {"id": group.id, "title": tr.group(group)},
        },
        "state": state_view(skill.id, state, now),
        "review": review_view,
        "prerequisites": prerequisites,
        "unlocks": unlocks,
        "verified_questions": int(verified_count.get(skill.id, 0)),
        "own_questions": int(own_count.get(skill.id, 0)),
        "questions": [
            serialize_question(q, db, include_answer=q.owner_id == current.id, tr=tr) for q in questions
        ],
        "model_version": MODEL_VERSION,
    }


@router.post("/recalculate")
def recalculate(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    count = recompute_all_user(db, current.id)
    db.commit()
    return {"model_version": MODEL_VERSION, "skills_recalculated": count}


# --- CRUD for own structure -----------------------------------------------------------------


@router.post("/subjects", status_code=status.HTTP_201_CREATED)
def create_subject(body: SubjectCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    position = db.execute(
        select(func.max(Subject.position)).where(Subject.owner_id == current.id)
    ).scalar_one()
    subject = Subject(
        owner_id=current.id,
        slug=None,
        title=body.title.strip(),
        description=body.description or "",
        language=body.language,
        is_builtin=False,
        position=(position or 0) + 1 if position is not None else 0,
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return {"id": subject.id, "title": subject.title, "description": subject.description, "language": subject.language}


@router.patch("/subjects/{subject_id}")
def update_subject(
    subject_id: int, body: SubjectUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    subject = _require_owned(db.get(Subject, subject_id), current)
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    for field, value in data.items():
        setattr(subject, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return {"id": subject.id, "title": subject.title, "description": subject.description, "language": subject.language}


@router.delete("/subjects/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(subject_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subject = _require_owned(db.get(Subject, subject_id), current)
    _ensure_no_questions(db, _skill_ids_in_subject(db, subject.id))
    db.delete(subject)
    db.commit()
    return None


@router.post("/topics", status_code=status.HTTP_201_CREATED)
def create_topic(body: TopicCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subject = _require_owned(db.get(Subject, body.subject_id), current)
    position = db.execute(select(func.max(Topic.position)).where(Topic.subject_id == subject.id)).scalar_one()
    topic = Topic(
        subject_id=subject.id,
        title=body.title.strip(),
        description=body.description or "",
        position=(position + 1) if position is not None else 0,
    )
    db.add(topic)
    db.commit()
    db.refresh(topic)
    return {"id": topic.id, "subject_id": topic.subject_id, "title": topic.title, "description": topic.description}


@router.patch("/topics/{topic_id}")
def update_topic(
    topic_id: int, body: NamedUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    topic = db.get(Topic, topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_topic(db, topic.id), current)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(topic, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return {"id": topic.id, "subject_id": topic.subject_id, "title": topic.title, "description": topic.description}


@router.delete("/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_topic(topic_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    topic = db.get(Topic, topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_topic(db, topic.id), current)
    _ensure_no_questions(db, _skill_ids_in_topic(db, topic.id))
    db.delete(topic)
    db.commit()
    return None


@router.post("/concepts", status_code=status.HTTP_201_CREATED)
def create_concept(body: ConceptCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    topic = db.get(Topic, body.topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_topic(db, topic.id), current)
    position = db.execute(select(func.max(Concept.position)).where(Concept.topic_id == topic.id)).scalar_one()
    concept = Concept(
        topic_id=topic.id,
        title=body.title.strip(),
        description=body.description or "",
        position=(position + 1) if position is not None else 0,
    )
    db.add(concept)
    db.commit()
    db.refresh(concept)
    return {"id": concept.id, "topic_id": concept.topic_id, "title": concept.title, "description": concept.description}


@router.patch("/concepts/{concept_id}")
def update_concept(
    concept_id: int, body: NamedUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    concept = db.get(Concept, concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_concept(db, concept.id), current)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(concept, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return {"id": concept.id, "topic_id": concept.topic_id, "title": concept.title, "description": concept.description}


@router.delete("/concepts/{concept_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_concept(concept_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    concept = db.get(Concept, concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_concept(db, concept.id), current)
    _ensure_no_questions(db, _skill_ids_in_concept(db, concept.id))
    db.delete(concept)
    db.commit()
    return None


@router.post("/skill-groups", status_code=status.HTTP_201_CREATED)
def create_group(body: SkillGroupCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    concept = db.get(Concept, body.concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_concept(db, concept.id), current)
    position = db.execute(
        select(func.max(SkillGroup.position)).where(SkillGroup.concept_id == concept.id)
    ).scalar_one()
    group = SkillGroup(
        concept_id=concept.id,
        title=body.title.strip(),
        position=(position + 1) if position is not None else 0,
    )
    db.add(group)
    db.commit()
    db.refresh(group)
    return {"id": group.id, "concept_id": group.concept_id, "title": group.title}


@router.patch("/skill-groups/{group_id}")
def update_group(
    group_id: int, body: NamedUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    group = db.get(SkillGroup, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_group(db, group.id), current)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        if field == "title":
            group.title = value.strip()
    db.commit()
    return {"id": group.id, "concept_id": group.concept_id, "title": group.title}


@router.delete("/skill-groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(group_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = db.get(SkillGroup, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_group(db, group.id), current)
    _ensure_no_questions(db, _skill_ids_in_group(db, group.id))
    db.delete(group)
    db.commit()
    return None


@router.post("/skills", status_code=status.HTTP_201_CREATED)
def create_skill(body: SkillCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = db.get(SkillGroup, body.skill_group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_group(db, group.id), current)
    if body.parent_skill_id is not None:
        parent = db.get(Skill, body.parent_skill_id)
        if parent is None:
            raise HTTPException(status_code=404, detail="parent_skill_not_found")
        _require_owned(_subject_of_skill(db, parent.id), current)
    position = db.execute(select(func.max(Skill.position)).where(Skill.skill_group_id == group.id)).scalar_one()
    skill = Skill(
        skill_group_id=group.id,
        title=body.title.strip(),
        description=body.description or "",
        parent_skill_id=body.parent_skill_id,
        position=(position + 1) if position is not None else 0,
    )
    db.add(skill)
    db.commit()
    db.refresh(skill)
    return {
        "id": skill.id,
        "skill_group_id": skill.skill_group_id,
        "title": skill.title,
        "description": skill.description,
        "parent_skill_id": skill.parent_skill_id,
    }


@router.patch("/skills/{skill_id}")
def update_skill(
    skill_id: int, body: SkillUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    skill = db.get(Skill, skill_id)
    if skill is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_skill(db, skill.id), current)
    data = body.model_dump(exclude_unset=True)
    if "parent_skill_id" in data:
        parent_id = data["parent_skill_id"]
        if parent_id is not None:
            if parent_id == skill.id:
                raise HTTPException(status_code=422, detail="skill_cannot_be_own_parent")
            parent = db.get(Skill, parent_id)
            if parent is None:
                raise HTTPException(status_code=404, detail="parent_skill_not_found")
            _require_owned(_subject_of_skill(db, parent.id), current)
        skill.parent_skill_id = parent_id
    if data.get("title"):
        skill.title = data["title"].strip()
    if data.get("description") is not None:
        skill.description = data["description"]
    db.commit()
    return {
        "id": skill.id,
        "skill_group_id": skill.skill_group_id,
        "title": skill.title,
        "description": skill.description,
        "parent_skill_id": skill.parent_skill_id,
    }


@router.delete("/skills/{skill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_skill(skill_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    skill = db.get(Skill, skill_id)
    if skill is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_skill(db, skill.id), current)
    _ensure_no_questions(db, [skill.id])
    child = db.execute(select(Skill.id).where(Skill.parent_skill_id == skill.id)).first()
    if child is not None:
        raise HTTPException(status_code=409, detail="skill_has_subskills")
    db.delete(skill)
    db.commit()
    return None


# --- theory cards ----------------------------------------------------------------------------

def _theory_view(card: TheoryCard, current: User, tr=None, topic_slug: str | None = None) -> dict:
    localized = tr.theory(topic_slug) if (tr is not None and card.owner_id is None) else None
    return {
        "id": card.id,
        "topic_id": card.topic_id,
        "skill_id": card.skill_id,
        "title": localized["title"] if localized else card.title,
        "body": localized["body"] if localized else card.body,
        "formulas": (localized.get("formulas") or []) if localized else (card.formulas or []),
        "examples": (localized.get("examples") or []) if localized else (card.examples or []),
        "diagrams": (localized.get("diagrams") or []) if localized else (card.diagrams or []),
        "position": card.position,
        "editable": card.owner_id is not None and card.owner_id == current.id,
    }


def _topic_of_skill(db: Session, skill: Skill) -> Topic | None:
    row = db.execute(
        select(Topic)
        .join(Concept, Concept.topic_id == Topic.id)
        .join(SkillGroup, SkillGroup.concept_id == Concept.id)
        .where(SkillGroup.id == skill.skill_group_id)
    ).first()
    return row[0] if row else None


@router.get("/theory")
def theory(
    topic_id: int | None = None,
    skill_id: int | None = None,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if topic_id is None and skill_id is None:
        raise HTTPException(status_code=422, detail="topic_id_or_skill_id_required")

    topic: Topic | None = None
    skill: Skill | None = None
    subject: Subject | None = None

    if topic_id is not None:
        topic = db.get(Topic, topic_id)
        if topic is None:
            raise HTTPException(status_code=404, detail="not_found")
        subject = _subject_of_topic(db, topic.id)
        if not _can_read_subject(subject, current):
            raise HTTPException(status_code=404, detail="not_found")

    if skill_id is not None:
        skill = db.get(Skill, skill_id)
        if skill is None:
            raise HTTPException(status_code=404, detail="not_found")
        skill_subject = _subject_of_skill(db, skill.id)
        if not _can_read_subject(skill_subject, current):
            raise HTTPException(status_code=404, detail="not_found")
        if skill_subject is not None and subject is not None and skill_subject.id != subject.id:
            raise HTTPException(status_code=404, detail="not_found")
        if topic is None:
            topic = _topic_of_skill(db, skill)
        if subject is None:
            subject = skill_subject

    topic_cards: list[TheoryCard] = []
    skill_cards: list[TheoryCard] = []
    if topic is not None:
        topic_cards = list(
            db.execute(
                select(TheoryCard)
                .where(
                    TheoryCard.topic_id == topic.id,
                    TheoryCard.skill_id.is_(None),
                    (TheoryCard.owner_id.is_(None)) | (TheoryCard.owner_id == current.id),
                )
                .order_by(TheoryCard.position, TheoryCard.id)
            ).scalars()
        )
        skill_query = (
            select(TheoryCard)
            .join(Skill, Skill.id == TheoryCard.skill_id)
            .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
            .join(Concept, Concept.id == SkillGroup.concept_id)
            .where(
                Concept.topic_id == topic.id,
                (TheoryCard.owner_id.is_(None)) | (TheoryCard.owner_id == current.id),
            )
            .order_by(TheoryCard.position, TheoryCard.id)
        )
        if skill is not None:
            skill_query = skill_query.where(TheoryCard.skill_id == skill.id)
        skill_cards = list(db.execute(skill_query).scalars())

    editable = subject is not None and (not subject.is_builtin) and subject.owner_id == current.id
    tr = translator(current)
    topic_slug = topic.slug if topic is not None else None
    topic_title, topic_description = tr.topic(topic) if topic is not None else (None, None)
    return {
        "topic": {"id": topic.id, "title": topic_title, "description": topic_description, "grade": topic.grade} if topic else None,
        "skill": {"id": skill.id, "title": tr.skill_title(skill)} if skill else None,
        "editable": editable,
        "cards": [_theory_view(card, current, tr, topic_slug) for card in [*topic_cards, *skill_cards]],
    }


def _resolve_theory_target(
    db: Session, topic_id: int | None, skill_id: int | None
) -> tuple[Topic | None, Skill | None, Subject]:
    if (topic_id is None) == (skill_id is None):
        raise HTTPException(status_code=422, detail="exactly_one_of_topic_or_skill_required")
    topic: Topic | None = None
    skill: Skill | None = None
    if topic_id is not None:
        topic = db.get(Topic, topic_id)
        if topic is None:
            raise HTTPException(status_code=404, detail="not_found")
        subject = _subject_of_topic(db, topic.id)
    else:
        skill = db.get(Skill, skill_id)
        if skill is None:
            raise HTTPException(status_code=404, detail="not_found")
        topic = _topic_of_skill(db, skill)
        subject = _subject_of_skill(db, skill.id)
    if subject is None:
        raise HTTPException(status_code=404, detail="not_found")
    return topic, skill, subject


@router.post("/theory", status_code=status.HTTP_201_CREATED)
def create_theory(body: TheoryCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    topic, skill, subject = _resolve_theory_target(db, body.topic_id, body.skill_id)
    _require_owned(subject, current)
    card = TheoryCard(
        owner_id=current.id,
        topic_id=body.topic_id,
        skill_id=body.skill_id,
        title=body.title.strip(),
        body=body.body.strip(),
        formulas=body.formulas,
        examples=body.examples,
        diagrams=body.diagrams,
        position=body.position,
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return {"card": _theory_view(card, current)}


def _require_editable_card(db: Session, card_id: int, current: User) -> TheoryCard:
    card = db.get(TheoryCard, card_id)
    if card is None:
        raise HTTPException(status_code=404, detail="not_found")
    if card.owner_id is None:
        raise HTTPException(status_code=403, detail="built_in_content_is_read_only")
    if card.owner_id != current.id:
        raise HTTPException(status_code=403, detail="built_in_content_is_read_only")
    return card


@router.patch("/theory/{card_id}")
def update_theory(
    card_id: int, body: TheoryUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    card = _require_editable_card(db, card_id, current)
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    for field in ("title", "body"):
        if field in data:
            value = str(data[field]).strip()
            if not value:
                raise HTTPException(status_code=422, detail="validation")
            setattr(card, field, value)
    for field in ("formulas", "examples", "diagrams", "position"):
        if field in data:
            setattr(card, field, data[field])
    db.commit()
    db.refresh(card)
    return {"card": _theory_view(card, current)}


@router.delete("/theory/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_theory(card_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    card = _require_editable_card(db, card_id, current)
    db.delete(card)
    db.commit()
    return None

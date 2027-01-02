"""Account preferences, export and deletion (user control over personal data)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.security import hash_password, verify_password
from ..core.timeutil import iso, utcnow
from ..deps import get_current_user
from ..models import (
    Attempt,
    Concept,
    Goal,
    Graph,
    LearnerSkillState,
    LibraryFile,
    Question,
    QuestionSkill,
    RecommendationFeedback,
    ReviewItem,
    Skill,
    SkillGroup,
    Subject,
    Topic,
    TutorMessage,
    User,
)
from ..schemas import DeleteAccountIn, PasswordChangeIn, PreferencesIn, ProfileIn
from .auth import user_view

router = APIRouter(prefix="/me", tags=["account"])


@router.patch("/preferences")
def update_preferences(
    body: PreferencesIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    for field in ("ui_language", "content_language", "theme", "consent_aggregate"):
        if field in data:
            setattr(current, field, data[field])
    db.add(current)
    db.commit()
    return {"user": user_view(current)}


@router.patch("/profile")
def update_profile(
    body: ProfileIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current.name = body.name.strip()
    db.add(current)
    db.commit()
    return {"user": user_view(current)}


@router.post("/password")
def change_password(
    body: PasswordChangeIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(body.current_password, current.password_hash):
        raise HTTPException(status_code=400, detail="wrong_password")
    current.password_hash = hash_password(body.new_password)
    db.add(current)
    db.commit()
    return {"ok": True}


def _own_subject_ids(db: Session, user_id: int) -> list[int]:
    return [row[0] for row in db.execute(select(Subject.id).where(Subject.owner_id == user_id)).all()]


@router.get("/export")
def export_data(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return all personal data of the learner as one JSON document."""
    own_subjects = _own_subject_ids(db, current.id)

    subjects = list(db.execute(select(Subject).where(Subject.owner_id == current.id)).scalars())
    subject_ids = [s.id for s in subjects]
    topics = list(db.execute(select(Topic).where(Topic.subject_id.in_(subject_ids))).scalars()) if subject_ids else []
    topic_ids = [t.id for t in topics]
    concepts = list(db.execute(select(Concept).where(Concept.topic_id.in_(topic_ids))).scalars()) if topic_ids else []
    concept_ids = [c.id for c in concepts]
    groups = list(db.execute(select(SkillGroup).where(SkillGroup.concept_id.in_(concept_ids))).scalars()) if concept_ids else []
    group_ids = [g.id for g in groups]
    skills = list(db.execute(select(Skill).where(Skill.skill_group_id.in_(group_ids))).scalars()) if group_ids else []

    topics_by_subject: dict[int, list[Topic]] = {}
    for topic in topics:
        topics_by_subject.setdefault(topic.subject_id, []).append(topic)
    concepts_by_topic: dict[int, list[Concept]] = {}
    for concept in concepts:
        concepts_by_topic.setdefault(concept.topic_id, []).append(concept)
    groups_by_concept: dict[int, list[SkillGroup]] = {}
    for group in groups:
        groups_by_concept.setdefault(group.concept_id, []).append(group)
    skills_by_group: dict[int, list[Skill]] = {}
    for skill in skills:
        skills_by_group.setdefault(skill.skill_group_id, []).append(skill)

    own_structure = []
    for subject in subjects:
        topics_out = []
        for topic in topics_by_subject.get(subject.id, []):
            concepts_out = []
            for concept in concepts_by_topic.get(topic.id, []):
                groups_out = []
                for group in groups_by_concept.get(concept.id, []):
                    groups_out.append(
                        {
                            "title": group.title,
                            "skills": [
                                {"title": s.title, "description": s.description}
                                for s in skills_by_group.get(group.id, [])
                            ],
                        }
                    )
                concepts_out.append({"title": concept.title, "description": concept.description, "skill_groups": groups_out})
            topics_out.append({"title": topic.title, "description": topic.description, "concepts": concepts_out})
        own_structure.append(
            {"title": subject.title, "description": subject.description, "language": subject.language, "topics": topics_out}
        )

    own_questions = []
    questions = list(db.execute(select(Question).where(Question.owner_id == current.id)).scalars())
    question_ids = [q.id for q in questions]
    mapping_rows = (
        db.execute(
            select(QuestionSkill, Skill.title)
            .join(Skill, Skill.id == QuestionSkill.skill_id)
            .where(QuestionSkill.question_id.in_(question_ids))
        ).all()
        if question_ids
        else []
    )
    mappings_by_question: dict[int, list] = {}
    for mapping, title in mapping_rows:
        mappings_by_question.setdefault(mapping.question_id, []).append((mapping, title))

    for question in questions:
        mappings = mappings_by_question.get(question.id, [])
        own_questions.append(
            {
                "id": question.id,
                "type": question.type,
                "prompt": question.prompt,
                "options": question.options,
                "answer_spec": question.answer_spec,
                "explanation": question.explanation,
                "hint": question.hint,
                "difficulty": question.difficulty,
                "language": question.language,
                "status": question.status,
                "skills": [
                    {"skill": title, "weight": mapping.weight, "is_primary": mapping.is_primary}
                    for mapping, title in mappings
                ],
            }
        )

    attempts = [
        {
            "id": a.id,
            "question_id": a.question_id,
            "submitted_answer": a.submitted_answer,
            "is_correct": a.is_correct,
            "validation_code": a.validation_code,
            "hints_used": a.hints_used,
            "solution_seen": a.solution_seen,
            "confidence": a.confidence,
            "time_spent_seconds": a.time_spent_seconds,
            "suggested_error_type": a.suggested_error_type,
            "error_type": a.error_type,
            "error_note": a.error_note,
            "created_at": iso(a.created_at),
        }
        for a in db.execute(
            select(Attempt).where(Attempt.user_id == current.id).order_by(Attempt.created_at)
        ).scalars()
    ]
    states = [
        {
            "skill_id": st.skill_id,
            "mastery": st.mastery,
            "evidence_mass": st.evidence_mass,
            "sufficiency": st.sufficiency,
            "uncertainty": st.uncertainty,
            "status": st.status,
            "attempts_count": st.attempts_count,
            "model_version": st.model_version,
        }
        for st in db.execute(
            select(LearnerSkillState).where(LearnerSkillState.user_id == current.id)
        ).scalars()
    ]
    reviews = [
        {
            "skill_id": r.skill_id,
            "stage": r.stage,
            "interval_days": r.interval_days,
            "due_at": iso(r.due_at),
            "last_reviewed_at": iso(r.last_reviewed_at),
        }
        for r in db.execute(select(ReviewItem).where(ReviewItem.user_id == current.id)).scalars()
    ]
    goals = [
        {
            "id": g.id,
            "title": g.title,
            "subject_id": g.subject_id,
            "target_date": g.target_date.isoformat() if g.target_date else None,
            "status": g.status,
        }
        for g in db.execute(select(Goal).where(Goal.user_id == current.id)).scalars()
    ]
    tutor_messages = [
        {
            "skill_id": m.skill_id,
            "question_id": m.question_id,
            "topic_id": m.topic_id,
            "mode": m.mode,
            "role": m.role,
            "content": m.content,
            "created_at": iso(m.created_at),
        }
        for m in db.execute(
            select(TutorMessage).where(TutorMessage.user_id == current.id).order_by(TutorMessage.id)
        ).scalars()
    ]
    feedback = [
        {
            "skill_id": f.skill_id,
            "action": f.action,
            "decision": f.decision,
            "created_at": iso(f.created_at),
        }
        for f in db.execute(
            select(RecommendationFeedback).where(RecommendationFeedback.user_id == current.id)
        ).scalars()
    ]

    library_files = [
        {
            "id": f.id,
            "name": f.name,
            "content_type": f.content_type,
            "size_bytes": f.size_bytes,
            "subject_id": f.subject_id,
            "topic_id": f.topic_id,
            "skill_id": f.skill_id,
            "created_at": iso(f.created_at),
        }
        for f in db.execute(
            select(LibraryFile).where(LibraryFile.owner_id == current.id).order_by(LibraryFile.id)
        ).scalars()
    ]

    graphs = [
        {
            "id": g.id,
            "name": g.name,
            "state": g.state,
            "shared": g.share_token_hash is not None,
            "created_at": iso(g.created_at),
            "updated_at": iso(g.updated_at),
        }
        for g in db.execute(
            select(Graph).where(Graph.user_id == current.id).order_by(Graph.id)
        ).scalars()
    ]

    return {
        "exported_at": iso(utcnow()),
        "user": user_view(current),
        "own_structure": own_structure,
        "own_questions": own_questions,
        "attempts": attempts,
        "derived_states": states,
        "reviews": reviews,
        "goals": goals,
        "tutor_messages": tutor_messages,
        "recommendation_feedback": feedback,
        "library_files": library_files,
        "graphs": graphs,
    }


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    body: DeleteAccountIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(body.password, current.password_hash):
        raise HTTPException(status_code=400, detail="wrong_password")
    db.delete(current)
    db.commit()
    return None

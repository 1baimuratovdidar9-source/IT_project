"""Placement check: eight questions on the key foundation skills.

Foundation skills are the prerequisite skills from the blind spot rules: the skills that
confirmed PREREQUISITE relations point from and that the most other skills rely on. Each
skill gives one verified question from the bank. Answers go through the normal attempts
endpoint; this router only builds the queue and marks the check as done.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.timeutil import iso, utcnow
from ..deps import get_current_user
from ..domain.recommendations import skill_contexts
from ..models import KnowledgeRelation, Question, QuestionSkill, User
from ..services.localization import translator
from ..services.question_access import serialize_question

router = APIRouter(prefix="/placement", tags=["placement"])
PLACEMENT_SIZE = 8


def foundation_skill_ids(db: Session, user: User) -> list[int]:
    """Prerequisite skills with accessible dependents, most dependents first."""
    contexts = skill_contexts(db, user.id)
    ctx_ids = {ctx.skill.id for ctx in contexts}
    dependents: dict[int, set[int]] = {}
    for rel in db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.relation_type == "PREREQUISITE",
            KnowledgeRelation.is_confirmed.is_(True),
        )
    ).scalars():
        prereq_id, dependent_id = rel.skill_id, rel.related_skill_id
        if prereq_id == dependent_id:
            continue
        if prereq_id not in ctx_ids or dependent_id not in ctx_ids:
            continue
        dependents.setdefault(prereq_id, set()).add(dependent_id)
    return sorted(dependents, key=lambda skill_id: (-len(dependents[skill_id]), skill_id))


def placement_items(db: Session, user: User) -> list[dict]:
    """One verified question for each of the first eight foundation skills that has one."""
    contexts = {ctx.skill.id: ctx for ctx in skill_contexts(db, user.id)}
    tr = translator(user)
    items: list[dict] = []
    used: set[int] = set()
    for skill_id in foundation_skill_ids(db, user):
        if len(items) >= PLACEMENT_SIZE:
            break
        ctx = contexts[skill_id]
        rows = db.execute(
            select(Question)
            .join(QuestionSkill, QuestionSkill.question_id == Question.id)
            .where(QuestionSkill.skill_id == skill_id, Question.status == "verified")
            .order_by(QuestionSkill.is_primary.desc(), Question.difficulty.asc(), Question.id.asc())
        ).scalars().all()
        question = next((q for q in rows if q.id not in used), None)
        if question is None:
            continue
        used.add(question.id)
        items.append(
            {
                "question": serialize_question(question, db, include_answer=False, tr=tr),
                "skill_id": skill_id,
                "skill_title": tr.skill_title(ctx.skill),
                "topic_id": ctx.topic.id,
                "topic_title": tr.topic_title(ctx.topic),
            }
        )
    return items


@router.get("/queue")
def get_placement_queue(
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Placement questions without answers. The user can skip the check at any time."""
    items = placement_items(db, current)
    return {
        "done": current.placement_done_at is not None,
        "placement_done_at": iso(current.placement_done_at) if current.placement_done_at is not None else None,
        "count": len(items),
        "items": items,
    }


@router.post("/complete")
def complete_placement(
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Mark the placement check as done. Repeating the call keeps the first timestamp."""
    if current.placement_done_at is None:
        current.placement_done_at = utcnow()
        db.commit()
        db.refresh(current)
    return {
        "ok": True,
        "placement_done": True,
        "placement_done_at": iso(current.placement_done_at),
    }

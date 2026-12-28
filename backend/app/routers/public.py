"""Public content summary for the landing page. No login is required."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..models import Concept, Question, Skill, SkillGroup, Subject, Topic
from ..services.localization import translator_lang

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/overview")
def overview(
    lang: str = Query(default="ru", pattern="^(ru|en|kk)$"),
    db: Session = Depends(get_db),
):
    """Real built-in content counts and topic titles for visitors who are not signed in."""
    tr = translator_lang("en" if lang == "en" else "ru")
    topics_out: list[dict] = []
    for subject in db.execute(
        select(Subject).where(Subject.is_builtin.is_(True)).order_by(Subject.position, Subject.id)
    ).scalars():
        for topic in db.execute(
            select(Topic).where(Topic.subject_id == subject.id).order_by(Topic.position, Topic.id)
        ).scalars():
            skills_count = db.execute(
                select(func.count(Skill.id))
                .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
                .join(Concept, Concept.id == SkillGroup.concept_id)
                .where(Concept.topic_id == topic.id)
            ).scalar_one()
            title, description = tr.topic(topic)
            topics_out.append(
                {
                    "id": topic.id,
                    "slug": topic.slug,
                    "title": title,
                    "description": description,
                    "grade": topic.grade,
                    "skills": int(skills_count),
                }
            )
    questions_total = db.execute(
        select(func.count(Question.id)).where(Question.status == "verified")
    ).scalar_one()
    return {
        "topics_total": len(topics_out),
        "skills_total": sum(topic["skills"] for topic in topics_out),
        "questions_total": int(questions_total),
        "topics": topics_out,
    }

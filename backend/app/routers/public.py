"""Public endpoints for visitors who are not signed in: overview, config and feedback."""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.rate_limit import client_key, enforce_limit
from ..models import Concept, FeedbackMessage, Question, Skill, SkillGroup, Subject, Topic
from ..schemas import ContactMessageIn
from ..services import email as email_service
from ..services.localization import translator_lang

logger = logging.getLogger("astra")

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/overview")
def overview(
    lang: str = Query(default="ru", pattern="^(ru|en|kk)$"),
    db: Session = Depends(get_db),
):
    """Real built-in content counts and topic titles for visitors who are not signed in."""
    tr = translator_lang(lang)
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


@router.get("/config")
def public_config():
    """Public settings the frontend may show without sign-in (contact address only)."""
    return {"feedback_email": email_service.feedback_recipient()}


@router.post("/feedback", status_code=201)
def send_feedback(body: ContactMessageIn, request: Request, db: Session = Depends(get_db)):
    """Save a feedback message. Send it to the owner address when email is configured."""
    enforce_limit(client_key(request, "feedback"), 5, 3600)
    text = body.message.strip()
    if len(text) < 5:
        raise HTTPException(status_code=422, detail="feedback_too_short")
    record = FeedbackMessage(
        name=body.name.strip()[:120],
        email=body.email.strip()[:255],
        page=body.page.strip()[:200],
        message=text,
    )
    db.add(record)
    db.commit()
    recipient = email_service.feedback_recipient()
    if recipient and email_service.is_enabled():
        try:
            subject, letter = email_service.feedback_message(
                record.name, record.email, record.page, record.message
            )
            email_service.send_email(recipient, subject, letter)
        except Exception:
            logger.exception("Feedback email failed")
    return {"ok": True}

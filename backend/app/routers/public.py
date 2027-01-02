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
    subjects = db.execute(
        select(Subject).where(Subject.is_builtin.is_(True)).order_by(Subject.position, Subject.id)
    ).scalars().all()
    subject_ids = [s.id for s in subjects]
    topics = db.execute(
        select(Topic).where(Topic.subject_id.in_(subject_ids)).order_by(Topic.subject_id, Topic.position, Topic.id)
    ).scalars().all() if subject_ids else []
    topic_ids = [t.id for t in topics]
    counts: dict[int, int] = {}
    if topic_ids:
        rows = db.execute(
            select(Concept.topic_id, func.count(Skill.id))
            .join(SkillGroup, SkillGroup.concept_id == Concept.id)
            .join(Skill, Skill.skill_group_id == SkillGroup.id)
            .where(Concept.topic_id.in_(topic_ids))
            .group_by(Concept.topic_id)
        ).all()
        for topic_id, cnt in rows:
            counts[topic_id] = int(cnt)
    topics_by_subject: dict[int, list[Topic]] = {}
    for topic in topics:
        topics_by_subject.setdefault(topic.subject_id, []).append(topic)
    topics_out: list[dict] = []
    for subject in subjects:
        for topic in topics_by_subject.get(subject.id, []):
            title, description = tr.topic(topic)
            topics_out.append(
                {
                    "id": topic.id,
                    "slug": topic.slug,
                    "title": title,
                    "description": description,
                    "grade": topic.grade,
                    "skills": counts.get(topic.id, 0),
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

"""Content search: topics, skills, theory cards and library files visible to the user."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..deps import get_current_user
from ..domain.recommendations import skill_contexts
from ..models import LibraryFile, Skill, Subject, TheoryCard, Topic, User
from ..services.localization import translator

router = APIRouter(prefix="/search", tags=["search"])
MIN_QUERY = 2
LIMIT = 6


def _contains(needle: str, *values: str | None) -> bool:
    return any(needle in (value or "").lower() for value in values)


def _ilike_pattern(needle: str) -> str:
    escaped = needle.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get("")
def search(
    q: str = Query(default="", max_length=80),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Grouped matches for a text query. The result never includes content the user cannot read."""
    query = q.strip()
    needle = query.lower()
    result: dict = {"query": query, "topics": [], "skills": [], "theory": [], "files": [], "total": 0}
    if len(needle) < MIN_QUERY:
        return result

    tr = translator(current)
    pattern = _ilike_pattern(needle)

    # Visible subjects and their topics: built-in ones and the user's own.
    subjects = {
        s.id: s
        for s in db.execute(
            select(Subject).where((Subject.is_builtin.is_(True)) | (Subject.owner_id == current.id))
        ).scalars()
    }
    subject_ids = list(subjects.keys())
    topics: dict[int, Topic] = {}
    if subject_ids:
        for topic in db.execute(
            select(Topic).where(Topic.subject_id.in_(subject_ids)).order_by(Topic.position, Topic.id)
        ).scalars():
            topics[topic.id] = topic

    for topic in topics.values():
        title, _description = tr.topic(topic)
        if _contains(needle, title, topic.title):
            result["topics"].append(
                {
                    "id": topic.id,
                    "title": title,
                    "subject_title": tr.subject_title(subjects[topic.subject_id]),
                }
            )
        if len(result["topics"]) >= LIMIT:
            break

    # Skills with at least one verified question in visible subjects.
    skill_topic: dict[int, tuple[Skill, Topic]] = {}
    seen_skills: set[int] = set()
    for ctx in skill_contexts(db, current.id):
        if ctx.skill.id in seen_skills:
            continue
        seen_skills.add(ctx.skill.id)
        skill_topic[ctx.skill.id] = (ctx.skill, ctx.topic)
        title = tr.skill_title(ctx.skill)
        topic_title = tr.topic_title(ctx.topic)
        if _contains(needle, title, ctx.skill.title):
            result["skills"].append(
                {
                    "id": ctx.skill.id,
                    "title": title,
                    "topic_id": ctx.topic.id,
                    "topic_title": topic_title,
                }
            )
        if len(result["skills"]) >= LIMIT:
            break

    # Theory cards: built-in cards and the user's own cards, matched by title or text.
    cards = db.execute(
        select(TheoryCard)
        .where(
            or_(TheoryCard.owner_id.is_(None), TheoryCard.owner_id == current.id),
            or_(
                TheoryCard.title.ilike(pattern, escape="\\"),
                TheoryCard.body.ilike(pattern, escape="\\"),
            ),
        )
        .order_by(TheoryCard.position, TheoryCard.id)
        .limit(40)
    ).scalars()
    for card in cards:
        topic: Topic | None = None
        skill: Skill | None = None
        if card.skill_id is not None and card.skill_id in skill_topic:
            skill, topic = skill_topic[card.skill_id]
            topic = topics.get(topic.id) or topic
        if card.topic_id is not None:
            topic = topics.get(card.topic_id)
            if topic is None:
                continue
        if topic is None and skill is None:
            continue
        result["theory"].append(
            {
                "id": card.id,
                "title": card.title,
                "topic_id": topic.id if topic else None,
                "skill_id": skill.id if skill else None,
                "topic_title": tr.topic_title(topic) if topic else None,
                "skill_title": tr.skill_title(skill) if skill else None,
            }
        )
        if len(result["theory"]) >= LIMIT:
            break

    # Library files of the current user, matched by file name.
    files = db.execute(
        select(LibraryFile)
        .where(LibraryFile.owner_id == current.id, LibraryFile.name.ilike(pattern, escape="\\"))
        .order_by(LibraryFile.created_at.desc(), LibraryFile.id.desc())
        .limit(LIMIT)
    ).scalars()
    for file in files:
        topic_title = None
        skill_title = None
        if file.topic_id is not None and file.topic_id in topics:
            topic_title = tr.topic_title(topics[file.topic_id])
        if file.skill_id is not None and file.skill_id in skill_topic:
            skill_title = tr.skill_title(skill_topic[file.skill_id][0])
        result["files"].append(
            {
                "id": file.id,
                "name": file.name,
                "topic_title": topic_title,
                "skill_title": skill_title,
            }
        )

    result["total"] = (
        len(result["topics"]) + len(result["skills"]) + len(result["theory"]) + len(result["files"])
    )
    return result

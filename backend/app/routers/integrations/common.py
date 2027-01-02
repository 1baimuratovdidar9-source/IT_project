"""Export integrations: Notion, Obsidian, Google Calendar and Anki.

Astra stores no third-party passwords or OAuth tokens. Each endpoint builds a
file from the learner's own data. The learner opens the file in the target app.
"""
from __future__ import annotations

import csv
import html
import io
import json
import re
import zipfile
from datetime import date, datetime, timedelta
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ...core.config import settings
from ...core.database import get_db
from ...core.timeutil import as_utc, utcnow
from ...deps import get_current_user
from ...domain.mastery import effective_status
from ...domain.recommendations import accessible_subject_filter
from ...models import (
    Concept,
    Goal,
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
from ...services.localization import correct_answer_text, translator
from ...services.question_access import AVAILABLE_FILTER

router = APIRouter(prefix="/integrations", tags=["integrations"])

_STATUS: dict[str, dict[str, str]] = {
    "ru": {
        "ESTABLISHED": "Закреплено",
        "DEVELOPING": "Развивается",
        "PROVISIONAL": "Предварительно",
        "UNASSESSED": "Не проверено",
        "REQUIRES_REASSESSMENT": "Нужно перепроверить",
    },
    "en": {
        "ESTABLISHED": "Established",
        "DEVELOPING": "Developing",
        "PROVISIONAL": "Provisional",
        "UNASSESSED": "Not checked",
        "REQUIRES_REASSESSMENT": "Needs recheck",
    },
}
_SECTION: dict[str, dict[str, str]] = {
    "ru": {"theory": "Теория", "skills": "Навыки", "formulas": "Формулы", "examples": "Примеры"},
    "en": {"theory": "Theory", "skills": "Skills", "formulas": "Formulas", "examples": "Examples"},
}
_STATUS_ALIASES: dict[str, str] = {
    **{code.lower(): code for code in _STATUS["ru"]},
    **{label.lower(): code for labels in _STATUS.values() for code, label in labels.items()},
}


def _lang(user: User) -> str:
    return "en" if (user.content_language or "ru") == "en" else "ru"


def _file(data: bytes | str, filename: str, media_type: str) -> Response:
    body = data.encode("utf-8") if isinstance(data, str) else data
    headers = {
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
    }
    return Response(content=body, media_type=media_type, headers=headers)


def _clean(value: str) -> str:
    """Remove characters that are not allowed in file names or wikilinks."""
    text = re.sub(r'[\\/:*?"<>|#^\[\]\r\n\t]+', " ", value)
    return re.sub(r"\s+", " ", text).strip(" .") or "topic"


def _tag(value: str) -> str:
    text = re.sub(r"[^\w]+", "_", value.lower(), flags=re.UNICODE).strip("_")
    return text or "skill"


def _states(db: Session, user: User, now: datetime) -> dict[int, dict]:
    out: dict[int, dict] = {}
    for st in db.execute(
        select(LearnerSkillState).where(LearnerSkillState.user_id == user.id)
    ).scalars():
        out[st.skill_id] = {
            "status": effective_status(st.status, st.last_independent_at, now),
            "mastery": st.mastery,
            "attempts": st.attempts_count,
        }
    return out


def _theory(db: Session, user: User, tr, topic: Topic) -> list[dict]:
    localized = tr.theory(topic.slug)
    if localized:
        examples = []
        for item in localized.get("examples") or []:
            examples.append({"title": item.get("title", ""), "steps": item.get("steps") or []})
        return [
            {
                "title": localized.get("title") or topic.title,
                "body": localized.get("body") or "",
                "formulas": localized.get("formulas") or [],
                "examples": examples,
            }
        ]
    cards = db.execute(
        select(TheoryCard)
        .where(
            TheoryCard.topic_id == topic.id,
            TheoryCard.skill_id.is_(None),
            (TheoryCard.owner_id.is_(None)) | (TheoryCard.owner_id == user.id),
        )
        .order_by(TheoryCard.position, TheoryCard.id)
    ).scalars()
    out = []
    for card in cards:
        examples = []
        for item in card.examples or []:
            if isinstance(item, dict):
                examples.append({"title": item.get("title", ""), "steps": item.get("steps") or []})
        out.append(
            {
                "title": card.title,
                "body": card.body or "",
                "formulas": [str(f) for f in (card.formulas or [])],
                "examples": examples,
            }
        )
    return out


def _tree(db: Session, user: User, tr) -> list[dict]:
    """Accessible subjects with topics, skills and theory in the learner's language."""
    out = []
    subjects = db.execute(
        select(Subject).where(accessible_subject_filter(user.id)).order_by(Subject.position, Subject.id)
    ).scalars()
    for subject in subjects:
        subj_title, subj_desc = tr.subject(subject)
        topics_out = []
        topics = db.execute(
            select(Topic).where(Topic.subject_id == subject.id).order_by(Topic.position, Topic.id)
        ).scalars()
        for topic in topics:
            t_title, t_desc = tr.topic(topic)
            concepts_out = []
            concepts = db.execute(
                select(Concept).where(Concept.topic_id == topic.id).order_by(Concept.position, Concept.id)
            ).scalars()
            for concept in concepts:
                c_title, c_desc = tr.concept(concept)
                groups_out = []
                groups = db.execute(
                    select(SkillGroup)
                    .where(SkillGroup.concept_id == concept.id)
                    .order_by(SkillGroup.position, SkillGroup.id)
                ).scalars()
                for group in groups:
                    skills_out = []
                    for skill in db.execute(
                        select(Skill).where(Skill.skill_group_id == group.id).order_by(Skill.position, Skill.id)
                    ).scalars():
                        s_title, s_desc = tr.skill(skill)
                        skills_out.append({"id": skill.id, "title": s_title, "description": s_desc})
                    groups_out.append({"title": tr.group(group), "skills": skills_out})
                concepts_out.append({"title": c_title, "description": c_desc, "groups": groups_out})
            topics_out.append(
                {
                    "id": topic.id,
                    "slug": topic.slug,
                    "title": t_title,
                    "description": t_desc,
                    "theory": _theory(db, user, tr, topic),
                    "concepts": concepts_out,
                }
            )
        out.append({"id": subject.id, "title": subj_title, "description": subj_desc, "topics": topics_out})
    return out


def _topic_skills(topic: dict) -> list[dict]:
    return [skill for concept in topic["concepts"] for group in concept["groups"] for skill in group["skills"]]


def _topic_markdown(
    subject_title: str,
    topic: dict,
    states: dict[int, dict],
    lang: str,
    frontmatter: bool,
) -> str:
    labels = _STATUS[lang]
    sec = _SECTION[lang]
    lines: list[str] = []
    if frontmatter:
        lines += [
            "---",
            f"subject: {json.dumps(subject_title, ensure_ascii=False)}",
            f"topic: {json.dumps(topic['title'], ensure_ascii=False)}",
            "tags:",
            "  - astra",
            "---",
            "",
        ]
    lines += [f"# {topic['title']}", ""]
    if topic["description"]:
        lines += [topic["description"], ""]

    skills = _topic_skills(topic)
    rated = [
        states[s["id"]]["mastery"]
        for s in skills
        if s["id"] in states and states[s["id"]]["mastery"] is not None
    ]
    summary = f"{sec['skills']}: {len(skills)}"
    if rated:
        summary += f" · {round(sum(rated) / len(rated) * 100)}%"
    lines += [f"> Astra · {subject_title} · {summary}", ""]

    if topic["theory"]:
        lines += [f"## {sec['theory']}", ""]
        for card in topic["theory"]:
            if card["title"] and card["title"] != topic["title"]:
                lines += [f"### {card['title']}", ""]
            if card["body"]:
                lines += [card["body"], ""]
            if card["formulas"]:
                lines += [f"**{sec['formulas']}**", ""]
                lines += [f"- `{formula}`" for formula in card["formulas"]]
                lines.append("")
            for example in card["examples"]:
                if example["title"]:
                    lines += [f"**{example['title']}**", ""]
                for index, step in enumerate(example["steps"], start=1):
                    lines.append(f"{index}. {step}")
                if example["steps"]:
                    lines.append("")

    for concept in topic["concepts"]:
        lines += [f"## {concept['title']}", ""]
        if concept["description"]:
            lines += [concept["description"], ""]
        for group in concept["groups"]:
            if not group["skills"]:
                continue
            lines += [f"### {group['title']}", ""]
            for skill in group["skills"]:
                state = states.get(skill["id"])
                bits = [labels[state["status"]] if state else labels["UNASSESSED"]]
                if state and state["mastery"] is not None:
                    bits.append(f"{round(state['mastery'] * 100)}%")
                mark = "x" if state and state["status"] == "ESTABLISHED" else " "
                lines.append(f"- [{mark}] **{skill['title']}** — {', '.join(bits)}")
                if skill["description"]:
                    lines.append(f"  {skill['description']}")
            lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _zip_response(files: dict[str, str], filename: str) -> Response:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for path, text in files.items():
            archive.writestr(path, text.encode("utf-8"))
    return _file(buffer.getvalue(), filename, "application/zip")


class _SkillImportIn(BaseModel):
    csv: str = Field(max_length=512 * 1024)
__all__ = [n for n in globals() if not n.startswith("__")]

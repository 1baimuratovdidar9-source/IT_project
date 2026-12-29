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

from ..core.config import settings
from ..core.database import get_db
from ..core.timeutil import as_utc, utcnow
from ..deps import get_current_user
from ..domain.mastery import effective_status
from ..domain.recommendations import accessible_subject_filter
from ..models import (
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
from ..services.localization import correct_answer_text, translator
from ..services.question_access import AVAILABLE_FILTER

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


@router.get("/export/obsidian")
def export_obsidian(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """A vault folder: one Markdown note per topic plus an index note."""
    now = utcnow()
    lang = _lang(current)
    tr = translator(current)
    states = _states(db, current, now)
    sec = _SECTION[lang]
    files: dict[str, str] = {}
    index_lines = ["---", "tags:", "  - astra", "---", "", "# Astra", ""]
    has_topics = False
    for subject in _tree(db, current, tr):
        folder = _clean(subject["title"])
        index_lines += [f"## {subject['title']}", ""]
        for number, topic in enumerate(subject["topics"], start=1):
            has_topics = True
            base = f"{number:02d} {_clean(topic['title'])}"
            path = f"Astra/{folder}/{base}.md"
            files[path] = _topic_markdown(subject["title"], topic, states, lang, frontmatter=True)
            count = len(_topic_skills(topic))
            index_lines.append(f"- [[{base}|{_clean(topic['title'])}]] · {sec['skills'].lower()}: {count}")
        index_lines.append("")
    if not has_topics:
        index_lines += ["Add subjects in Astra to get notes here." if lang == "en" else "Добавь предметы в Astra, чтобы здесь появились заметки.", ""]
    files["Astra/Astra.md"] = "\n".join(index_lines).rstrip() + "\n"
    return _zip_response(files, "astra-obsidian.zip")


@router.get("/export/notion")
def export_notion(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Notion import: Markdown pages for topics and a CSV table of skills."""
    now = utcnow()
    lang = _lang(current)
    tr = translator(current)
    states = _states(db, current, now)
    sec = _SECTION[lang]
    labels = _STATUS[lang]
    files: dict[str, str] = {}
    table = io.StringIO()
    writer = csv.writer(table, lineterminator="\n")
    header = (
        ["Subject", "Topic", "Skill", "Status", "Estimate", "Attempts"]
        if lang == "en"
        else ["Предмет", "Тема", "Навык", "Статус", "Оценка", "Попыток"]
    )
    writer.writerow(header)
    for subject in _tree(db, current, tr):
        for topic in subject["topics"]:
            markdown = _topic_markdown(subject["title"], topic, states, lang, frontmatter=False)
            path = f"Astra Notion/{_clean(subject['title'])} — {_clean(topic['title'])}.md"
            files[path] = markdown
            for concept in topic["concepts"]:
                for group in concept["groups"]:
                    for skill in group["skills"]:
                        state = states.get(skill["id"])
                        writer.writerow(
                            [
                                subject["title"],
                                topic["title"],
                                skill["title"],
                                labels[state["status"]] if state else labels["UNASSESSED"],
                                f"{round(state['mastery'] * 100)}%" if state and state["mastery"] is not None else "",
                                state["attempts"] if state else 0,
                            ]
                        )
    files[f"Astra Notion/{sec['skills']}.csv"] = "\ufeff" + table.getvalue()
    return _zip_response(files, "astra-notion.zip")


@router.get("/export/anki")
def export_anki(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Flashcards as tab-separated text for Anki (File > Import)."""
    tr = translator(current)
    # Verified tasks plus the learner's own tasks. Tasks of other learners stay private.
    questions = list(
        db.execute(select(Question).where(AVAILABLE_FILTER(current)).order_by(Question.id)).scalars()
    )
    lines = ["#separator:tab", "#html:true", "#tags column:3", "#columns:Front\tBack\tTags"]

    ids = [q.id for q in questions]
    mapping_rows = db.execute(
        select(QuestionSkill.question_id, Topic.slug, Topic.title, Skill.slug, Skill.title)
        .join(Skill, Skill.id == QuestionSkill.skill_id)
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(QuestionSkill.question_id.in_(ids), accessible_subject_filter(current.id))
        .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
    ).all()
    tags_by_question: dict[int, list[str]] = {}
    for qid, topic_slug, topic_title, skill_slug, skill_title in mapping_rows:
        tags = tags_by_question.setdefault(qid, ["astra"])
        topic_tag = _tag(topic_slug or topic_title)
        if topic_tag not in tags:
            tags.append(topic_tag)
        if len(tags) < 3:
            skill_tag = _tag(skill_slug or skill_title)
            if skill_tag not in tags:
                tags.append(skill_tag)

    for question in questions:
        tags = tags_by_question.get(question.id)
        if not tags:
            continue
        loc = tr.question(question)
        prompt = (loc["prompt"] or "").replace("\t", " ").strip()
        answer = correct_answer_text(question, tr).strip()
        explanation = (loc.get("explanation") or "").strip()
        back_parts = [f"<b>{html.escape(answer)}</b>"] if answer else []
        if explanation:
            back_parts.append(html.escape(explanation).replace("\n", "<br>"))
        if not prompt or not back_parts:
            continue
        front = html.escape(prompt).replace("\n", "<br>")
        back = "<br><br>".join(back_parts)
        lines.append(f"{front}\t{back}\t{' '.join(tags)}")
    return _file("\n".join(lines) + "\n", "astra-anki.txt", "text/tab-separated-values; charset=utf-8")


def _ics_escape(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\r", "\\n")
        .replace("\n", "\\n")
    )


def _fold(line: str) -> str:
    """Split a line into 75-octet chunks, as RFC 5545 asks for calendar files."""
    parts: list[str] = []
    current = ""
    size = 0
    for char in line:
        width = len(char.encode("utf-8"))
        if size + width > 75:
            parts.append(current)
            current, size = " ", 1
        current += char
        size += width
    parts.append(current)
    return "\r\n".join(parts)


def _ics_event(uid: str, day: date, summary: str, description: str, stamp: str) -> list[str]:
    return [
        "BEGIN:VEVENT",
        f"UID:{uid}",
        f"DTSTAMP:{stamp}",
        f"DTSTART;VALUE=DATE:{day.strftime('%Y%m%d')}",
        f"DTEND;VALUE=DATE:{(day + timedelta(days=1)).strftime('%Y%m%d')}",
        f"SUMMARY:{_ics_escape(summary)}",
        f"DESCRIPTION:{_ics_escape(description)}",
        "END:VEVENT",
    ]


@router.get("/export/google-calendar")
def export_google_calendar(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """iCalendar file with skill reviews and goal dates for Google Calendar."""
    now = utcnow()
    today = as_utc(now).date()
    horizon = today + timedelta(days=90)
    stamp = as_utc(now).strftime("%Y%m%dT%H%M%SZ")
    lang = _lang(current)
    tr = translator(current)
    app_url = (settings.app_url or "").rstrip("/")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Astra//Study Plan//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Astra",
    ]

    review_rows = db.execute(
        select(ReviewItem, Skill, Topic)
        .join(Skill, Skill.id == ReviewItem.skill_id)
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(ReviewItem.user_id == current.id, accessible_subject_filter(current.id))
        .order_by(ReviewItem.due_at, ReviewItem.id)
    ).all()
    added = 0
    for review, skill, topic in review_rows:
        if added >= 80:
            break
        due = as_utc(review.due_at).date()
        if due > horizon:
            continue
        start = max(due, today)
        skill_title = tr.skill_title(skill)
        topic_title = tr.topic_title(topic)
        summary = (
            f'Astra: review "{skill_title}"' if lang == "en" else f"Astra: повторить «{skill_title}»"
        )
        description = f"{topic_title}"
        if app_url:
            description += f"\n{app_url}/learn?skill={skill.id}"
        lines += _ics_event(f"astra-review-{review.id}@astra", start, summary, description, stamp)
        added += 1

    goals = db.execute(
        select(Goal).where(Goal.user_id == current.id, Goal.status == "active").order_by(Goal.id)
    ).scalars()
    for goal in goals:
        target = goal.target_date
        if target is None or target < today or target > horizon:
            continue
        summary = f'Astra: goal — {goal.title}' if lang == "en" else f"Astra: цель — {goal.title}"
        description = f"{app_url}/planner" if app_url else "Astra"
        lines += _ics_event(f"astra-goal-{goal.id}@astra", target, summary, description, stamp)

    lines.append("END:VCALENDAR")
    body = "".join(_fold(line) + "\r\n" for line in lines)
    return _file(body, "astra-calendar.ics", "text/calendar; charset=utf-8")


class _SkillImportIn(BaseModel):
    csv: str = Field(max_length=512 * 1024)


@router.post("/import/skills")
def import_skills(
    body: _SkillImportIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Read the Notion skills CSV back and apply status and estimate to the learner's progress."""
    text = body.csv.lstrip("\ufeff")
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows:
        raise HTTPException(status_code=400, detail="import_empty")

    skill_rows = db.execute(
        select(Skill.id, Skill.title)
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(accessible_subject_filter(current.id))
    ).all()
    ids_by_title: dict[str, list[int]] = {}
    for skill_id, title in skill_rows:
        ids_by_title.setdefault(title.strip().lower(), []).append(skill_id)
    states = {
        st.skill_id: st
        for st in db.execute(
            select(LearnerSkillState).where(LearnerSkillState.user_id == current.id)
        ).scalars()
    }

    def cell(row: dict[str, str | None], *names: str) -> str:
        for name in names:
            value = row.get(name)
            if value and value.strip():
                return value.strip()
        return ""

    updated = unchanged = unknown = skipped = 0
    now = utcnow()
    for row in rows:
        ids = ids_by_title.get(cell(row, "Skill", "Навык").lower(), [])
        if len(ids) != 1:
            unknown += 1
            continue
        skill_id = ids[0]
        state = states.get(skill_id)
        raw_status = cell(row, "Status", "Статус")
        raw_estimate = cell(row, "Estimate", "Оценка")
        status = _STATUS_ALIASES.get(raw_status.lower()) if raw_status else (state.status if state else None)
        if status is None:
            skipped += 1
            continue
        mastery: float | None = None
        if raw_estimate:
            match = re.fullmatch(r"(\d{1,3})\s*%?", raw_estimate)
            if match is None or int(match.group(1)) > 100:
                skipped += 1
                continue
            mastery = int(match.group(1)) / 100
        if state is None:
            state = LearnerSkillState(
                user_id=current.id,
                skill_id=skill_id,
                status=status,
                mastery=mastery,
                model_version="manual-import",
            )
            db.add(state)
            states[skill_id] = state
            updated += 1
            continue
        if state.status != status or (mastery is not None and state.mastery != mastery):
            state.status = status
            if mastery is not None:
                state.mastery = mastery
            state.updated_at = now
            updated += 1
        else:
            unchanged += 1
    db.commit()
    return {
        "total": len(rows),
        "updated": updated,
        "unchanged": unchanged,
        "unknown": unknown,
        "skipped": skipped,
    }

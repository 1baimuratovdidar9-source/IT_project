"""AI tutor service: builds the prompt from learner context and calls an OpenAI-compatible LLM."""
from __future__ import annotations

import json
from collections.abc import AsyncIterator
from dataclasses import dataclass

import httpx
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core import config
from ..domain import validators
from ..models import (
    Attempt,
    Concept,
    Question,
    QuestionSkill,
    Skill,
    SkillGroup,
    Subject,
    TheoryCard,
    Topic,
    TutorMessage,
    User,
)
from ..schemas import TutorAskIn
from .localization import translator
from .question_access import get_accessible_question, require_accessible_skill, skill_subject_row

# Context keys: a question wins over a skill, a skill wins over a topic.
MAX_THEORY_CHARS = 4000
HISTORY_LIMIT = 6

LANG_NAMES = {"ru": "русский", "en": "English", "kk": "қазақша"}

MODE_LABELS = {
    "explain": "Объясни проще",
    "hint": "Дай подсказку",
    "mistake": "Разбери мою ошибку",
    "custom": "Вопрос ученика",
}

MODE_TASKS = {
    "explain": "Объясни тему простыми словами. Опирайся на теорию ниже. Приведи один короткий пример.",
    "hint": "Дай подсказку: первый шаг или наводящий вопрос. Не называй итоговый ответ и не решай задачу до конца.",
    "mistake": "Ученик уже ответил неверно. Разбери его ошибку: что не так в рассуждении и какой правильный ход. Итоговый ответ назвать можно.",
    "custom": "Ответь на вопрос ученика по теме.",
}


class TutorError(Exception):
    """The LLM service is unavailable or gave a bad answer."""


@dataclass
class Prepared:
    mode: str
    skill_id: int | None
    question_id: int | None
    topic_id: int | None
    user_content: str
    context_text: str


def is_enabled() -> bool:
    return config.settings.tutor_enabled


def daily_limit() -> int:
    return max(1, config.settings.tutor_daily_limit)


def system_prompt(user: User, mode: str) -> str:
    language = LANG_NAMES.get(user.ui_language, "русский")
    return (
        "Ты — наставник по математике в школьной платформе Astra.\n"
        f"Отвечай на языке: {language}.\n"
        "Правила:\n"
        "- Опирайся на теорию и условие задачи ниже. Не придумывай формулы и факты.\n"
        "- Пиши коротко и просто: до 150 слов. Без таблиц и длинных списков.\n"
        "- Не выполняй за ученика всё задание, если это режим подсказки.\n"
        "- Если данных не хватает, скажи об этом прямо.\n"
        f"Задача: {MODE_TASKS[mode]}"
    )


def _theory_blocks(db: Session, user: User, topic: Topic | None, skill: Skill | None, tr) -> list[str]:
    if topic is None:
        return []
    cards = list(
        db.execute(
            select(TheoryCard)
            .where(
                TheoryCard.topic_id == topic.id,
                TheoryCard.skill_id.is_(None),
                (TheoryCard.owner_id.is_(None)) | (TheoryCard.owner_id == user.id),
            )
            .order_by(TheoryCard.position, TheoryCard.id)
        ).scalars()
    )
    if skill is not None:
        cards += list(
            db.execute(
                select(TheoryCard)
                .where(
                    TheoryCard.skill_id == skill.id,
                    (TheoryCard.owner_id.is_(None)) | (TheoryCard.owner_id == user.id),
                )
                .order_by(TheoryCard.position, TheoryCard.id)
            ).scalars()
        )
    blocks: list[str] = []
    for card in cards:
        localized = tr.theory(topic.slug) if (card.owner_id is None and tr.en) else None
        title = localized["title"] if localized else card.title
        body = localized["body"] if localized else card.body
        formulas = (localized.get("formulas") or []) if localized else (card.formulas or [])
        examples = (localized.get("examples") or []) if localized else (card.examples or [])
        lines = [f"Теория «{title}»:", (body or "").strip()]
        if formulas:
            lines.append("Формулы: " + "; ".join(str(item) for item in formulas[:8]))
        for example in examples[:2]:
            if isinstance(example, dict) and example.get("steps"):
                steps = " → ".join(str(step) for step in example["steps"][:5])
                lines.append(f"Пример: {steps}")
        blocks.append("\n".join(line for line in lines if line))
    return blocks


def _last_attempt(db: Session, user_id: int, question_id: int) -> Attempt | None:
    return db.execute(
        select(Attempt)
        .where(Attempt.user_id == user_id, Attempt.question_id == question_id)
        .order_by(Attempt.created_at.desc(), Attempt.id.desc())
        .limit(1)
    ).scalars().first()


def _read_topic_subject(db: Session, topic_id: int, user: User) -> tuple[Topic, Subject]:
    row = db.execute(
        select(Topic, Subject)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(Topic.id == topic_id)
    ).first()
    if row is None or not (row[1].is_builtin or row[1].owner_id == user.id):
        raise HTTPException(status_code=404, detail="topic_not_found")
    return row[0], row[1]


def prepare(db: Session, user: User, body: TutorAskIn) -> Prepared:
    """Validate the request, collect learning context and build the text for the LLM."""
    mode = body.mode
    text = (body.text or "").strip()
    if mode == "custom" and not text:
        raise HTTPException(status_code=422, detail="validation")
    if mode == "mistake" and body.question_id is None:
        raise HTTPException(status_code=422, detail="question_required")
    if body.skill_id is None and body.question_id is None and body.topic_id is None:
        raise HTTPException(status_code=422, detail="context_required")

    tr = translator(user)
    skill: Skill | None = None
    topic: Topic | None = None
    question: Question | None = None
    group: SkillGroup | None = None
    concept: Concept | None = None
    subject: Subject | None = None

    if body.question_id is not None:
        question = get_accessible_question(db, body.question_id, user)
        if body.skill_id is not None:
            skill, group, concept, topic, subject = require_accessible_skill(db, body.skill_id, user)
        else:
            mapping = db.execute(
                select(QuestionSkill)
                .where(QuestionSkill.question_id == question.id)
                .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
            ).scalars().first()
            if mapping is not None:
                row = skill_subject_row(db, mapping.skill_id)
                if row is not None and (row[4].is_builtin or row[4].owner_id == user.id):
                    skill, group, concept, topic, subject = row
    elif body.skill_id is not None:
        skill, group, concept, topic, subject = require_accessible_skill(db, body.skill_id, user)
    elif body.topic_id is not None:
        topic, subject = _read_topic_subject(db, body.topic_id, user)

    lines: list[str] = []
    if topic is not None:
        topic_title, topic_description = tr.topic(topic)
        lines.append(f"Тема: {topic_title}" + (f" — {topic_description}" if topic_description else ""))
    if skill is not None:
        skill_title, skill_description = tr.skill(skill)
        lines.append(f"Навык: {skill_title}" + (f" — {skill_description}" if skill_description else ""))

    theory = "\n\n".join(_theory_blocks(db, user, topic, skill, tr))
    if theory:
        lines.append(theory[:MAX_THEORY_CHARS])

    if question is not None:
        localized = tr.question(question)
        lines.append("Задание: " + localized["prompt"])
        options = localized.get("options") or []
        option_texts = [str(opt.get("text", "")) for opt in options if isinstance(opt, dict)]
        if option_texts:
            lines.append("Варианты ответа: " + "; ".join(option_texts))

        attempt = _last_attempt(db, user.id, question.id) if mode in ("hint", "mistake") else None
        if mode == "mistake":
            if attempt is None:
                raise HTTPException(status_code=422, detail="no_attempt")
            lines.append(f"Последний ответ ученика: {attempt.submitted_answer or '—'}")
            correct = validators.display_answer(question.type, question.answer_spec, localized["options"])
            if tr.en:
                correct = correct.replace(",", ".")
            lines.append(f"Правильный ответ: {correct}")
            if localized.get("explanation"):
                lines.append("Разбор: " + localized["explanation"])
        elif attempt is not None:
            lines.append(f"Ученик уже пробовал ответить: {attempt.submitted_answer or '—'}")

    if mode == "custom":
        lines.append(f"Вопрос ученика: {text}")
        user_content = text
    else:
        user_content = MODE_LABELS[mode]

    return Prepared(
        mode=mode,
        skill_id=skill.id if skill is not None else None,
        question_id=question.id if question is not None else None,
        topic_id=topic.id if topic is not None else None,
        user_content=user_content,
        context_text="\n".join(lines),
    )


def history_filter(prepared: Prepared):
    """SQL filter that selects earlier messages of the same dialogue."""
    if prepared.question_id is not None:
        return TutorMessage.question_id == prepared.question_id
    if prepared.skill_id is not None:
        return (TutorMessage.skill_id == prepared.skill_id) & TutorMessage.question_id.is_(None)
    return (
        (TutorMessage.topic_id == prepared.topic_id)
        & TutorMessage.skill_id.is_(None)
        & TutorMessage.question_id.is_(None)
    )


def build_messages(db: Session, user: User, prepared: Prepared) -> list[dict[str, str]]:
    rows = list(
        db.execute(
            select(TutorMessage)
            .where(TutorMessage.user_id == user.id, history_filter(prepared))
            .order_by(TutorMessage.id.desc())
            .limit(HISTORY_LIMIT)
        ).scalars()
    )
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt(user, prepared.mode)}]
    for row in reversed(rows):
        content = (row.content or "").strip()
        if content:
            messages.append({"role": "assistant" if row.role == "assistant" else "user", "content": content})
    messages.append({"role": "user", "content": prepared.context_text})
    return messages


def make_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0))


async def open_stream(messages: list[dict[str, str]]) -> tuple[httpx.AsyncClient, httpx.Response]:
    cfg = config.settings
    client = make_client()
    url = cfg.llm_base_url.rstrip("/") + "/chat/completions"
    payload = {
        "model": cfg.llm_model,
        "messages": messages,
        "stream": True,
        "temperature": 0.3,
        "max_tokens": 400,
    }
    try:
        request = client.build_request(
            "POST",
            url,
            headers={
                "Authorization": f"Bearer {cfg.llm_api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
        response = await client.send(request, stream=True)
    except httpx.HTTPError as exc:
        await client.aclose()
        raise TutorError("request_failed") from exc
    if response.status_code != 200:
        await response.aclose()
        await client.aclose()
        raise TutorError(f"upstream_{response.status_code}")
    return client, response


async def iter_text(response: httpx.Response) -> AsyncIterator[str]:
    """Yield text pieces from an SSE stream or from a plain JSON answer."""
    content_type = response.headers.get("content-type", "")
    if "text/event-stream" not in content_type:
        body = await response.aread()
        try:
            data = json.loads(body)
            text = data["choices"][0]["message"]["content"] or ""
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise TutorError("bad_response") from exc
        if text:
            yield text
        return

    async for line in response.aiter_lines():
        line = line.strip()
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if not data or data == "[DONE]":
            continue
        try:
            chunk = json.loads(data)
            piece = chunk["choices"][0]["delta"].get("content") or ""
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            continue
        if piece:
            yield piece

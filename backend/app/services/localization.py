"""Localization of built-in content.

Built-in math material is stored in Russian. English texts live in ``math_en.json``
next to ``math.json`` and are served when the learner's content language is English.
Kazakh texts use the same structure in ``math_kk.json``; until a field is translated,
the stored Russian text is shown for that field. User-created content is never translated.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from ..core.config import settings
from ..domain.validators import display_answer

CONTENT_DIR = Path(settings.content_path).parent
LANG_FILES = {"en": "math_en.json", "kk": "math_kk.json"}
SUPPORTED_CONTENT_LANGS = ("ru", "en", "kk")


@lru_cache(maxsize=4)
def _lang_data(lang: str) -> dict | None:
    """Load the translation file for one language. Missing file means full fallback to Russian."""
    name = LANG_FILES.get(lang)
    if not name:
        return None
    path = CONTENT_DIR / name
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def content_language(user) -> str:
    lang = getattr(user, "content_language", "ru")
    return lang if lang in SUPPORTED_CONTENT_LANGS else "ru"


class Translator:
    """Returns localized strings for built-in rows; falls back to the stored text."""

    def __init__(self, user=None):
        self.lang = content_language(user) if user is not None else "ru"
        self.en = self.lang == "en"
        self._subject: dict | None = None
        self._topics: dict[str, dict] = {}
        self._concepts: dict[str, dict] = {}
        self._groups: dict[str, dict] = {}
        self._skills: dict[str, dict] = {}
        self._questions: dict[str, dict] = {}
        data = _lang_data(self.lang) if self.lang != "ru" else None
        if data:
            self._subject = data["subject"]
            for topic in data["topics"]:
                self._topics[topic["slug"]] = topic
                for concept in topic["concepts"]:
                    self._concepts[concept["slug"]] = concept
                    for group in concept["skill_groups"]:
                        self._groups[group["slug"]] = group
                        for skill in group["skills"]:
                            self._skills[skill["slug"]] = skill
            for question in data["questions"]:
                self._questions[question["external_key"]] = question

    def subject(self, subject) -> tuple[str, str]:
        if self._subject and getattr(subject, "is_builtin", False) and subject.slug:
            return self._subject["title"], self._subject.get("description", "")
        return subject.title, subject.description

    def topic(self, topic) -> tuple[str, str]:
        item = self._topics.get(topic.slug) if topic.slug else None
        if item:
            return item.get("title") or topic.title, item.get("description") or topic.description
        return topic.title, topic.description

    def concept(self, concept) -> tuple[str, str]:
        item = self._concepts.get(concept.slug) if concept.slug else None
        if item:
            return item.get("title") or concept.title, item.get("description") or concept.description
        return concept.title, concept.description

    def group(self, group) -> str:
        item = self._groups.get(group.slug) if group.slug else None
        if item and item.get("title"):
            return item["title"]
        return group.title

    def skill(self, skill) -> tuple[str, str]:
        item = self._skills.get(skill.slug) if skill.slug else None
        if item:
            return item.get("title") or skill.title, item.get("description") or skill.description
        return skill.title, skill.description

    def skill_title(self, skill) -> str:
        return self.skill(skill)[0]

    def subject_title(self, subject) -> str:
        return self.subject(subject)[0]

    def topic_title(self, topic) -> str:
        return self.topic(topic)[0]

    def question(self, question) -> dict:
        """Localized prompt, explanation, hint and options for a built-in question."""
        item = self._questions.get(question.external_key) if question.external_key else None
        if not item:
            return {
                "prompt": question.prompt,
                "explanation": question.explanation or "",
                "hint": getattr(question, "hint", "") or "",
                "options": question.options or [],
            }
        return {
            "prompt": item.get("prompt") or question.prompt,
            "explanation": item.get("explanation") or (question.explanation or ""),
            "hint": item.get("hint") or (getattr(question, "hint", "") or ""),
            "options": item.get("options") or (question.options or []),
        }

    def question_text(self, external_key: str | None, prompt: str) -> str:
        if external_key and external_key in self._questions:
            return self._questions[external_key].get("prompt") or prompt
        return prompt

    def skill_title_by_slug(self, slug: str | None, fallback: str) -> str:
        if slug and slug in self._skills:
            return self._skills[slug].get("title") or fallback
        return fallback

    def theory(self, topic_slug: str | None) -> dict | None:
        """Translated theory for a topic, or None when no translation exists yet."""
        if not topic_slug:
            return None
        topic = self._topics.get(topic_slug)
        if not topic:
            return None
        return topic.get("theory")


def translator(user=None) -> Translator:
    return Translator(user)


class _LangUser:
    def __init__(self, lang: str):
        self.content_language = lang


def translator_lang(lang: str) -> Translator:
    return Translator(_LangUser(lang))


def correct_answer_text(question, tr: Translator) -> str:
    """Human-readable correct answer in the learner's content language."""
    options = tr.question(question)["options"]
    answer = display_answer(question.type, question.answer_spec, options)
    return answer.replace(",", ".") if tr.en else answer

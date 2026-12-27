"""Localization of built-in content.

Built-in math material is stored in Russian. English texts live in ``math_en.json``
next to ``math.json`` and are served when the learner's content language is English.
User-created content is never translated.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from ..core.config import settings
from ..domain.validators import display_answer

EN_PATH = Path(settings.content_path).parent / "math_en.json"


@lru_cache(maxsize=1)
def _en_data() -> dict:
    return json.loads(EN_PATH.read_text(encoding="utf-8"))


def content_language(user) -> str:
    return "en" if getattr(user, "content_language", "ru") == "en" else "ru"


class Translator:
    """Returns localized strings for built-in rows; falls back to the stored text."""

    def __init__(self, user=None):
        self.en = content_language(user) == "en" if user is not None else False
        self._topics: dict[str, dict] = {}
        self._concepts: dict[str, dict] = {}
        self._groups: dict[str, dict] = {}
        self._skills: dict[str, dict] = {}
        self._questions: dict[str, dict] = {}
        if self.en:
            data = _en_data()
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

    @property
    def lang(self) -> str:
        return "en" if self.en else "ru"

    def subject(self, subject) -> tuple[str, str]:
        if self.en and getattr(subject, "is_builtin", False) and subject.slug:
            return self._subject["title"], self._subject.get("description", "")
        return subject.title, subject.description

    def topic(self, topic) -> tuple[str, str]:
        item = self._topics.get(topic.slug) if self.en and topic.slug else None
        if item:
            return item["title"], item.get("description", "")
        return topic.title, topic.description

    def concept(self, concept) -> tuple[str, str]:
        item = self._concepts.get(concept.slug) if self.en and concept.slug else None
        if item:
            return item["title"], item.get("description", "")
        return concept.title, concept.description

    def group(self, group) -> str:
        item = self._groups.get(group.slug) if self.en and group.slug else None
        return item["title"] if item else group.title

    def skill(self, skill) -> tuple[str, str]:
        item = self._skills.get(skill.slug) if self.en and skill.slug else None
        if item:
            return item["title"], item.get("description", "")
        return skill.title, skill.description

    def skill_title(self, skill) -> str:
        return self.skill(skill)[0]

    def subject_title(self, subject) -> str:
        return self.subject(subject)[0]

    def topic_title(self, topic) -> str:
        return self.topic(topic)[0]

    def question(self, question) -> dict:
        """Localized prompt, explanation and options for a built-in question."""
        item = self._questions.get(question.external_key) if self.en and question.external_key else None
        if not item:
            return {
                "prompt": question.prompt,
                "explanation": question.explanation or "",
                "hint": getattr(question, "hint", "") or "",
                "options": question.options or [],
            }
        return {
            "prompt": item["prompt"],
            "explanation": item.get("explanation", ""),
            "hint": item.get("hint", "") or "",
            "options": item.get("options") or [],
        }

    def question_text(self, external_key: str | None, prompt: str) -> str:
        if self.en and external_key and external_key in self._questions:
            return self._questions[external_key]["prompt"]
        return prompt

    def skill_title_by_slug(self, slug: str | None, fallback: str) -> str:
        if self.en and slug and slug in self._skills:
            return self._skills[slug]["title"]
        return fallback

    def theory(self, topic_slug: str | None) -> dict | None:
        if not (self.en and topic_slug):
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

"""Pydantic request models for the API."""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

Lang = Literal["ru", "en", "kk"]
Theme = Literal["light", "dark", "ocean", "sunset", "indigo", "indigoLight"]
Confidence = Literal["low", "medium", "high"]


class RegisterIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)


class LoginIn(BaseModel):
    email: str
    password: str


class EmailIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class PasswordResetConfirmIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=8, max_length=128)


class PreferencesIn(BaseModel):
    ui_language: Lang | None = None
    content_language: Lang | None = None
    theme: Theme | None = None
    consent_aggregate: bool | None = None


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountIn(BaseModel):
    password: str


class SubjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    language: Lang = "ru"


class SubjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    language: Lang | None = None


class TopicCreate(BaseModel):
    subject_id: int
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)


class ConceptCreate(BaseModel):
    topic_id: int
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)


class SkillGroupCreate(BaseModel):
    concept_id: int
    title: str = Field(min_length=1, max_length=200)


class SkillCreate(BaseModel):
    skill_group_id: int
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    parent_skill_id: int | None = None


class NamedUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)


class SkillUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    parent_skill_id: int | None = None


class OptionIn(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    text: str = Field(min_length=1, max_length=500)


class SkillMappingIn(BaseModel):
    skill_id: int
    weight: float = Field(default=1.0, gt=0, le=1)
    is_primary: bool = False


class TheoryCreate(BaseModel):
    topic_id: int | None = None
    skill_id: int | None = None
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=20000)
    formulas: list[str] = Field(default_factory=list, max_length=30)
    examples: list[dict] = Field(default_factory=list, max_length=30)
    diagrams: list[dict] = Field(default_factory=list, max_length=20)
    position: int = 0


class TheoryUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    body: str | None = Field(default=None, min_length=1, max_length=20000)
    formulas: list[str] | None = Field(default=None, max_length=30)
    examples: list[dict] | None = Field(default=None, max_length=30)
    diagrams: list[dict] | None = Field(default=None, max_length=20)
    position: int | None = None


class QuestionCreate(BaseModel):
    prompt: str = Field(min_length=1, max_length=4000)
    type: str = Field(min_length=1, max_length=30)
    options: list[OptionIn] | None = None
    answer_spec: dict = Field(default_factory=dict)
    explanation: str = Field(default="", max_length=4000)
    hint: str = Field(default="", max_length=1000)
    difficulty: int = 2
    language: Lang = "ru"
    skills: list[SkillMappingIn]


class QuestionUpdate(BaseModel):
    prompt: str | None = Field(default=None, min_length=1, max_length=4000)
    options: list[OptionIn] | None = None
    answer_spec: dict | None = None
    explanation: str | None = Field(default=None, max_length=4000)
    hint: str | None = Field(default=None, max_length=1000)
    difficulty: int | None = None
    language: Lang | None = None
    skills: list[SkillMappingIn] | None = None


class AttemptIn(BaseModel):
    answer: str = Field(default="", max_length=2000)
    hints_used: bool = False
    solution_seen: bool = False
    confidence: Confidence | None = None
    time_spent_seconds: int | None = Field(default=None, ge=0, le=86400)


class ErrorReasonIn(BaseModel):
    error_type: str = Field(min_length=1, max_length=30)
    note: str = Field(default="", max_length=1000)


class QuestionImportIn(BaseModel):
    subject_id: int | None = None
    questions: list[dict] = Field(default_factory=list)


class LibraryFileIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    content_type: str = Field(default="application/octet-stream", max_length=100)
    data_base64: str = Field(min_length=1)
    subject_id: int | None = None
    topic_id: int | None = None
    skill_id: int | None = None


class LibraryFileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    subject_id: int | None = None
    topic_id: int | None = None
    skill_id: int | None = None


class GraphIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    state: dict


class GraphUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    state: dict | None = None


class GraphShareIn(BaseModel):
    enabled: bool


TutorMode = Literal["explain", "hint", "mistake", "custom"]


class TutorAskIn(BaseModel):
    mode: TutorMode
    skill_id: int | None = None
    question_id: int | None = None
    topic_id: int | None = None
    text: str = Field(default="", max_length=1000)


class FeedbackIn(BaseModel):
    skill_id: int
    action: str = Field(min_length=1, max_length=20)
    decision: Literal["accepted", "skipped"]


class ContactMessageIn(BaseModel):
    name: str = Field(default="", max_length=120)
    email: str = Field(default="", max_length=255)
    page: str = Field(default="", max_length=200)
    message: str = Field(min_length=5, max_length=4000)


class GoalCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    subject_id: int | None = None
    target_date: date | None = None


class GoalUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    subject_id: int | None = None
    target_date: date | None = None
    status: Literal["active", "archived"] | None = None

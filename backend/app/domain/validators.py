"""Deterministic answer validation and question payload validation.

Validators are registered by question type. A new subject-specific validator can be added
with ``register_validator`` without changing the common learning model.
"""
from __future__ import annotations

import random
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Callable

SUPPORTED_TYPES = ("single_choice", "short_answer")
DIFFICULTY_RANGE = (1, 4)
MIN_OPTIONS = 2
MAX_OPTIONS = 8


@dataclass(frozen=True)
class ValidationResult:
    is_correct: bool
    code: str  # correct | incorrect | invalid_format | unsupported_type


ValidatorFn = Callable[[dict, list | None, str], ValidationResult]
_VALIDATORS: dict[str, ValidatorFn] = {}


class QuestionPayloadError(ValueError):
    """Raised when a question payload is structurally invalid."""


def register_validator(question_type: str, fn: ValidatorFn) -> None:
    _VALIDATORS[question_type] = fn


def supported_types() -> tuple[str, ...]:
    return tuple(_VALIDATORS.keys())


def _normalise_text(value: str) -> str:
    text = value.strip().lower().replace("ё", "е")
    text = text.replace("\u00a0", " ")
    text = " ".join(text.split())
    return text


def _normalise_number(value: str) -> Decimal | None:
    text = value.strip().replace("\u00a0", "").replace(" ", "")
    text = text.replace("−", "-").replace("–", "-").replace("—", "-")
    text = text.replace(",", ".")
    if not text or text in {"+", "-", "."}:
        return None
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def validate_single_choice(answer_spec: dict, options: list | None, submitted: str) -> ValidationResult:
    correct = answer_spec.get("correct_option_id")
    if not options or correct not in {opt.get("id") for opt in options}:
        return ValidationResult(False, "unsupported_type")
    answer = (submitted or "").strip()
    if answer not in {opt.get("id") for opt in options}:
        return ValidationResult(False, "invalid_format")
    return ValidationResult(answer == correct, "correct" if answer == correct else "incorrect")


def validate_short_answer(answer_spec: dict, options: list | None, submitted: str) -> ValidationResult:
    mode = answer_spec.get("mode")
    raw = (submitted or "").strip()
    if not raw:
        return ValidationResult(False, "invalid_format")

    if mode == "number":
        expected = _normalise_number(str(answer_spec.get("value", "")))
        if expected is None:
            return ValidationResult(False, "unsupported_type")
        actual = _normalise_number(raw)
        if actual is None:
            return ValidationResult(False, "invalid_format")
        tolerance = Decimal(str(answer_spec.get("tolerance", "0.000001")))
        ok = abs(actual - expected) <= tolerance
        return ValidationResult(ok, "correct" if ok else "incorrect")

    if mode == "text":
        accepted = answer_spec.get("accepted") or []
        if not accepted:
            return ValidationResult(False, "unsupported_type")
        actual = _normalise_text(raw)
        ok = any(actual == _normalise_text(str(item)) for item in accepted)
        return ValidationResult(ok, "correct" if ok else "incorrect")

    return ValidationResult(False, "unsupported_type")


def validate_answer(question_type: str, answer_spec: dict, options: list | None, submitted: str) -> ValidationResult:
    fn = _VALIDATORS.get(question_type)
    if fn is None:
        return ValidationResult(False, "unsupported_type")
    return fn(answer_spec or {}, options, submitted or "")


def display_answer(question_type: str, answer_spec: dict, options: list | None) -> str:
    """Human-readable correct answer for the feedback screen."""
    if question_type == "single_choice":
        correct = (answer_spec or {}).get("correct_option_id")
        for opt in options or []:
            if opt.get("id") == correct:
                return str(opt.get("text", ""))
        return ""
    mode = (answer_spec or {}).get("mode")
    if mode == "number":
        return str(answer_spec.get("value", "")).replace(".", ",")
    accepted = (answer_spec or {}).get("accepted") or []
    return str(accepted[0]) if accepted else ""


def _format_choice(value: Decimal) -> str:
    text = format(value.normalize(), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text.replace(".", ",")


def build_numeric_choices(
    question_type: str, answer_spec: dict | None, seed: str | int = 0
) -> list[str]:
    """Build four answer choices for a numeric short-answer question.

    The correct value comes from the question bank; the three distractors are
    deterministic neighbours (sign, double, plus/minus one). The order depends
    on the question seed, so the options are stable for every attempt.
    """
    if question_type != "short_answer":
        return []
    spec = answer_spec or {}
    if spec.get("mode") != "number":
        return []
    try:
        correct = Decimal(str(spec.get("value", "")))
    except InvalidOperation:
        return []
    if not correct.is_finite():
        return []

    def usable(value: Decimal) -> Decimal | None:
        if not value.is_finite():
            return None
        if abs(value - correct) < Decimal("0.000001"):
            return None
        return value

    if correct == 0:
        raw = [Decimal(1), Decimal(-1), Decimal(2), Decimal(-2), Decimal("0.5")]
    elif correct == correct.to_integral_value():
        raw = [-correct, correct + 1, correct - 1, correct * 2, -(correct + 1), correct + 2, correct * 10]
    else:
        raw = [-correct, correct + 1, correct - 1, correct * 2, correct / 2, -correct * 2]

    distractors: list[Decimal] = []
    for item in raw:
        value = usable(item)
        if value is None:
            continue
        if any(abs(value - taken) < Decimal("0.000001") for taken in distractors):
            continue
        distractors.append(value)
        if len(distractors) == 3:
            break

    step = Decimal(1)
    k = 2
    while len(distractors) < 3:
        for value in (correct + step * k, correct - step * k):
            candidate = usable(value)
            if candidate is None:
                continue
            if any(abs(candidate - taken) < Decimal("0.000001") for taken in distractors):
                continue
            distractors.append(candidate)
            if len(distractors) == 3:
                break
        k += 1

    options = [correct, *distractors]
    random.Random(str(seed)).shuffle(options)
    return [_format_choice(value) for value in options]


def validate_question_payload(payload: dict) -> None:
    """Check structure, options, answer spec and skill mapping before saving.

    Raises QuestionPayloadError with a clear message. Used for user-submitted questions,
    so an invalid question never becomes saved content.
    """
    errors: list[str] = []
    qtype = payload.get("type")
    if qtype not in _VALIDATORS:
        errors.append(f"unsupported question type: {qtype!r}")
    if not str(payload.get("prompt") or "").strip():
        errors.append("prompt is required")
    difficulty = payload.get("difficulty", 2)
    if not isinstance(difficulty, int) or not (DIFFICULTY_RANGE[0] <= difficulty <= DIFFICULTY_RANGE[1]):
        errors.append(f"difficulty must be an integer from {DIFFICULTY_RANGE[0]} to {DIFFICULTY_RANGE[1]}")
    language = payload.get("language", "ru")
    if language not in {"ru", "en", "kk"}:
        errors.append("language must be ru, en or kk")
    hint = payload.get("hint", "")
    if hint is not None and not isinstance(hint, str):
        errors.append("hint must be a string")
    elif isinstance(hint, str) and len(hint) > 1000:
        errors.append("hint must be at most 1000 characters")

    options = payload.get("options")
    spec = payload.get("answer_spec") or {}

    if qtype == "single_choice":
        if not isinstance(options, list) or not (MIN_OPTIONS <= len(options) <= MAX_OPTIONS):
            errors.append(f"single_choice needs {MIN_OPTIONS}..{MAX_OPTIONS} options")
        else:
            ids = [str(opt.get("id", "")).strip() for opt in options if isinstance(opt, dict)]
            texts = [str(opt.get("text", "")).strip() for opt in options if isinstance(opt, dict)]
            if len(ids) != len(options) or len(texts) != len(options):
                errors.append("every option needs id and text")
            if any(not x for x in ids) or any(not x for x in texts):
                errors.append("option id and text must not be empty")
            if len(set(ids)) != len(ids):
                errors.append("option ids must be unique")
            correct = spec.get("correct_option_id")
            if correct not in ids:
                errors.append("correct_option_id must match one of the options")
    elif qtype == "short_answer":
        mode = spec.get("mode")
        # A custom registered type only needs the common fields; its validator owns answer rules.
        if mode == "number":
            if _normalise_number(str(spec.get("value", ""))) is None:
                errors.append("answer_spec.value must be a number")
            tolerance = spec.get("tolerance", "0.000001")
            try:
                if Decimal(str(tolerance)) < 0:
                    errors.append("tolerance must not be negative")
            except InvalidOperation:
                errors.append("tolerance must be a number")
        elif mode == "text":
            accepted = spec.get("accepted")
            if not isinstance(accepted, list) or not accepted or any(not str(x).strip() for x in accepted):
                errors.append("answer_spec.accepted must be a non-empty list of strings")
        else:
            errors.append("short_answer answer_spec.mode must be 'number' or 'text'")

    skills = payload.get("skills") or []
    if not skills:
        errors.append("at least one skill mapping is required")
    else:
        seen: set[int] = set()
        primary = 0
        for item in skills:
            sid = item.get("skill_id")
            if not isinstance(sid, int):
                errors.append("skill_id must be an integer")
                continue
            if sid in seen:
                errors.append("skill mappings must be unique")
            seen.add(sid)
            weight = item.get("weight", 1.0)
            if not isinstance(weight, (int, float)) or not (0 < weight <= 1):
                errors.append("skill weight must be greater than 0 and at most 1")
            if item.get("is_primary"):
                primary += 1
        if primary != 1:
            errors.append("exactly one skill mapping must be primary")

    if errors:
        raise QuestionPayloadError("; ".join(errors))


register_validator("single_choice", validate_single_choice)
register_validator("short_answer", validate_short_answer)

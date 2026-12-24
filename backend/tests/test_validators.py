"""Deterministic validators and question payload validation."""
from __future__ import annotations

import pytest

from app.domain import validators
from app.domain.validators import (
    QuestionPayloadError,
    ValidationResult,
    display_answer,
    validate_answer,
    validate_question_payload,
)

NUM = {"mode": "number", "value": "0.75", "tolerance": "0.000001"}
OPTIONS = [
    {"id": "a", "text": "2/3"},
    {"id": "b", "text": "3/4"},
]


def test_numeric_answer_accepts_comma_spaces_and_unicode_minus():
    assert validate_answer("short_answer", NUM, None, "0,75").is_correct
    assert validate_answer("short_answer", NUM, None, "  0.750 ").is_correct
    assert validate_answer("short_answer", {"mode": "number", "value": "-1"}, None, "−1").is_correct
    assert validate_answer("short_answer", {"mode": "number", "value": "-1"}, None, "–1").is_correct
    result = validate_answer("short_answer", NUM, None, "0.5")
    assert result == ValidationResult(False, "incorrect")


def test_numeric_tolerance_and_invalid_format():
    assert validate_answer("short_answer", NUM, None, "0.7500001").is_correct
    assert validate_answer("short_answer", {"mode": "number", "value": "0.75", "tolerance": "0"}, None, "0.7501").is_correct is False
    assert validate_answer("short_answer", NUM, None, "три четверти").code == "invalid_format"
    assert validate_answer("short_answer", NUM, None, "").code == "invalid_format"


def test_text_answer_normalisation():
    spec = {"mode": "text", "accepted": ["Нет корней", "корней нет"]}
    assert validate_answer("short_answer", spec, None, "  нет   КОРНЕЙ ").is_correct
    assert validate_answer("short_answer", spec, None, "два корня").is_correct is False


def test_single_choice_accepts_option_id_only():
    spec = {"correct_option_id": "b"}
    assert validate_answer("single_choice", spec, OPTIONS, "b").is_correct
    assert validate_answer("single_choice", spec, OPTIONS, "a").code == "incorrect"
    assert validate_answer("single_choice", spec, OPTIONS, "3/4").code == "invalid_format"
    assert display_answer("single_choice", spec, OPTIONS) == "3/4"


def test_unknown_question_type_is_not_guessed():
    result = validate_answer("essay", {}, None, "text")
    assert result == ValidationResult(False, "unsupported_type")


def test_new_subject_specific_validator_can_be_registered_without_core_changes():
    def validate_true_false(answer_spec, options, submitted):
        value = submitted.strip().lower()
        if value not in {"true", "false"}:
            return ValidationResult(False, "invalid_format")
        ok = value == str(answer_spec.get("correct", "")).lower()
        return ValidationResult(ok, "correct" if ok else "incorrect")

    validators.register_validator("true_false", validate_true_false)
    try:
        assert validate_answer("true_false", {"correct": True}, None, "true").is_correct
        # The common payload validation accepts a registered custom type.
        validate_question_payload(
            {
                "type": "true_false",
                "prompt": "2 + 2 = 4",
                "options": None,
                "answer_spec": {"correct": True},
                "difficulty": 1,
                "language": "ru",
                "skills": [{"skill_id": 1, "weight": 1.0, "is_primary": True}],
            }
        )
    finally:
        validators._VALIDATORS.pop("true_false", None)


def base_payload():
    return {
        "type": "single_choice",
        "prompt": "Сократи дробь 18/24",
        "options": [{"id": "a", "text": "2/3"}, {"id": "b", "text": "3/4"}],
        "answer_spec": {"correct_option_id": "b"},
        "difficulty": 2,
        "language": "ru",
        "skills": [{"skill_id": 1, "weight": 1.0, "is_primary": True}],
    }


def test_valid_question_payload_passes():
    validate_question_payload(base_payload())


@pytest.mark.parametrize(
    "mutate, expected",
    [
        (lambda p: p["answer_spec"].update({"correct_option_id": "z"}), "correct_option_id"),
        (lambda p: p["options"].append({"id": "a", "text": "9/12"}), "unique"),
        (lambda p: p.update({"options": [{"id": "a", "text": "only one"}]}), "options"),
        (lambda p: p.update({"skills": []}), "skill mapping"),
        (
            lambda p: p.update(
                {
                    "skills": [
                        {"skill_id": 1, "weight": 1.0, "is_primary": True},
                        {"skill_id": 2, "weight": 1.0, "is_primary": True},
                    ]
                }
            ),
            "primary",
        ),
        (lambda p: p["skills"][0].update({"weight": 0}), "weight"),
        (lambda p: p.update({"prompt": "  "}), "prompt"),
        (lambda p: p.update({"difficulty": 9}), "difficulty"),
        (lambda p: p.update({"type": "short_answer", "answer_spec": {"mode": "number", "value": "abc"}}), "number"),
        (lambda p: p.update({"type": "unknown_kind"}), "unsupported"),
    ],
)
def test_invalid_question_payload_is_rejected(mutate, expected):
    payload = base_payload()
    mutate(payload)
    with pytest.raises(QuestionPayloadError) as exc:
        validate_question_payload(payload)
    assert expected in str(exc.value)


def test_short_answer_text_mode_validation():
    payload = base_payload()
    payload.update(
        {
            "type": "short_answer",
            "options": None,
            "answer_spec": {"mode": "text", "accepted": ["Нет корней"]},
        }
    )
    validate_question_payload(payload)
    payload["answer_spec"] = {"mode": "text", "accepted": []}
    with pytest.raises(QuestionPayloadError):
        validate_question_payload(payload)

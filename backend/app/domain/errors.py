"""Error reasons: fixed codes for what went wrong after a wrong answer."""
from __future__ import annotations

ERROR_TYPES: dict[str, dict[str, str]] = {
    "inattention": {
        "ru": "Невнимательность",
        "en": "Inattention",
        "kk": "Зейінсіздік",
    },
    "concept": {
        "ru": "Не понял правило",
        "en": "Did not understand the rule",
        "kk": "Ережені түсінбедім",
    },
    "calculation": {
        "ru": "Ошибка в вычислении",
        "en": "Calculation mistake",
        "kk": "Есептеу қатесі",
    },
    "formula": {
        "ru": "Перепутал формулу",
        "en": "Mixed up the formula",
        "kk": "Формуланы шатастырдым",
    },
    "knowledge_gap": {
        "ru": "Не хватило знаний",
        "en": "Not enough knowledge",
        "kk": "Білім жетпеді",
    },
    "other": {
        "ru": "Своё объяснение",
        "en": "My own explanation",
        "kk": "Өз түсіндірмем",
    },
}

ERROR_TYPE_CODES = list(ERROR_TYPES)
NOTE_REQUIRED = "other"
MAX_NOTE_LENGTH = 1000


def suggest_error_type(
    time_spent_seconds: int | None,
    hints_used: bool,
    solution_seen: bool,
) -> str | None:
    """A light heuristic hint after a wrong answer. The learner always chooses the reason."""
    if hints_used or solution_seen:
        return "concept"
    if time_spent_seconds is not None and 0 <= time_spent_seconds <= 7:
        return "inattention"
    return None

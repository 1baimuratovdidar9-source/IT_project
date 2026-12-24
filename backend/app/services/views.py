"""Shared view helpers: turn DB rows/state into API-friendly dicts."""
from __future__ import annotations

from datetime import datetime

from ..core.timeutil import as_utc, iso
from ..domain.mastery import blank_state, effective_status
from ..models import LearnerSkillState


def state_view(skill_id: int, state: LearnerSkillState | None, now: datetime) -> dict:
    if state is None:
        result = blank_state(skill_id)
        result["last_attempt_at"] = None
        result["last_independent_at"] = None
        return result
    return {
        "skill_id": skill_id,
        "mastery": state.mastery,
        "evidence_mass": state.evidence_mass,
        "sufficiency": state.sufficiency,
        "uncertainty": state.uncertainty,
        "status": effective_status(state.status, state.last_independent_at, now),
        "attempts_count": state.attempts_count,
        "correct_count": state.correct_count,
        "independent_attempts": state.independent_attempts,
        "last_attempt_at": iso(as_utc(state.last_attempt_at)),
        "last_independent_at": iso(as_utc(state.last_independent_at)),
        "model_version": state.model_version,
    }

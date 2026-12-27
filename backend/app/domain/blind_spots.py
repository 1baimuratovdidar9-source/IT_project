"""Blind spots: unchecked or weak prerequisites that other skills rely on.

A prerequisite skill is a blind spot when at least one accessible skill depends on it and
the learner has not checked it or its mastery is below the weak threshold. Unchecked skills
are never called weak. The rules are deterministic and reuse the thresholds of the gap
hypotheses.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, utcnow
from ..models import KnowledgeRelation, LearnerSkillState, User
from ..services.localization import translator
from .hypotheses import HIGH_STRENGTH_THRESHOLD, WEAK_THRESHOLD
from .mastery import UNASSESSED, effective_status
from .recommendations import skill_contexts

BLIND_SPOT_LIMIT = 100
DEPENDENTS_IN_MESSAGE = 3


def blind_spot_map(db: Session, user: User, now: datetime | None = None) -> dict[int, dict]:
    """Return entries keyed by prerequisite skill id for all blind spots of this learner."""
    now = as_utc(now or utcnow())
    contexts = skill_contexts(db, user.id)
    ctx_by_id = {ctx.skill.id: ctx for ctx in contexts}

    dependents: dict[int, list[int]] = {}
    for rel in db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.relation_type == "PREREQUISITE",
            KnowledgeRelation.is_confirmed.is_(True),
        )
    ).scalars():
        prereq_id, dependent_id = rel.skill_id, rel.related_skill_id
        if prereq_id == dependent_id:
            continue
        if prereq_id not in ctx_by_id or dependent_id not in ctx_by_id:
            continue
        dependents.setdefault(prereq_id, [])
        if dependent_id not in dependents[prereq_id]:
            dependents[prereq_id].append(dependent_id)

    if not dependents:
        return {}

    states = {
        st.skill_id: st
        for st in db.execute(
            select(LearnerSkillState).where(
                LearnerSkillState.user_id == user.id,
                LearnerSkillState.skill_id.in_(list(dependents.keys())),
            )
        ).scalars()
    }

    tr = translator(user)
    en = tr.lang == "en"
    entries: dict[int, dict] = {}
    for prereq_id, dependent_ids in dependents.items():
        ctx = ctx_by_id[prereq_id]
        state = states.get(prereq_id)
        checked = state is not None and state.attempts_count > 0 and state.mastery is not None
        mastery = state.mastery if checked else None
        if checked and mastery >= WEAK_THRESHOLD:
            continue
        reason = "weak" if checked else "unchecked"
        status = (
            effective_status(state.status, state.last_independent_at, now)
            if state is not None and state.attempts_count > 0
            else UNASSESSED
        )
        if reason == "weak":
            strength = "high" if mastery < HIGH_STRENGTH_THRESHOLD else "medium"
        else:
            strength = "unknown"

        prerequisite_title = tr.skill_title(ctx.skill)
        dependent_titles = [tr.skill_title(ctx_by_id[dep_id].skill) for dep_id in dependent_ids]
        shown = dependent_titles[:DEPENDENTS_IN_MESSAGE]
        rest = len(dependent_titles) - len(shown)
        if en:
            if reason == "weak":
                message = f"The level of “{prerequisite_title}” is now {round(mastery * 100)}%. "
                message += "It is the base for: " + ", ".join(f"“{title}”" for title in shown)
            else:
                message = f"The skill “{prerequisite_title}” has not been checked yet. "
                message += "It is the base for: " + ", ".join(f"“{title}”" for title in shown)
            if rest > 0:
                message += f" and {rest} more"
            message += "."
        else:
            if reason == "weak":
                message = f"Сейчас уровень навыка «{prerequisite_title}» — {round(mastery * 100)}%. "
                message += "От него зависят: " + ", ".join(f"«{title}»" for title in shown)
            else:
                message = f"Навык «{prerequisite_title}» ещё не проверялся. "
                message += "От него зависят: " + ", ".join(f"«{title}»" for title in shown)
            if rest > 0:
                message += f" и ещё {rest}"
            message += "."

        entries[prereq_id] = {
            "skill_id": prereq_id,
            "skill_title": prerequisite_title,
            "topic_title": tr.topic_title(ctx.topic),
            "subject_title": tr.subject_title(ctx.subject),
            "reason": reason,
            "mastery": round(mastery, 2) if mastery is not None else None,
            "status": status,
            "evidence_mass": round(state.evidence_mass, 3) if state is not None else 0.0,
            "uncertainty": round(state.uncertainty, 3) if state is not None else 1.0,
            "strength": strength,
            "dependents_count": len(dependent_ids),
            "dependents": [
                {"skill_id": dep_id, "skill_title": tr.skill_title(ctx_by_id[dep_id].skill)}
                for dep_id in dependent_ids[:5]
            ],
            "message": message,
        }
    return entries


def _sort_key(entry: dict) -> tuple:
    if entry["reason"] == "weak":
        rank = 0 if entry["strength"] == "high" else 1
    else:
        rank = 2
    return (rank, entry["mastery"] if entry["mastery"] is not None else 0.0, -entry["dependents_count"], entry["skill_id"])


def blind_spots_report(db: Session, user: User, limit: int = 20, now: datetime | None = None) -> dict:
    """List blind spots, weakest and highest-strength first. Unchecked skills come after weak ones."""
    entries = list(blind_spot_map(db, user, now=now).values())
    entries.sort(key=_sort_key)
    weak = sum(1 for entry in entries if entry["reason"] == "weak")
    unchecked = sum(1 for entry in entries if entry["reason"] == "unchecked")
    limit = max(1, min(limit, BLIND_SPOT_LIMIT))
    return {
        "total": len(entries),
        "weak": weak,
        "unchecked": unchecked,
        "items": entries[:limit],
    }

"""Hypotheses about gaps: a wrong answer may come from a weak prerequisite skill.

The rule is deterministic: take the skill behind the wrong attempt, look at its confirmed
PREREQUISITE links and suggest the weakest (or unchecked) prerequisite for a short check.
No AI is used.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Attempt, KnowledgeRelation, LearnerSkillState, QuestionSkill, Skill, User
from ..services.localization import translator
from ..services.question_access import practice_queue, serialize_question, skill_subject_row

WEAK_THRESHOLD = 0.6
HIGH_STRENGTH_THRESHOLD = 0.45


def _primary_skill_id(db: Session, question_id: int) -> int | None:
    row = db.execute(
        select(QuestionSkill.skill_id)
        .where(QuestionSkill.question_id == question_id)
        .order_by(QuestionSkill.is_primary.desc(), QuestionSkill.weight.desc())
    ).first()
    return row[0] if row else None


def build_hypothesis(db: Session, user: User, attempt: Attempt) -> dict | None:
    """Return a hypothesis for a wrong attempt or None when there is nothing to check."""
    if attempt.is_correct:
        return None
    skill_id = _primary_skill_id(db, attempt.question_id)
    if skill_id is None:
        return None
    dependent = db.get(Skill, skill_id)
    if dependent is None:
        return None

    prereq_ids = [
        row[0]
        for row in db.execute(
            select(KnowledgeRelation.skill_id).where(
                KnowledgeRelation.related_skill_id == skill_id,
                KnowledgeRelation.relation_type == "PREREQUISITE",
                KnowledgeRelation.is_confirmed.is_(True),
            )
        ).all()
    ]
    if not prereq_ids:
        return None

    states = {
        st.skill_id: st
        for st in db.execute(
            select(LearnerSkillState).where(
                LearnerSkillState.user_id == user.id, LearnerSkillState.skill_id.in_(prereq_ids)
            )
        ).scalars()
    }

    candidates = []
    for prereq_id in prereq_ids:
        state = states.get(prereq_id)
        mastery = None
        if state is not None and state.attempts_count > 0 and state.mastery is not None:
            mastery = state.mastery
            if mastery >= WEAK_THRESHOLD:
                continue
        candidates.append(((-1.0 if mastery is None else mastery), prereq_id, mastery))
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item[0], item[1]))

    tr = translator(user)
    en = tr.lang == "en"
    for _rank, prereq_id, mastery in candidates:
        row = skill_subject_row(db, prereq_id)
        if row is None:
            continue
        prereq_skill, _group, _concept, prereq_topic, prereq_subject = row
        if not (prereq_subject.is_builtin or prereq_subject.owner_id == user.id):
            continue
        queue = practice_queue(db, user, prereq_id, count=5, source="verified")
        if not queue:
            continue
        prereq_title = tr.skill_title(prereq_skill)
        dependent_title = tr.skill_title(dependent)
        if en:
            message = (
                f"The cause may not be the skill “{dependent_title}” but its base — “{prereq_title}”. "
            )
            if mastery is not None:
                message += f"The level of “{prereq_title}” is now {round(mastery * 100)}%. "
            else:
                message += f"The skill “{prereq_title}” has not been checked yet. "
            message += "One diagnostic question will check this hypothesis."
        else:
            message = (
                f"Возможно, причина не в навыке «{dependent_title}», а в основе — «{prereq_title}». "
            )
            if mastery is not None:
                message += f"Сейчас уровень навыка «{prereq_title}» — {round(mastery * 100)}%. "
            else:
                message += f"Навык «{prereq_title}» ещё не проверялся. "
            message += "Стоит проверить эту гипотезу одним заданием."
        strength = "high" if mastery is not None and mastery < HIGH_STRENGTH_THRESHOLD else "medium"
        return {
            "skill_id": prereq_id,
            "skill_title": prereq_title,
            "topic_title": tr.topic_title(prereq_topic),
            "reason": "weak" if mastery is not None else "unchecked",
            "mastery": round(mastery, 2) if mastery is not None else None,
            "strength": strength,
            "message": message,
            "diagnostic_question": serialize_question(queue[0], db, include_answer=False, tr=tr),
        }
    return None

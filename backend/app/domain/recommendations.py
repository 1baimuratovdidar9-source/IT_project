"""Explainable recommendations: choose the skill (priority) and the action separately."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, time, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.timeutil import as_utc, utcnow
from ..models import (
    Concept,
    Goal,
    KnowledgeRelation,
    LearnerSkillState,
    Question,
    QuestionSkill,
    RecommendationFeedback,
    ReviewItem,
    Skill,
    SkillGroup,
    Subject,
    Topic,
    User,
)
from ..services.localization import translator, translator_lang
from .mastery import (
    ESTABLISHED,
    MODEL_VERSION,
    PROVISIONAL,
    REQUIRES_REASSESSMENT,
    UNASSESSED,
    blank_state,
    effective_status,
)

ACTION_REVIEW = "review"
ACTION_DIAGNOSTIC = "diagnostic"
ACTION_PRACTICE = "practice"
ACTION_RECHECK = "recheck"

WEIGHTS = {"deficit": 0.40, "uncertainty": 0.25, "review_due": 0.20, "goal_match": 0.15}
FORMULA = "0.40*deficit + 0.25*uncertainty + 0.20*review_due + 0.15*goal_match"
UNASSESSED_DEFICIT_BASE = 0.5


@dataclass
class SkillContext:
    skill: Skill
    subject: Subject
    topic: Topic
    verified_questions: int


def accessible_subject_filter(user_id: int):
    return (Subject.is_builtin.is_(True)) | (Subject.owner_id == user_id)


def skill_contexts(db: Session, user_id: int) -> list[SkillContext]:
    """Skills from built-in and own subjects that have at least one verified question."""
    rows = db.execute(
        select(Skill, Subject, Topic, func.count(func.distinct(Question.id)))
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .join(QuestionSkill, QuestionSkill.skill_id == Skill.id)
        .join(Question, Question.id == QuestionSkill.question_id)
        .where(accessible_subject_filter(user_id), Question.status == "verified")
        .group_by(Skill.id, Subject.id, Topic.id)
        .order_by(Subject.position, Topic.position, Skill.position, Skill.id)
    ).all()
    return [SkillContext(skill=s, subject=sub, topic=t, verified_questions=int(n)) for s, sub, t, n in rows]


def skipped_today(db: Session, user_id: int, now: datetime) -> set[int]:
    start = datetime.combine(as_utc(now).date(), time.min, tzinfo=timezone.utc)
    rows = db.execute(
        select(RecommendationFeedback.skill_id).where(
            RecommendationFeedback.user_id == user_id,
            RecommendationFeedback.decision == "skipped",
            RecommendationFeedback.created_at >= start,
        )
    ).all()
    return {row[0] for row in rows}


def choose_action(status: str, review_due: bool) -> str | None:
    if review_due:
        return ACTION_REVIEW
    if status == UNASSESSED:
        return ACTION_DIAGNOSTIC
    if status == REQUIRES_REASSESSMENT:
        return ACTION_RECHECK
    if status == ESTABLISHED:
        return None
    return ACTION_PRACTICE


def build_recommendations(
    db: Session, user: User, limit: int = 3, now: datetime | None = None
) -> list[dict]:
    now = as_utc(now or utcnow())
    tr = translator(user)
    contexts = skill_contexts(db, user.id)
    if not contexts:
        return []

    skill_ids = [c.skill.id for c in contexts]
    states = {
        st.skill_id: st
        for st in db.execute(
            select(LearnerSkillState).where(
                LearnerSkillState.user_id == user.id, LearnerSkillState.skill_id.in_(skill_ids)
            )
        ).scalars()
    }
    reviews = {
        r.skill_id: r
        for r in db.execute(
            select(ReviewItem).where(ReviewItem.user_id == user.id, ReviewItem.skill_id.in_(skill_ids))
        ).scalars()
    }
    active_goals = db.execute(
        select(Goal).where(Goal.user_id == user.id, Goal.status == "active")
    ).scalars().all()
    skipped = skipped_today(db, user.id, now)

    # PREREQUISITE relations: related_skill_id depends on skill_id.
    context_by_skill = {c.skill.id: c for c in contexts}
    prereqs_by_skill: dict[int, list[int]] = defaultdict(list)
    for rel in db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.is_confirmed.is_(True),
            KnowledgeRelation.relation_type == "PREREQUISITE",
            KnowledgeRelation.related_skill_id.in_(skill_ids),
        )
    ).scalars():
        if rel.skill_id in context_by_skill:
            prereqs_by_skill[rel.related_skill_id].append(rel.skill_id)

    def weak_prereq(prereq_id: int) -> bool:
        st = states.get(prereq_id)
        if st is None or st.attempts_count == 0:
            return True
        return st.mastery is None or st.mastery < 0.5

    items: list[dict] = []
    for ctx in contexts:
        skill = ctx.skill
        if skill.id in skipped:
            continue
        state = states.get(skill.id)
        if state is None:
            data = blank_state(skill.id)
        else:
            data = {
                "mastery": state.mastery,
                "evidence_mass": state.evidence_mass,
                "sufficiency": state.sufficiency,
                "uncertainty": state.uncertainty,
                "status": effective_status(state.status, state.last_independent_at, now),
                "attempts_count": state.attempts_count,
                "correct_count": state.correct_count,
                "independent_attempts": state.independent_attempts,
                "last_attempt_at": state.last_attempt_at,
                "last_independent_at": state.last_independent_at,
            }
        status = data["status"]
        review = reviews.get(skill.id)
        review_due = bool(review is not None and as_utc(review.due_at) <= now)
        action = choose_action(status, review_due)
        if action is None:
            continue

        goal = next((g for g in active_goals if g.subject_id == ctx.subject.id), None)
        goal_match = goal is not None
        mastery = data["mastery"]
        deficit = 1.0 - (mastery if mastery is not None else UNASSESSED_DEFICIT_BASE)
        uncertainty = data["uncertainty"]
        base_score = (
            WEIGHTS["deficit"] * deficit
            + WEIGHTS["uncertainty"] * uncertainty
            + WEIGHTS["review_due"] * (1.0 if review_due else 0.0)
            + WEIGHTS["goal_match"] * (1.0 if goal_match else 0.0)
        )
        weak_prereq_ids = [pid for pid in prereqs_by_skill.get(skill.id, []) if weak_prereq(pid)]
        blocked_by = [tr.skill_title(context_by_skill[pid].skill) for pid in weak_prereq_ids]
        # A skill with a weak prerequisite gives way: the prerequisite comes first.
        score = base_score * (0.5 if blocked_by else 1.0)

        item = {
            "skill_id": skill.id,
            "skill_title": tr.skill_title(skill),
            "subject_id": ctx.subject.id,
            "subject_title": tr.subject_title(ctx.subject),
            "topic_id": ctx.topic.id,
            "topic_title": tr.topic_title(ctx.topic),
            "action": action,
            "question_count": ctx.verified_questions,
            "score": round(score, 4),
            "state": data,
            "review_due": review_due,
            "review_due_at": as_utc(review.due_at) if review_due else None,
            "goal_title": goal.title if goal else None,
            "prerequisite_blocked": bool(blocked_by),
            "weak_prerequisites": weak_prereq_ids,
            "explanation": build_explanation(
                ctx=ctx,
                data=data,
                action=action,
                review_due=review_due,
                review=review,
                goal_title=goal.title if goal else None,
                score=score,
                now=now,
                lang=tr.lang,
                blocked_by=blocked_by,
            ),
        }
        items.append(item)

    items.sort(key=lambda x: (-x["score"], -x["question_count"], x["skill_title"]))
    return items[:limit]


def build_explanation(
    *,
    ctx: SkillContext,
    data: dict,
    action: str,
    review_due: bool,
    review: ReviewItem | None,
    goal_title: str | None,
    score: float,
    now: datetime,
    lang: str = "ru",
    blocked_by: list[str] | None = None,
) -> dict:
    en = lang == "en"
    tr = translator_lang(lang)
    title = tr.skill_title(ctx.skill)
    subject_title = tr.subject_title(ctx.subject)
    attempts = data["attempts_count"]
    mastery = data["mastery"]
    status = data["status"]
    evidence = data["evidence_mass"]
    sufficiency = data["sufficiency"]

    if action == ACTION_REVIEW:
        overdue_days = 0
        if review is not None:
            overdue_days = int(max(0, (now - as_utc(review.due_at)).total_seconds() // 86400))
        if overdue_days > 0:
            short = (
                f"It is time to review “{title}”: the review was due {overdue_days} days ago."
                if en
                else f"Пора повторить навык «{title}»: срок повторения прошёл {overdue_days} дн. назад."
            )
        else:
            short = (
                f"It is time to review “{title}”: the review is due."
                if en
                else f"Пора повторить навык «{title}»: срок повторения наступил."
            )
    elif action == ACTION_DIAGNOSTIC:
        short = (
            f"The skill “{title}” has not been checked yet. A short practice will show where to start."
            if en
            else f"Навык «{title}» ещё не проверялся. Короткая практика покажет, с чего начать."
        )
    elif action == ACTION_RECHECK:
        short = (
            f"The skill “{title}” has not been checked for a long time. It is worth making sure the knowledge is still there."
            if en
            else f"Навык «{title}» давно не проверялся. Стоит убедиться, что знания сохранились."
        )
    elif goal_title:
        short = (
            f"The skill “{title}” is part of the goal “{goal_title}” and needs practice."
            if en
            else f"Навык «{title}» входит в цель «{goal_title}» и требует практики."
        )
    elif status == PROVISIONAL:
        short = (
            f"There is little data on the skill “{title}” so far. Practice will refine the estimate."
            if en
            else f"По навыку «{title}» пока мало данных. Практика уточнит оценку."
        )
    else:
        short = (
            f"The skill “{title}” is developing. Practice will help to reinforce it."
            if en
            else f"Навык «{title}» развивается. Практика поможет закрепить его."
        )

    detailed: list[str] = []
    if attempts == 0:
        detailed.append(
            "No observations yet: the skill has not been checked, so it is not counted as weak."
            if en
            else "Наблюдений пока нет: навык не проверялся, поэтому он не считается слабым."
        )
    else:
        detailed.append(
            f"Observed results: {data['correct_count']} correct attempts out of {attempts}."
            if en
            else f"Наблюдаемые результаты: верных попыток {data['correct_count']} из {attempts}."
        )
        if mastery is not None:
            label = (
                ("provisional estimate" if status == PROVISIONAL else "mastery estimate")
                if en
                else ("предварительная оценка" if status == PROVISIONAL else "оценка мастерства")
            )
            detailed.append(f"{label.capitalize()}: {round(mastery * 100)}%.")
        if sufficiency == "insufficient":
            detailed.append(
                "Little data: the estimate may change noticeably after new answers."
                if en
                else "Данных мало: оценка может заметно измениться после новых ответов."
            )
        elif sufficiency == "limited":
            detailed.append(
                "Limited data: the estimate shows something already, but it may still change."
                if en
                else "Данных ограниченно: оценка уже что-то показывает, но ещё может измениться."
            )
        else:
            detailed.append(
                "There is enough data for the current estimate."
                if en
                else "Данных достаточно для текущей оценки."
            )
    if review_due and review is not None:
        detailed.append(
            f"The review was due on {as_utc(review.due_at).date().isoformat()}."
            if en
            else f"Срок повторения наступил {as_utc(review.due_at).date().isoformat()}."
        )
    elif review is not None:
        detailed.append(
            f"Next review: {as_utc(review.due_at).date().isoformat()}."
            if en
            else f"Следующее повторение — {as_utc(review.due_at).date().isoformat()}."
        )
    if action == ACTION_RECHECK:
        detailed.append(
            "The last independent attempt was more than 90 days ago."
            if en
            else "Последняя самостоятельная попытка была больше 90 дней назад."
        )
    if goal_title:
        detailed.append(
            f"The skill belongs to the subject “{subject_title}” from the goal “{goal_title}”."
            if en
            else f"Навык относится к предмету «{subject_title}» из цели «{goal_title}»."
        )
    blocked = list(blocked_by or [])
    if blocked:
        names = ", ".join(f"«{title}»" for title in blocked)
        suffix = (
            f" First review the prerequisite: {names}."
            if en
            else f" Сначала стоит повторить предшественника: {names}."
        )
        short = short + suffix
        detailed.append(
            f"The skill relies on a weak prerequisite: {', '.join(blocked)}. The prerequisite goes first."
            if en
            else f"Навык опирается на слабого предшественника: {', '.join(blocked)}. Сначала предлагается он."
        )
    detailed.append(
        "Selection rule: lower estimate, less data and closer review give higher priority."
        if en
        else "Правило выбора: чем ниже оценка, меньше данных и ближе повторение, тем выше приоритет."
    )

    technical = {
        "model_version": MODEL_VERSION,
        "formula": FORMULA,
        "weights": WEIGHTS,
        "score": round(score, 4),
        "action": action,
        "factors": {
            "status": status,
            "mastery": mastery,
            "mastery_deficit": round(1.0 - (mastery if mastery is not None else UNASSESSED_DEFICIT_BASE), 4),
            "evidence_mass": evidence,
            "evidence_sufficiency": sufficiency,
            "uncertainty": data["uncertainty"],
            "attempts_count": attempts,
            "review_due": review_due,
            "goal_match": goal_title is not None,
            "verified_questions": ctx.verified_questions,
            "prerequisite_blocked": bool(blocked),
            "weak_prerequisites": blocked,
        },
    }
    return {"short": short, "detailed": detailed, "technical": technical}


def confirmed_relations(db: Session, skill_ids: list[int] | None = None) -> list[KnowledgeRelation]:
    query = select(KnowledgeRelation).where(KnowledgeRelation.is_confirmed.is_(True))
    if skill_ids:
        query = query.where(
            KnowledgeRelation.skill_id.in_(skill_ids) | KnowledgeRelation.related_skill_id.in_(skill_ids)
        )
    return list(db.execute(query).scalars())

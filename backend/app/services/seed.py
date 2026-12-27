"""Seed built-in math content and an optional demo learner."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..core.security import hash_password
from ..core.timeutil import utcnow
from ..domain.mastery import recompute_all_user
from ..models import (
    Concept,
    Goal,
    KnowledgeRelation,
    Question,
    QuestionSkill,
    Skill,
    SkillGroup,
    Subject,
    TheoryCard,
    Topic,
    User,
)

DEMO_EMAIL = "demo@astra.app"
DEMO_PASSWORD = "astra123"
DEMO_NAME = "Алия"


def seed_content(db: Session, content_path: Path | None = None) -> bool:
    """Create built-in content once. Returns True when seeding happened."""
    if db.execute(select(Subject.id).where(Subject.is_builtin.is_(True))).first():
        return False

    path = content_path or settings.content_path
    data = json.loads(Path(path).read_text(encoding="utf-8"))

    subject_data = data["subject"]
    subject = Subject(
        owner_id=None,
        slug=subject_data["slug"],
        title=subject_data["title"],
        description=subject_data.get("description", ""),
        language=subject_data.get("language", "ru"),
        is_builtin=True,
        position=0,
    )
    db.add(subject)
    db.flush()

    skill_by_slug: dict[str, Skill] = {}
    for t_pos, topic_data in enumerate(data["topics"]):
        topic = Topic(
            subject_id=subject.id,
            slug=topic_data["slug"],
            title=topic_data["title"],
            description=topic_data.get("description", ""),
            grade=topic_data.get("grade"),
            position=t_pos,
        )
        db.add(topic)
        db.flush()
        theory = topic_data.get("theory")
        if theory:
            db.add(
                TheoryCard(
                    owner_id=None,
                    topic_id=topic.id,
                    skill_id=None,
                    title=theory.get("title") or topic.title,
                    body=theory.get("body", ""),
                    formulas=theory.get("formulas") or [],
                    examples=theory.get("examples") or [],
                    diagrams=theory.get("diagrams") or [],
                    position=0,
                )
            )
        for c_pos, concept_data in enumerate(topic_data.get("concepts", [])):
            concept = Concept(
                topic_id=topic.id,
                slug=concept_data["slug"],
                title=concept_data["title"],
                description=concept_data.get("description", ""),
                position=c_pos,
            )
            db.add(concept)
            db.flush()
            for g_pos, group_data in enumerate(concept_data.get("skill_groups", [])):
                group = SkillGroup(
                    concept_id=concept.id,
                    slug=group_data["slug"],
                    title=group_data["title"],
                    position=g_pos,
                )
                db.add(group)
                db.flush()
                for s_pos, skill_data in enumerate(group_data.get("skills", [])):
                    skill = Skill(
                        skill_group_id=group.id,
                        slug=skill_data["slug"],
                        title=skill_data["title"],
                        description=skill_data.get("description", ""),
                        position=s_pos,
                    )
                    db.add(skill)
                    db.flush()
                    skill_by_slug[skill.slug] = skill

    # Subskills (optional) are linked after all skills exist.
    for topic_data in data["topics"]:
        for concept_data in topic_data.get("concepts", []):
            for group_data in concept_data.get("skill_groups", []):
                for skill_data in group_data.get("skills", []):
                    parent_slug = skill_data.get("parent_slug")
                    if parent_slug:
                        skill_by_slug[skill_data["slug"]].parent_skill_id = skill_by_slug[parent_slug].id

    for relation in data.get("relations", []):
        db.add(
            KnowledgeRelation(
                skill_id=skill_by_slug[relation["from"]].id,
                related_skill_id=skill_by_slug[relation["to"]].id,
                relation_type=relation["type"],
                is_confirmed=True,
            )
        )

    for index, q_data in enumerate(data["questions"]):
        question = Question(
            owner_id=None,
            external_key=q_data.get("external_key") or f"seed-{index}",
            status="verified",
            type=q_data["type"],
            prompt=q_data["prompt"],
            explanation=q_data.get("explanation", ""),
            hint=q_data.get("hint", ""),
            difficulty=int(q_data.get("difficulty", 2)),
            language=q_data.get("language", "ru"),
            options=q_data.get("options"),
            answer_spec=q_data["answer_spec"],
        )
        db.add(question)
        db.flush()
        for mapping in q_data["skills"]:
            db.add(
                QuestionSkill(
                    question_id=question.id,
                    skill_id=skill_by_slug[mapping["slug"]].id,
                    weight=float(mapping.get("weight", 1.0)),
                    is_primary=bool(mapping.get("is_primary", False)),
                )
            )

    db.commit()
    return True


def _question(db: Session, external_key: str) -> Question | None:
    return db.execute(select(Question).where(Question.external_key == external_key)).scalar_one_or_none()


def seed_demo_user(db: Session) -> bool:
    """Create a demo learner with a short, honest sample history. Returns True when created."""
    if db.execute(select(User.id).where(User.email == DEMO_EMAIL)).first():
        return False

    user = User(
        email=DEMO_EMAIL,
        password_hash=hash_password(DEMO_PASSWORD),
        name=DEMO_NAME,
        ui_language="ru",
        content_language="ru",
        theme="light",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    now = utcnow()

    def at(days_ago: float, hour: int = 10, minute: int = 0) -> datetime:
        day = (now - timedelta(days=days_ago)).date()
        return datetime(day.year, day.month, day.day, hour, minute, tzinfo=timezone.utc)

    # (external_key, days_ago, hour, answer_by_question, flags)
    plan = [
        # fractions_add_sub: two independent correct answers 3 days ago -> review is due
        ("math-proto-0", 3, 10, "0,75", {}),
        ("math-proto-1", 3, 10, "0.25", {}),
        # percent_change: one wrong, one correct, one correct with a hint
        ("math-proto-9", 5, 12, "200", {}),
        ("math-proto-10", 5, 12, "480", {}),
        ("math-proto-13", 4, 12, "40", {"hints_used": True}),
        # linear_equations: wrong, correct after seeing the solution, independent correct
        ("math-proto-33", 2, 15, "5", {}),
        ("math-proto-35", 2, 15, "6", {"solution_seen": True}),
        ("math-proto-34", 2, 15, "4", {}),
        # percent_of_number: one easy independent correct 12 hours ago -> provisional, not due yet
        ("math-proto-7", 0, 3, "30", {}),
        # function_value: established more than 90 days ago -> needs recheck
        ("math-proto-52", 100, 10, "7", {}),
        ("math-proto-53", 100, 10, "-1", {}),
    ]
    from .attempt_service import record_attempt  # local import to avoid a cycle

    attempts = []
    for key, days_ago, hour, answer, flags in plan:
        question = _question(db, key)
        if question is None:
            continue
        at_time = at(days_ago, hour)
        if days_ago == 0:
            at_time = now - timedelta(hours=12)
        _, result, _ = record_attempt(
            db,
            user,
            question,
            answer=answer,
            hints_used=flags.get("hints_used", False),
            solution_seen=flags.get("solution_seen", False),
            time_spent_seconds=45,
            created_at=at_time,
            now=now,
            commit=False,
        )
        attempts.append(result.code)

    math_subject = db.execute(select(Subject).where(Subject.slug == "math")).scalar_one_or_none()
    if math_subject is not None:
        db.add(
            Goal(
                user_id=user.id,
                title="Подтянуть алгебру",
                subject_id=math_subject.id,
                target_date=(now + timedelta(days=30)).date(),
                status="active",
            )
        )
    db.commit()
    recompute_all_user(db, user.id, now=now)
    db.commit()
    return True


def sync_builtin_theory(db: Session, content_path: Path | None = None) -> int:
    """Update built-in theory cards from math.json so content edits reach existing DBs."""
    path = content_path or settings.content_path
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    updated = 0
    for topic_data in data["topics"]:
        theory = topic_data.get("theory")
        if not theory:
            continue
        topic = db.execute(
            select(Topic)
            .join(Subject, Subject.id == Topic.subject_id)
            .where(Subject.is_builtin.is_(True), Topic.slug == topic_data["slug"])
        ).scalar_one_or_none()
        if topic is None:
            continue
        card = db.execute(
            select(TheoryCard).where(
                TheoryCard.topic_id == topic.id,
                TheoryCard.skill_id.is_(None),
                TheoryCard.owner_id.is_(None),
            )
        ).scalars().first()
        if card is None:
            continue
        values = {
            "title": theory.get("title") or topic.title,
            "body": theory.get("body", ""),
            "formulas": theory.get("formulas") or [],
            "examples": theory.get("examples") or [],
            "diagrams": theory.get("diagrams") or [],
        }
        changed = False
        for field, value in values.items():
            if getattr(card, field) != value:
                setattr(card, field, value)
                changed = True
        if changed:
            updated += 1
    if updated:
        db.commit()
    return updated


def sync_builtin_hints(db: Session, content_path: Path | None = None) -> int:
    """Update hints of built-in questions from math.json so content edits reach existing DBs."""
    path = content_path or settings.content_path
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    updated = 0
    for q_data in data["questions"]:
        key = q_data.get("external_key")
        hint = (q_data.get("hint") or "").strip()
        if not key or not hint:
            continue
        question = _question(db, key)
        if question is None or question.status != "verified":
            continue
        if (question.hint or "") != hint:
            question.hint = hint
            updated += 1
    if updated:
        db.commit()
    return updated


def init_seed(db: Session) -> None:
    seed_content(db)
    sync_builtin_theory(db)
    sync_builtin_hints(db)
    if settings.seed_demo:
        seed_demo_user(db)

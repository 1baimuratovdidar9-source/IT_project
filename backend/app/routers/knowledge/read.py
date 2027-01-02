from .common import *
from ...domain.mastery import recompute_all_user

@router.get("/tree")
def tree(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = utcnow()
    tr = translator(current)
    verified_counts, own_counts = _question_counts(db, current.id)
    blind_spot_ids = set(blind_spot_map(db, current, now=now).keys())
    states_rows = list(db.execute(select(LearnerSkillState).where(LearnerSkillState.user_id == current.id)).scalars())
    if any(st.model_version != MODEL_VERSION for st in states_rows):
        recompute_all_user(db, current.id)
        db.commit()
        states_rows = list(db.execute(select(LearnerSkillState).where(LearnerSkillState.user_id == current.id)).scalars())
    states = {st.skill_id: st for st in states_rows}

    subject_rows = list(
        db.execute(
            select(Subject)
            .where((Subject.is_builtin.is_(True)) | (Subject.owner_id == current.id))
            .order_by(Subject.is_builtin.desc(), Subject.position, Subject.id)
        ).scalars()
    )
    subject_ids = [s.id for s in subject_rows]
    if subject_ids:
        topic_rows = list(
            db.execute(
                select(Topic).where(Topic.subject_id.in_(subject_ids)).order_by(Topic.position, Topic.id)
            ).scalars()
        )
    else:
        topic_rows = []
    topic_ids = [t.id for t in topic_rows]
    if topic_ids:
        concept_rows = list(
            db.execute(
                select(Concept).where(Concept.topic_id.in_(topic_ids)).order_by(Concept.position, Concept.id)
            ).scalars()
        )
    else:
        concept_rows = []
    concept_ids = [c.id for c in concept_rows]
    if concept_ids:
        group_rows = list(
            db.execute(
                select(SkillGroup).where(SkillGroup.concept_id.in_(concept_ids)).order_by(SkillGroup.position, SkillGroup.id)
            ).scalars()
        )
    else:
        group_rows = []
    group_ids = [g.id for g in group_rows]
    if group_ids:
        skill_rows = list(
            db.execute(
                select(Skill).where(Skill.skill_group_id.in_(group_ids)).order_by(Skill.position, Skill.id)
            ).scalars()
        )
    else:
        skill_rows = []

    topics_by_subject: dict[int, list[Topic]] = {}
    for topic in topic_rows:
        topics_by_subject.setdefault(topic.subject_id, []).append(topic)
    concepts_by_topic: dict[int, list[Concept]] = {}
    for concept in concept_rows:
        concepts_by_topic.setdefault(concept.topic_id, []).append(concept)
    groups_by_concept: dict[int, list[SkillGroup]] = {}
    for group in group_rows:
        groups_by_concept.setdefault(group.concept_id, []).append(group)
    skills_by_group: dict[int, list[Skill]] = {}
    for skill in skill_rows:
        skills_by_group.setdefault(skill.skill_group_id, []).append(skill)

    subjects_out = []
    for subject in subject_rows:
        subject_title, subject_description = tr.subject(subject)
        topics_out = []
        for topic in topics_by_subject.get(subject.id, []):
            topic_title, topic_description = tr.topic(topic)
            concepts_out = []
            for concept in concepts_by_topic.get(topic.id, []):
                concept_title, concept_description = tr.concept(concept)
                groups_out = []
                for group in groups_by_concept.get(concept.id, []):
                    skills_out = []
                    for skill in skills_by_group.get(group.id, []):
                        skill_title, skill_description = tr.skill(skill)
                        skills_out.append(
                            {
                                "id": skill.id,
                                "title": skill_title,
                                "description": skill_description,
                                "parent_skill_id": skill.parent_skill_id,
                                "verified_questions": int(verified_counts.get(skill.id, 0)),
                                "own_questions": int(own_counts.get(skill.id, 0)),
                                "is_blind_spot": skill.id in blind_spot_ids,
                                "state": state_view(skill.id, states.get(skill.id), now),
                            }
                        )
                    groups_out.append({"id": group.id, "title": tr.group(group), "skills": skills_out})
                concepts_out.append(
                    {
                        "id": concept.id,
                        "title": concept_title,
                        "description": concept_description,
                        "skill_groups": groups_out,
                    }
                )
            topics_out.append(
                {
                    "id": topic.id,
                    "title": topic_title,
                    "description": topic_description,
                    "grade": topic.grade,
                    "concepts": concepts_out,
                }
            )
        subjects_out.append(
            {
                "id": subject.id,
                "title": subject_title,
                "description": subject_description,
                "language": subject.language,
                "is_builtin": subject.is_builtin,
                "editable": (not subject.is_builtin) and subject.owner_id == current.id,
                "topics": topics_out,
            }
        )

    return {"subjects": subjects_out, "model_version": MODEL_VERSION, "generated_at": iso(now)}


@router.get("/relations")
def relations(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tr = translator(current)
    rows = db.execute(
        select(KnowledgeRelation).where(KnowledgeRelation.is_confirmed.is_(True))
    ).scalars().all()
    skill_ids = {r.skill_id for r in rows} | {r.related_skill_id for r in rows}
    titles = {
        s.id: tr.skill_title(s)
        for s in db.execute(select(Skill).where(Skill.id.in_(skill_ids))).scalars()
    } if skill_ids else {}
    return {
        "relations": [
            {
                "id": relation.id,
                "skill_id": relation.skill_id,
                "skill_title": titles.get(relation.skill_id, ""),
                "related_skill_id": relation.related_skill_id,
                "related_skill_title": titles.get(relation.related_skill_id, ""),
                "type": relation.relation_type,
            }
            for relation in rows
        ]
    }


@router.get("/skills/{skill_id}")
def skill_detail(skill_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    skill, group, concept, topic, subject = require_accessible_skill(db, skill_id, current)
    tr = translator(current)
    now = utcnow()
    state = db.execute(
        select(LearnerSkillState).where(
            LearnerSkillState.user_id == current.id, LearnerSkillState.skill_id == skill_id
        )
    ).scalar_one_or_none()
    review = db.execute(
        select(ReviewItem).where(ReviewItem.user_id == current.id, ReviewItem.skill_id == skill_id)
    ).scalar_one_or_none()
    verified_count, own_count = _question_counts(db, current.id)

    # A relation points from a prerequisite skill to the skill that relies on it.
    # For this skill we return the skills it depends on (incoming relations).
    relation_rows = db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.related_skill_id == skill_id, KnowledgeRelation.is_confirmed.is_(True)
        )
    ).scalars().all()
    prerequisites = []
    for rel in relation_rows:
        target = db.get(Skill, rel.skill_id)
        if target is not None:
            prerequisites.append({"skill_id": target.id, "title": tr.skill_title(target), "type": rel.relation_type})

    # Outgoing relations: the skills that rely on this one.
    unlock_rows = db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.skill_id == skill_id, KnowledgeRelation.is_confirmed.is_(True)
        )
    ).scalars().all()
    unlocks = []
    for rel in unlock_rows:
        target = db.get(Skill, rel.related_skill_id)
        if target is not None:
            unlocks.append({"skill_id": target.id, "title": tr.skill_title(target), "type": rel.relation_type})

    # Distinct only over ids: DISTINCT over Question includes JSON columns, which
    # PostgreSQL cannot compare for equality.
    question_ids = (
        select(QuestionSkill.question_id)
        .join(Question, Question.id == QuestionSkill.question_id)
        .where(QuestionSkill.skill_id == skill_id, (Question.status == "verified") | (Question.owner_id == current.id))
        .distinct()
    )
    questions = list(
        db.execute(
            select(Question)
            .where(Question.id.in_(question_ids))
            .order_by(Question.difficulty, Question.id)
        ).scalars()
    )

    review_view = None
    if review is not None:
        due_at = as_utc(review.due_at)
        review_view = {
            "stage": review.stage,
            "interval_days": review.interval_days,
            "due_at": iso(due_at),
            "is_due": due_at <= now,
            "overdue_days": int(max(0, (now - due_at).total_seconds() // 86400)),
            "last_reviewed_at": iso(review.last_reviewed_at),
        }

    skill_title, skill_description = tr.skill(skill)
    subject_title, _ = tr.subject(subject)
    topic_title, _ = tr.topic(topic)
    concept_title, _ = tr.concept(concept)
    return {
        "skill": {
            "id": skill.id,
            "title": skill_title,
            "description": skill_description,
            "parent_skill_id": skill.parent_skill_id,
        },
        "path": {
            "subject": {"id": subject.id, "title": subject_title, "is_builtin": subject.is_builtin},
            "topic": {"id": topic.id, "title": topic_title},
            "concept": {"id": concept.id, "title": concept_title},
            "skill_group": {"id": group.id, "title": tr.group(group)},
        },
        "state": state_view(skill.id, state, now),
        "review": review_view,
        "prerequisites": prerequisites,
        "unlocks": unlocks,
        "verified_questions": int(verified_count.get(skill.id, 0)),
        "own_questions": int(own_count.get(skill.id, 0)),
        "questions": [
            serialize_question(q, db, include_answer=q.owner_id == current.id, tr=tr) for q in questions
        ],
        "model_version": MODEL_VERSION,
    }


@router.post("/recalculate")
def recalculate(current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    count = recompute_all_user(db, current.id)
    db.commit()
    return {"model_version": MODEL_VERSION, "skills_recalculated": count}


# --- CRUD for own structure -----------------------------------------------------------------



from .common import *

@router.post("/subjects", status_code=status.HTTP_201_CREATED)
def create_subject(body: SubjectCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    position = db.execute(
        select(func.max(Subject.position)).where(Subject.owner_id == current.id)
    ).scalar_one()
    subject = Subject(
        owner_id=current.id,
        slug=None,
        title=body.title.strip(),
        description=body.description or "",
        language=body.language,
        is_builtin=False,
        position=(position or 0) + 1 if position is not None else 0,
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return {"id": subject.id, "title": subject.title, "description": subject.description, "language": subject.language}


@router.patch("/subjects/{subject_id}")
def update_subject(
    subject_id: int, body: SubjectUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    subject = _require_owned(db.get(Subject, subject_id), current)
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    for field, value in data.items():
        setattr(subject, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return {"id": subject.id, "title": subject.title, "description": subject.description, "language": subject.language}


@router.delete("/subjects/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(subject_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subject = _require_owned(db.get(Subject, subject_id), current)
    _ensure_no_questions(db, _skill_ids_in_subject(db, subject.id))
    db.delete(subject)
    db.commit()
    return None


@router.post("/topics", status_code=status.HTTP_201_CREATED)
def create_topic(body: TopicCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subject = _require_owned(db.get(Subject, body.subject_id), current)
    position = db.execute(select(func.max(Topic.position)).where(Topic.subject_id == subject.id)).scalar_one()
    topic = Topic(
        subject_id=subject.id,
        title=body.title.strip(),
        description=body.description or "",
        position=(position + 1) if position is not None else 0,
    )
    db.add(topic)
    db.commit()
    db.refresh(topic)
    return {"id": topic.id, "subject_id": topic.subject_id, "title": topic.title, "description": topic.description}


@router.patch("/topics/{topic_id}")
def update_topic(
    topic_id: int, body: NamedUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    topic = db.get(Topic, topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_topic(db, topic.id), current)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(topic, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return {"id": topic.id, "subject_id": topic.subject_id, "title": topic.title, "description": topic.description}


@router.delete("/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_topic(topic_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    topic = db.get(Topic, topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_topic(db, topic.id), current)
    _ensure_no_questions(db, _skill_ids_in_topic(db, topic.id))
    db.delete(topic)
    db.commit()
    return None


@router.post("/concepts", status_code=status.HTTP_201_CREATED)
def create_concept(body: ConceptCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    topic = db.get(Topic, body.topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_topic(db, topic.id), current)
    position = db.execute(select(func.max(Concept.position)).where(Concept.topic_id == topic.id)).scalar_one()
    concept = Concept(
        topic_id=topic.id,
        title=body.title.strip(),
        description=body.description or "",
        position=(position + 1) if position is not None else 0,
    )
    db.add(concept)
    db.commit()
    db.refresh(concept)
    return {"id": concept.id, "topic_id": concept.topic_id, "title": concept.title, "description": concept.description}


@router.patch("/concepts/{concept_id}")
def update_concept(
    concept_id: int, body: NamedUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    concept = db.get(Concept, concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_concept(db, concept.id), current)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(concept, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return {"id": concept.id, "topic_id": concept.topic_id, "title": concept.title, "description": concept.description}


@router.delete("/concepts/{concept_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_concept(concept_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    concept = db.get(Concept, concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_concept(db, concept.id), current)
    _ensure_no_questions(db, _skill_ids_in_concept(db, concept.id))
    db.delete(concept)
    db.commit()
    return None


@router.post("/skill-groups", status_code=status.HTTP_201_CREATED)
def create_group(body: SkillGroupCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    concept = db.get(Concept, body.concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_concept(db, concept.id), current)
    position = db.execute(
        select(func.max(SkillGroup.position)).where(SkillGroup.concept_id == concept.id)
    ).scalar_one()
    group = SkillGroup(
        concept_id=concept.id,
        title=body.title.strip(),
        position=(position + 1) if position is not None else 0,
    )
    db.add(group)
    db.commit()
    db.refresh(group)
    return {"id": group.id, "concept_id": group.concept_id, "title": group.title}


@router.patch("/skill-groups/{group_id}")
def update_group(
    group_id: int, body: NamedUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    group = db.get(SkillGroup, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_group(db, group.id), current)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        if field == "title":
            group.title = value.strip()
    db.commit()
    return {"id": group.id, "concept_id": group.concept_id, "title": group.title}


@router.delete("/skill-groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(group_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = db.get(SkillGroup, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_group(db, group.id), current)
    _ensure_no_questions(db, _skill_ids_in_group(db, group.id))
    db.delete(group)
    db.commit()
    return None


@router.post("/skills", status_code=status.HTTP_201_CREATED)
def create_skill(body: SkillCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    group = db.get(SkillGroup, body.skill_group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_group(db, group.id), current)
    if body.parent_skill_id is not None:
        parent = db.get(Skill, body.parent_skill_id)
        if parent is None:
            raise HTTPException(status_code=404, detail="parent_skill_not_found")
        _require_owned(_subject_of_skill(db, parent.id), current)
    position = db.execute(select(func.max(Skill.position)).where(Skill.skill_group_id == group.id)).scalar_one()
    skill = Skill(
        skill_group_id=group.id,
        title=body.title.strip(),
        description=body.description or "",
        parent_skill_id=body.parent_skill_id,
        position=(position + 1) if position is not None else 0,
    )
    db.add(skill)
    db.commit()
    db.refresh(skill)
    return {
        "id": skill.id,
        "skill_group_id": skill.skill_group_id,
        "title": skill.title,
        "description": skill.description,
        "parent_skill_id": skill.parent_skill_id,
    }


@router.patch("/skills/{skill_id}")
def update_skill(
    skill_id: int, body: SkillUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    skill = db.get(Skill, skill_id)
    if skill is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_skill(db, skill.id), current)
    data = body.model_dump(exclude_unset=True)
    if "parent_skill_id" in data:
        parent_id = data["parent_skill_id"]
        if parent_id is not None:
            if parent_id == skill.id:
                raise HTTPException(status_code=422, detail="skill_cannot_be_own_parent")
            parent = db.get(Skill, parent_id)
            if parent is None:
                raise HTTPException(status_code=404, detail="parent_skill_not_found")
            _require_owned(_subject_of_skill(db, parent.id), current)
        skill.parent_skill_id = parent_id
    if data.get("title"):
        skill.title = data["title"].strip()
    if data.get("description") is not None:
        skill.description = data["description"]
    db.commit()
    return {
        "id": skill.id,
        "skill_group_id": skill.skill_group_id,
        "title": skill.title,
        "description": skill.description,
        "parent_skill_id": skill.parent_skill_id,
    }


@router.delete("/skills/{skill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_skill(skill_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    skill = db.get(Skill, skill_id)
    if skill is None:
        raise HTTPException(status_code=404, detail="not_found")
    _require_owned(_subject_of_skill(db, skill.id), current)
    _ensure_no_questions(db, [skill.id])
    child = db.execute(select(Skill.id).where(Skill.parent_skill_id == skill.id)).first()
    if child is not None:
        raise HTTPException(status_code=409, detail="skill_has_subskills")
    db.delete(skill)
    db.commit()
    return None


# --- theory cards ----------------------------------------------------------------------------

def _theory_view(card: TheoryCard, current: User, tr=None, topic_slug: str | None = None) -> dict:
    localized = tr.theory(topic_slug) if (tr is not None and card.owner_id is None) else None
    return {
        "id": card.id,
        "topic_id": card.topic_id,
        "skill_id": card.skill_id,
        "title": localized["title"] if localized else card.title,
        "body": localized["body"] if localized else card.body,
        "formulas": (localized.get("formulas") or []) if localized else (card.formulas or []),
        "examples": (localized.get("examples") or []) if localized else (card.examples or []),
        "diagrams": (localized.get("diagrams") or []) if localized else (card.diagrams or []),
        "position": card.position,
        "editable": card.owner_id is not None and card.owner_id == current.id,
    }


def _topic_of_skill(db: Session, skill: Skill) -> Topic | None:
    row = db.execute(
        select(Topic)
        .join(Concept, Concept.topic_id == Topic.id)
        .join(SkillGroup, SkillGroup.concept_id == Concept.id)
        .where(SkillGroup.id == skill.skill_group_id)
    ).first()
    return row[0] if row else None


@router.get("/theory")
def theory(
    topic_id: int | None = None,
    skill_id: int | None = None,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if topic_id is None and skill_id is None:
        raise HTTPException(status_code=422, detail="topic_id_or_skill_id_required")

    topic: Topic | None = None
    skill: Skill | None = None
    subject: Subject | None = None

    if topic_id is not None:
        topic = db.get(Topic, topic_id)
        if topic is None:
            raise HTTPException(status_code=404, detail="not_found")
        subject = _subject_of_topic(db, topic.id)
        if not _can_read_subject(subject, current):
            raise HTTPException(status_code=404, detail="not_found")

    if skill_id is not None:
        skill = db.get(Skill, skill_id)
        if skill is None:
            raise HTTPException(status_code=404, detail="not_found")
        skill_subject = _subject_of_skill(db, skill.id)
        if not _can_read_subject(skill_subject, current):
            raise HTTPException(status_code=404, detail="not_found")
        if skill_subject is not None and subject is not None and skill_subject.id != subject.id:
            raise HTTPException(status_code=404, detail="not_found")
        if topic is None:
            topic = _topic_of_skill(db, skill)
        if subject is None:
            subject = skill_subject

    topic_cards: list[TheoryCard] = []
    skill_cards: list[TheoryCard] = []
    if topic is not None:
        topic_cards = list(
            db.execute(
                select(TheoryCard)
                .where(
                    TheoryCard.topic_id == topic.id,
                    TheoryCard.skill_id.is_(None),
                    (TheoryCard.owner_id.is_(None)) | (TheoryCard.owner_id == current.id),
                )
                .order_by(TheoryCard.position, TheoryCard.id)
            ).scalars()
        )
        skill_query = (
            select(TheoryCard)
            .join(Skill, Skill.id == TheoryCard.skill_id)
            .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
            .join(Concept, Concept.id == SkillGroup.concept_id)
            .where(
                Concept.topic_id == topic.id,
                (TheoryCard.owner_id.is_(None)) | (TheoryCard.owner_id == current.id),
            )
            .order_by(TheoryCard.position, TheoryCard.id)
        )
        if skill is not None:
            skill_query = skill_query.where(TheoryCard.skill_id == skill.id)
        skill_cards = list(db.execute(skill_query).scalars())

    editable = subject is not None and (not subject.is_builtin) and subject.owner_id == current.id
    tr = translator(current)
    topic_slug = topic.slug if topic is not None else None
    topic_title, topic_description = tr.topic(topic) if topic is not None else (None, None)
    return {
        "topic": {"id": topic.id, "title": topic_title, "description": topic_description, "grade": topic.grade} if topic else None,
        "skill": {"id": skill.id, "title": tr.skill_title(skill)} if skill else None,
        "editable": editable,
        "cards": [_theory_view(card, current, tr, topic_slug) for card in [*topic_cards, *skill_cards]],
    }


def _resolve_theory_target(
    db: Session, topic_id: int | None, skill_id: int | None
) -> tuple[Topic | None, Skill | None, Subject]:
    if (topic_id is None) == (skill_id is None):
        raise HTTPException(status_code=422, detail="exactly_one_of_topic_or_skill_required")
    topic: Topic | None = None
    skill: Skill | None = None
    if topic_id is not None:
        topic = db.get(Topic, topic_id)
        if topic is None:
            raise HTTPException(status_code=404, detail="not_found")
        subject = _subject_of_topic(db, topic.id)
    else:
        skill = db.get(Skill, skill_id)
        if skill is None:
            raise HTTPException(status_code=404, detail="not_found")
        topic = _topic_of_skill(db, skill)
        subject = _subject_of_skill(db, skill.id)
    if subject is None:
        raise HTTPException(status_code=404, detail="not_found")
    return topic, skill, subject


@router.post("/theory", status_code=status.HTTP_201_CREATED)
def create_theory(body: TheoryCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    topic, skill, subject = _resolve_theory_target(db, body.topic_id, body.skill_id)
    _require_owned(subject, current)
    card = TheoryCard(
        owner_id=current.id,
        topic_id=body.topic_id,
        skill_id=body.skill_id,
        title=body.title.strip(),
        body=body.body.strip(),
        formulas=body.formulas,
        examples=body.examples,
        diagrams=body.diagrams,
        position=body.position,
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return {"card": _theory_view(card, current)}


def _require_editable_card(db: Session, card_id: int, current: User) -> TheoryCard:
    card = db.get(TheoryCard, card_id)
    if card is None:
        raise HTTPException(status_code=404, detail="not_found")
    if card.owner_id is None:
        raise HTTPException(status_code=403, detail="built_in_content_is_read_only")
    if card.owner_id != current.id:
        raise HTTPException(status_code=403, detail="built_in_content_is_read_only")
    return card


@router.patch("/theory/{card_id}")
def update_theory(
    card_id: int, body: TheoryUpdate, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    card = _require_editable_card(db, card_id, current)
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    for field in ("title", "body"):
        if field in data:
            value = str(data[field]).strip()
            if not value:
                raise HTTPException(status_code=422, detail="validation")
            setattr(card, field, value)
    for field in ("formulas", "examples", "diagrams", "position"):
        if field in data:
            setattr(card, field, data[field])
    db.commit()
    db.refresh(card)
    return {"card": _theory_view(card, current)}


@router.delete("/theory/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_theory(card_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    card = _require_editable_card(db, card_id, current)
    db.delete(card)
    db.commit()
    return None

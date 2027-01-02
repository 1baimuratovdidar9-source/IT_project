from .common import *

@router.post("/import/skills")
def import_skills(
    body: _SkillImportIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Read the Notion skills CSV back and apply status and estimate to the learner's progress."""
    text = body.csv.lstrip("\ufeff")
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows:
        raise HTTPException(status_code=400, detail="import_empty")

    skill_rows = db.execute(
        select(Skill.id, Skill.title)
        .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
        .join(Concept, Concept.id == SkillGroup.concept_id)
        .join(Topic, Topic.id == Concept.topic_id)
        .join(Subject, Subject.id == Topic.subject_id)
        .where(accessible_subject_filter(current.id))
    ).all()
    ids_by_title: dict[str, list[int]] = {}
    for skill_id, title in skill_rows:
        ids_by_title.setdefault(title.strip().lower(), []).append(skill_id)
    states = {
        st.skill_id: st
        for st in db.execute(
            select(LearnerSkillState).where(LearnerSkillState.user_id == current.id)
        ).scalars()
    }

    def cell(row: dict[str, str | None], *names: str) -> str:
        for name in names:
            value = row.get(name)
            if value and value.strip():
                return value.strip()
        return ""

    updated = unchanged = unknown = skipped = 0
    now = utcnow()
    for row in rows:
        ids = ids_by_title.get(cell(row, "Skill", "Навык").lower(), [])
        if len(ids) != 1:
            unknown += 1
            continue
        skill_id = ids[0]
        state = states.get(skill_id)
        raw_status = cell(row, "Status", "Статус")
        raw_estimate = cell(row, "Estimate", "Оценка")
        status = _STATUS_ALIASES.get(raw_status.lower()) if raw_status else (state.status if state else None)
        if status is None:
            skipped += 1
            continue
        mastery: float | None = None
        if raw_estimate:
            match = re.fullmatch(r"(\d{1,3})\s*%?", raw_estimate)
            if match is None or int(match.group(1)) > 100:
                skipped += 1
                continue
            mastery = int(match.group(1)) / 100
        if state is None:
            state = LearnerSkillState(
                user_id=current.id,
                skill_id=skill_id,
                status=status,
                mastery=mastery,
                model_version="manual-import",
            )
            db.add(state)
            states[skill_id] = state
            updated += 1
            continue
        if state.status != status or (mastery is not None and state.mastery != mastery):
            state.status = status
            if mastery is not None:
                state.mastery = mastery
            state.updated_at = now
            updated += 1
        else:
            unchanged += 1
    db.commit()
    return {
        "total": len(rows),
        "updated": updated,
        "unchanged": unchanged,
        "unknown": unknown,
        "skipped": skipped,
    }

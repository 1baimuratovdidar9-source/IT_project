"""Question bank: list, read, create/edit/delete own questions, practice queue."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..deps import get_current_user
from ..domain.validators import QuestionPayloadError, validate_question_payload
from ..models import (
    Attempt,
    Concept,
    Question,
    QuestionSkill,
    Skill,
    SkillGroup,
    Subject,
    User,
)
from ..schemas import QuestionCreate, QuestionImportIn, QuestionUpdate
from ..services.localization import translator
from ..services.question_access import (
    AVAILABLE_FILTER,
    get_accessible_question,
    practice_queue,
    question_attempts_count,
    require_accessible_skill,
    serialize_question,
    skill_subject_row,
)

questions_router = APIRouter(prefix="/questions", tags=["questions"])
practice_router = APIRouter(prefix="/practice", tags=["practice"])


@questions_router.get("")
def list_questions(
    skill_id: int | None = None,
    topic_id: int | None = None,
    scope: str = Query(default="all", pattern="^(all|verified|mine)$"),
    qtype: str | None = Query(default=None, alias="type"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Distinct only over ids: SELECT DISTINCT over Question includes JSON columns,
    # and PostgreSQL cannot compare json values for equality.
    id_query = select(Question.id).where(AVAILABLE_FILTER(current))
    if skill_id is not None:
        id_query = id_query.join(QuestionSkill, QuestionSkill.question_id == Question.id).where(
            QuestionSkill.skill_id == skill_id
        )
    if topic_id is not None:
        id_query = (
            id_query.join(QuestionSkill, QuestionSkill.question_id == Question.id)
            .join(Skill, Skill.id == QuestionSkill.skill_id)
            .join(SkillGroup, SkillGroup.id == Skill.skill_group_id)
            .join(Concept, Concept.id == SkillGroup.concept_id)
            .where(Concept.topic_id == topic_id)
        )
    if scope == "verified":
        id_query = id_query.where(Question.status == "verified")
    elif scope == "mine":
        id_query = id_query.where(Question.owner_id == current.id, Question.status == "user_submitted")
    if qtype:
        id_query = id_query.where(Question.type == qtype)

    rows = list(
        db.execute(
            select(Question)
            .where(Question.id.in_(id_query.distinct()))
            .order_by(Question.difficulty, Question.id)
            .offset(offset)
            .limit(limit)
        ).scalars()
    )
    tr = translator(current)
    include = lambda q: q.owner_id == current.id
    return {
        "questions": [serialize_question(q, db, include_answer=include(q), tr=tr) for q in rows],
        "count": len(rows),
    }


@questions_router.get("/{question_id}")
def get_question(
    question_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    question = get_accessible_question(db, question_id, current)
    tr = translator(current)
    return {"question": serialize_question(question, db, include_answer=question.owner_id == current.id, tr=tr)}


@questions_router.get("/{question_id}/solution")
def get_question_solution(
    question_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Explanation and solution steps. The frontend marks the next attempt with solution_seen."""
    question = get_accessible_question(db, question_id, current)
    tr = translator(current)
    return {"question_id": question.id, "explanation": tr.question(question)["explanation"]}


def _check_skills_access(db: Session, user: User, skills: list[dict]) -> None:
    for mapping in skills:
        try:
            require_accessible_skill(db, int(mapping["skill_id"]), user)
        except HTTPException:
            raise HTTPException(status_code=422, detail="unknown_or_unavailable_skill")


def _save_question(db: Session, user: User, payload: dict) -> Question:
    """Add a user-submitted question with its skill mappings. The caller commits."""
    question = Question(
        owner_id=user.id,
        external_key=None,
        status="user_submitted",
        type=payload["type"],
        prompt=str(payload["prompt"]).strip(),
        explanation=str(payload.get("explanation") or "").strip(),
        hint=str(payload.get("hint") or "").strip(),
        difficulty=payload.get("difficulty", 2),
        language=payload.get("language", "ru"),
        options=payload.get("options"),
        answer_spec=payload.get("answer_spec") or {},
    )
    db.add(question)
    db.flush()
    for mapping in payload["skills"]:
        db.add(
            QuestionSkill(
                question_id=question.id,
                skill_id=mapping["skill_id"],
                weight=float(mapping.get("weight", 1.0)),
                is_primary=bool(mapping.get("is_primary")),
            )
        )
    return question


@questions_router.post("", status_code=status.HTTP_201_CREATED)
def create_question(body: QuestionCreate, current: User = Depends(get_current_user), db: Session = Depends(get_db)):
    payload = body.model_dump()
    try:
        validate_question_payload(payload)
    except QuestionPayloadError as exc:
        raise HTTPException(status_code=422, detail=f"invalid_question: {exc}")
    _check_skills_access(db, current, payload["skills"])

    question = _save_question(db, current, payload)
    db.commit()
    db.refresh(question)
    return {"question": serialize_question(question, db, include_answer=True, tr=translator(current))}


def _own_editable_question(db: Session, question_id: int, user: User) -> Question:
    question = get_accessible_question(db, question_id, user)
    if question.owner_id != user.id or question.status != "user_submitted":
        raise HTTPException(status_code=403, detail="only_own_questions_can_be_edited")
    if question_attempts_count(db, question.id) > 0:
        raise HTTPException(status_code=409, detail="question_has_attempts")
    return question


@questions_router.patch("/{question_id}")
def update_question(
    question_id: int,
    body: QuestionUpdate,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    question = _own_editable_question(db, question_id, current)
    existing_skills = [
        {"skill_id": m.skill_id, "weight": m.weight, "is_primary": m.is_primary}
        for m in db.execute(select(QuestionSkill).where(QuestionSkill.question_id == question.id)).scalars()
    ]
    current_payload = {
        "prompt": question.prompt,
        "type": question.type,
        "options": question.options,
        "answer_spec": question.answer_spec,
        "explanation": question.explanation,
        "hint": question.hint,
        "difficulty": question.difficulty,
        "language": question.language,
        "skills": existing_skills,
    }
    updates = body.model_dump(exclude_unset=True)
    merged = {**current_payload, **updates}
    if "options" in updates and updates["options"] is None:
        merged["options"] = None
    try:
        validate_question_payload(merged)
    except QuestionPayloadError as exc:
        raise HTTPException(status_code=422, detail=f"invalid_question: {exc}")
    if "skills" in updates:
        _check_skills_access(db, current, merged["skills"])

    question.prompt = merged["prompt"].strip()
    question.options = merged["options"]
    question.answer_spec = merged["answer_spec"]
    question.explanation = (merged.get("explanation") or "").strip()
    question.hint = (merged.get("hint") or "").strip()
    question.difficulty = merged["difficulty"]
    question.language = merged["language"]
    if "skills" in updates:
        for mapping in list(
            db.execute(select(QuestionSkill).where(QuestionSkill.question_id == question.id)).scalars()
        ):
            db.delete(mapping)
        db.flush()
        for mapping in merged["skills"]:
            db.add(
                QuestionSkill(
                    question_id=question.id,
                    skill_id=mapping["skill_id"],
                    weight=float(mapping.get("weight", 1.0)),
                    is_primary=bool(mapping.get("is_primary")),
                )
            )
    db.commit()
    db.refresh(question)
    return {"question": serialize_question(question, db, include_answer=True, tr=translator(current))}


@questions_router.delete("/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(
    question_id: int, current: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    question = _own_editable_question(db, question_id, current)
    db.delete(question)
    db.commit()
    return None


IMPORT_LIMIT = 100
IMPORT_FIELDS = ("prompt", "type", "options", "answer_spec", "explanation", "hint", "difficulty", "language", "skills")


def _own_subject_of_skill(db: Session, skill_id: int, user: User) -> Subject | None:
    row = skill_subject_row(db, skill_id)
    subject = row[4] if row else None
    if subject is None or subject.is_builtin or subject.owner_id != user.id:
        return None
    return subject


@questions_router.post("/import", status_code=status.HTTP_201_CREATED)
def import_questions(
    body: QuestionImportIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Import own questions from JSON into an own subject. All or nothing."""
    if not body.questions or len(body.questions) > IMPORT_LIMIT:
        raise HTTPException(status_code=422, detail="validation")

    allowed_subject: Subject | None = None
    if body.subject_id is not None:
        allowed_subject = db.get(Subject, body.subject_id)
        if allowed_subject is None:
            raise HTTPException(status_code=404, detail="subject_not_found")
        if allowed_subject.is_builtin or allowed_subject.owner_id != current.id:
            raise HTTPException(status_code=403, detail="only_own_subject")

    errors: list[dict] = []
    payloads: list[dict] = []
    for index, raw in enumerate(body.questions):
        payload = {key: raw.get(key) for key in IMPORT_FIELDS if key in raw}
        if not isinstance(payload.get("skills"), list):
            errors.append({"index": index, "message": "skills must be a list"})
            continue
        skills_ok = True
        subject_ids: set[int] = set()
        for mapping in payload["skills"]:
            if not isinstance(mapping, dict):
                errors.append({"index": index, "message": "skill mapping must be an object"})
                skills_ok = False
                break
            sid = mapping.get("skill_id")
            if isinstance(sid, bool) or not isinstance(sid, int):
                errors.append({"index": index, "message": "skill_id must be an integer"})
                skills_ok = False
                break
            subject = _own_subject_of_skill(db, sid, current)
            if subject is None:
                errors.append({"index": index, "message": f"skill {sid} is not in your own subject"})
                skills_ok = False
                break
            if allowed_subject is not None and subject.id != allowed_subject.id:
                errors.append({"index": index, "message": f"skill {sid} is from another subject"})
                skills_ok = False
                break
            subject_ids.add(subject.id)
        if not skills_ok:
            continue
        if len(subject_ids) > 1:
            errors.append({"index": index, "message": "all skills must be from one subject"})
            continue
        try:
            validate_question_payload(payload)
        except QuestionPayloadError as exc:
            errors.append({"index": index, "message": str(exc)})
            continue
        payloads.append(payload)

    if errors:
        return JSONResponse(
            status_code=422, content={"detail": "import_failed", "errors": errors}
        )

    created_ids = [_save_question(db, current, payload).id for payload in payloads]
    db.commit()
    return {"imported": len(created_ids), "question_ids": created_ids}


@practice_router.get("/queue")
def get_practice_queue(
    skill_id: int,
    count: int = Query(default=5, ge=1, le=20),
    source: str = Query(default="verified", pattern="^(verified|mine|all)$"),
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    skill = require_accessible_skill(db, skill_id, current)[0]
    tr = translator(current)
    questions = practice_queue(db, current, skill_id, count=count, source=source)
    return {
        "skill": {"id": skill.id, "title": tr.skill_title(skill)},
        "source": source,
        "questions": [
            serialize_question(q, db, include_answer=q.owner_id == current.id, tr=tr) for q in questions
        ],
    }

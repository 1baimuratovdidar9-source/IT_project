"""Learner file library: upload, list, download, rename, re-link and delete own files."""
from __future__ import annotations

import base64
import binascii
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..core.timeutil import iso
from ..deps import get_current_user
from ..models import LibraryFile, Skill, Subject, Topic, User
from ..schemas import LibraryFileIn, LibraryFileUpdate
from ..services.localization import translator
from ..services.question_access import skill_subject_row

router = APIRouter(prefix="/library", tags=["library"])

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_FILES_PER_USER = 50
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".png", ".jpg", ".jpeg", ".txt", ".md"}


def _extension(name: str) -> str:
    if "." not in name:
        return ""
    return "." + name.rsplit(".", 1)[1].strip().lower()


def _resolve_link(
    db: Session,
    user: User,
    subject_id: int | None,
    topic_id: int | None,
    skill_id: int | None,
) -> tuple[int | None, int | None, int | None]:
    """Check that the link points to readable content and fill in missing upper levels."""
    if skill_id is not None:
        row = skill_subject_row(db, skill_id)
        if row is None or not (row[4].is_builtin or row[4].owner_id == user.id):
            raise HTTPException(status_code=404, detail="skill_not_found")
        _skill, _group, _concept, topic, subject = row
        if topic_id is not None and topic_id != topic.id:
            raise HTTPException(status_code=422, detail="validation")
        if subject_id is not None and subject_id != subject.id:
            raise HTTPException(status_code=422, detail="validation")
        return subject.id, topic.id, skill_id
    if topic_id is not None:
        topic = db.get(Topic, topic_id)
        if topic is None:
            raise HTTPException(status_code=404, detail="topic_not_found")
        subject = db.get(Subject, topic.subject_id)
        if subject is None or not (subject.is_builtin or subject.owner_id == user.id):
            raise HTTPException(status_code=404, detail="topic_not_found")
        if subject_id is not None and subject_id != subject.id:
            raise HTTPException(status_code=422, detail="validation")
        return subject.id, topic.id, None
    if subject_id is not None:
        subject = db.get(Subject, subject_id)
        if subject is None or not (subject.is_builtin or subject.owner_id == user.id):
            raise HTTPException(status_code=404, detail="subject_not_found")
        return subject.id, None, None
    return None, None, None


def _file_view(db: Session, file: LibraryFile, tr) -> dict:
    subject_title = topic_title = skill_title = None
    if file.subject_id is not None:
        subject = db.get(Subject, file.subject_id)
        if subject is not None:
            subject_title = tr.subject_title(subject)
    if file.topic_id is not None:
        topic = db.get(Topic, file.topic_id)
        if topic is not None:
            topic_title = tr.topic_title(topic)
    if file.skill_id is not None:
        skill = db.get(Skill, file.skill_id)
        if skill is not None:
            skill_title = tr.skill_title(skill)
    return {
        "id": file.id,
        "name": file.name,
        "content_type": file.content_type,
        "size_bytes": file.size_bytes,
        "subject_id": file.subject_id,
        "subject_title": subject_title,
        "topic_id": file.topic_id,
        "topic_title": topic_title,
        "skill_id": file.skill_id,
        "skill_title": skill_title,
        "created_at": iso(file.created_at),
    }


def _own_file(db: Session, file_id: int, user: User) -> LibraryFile:
    file = db.get(LibraryFile, file_id)
    if file is None or file.owner_id != user.id:
        raise HTTPException(status_code=404, detail="file_not_found")
    return file


@router.get("/files")
def list_files(
    subject_id: int | None = None,
    topic_id: int | None = None,
    skill_id: int | None = None,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = select(LibraryFile).where(LibraryFile.owner_id == current.id)
    if subject_id is not None:
        query = query.where(LibraryFile.subject_id == subject_id)
    if topic_id is not None:
        query = query.where(LibraryFile.topic_id == topic_id)
    if skill_id is not None:
        query = query.where(LibraryFile.skill_id == skill_id)
    rows = db.execute(query.order_by(LibraryFile.created_at.desc(), LibraryFile.id.desc())).scalars().all()
    tr = translator(current)
    return {"files": [_file_view(db, file, tr) for file in rows], "count": len(rows)}


@router.post("/files", status_code=status.HTTP_201_CREATED)
def upload_file(
    body: LibraryFileIn,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    name = body.name.strip()
    if not name or "/" in name or "\\" in name:
        raise HTTPException(status_code=422, detail="validation")
    if _extension(name) not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=422, detail="unsupported_file_type")
    try:
        data = base64.b64decode(body.data_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=422, detail="validation")
    if not data:
        raise HTTPException(status_code=422, detail="validation")
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="file_too_large")
    count = db.execute(
        select(func.count()).select_from(LibraryFile).where(LibraryFile.owner_id == current.id)
    ).scalar_one()
    if count >= MAX_FILES_PER_USER:
        raise HTTPException(status_code=422, detail="library_limit")

    subject_id, topic_id, skill_id = _resolve_link(db, current, body.subject_id, body.topic_id, body.skill_id)
    content_type = (body.content_type or "application/octet-stream").strip()[:100] or "application/octet-stream"
    file = LibraryFile(
        owner_id=current.id,
        name=name[:255],
        content_type=content_type,
        size_bytes=len(data),
        data=data,
        subject_id=subject_id,
        topic_id=topic_id,
        skill_id=skill_id,
    )
    db.add(file)
    db.commit()
    db.refresh(file)
    return {"file": _file_view(db, file, translator(current))}


@router.patch("/files/{file_id}")
def update_file(
    file_id: int,
    body: LibraryFileUpdate,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    file = _own_file(db, file_id, current)
    updates = body.model_dump(exclude_unset=True)
    if "name" in updates and updates["name"] is not None:
        name = updates["name"].strip()
        if not name or "/" in name or "\\" in name:
            raise HTTPException(status_code=422, detail="validation")
        file.name = name[:255]
    if any(key in updates for key in ("subject_id", "topic_id", "skill_id")):
        file.subject_id, file.topic_id, file.skill_id = _resolve_link(
            db, current, updates.get("subject_id"), updates.get("topic_id"), updates.get("skill_id")
        )
    db.commit()
    db.refresh(file)
    return {"file": _file_view(db, file, translator(current))}


@router.delete("/files/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_file(
    file_id: int,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    file = _own_file(db, file_id, current)
    db.delete(file)
    db.commit()
    return None


@router.get("/files/{file_id}/download")
def download_file(
    file_id: int,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    file = _own_file(db, file_id, current)
    headers = {
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(file.name)}",
        "X-Content-Type-Options": "nosniff",
    }
    return Response(content=file.data, media_type=file.content_type, headers=headers)

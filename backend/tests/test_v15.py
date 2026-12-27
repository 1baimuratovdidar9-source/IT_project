"""Version 1.5 checks: file library, grades 10–11 content and gap hypotheses."""
from __future__ import annotations

import base64
import os
import re
import subprocess
import sys
from pathlib import Path

from sqlalchemy import create_engine, func, inspect, select

from app.core.security import hash_password
from app.domain import validators
from app.domain.hypotheses import build_hypothesis
from app.models import (
    Attempt,
    KnowledgeRelation,
    LibraryFile,
    Question,
    QuestionSkill,
    Skill,
    User,
)
from app.services.attempt_service import record_attempt

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = Path(__file__).resolve().parents[2]

NEW_TOPICS = {
    "Степени и корни": 10,
    "Логарифмы": 10,
    "Тригонометрия": 10,
    "Производная": 10,
    "Показательные и логарифмические уравнения": 11,
    "Интегралы": 11,
    "Вероятность и статистика": 11,
}


def flatten_skills(tree: dict) -> dict[int, dict]:
    skills: dict[int, dict] = {}
    for subject in tree["subjects"]:
        for topic in subject["topics"]:
            for concept in topic["concepts"]:
                for group in concept["skill_groups"]:
                    for skill in group["skills"]:
                        skills[skill["id"]] = skill
    return skills


def make_user(db, email: str) -> User:
    user = User(email=email, password_hash=hash_password("password123"), name="Ученик")
    db.add(user)
    db.commit()
    return user


def verified_question(db, skill_id: int, qtype: str = "short_answer") -> Question:
    return db.execute(
        select(Question)
        .join(QuestionSkill, QuestionSkill.question_id == Question.id)
        .where(
            QuestionSkill.skill_id == skill_id,
            Question.status == "verified",
            Question.type == qtype,
        )
        .order_by(Question.id)
    ).scalars().first()


def prerequisite_map(db) -> dict[int, list[int]]:
    result: dict[int, list[int]] = {}
    for rel in db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.relation_type == "PREREQUISITE",
            KnowledgeRelation.is_confirmed.is_(True),
        )
    ).scalars():
        result.setdefault(rel.related_skill_id, []).append(rel.skill_id)
    return result


def single_prerequisite_pair(db) -> tuple[Skill, Skill]:
    """A dependent skill with exactly one prerequisite, both with verified questions."""
    prereqs = prerequisite_map(db)
    for dependent_id, prereq_ids in prereqs.items():
        if len(prereq_ids) != 1:
            continue
        if verified_question(db, dependent_id) and verified_question(db, prereq_ids[0]):
            return db.get(Skill, prereq_ids[0]), db.get(Skill, dependent_id)
    raise AssertionError("no single-prerequisite pair in the built-in content")


def wrong_attempt(db, user: User, question: Question) -> Attempt:
    attempt, result, _ = record_attempt(db, user, question, answer="999999.25")
    assert result.is_correct is False
    return attempt


# --- File library ---------------------------------------------------------------------------


def test_library_upload_list_download_and_private_access(client, register):
    headers, _ = register("library@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    math = next(subject for subject in tree["subjects"] if subject["is_builtin"])
    skill_id = next(
        skill["id"]
        for topic in math["topics"]
        for concept in topic["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
    )

    content = "Конспект по дробям".encode("utf-8")
    created = client.post(
        "/api/library/files",
        json={
            "name": "notes.txt",
            "content_type": "text/plain",
            "data_base64": base64.b64encode(content).decode("ascii"),
            "skill_id": skill_id,
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    file = created.json()["file"]
    assert file["name"] == "notes.txt"
    assert file["size_bytes"] == len(content)
    assert file["skill_id"] == skill_id
    assert file["topic_id"] and file["subject_id"] == math["id"]
    assert file["skill_title"] and file["topic_title"] and file["subject_title"]

    listed = client.get("/api/library/files", headers=headers).json()
    assert listed["count"] == 1
    assert listed["files"][0]["id"] == file["id"]
    assert client.get("/api/library/files", params={"skill_id": skill_id}, headers=headers).json()["count"] == 1
    assert client.get("/api/library/files", params={"topic_id": file["topic_id"]}, headers=headers).json()["count"] == 1

    download = client.get(f"/api/library/files/{file['id']}/download", headers=headers)
    assert download.status_code == 200
    assert download.content == content
    assert "notes.txt" in download.headers["content-disposition"]
    assert download.headers["content-type"].startswith("text/plain")

    renamed = client.patch(
        f"/api/library/files/{file['id']}", json={"name": "конспект.txt"}, headers=headers
    )
    assert renamed.status_code == 200
    assert renamed.json()["file"]["name"] == "конспект.txt"

    relinked = client.patch(
        f"/api/library/files/{file['id']}", json={"subject_id": math["id"]}, headers=headers
    )
    assert relinked.status_code == 200
    assert relinked.json()["file"]["skill_id"] is None
    assert relinked.json()["file"]["topic_id"] is None
    assert relinked.json()["file"]["subject_id"] == math["id"]

    # Another learner sees nothing and cannot download or delete the file.
    other_headers, _ = register("library-other@example.com")
    assert client.get("/api/library/files", headers=other_headers).json()["count"] == 0
    assert client.get(f"/api/library/files/{file['id']}/download", headers=other_headers).status_code == 404
    assert client.request("DELETE", f"/api/library/files/{file['id']}", headers=other_headers).status_code == 404

    # Unauthenticated requests are rejected.
    assert client.get("/api/library/files").status_code == 401
    assert client.post("/api/library/files", json={"name": "a.txt", "data_base64": "aGk="}).status_code == 401

    deleted = client.request("DELETE", f"/api/library/files/{file['id']}", headers=headers)
    assert deleted.status_code == 204
    assert client.get("/api/library/files", headers=headers).json()["count"] == 0


def test_library_validation_limits_and_links(client, register, monkeypatch):
    headers, _ = register("library-rules@example.com")
    payload = {"name": "note.txt", "content_type": "text/plain", "data_base64": "aGVsbG8="}

    bad_ext = client.post("/api/library/files", json={**payload, "name": "virus.exe"}, headers=headers)
    assert bad_ext.status_code == 422
    assert bad_ext.json()["detail"] == "unsupported_file_type"

    bad_b64 = client.post("/api/library/files", json={**payload, "data_base64": "***"}, headers=headers)
    assert bad_b64.status_code == 422
    assert bad_b64.json()["detail"] == "validation"

    assert client.post("/api/library/files", json={**payload, "name": "a/b.txt"}, headers=headers).status_code == 422
    assert client.post("/api/library/files", json={**payload, "skill_id": 999999}, headers=headers).status_code == 404
    assert client.post(
        "/api/library/files", json={**payload, "subject_id": 999999}, headers=headers
    ).status_code == 404

    monkeypatch.setattr("app.routers.library.MAX_FILE_BYTES", 4)
    too_large = client.post("/api/library/files", json=payload, headers=headers)
    assert too_large.status_code == 413
    assert too_large.json()["detail"] == "file_too_large"
    monkeypatch.undo()

    monkeypatch.setattr("app.routers.library.MAX_FILES_PER_USER", 1)
    first = client.post("/api/library/files", json=payload, headers=headers)
    assert first.status_code == 201, first.text
    limit = client.post("/api/library/files", json=payload, headers=headers)
    assert limit.status_code == 422
    assert limit.json()["detail"] == "library_limit"


def test_library_export_and_account_delete(client, register, session_factory):
    headers, user = register("library-export@example.com")
    created = client.post(
        "/api/library/files",
        json={"name": "plan.md", "content_type": "text/markdown", "data_base64": base64.b64encode(b"# Plan").decode()},
        headers=headers,
    )
    assert created.status_code == 201, created.text
    file_id = created.json()["file"]["id"]

    export = client.get("/api/me/export", headers=headers).json()
    assert [item["id"] for item in export["library_files"]] == [file_id]
    assert export["library_files"][0]["name"] == "plan.md"
    assert "data_base64" not in export["library_files"][0]

    deleted = client.request(
        "DELETE", "/api/me", json={"password": "password123"}, headers=headers
    )
    assert deleted.status_code == 204
    with session_factory() as db:
        count = db.execute(
            select(func.count(LibraryFile.id)).where(LibraryFile.owner_id == user["id"])
        ).scalar_one()
        assert count == 0


# --- Grades 10–11 content -------------------------------------------------------------------


def test_new_topics_are_in_tree_and_practice(client, register, session_factory):
    headers, _ = register("v15-content@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    math = next(subject for subject in tree["subjects"] if subject["is_builtin"])
    topics = {topic["title"]: topic for topic in math["topics"]}
    assert len(topics) == 29
    for title, grade in NEW_TOPICS.items():
        assert title in topics, title
        topic = topics[title]
        assert topic["grade"] == grade
        skills = [
            skill
            for concept in topic["concepts"]
            for group in concept["skill_groups"]
            for skill in group["skills"]
        ]
        assert len(skills) == 3, title
        assert all(skill["verified_questions"] >= 1 for skill in skills), title

    skill = next(
        skill
        for concept in topics["Логарифмы"]["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
        if skill["title"] == "Вычислять логарифмы"
    )
    queue = client.get("/api/practice/queue", params={"skill_id": skill["id"], "count": 5}, headers=headers)
    assert queue.status_code == 200
    questions = queue.json()["questions"]
    assert len(questions) >= 3

    with session_factory() as db:
        question = verified_question(db, skill["id"]) or db.get(Question, questions[0]["id"])
        answer = validators.display_answer(question.type, question.answer_spec, question.options)
        question_id = question.id
    result = client.post(
        f"/api/questions/{question_id}/attempts", json={"answer": answer}, headers=headers
    )
    assert result.status_code == 201, result.text
    assert result.json()["validation"]["is_correct"] is True


def test_v15_english_content_has_new_topics():
    import json

    from app.core.config import settings

    en = json.loads((Path(settings.content_path).parent / "math_en.json").read_text(encoding="utf-8"))
    by_slug = {topic["slug"]: topic for topic in en["topics"]}
    for slug in ("powers_roots", "logarithms", "trigonometry", "derivative", "exp_log_equations", "integrals", "probability_statistics"):
        assert slug in by_slug, slug
    assert by_slug["derivative"]["title"] == "Derivative"
    assert len(en["questions"]) == 226
    assert len(en["topics"]) == 29


# --- Hypotheses about gaps ------------------------------------------------------------------


def test_hypothesis_suggests_weak_prerequisite_and_checks_it(client, register, session_factory):
    headers, user = register("hypothesis@example.com")
    with session_factory() as db:
        prereq, dependent = single_prerequisite_pair(db)
        prereq_id, dependent_id = prereq.id, dependent.id
        dependent_question = verified_question(db, dependent_id)
        prereq_question = verified_question(db, prereq_id)
        dependent_question_id = dependent_question.id
        prereq_question_id = prereq_question.id
        prereq_answer = validators.display_answer(
            prereq_question.type, prereq_question.answer_spec, prereq_question.options
        )

    wrong = client.post(
        f"/api/questions/{dependent_question_id}/attempts", json={"answer": "999999.25"}, headers=headers
    )
    assert wrong.status_code == 201, wrong.text
    attempt_id = wrong.json()["attempt"]["id"]

    response = client.get(f"/api/attempts/{attempt_id}/hypothesis", headers=headers)
    assert response.status_code == 200, response.text
    hypothesis = response.json()["hypothesis"]
    assert hypothesis is not None
    assert hypothesis["skill_id"] == prereq_id
    assert hypothesis["reason"] == "unchecked"
    assert hypothesis["mastery"] is None
    assert hypothesis["strength"] == "medium"
    assert "основ" in hypothesis["message"]
    question = hypothesis["diagnostic_question"]
    assert question["status"] == "verified"
    assert any(mapping["skill_id"] == prereq_id for mapping in question["skills"])
    assert question["skills"][0]["skill_id"] == prereq_id

    # The diagnostic answer is saved as a normal attempt.
    diagnostic = client.post(
        f"/api/questions/{question['id']}/attempts", json={"answer": "999999.25"}, headers=headers
    )
    assert diagnostic.status_code == 201
    assert diagnostic.json()["validation"]["is_correct"] is False

    # Now the prerequisite has a low estimate, so the hypothesis becomes concrete.
    after = client.get(f"/api/attempts/{attempt_id}/hypothesis", headers=headers).json()["hypothesis"]
    assert after is not None
    assert after["skill_id"] == prereq_id
    assert after["reason"] == "weak"
    assert after["mastery"] is not None

    # Access rules.
    other_headers, _ = register("hypothesis-other@example.com")
    assert client.get(f"/api/attempts/{attempt_id}/hypothesis", headers=other_headers).status_code == 404
    assert client.get(f"/api/attempts/{attempt_id}/hypothesis").status_code == 401

    # A strong prerequisite does not produce a hypothesis: check with a fresh learner.
    strong_headers, _ = register("hypothesis-strong@example.com")
    for _ in range(2):
        fixed = client.post(
            f"/api/questions/{prereq_question_id}/attempts", json={"answer": prereq_answer}, headers=strong_headers
        )
        assert fixed.status_code == 201
        assert fixed.json()["validation"]["is_correct"] is True
    again = client.post(
        f"/api/questions/{dependent_question_id}/attempts", json={"answer": "999999.25"}, headers=strong_headers
    )
    assert again.status_code == 201
    cleared = client.get(
        f"/api/attempts/{again.json()['attempt']['id']}/hypothesis", headers=strong_headers
    ).json()["hypothesis"]
    assert cleared is None


def test_hypothesis_is_absent_for_correct_answers_and_roots(session_factory):
    with session_factory() as db:
        user = make_user(db, "hypothesis-root@example.com")
        prereqs = prerequisite_map(db)

        # A skill without prerequisites gives no hypothesis.
        root_id = next(
            skill.id
            for skill in db.execute(select(Skill)).scalars()
            if skill.id not in prereqs and verified_question(db, skill.id)
        )
        root_question = verified_question(db, root_id)
        root_attempt = wrong_attempt(db, user, root_question)
        assert build_hypothesis(db, user, root_attempt) is None

        # A correct attempt never asks for a hypothesis.
        _prereq, dependent = single_prerequisite_pair(db)
        dependent_question = verified_question(db, dependent.id)
        answer = validators.display_answer(
            dependent_question.type, dependent_question.answer_spec, dependent_question.options
        )
        correct_attempt, result, _ = record_attempt(db, user, dependent_question, answer=answer)
        assert result.is_correct is True
        assert build_hypothesis(db, user, correct_attempt) is None

        # A weak prerequisite with a high estimate stays untouched when it is strong enough.
        prereq_id = prereqs[dependent.id][0]
        prereq_question = verified_question(db, prereq_id)
        prereq_answer = validators.display_answer(
            prereq_question.type, prereq_question.answer_spec, prereq_question.options
        )
        for _ in range(2):
            record_attempt(db, user, prereq_question, answer=prereq_answer)
        wrong = wrong_attempt(db, user, dependent_question)
        assert build_hypothesis(db, user, wrong) is None


# --- Migration and translations ------------------------------------------------------------


def test_migration_0005_creates_library_files(tmp_path):
    db_path = tmp_path / "migrate.db"
    env = os.environ.copy()
    env["ASTRA_DATABASE_URL"] = f"sqlite:///{db_path}"
    env["ASTRA_AUTO_CREATE"] = "false"
    env["ASTRA_SEED_DEMO"] = "false"
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=str(BACKEND_DIR),
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, result.stderr
    engine = create_engine(f"sqlite:///{db_path}")
    inspector = inspect(engine)
    assert "library_files" in set(inspector.get_table_names())
    columns = {column["name"] for column in inspector.get_columns("library_files")}
    assert {"owner_id", "name", "content_type", "size_bytes", "data", "subject_id", "topic_id", "skill_id"} <= columns


def test_v15_translation_keys_exist_in_all_languages():
    def keys(name: str) -> set[str]:
        text = (ROOT_DIR / "frontend" / "src" / "i18n" / name).read_text(encoding="utf-8")
        return set(
            re.findall(r"^  ((?:library|lib|hyp)[A-Za-z0-9_]*):", text, re.MULTILINE)
        )

    ru, en, kk = keys("ru.ts"), keys("en.ts"), keys("kk.ts")
    assert len(ru) >= 25
    assert ru == en == kk

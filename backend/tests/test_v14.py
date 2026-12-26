"""Version 1.4 checks: error reasons, adaptive session, linked recommendations,
error analytics, knowledge links, question import and migration."""
from __future__ import annotations

import os
import re
import subprocess
import sys
from datetime import timedelta
from pathlib import Path

from sqlalchemy import create_engine, inspect, select

from app.core.security import hash_password
from app.core.timeutil import utcnow
from app.domain import validators
from app.domain.recommendations import build_recommendations, skill_contexts
from app.domain.session import today_session
from app.models import KnowledgeRelation, Question, User
from app.services.attempt_service import record_attempt

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = Path(__file__).resolve().parents[2]


def flatten_skills(tree: dict) -> dict[int, dict]:
    skills: dict[int, dict] = {}
    for subject in tree["subjects"]:
        for topic in subject["topics"]:
            for concept in topic["concepts"]:
                for group in concept["skill_groups"]:
                    for skill in group["skills"]:
                        skills[skill["id"]] = skill
    return skills


def pick_skill_and_question(client, headers) -> tuple[dict, dict]:
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    for skill in sorted(flatten_skills(tree).values(), key=lambda item: item["id"]):
        if skill["verified_questions"] < 1:
            continue
        queue = client.get(
            "/api/practice/queue", params={"skill_id": skill["id"], "count": 5}, headers=headers
        ).json()["questions"]
        for question in queue:
            if question["type"] == "short_answer":
                return skill, question
    raise AssertionError("no short_answer question found")


def submit(client, headers, question_id: int, answer: str):
    return client.post(
        f"/api/questions/{question_id}/attempts", json={"answer": answer}, headers=headers
    )


def wrong_answer(client, headers, question: dict) -> dict:
    for answer in ("999999", "заведомо неверный ответ"):
        result = submit(client, headers, question["id"], answer)
        if result.status_code == 422:
            continue
        assert result.status_code == 201, result.text
        data = result.json()
        assert data["validation"]["is_correct"] is False
        return data
    raise AssertionError("no accepted wrong answer format")


# --- error reasons ---------------------------------------------------------------------------


def test_wrong_attempt_asks_for_reason_and_saves_it(client, register):
    headers, _ = register("reason@example.com")
    _skill, question = pick_skill_and_question(client, headers)

    result = wrong_answer(client, headers, question)
    assert result["needs_reason"] is True
    assert result["attempt"]["error_type"] is None
    attempt_id = result["attempt"]["id"]

    no_auth = client.post(f"/api/attempts/{attempt_id}/reason", json={"error_type": "calculation"})
    assert no_auth.status_code == 401

    bad_type = client.post(
        f"/api/attempts/{attempt_id}/reason", json={"error_type": "magic"}, headers=headers
    )
    assert bad_type.status_code == 422
    assert bad_type.json()["detail"] == "validation"

    other_empty = client.post(
        f"/api/attempts/{attempt_id}/reason", json={"error_type": "other", "note": "  "}, headers=headers
    )
    assert other_empty.status_code == 422

    saved = client.post(
        f"/api/attempts/{attempt_id}/reason",
        json={"error_type": "calculation", "note": "забыл минус"},
        headers=headers,
    )
    assert saved.status_code == 200, saved.text
    attempt = saved.json()["attempt"]
    assert attempt["error_type"] == "calculation"
    assert attempt["error_note"] == "забыл минус"

    other = client.post(
        f"/api/attempts/{attempt_id}/reason",
        json={"error_type": "other", "note": "торопился"},
        headers=headers,
    )
    assert other.status_code == 200
    assert other.json()["attempt"]["error_note"] == "торопился"

    rows = client.get("/api/attempts", headers=headers).json()["attempts"]
    target = next(item for item in rows if item["id"] == attempt_id)
    assert target["error_type"] == "other"
    assert target["error_note"] == "торопился"

    export = client.get("/api/me/export", headers=headers).json()
    exported = next(item for item in export["attempts"] if item["id"] == attempt_id)
    assert exported["error_type"] == "other"
    assert exported["error_note"] == "торопился"

    other_user, _ = register("reason-other@example.com")
    foreign = client.post(
        f"/api/attempts/{attempt_id}/reason",
        json={"error_type": "concept"},
        headers=other_user,
    )
    assert foreign.status_code == 404
    assert foreign.json()["detail"] == "attempt_not_found"


def test_correct_attempt_has_no_reason_question(client, register, session_factory):
    headers, user = register("reason-correct@example.com")
    with session_factory() as db:
        question = db.execute(
            select(Question).where(Question.type == "short_answer", Question.status == "verified")
        ).scalars().first()
        answer = validators.display_answer(question.type, question.answer_spec, question.options)
        question_id = question.id
        skill_id = question.skills[0].skill_id
    queue = client.get(
        "/api/practice/queue", params={"skill_id": skill_id, "count": 20}, headers=headers
    ).json()["questions"]
    ids = {q["id"] for q in queue}
    if question_id not in ids:
        # The question is still accessible directly by id.
        pass
    result = submit(client, headers, question_id, answer)
    assert result.status_code == 201, result.text
    data = result.json()
    assert data["validation"]["is_correct"] is True
    assert data["needs_reason"] is False
    attempt_id = data["attempt"]["id"]
    reason = client.post(
        f"/api/attempts/{attempt_id}/reason", json={"error_type": "concept"}, headers=headers
    )
    assert reason.status_code == 422
    assert reason.json()["detail"] == "attempt_is_correct"


# --- adaptive session ------------------------------------------------------------------------


def test_session_today_returns_distinct_verified_tasks(client, register):
    headers, _ = register("session@example.com")
    response = client.get("/api/session/today", headers=headers)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["date"]
    items = data["items"]
    assert 1 <= len(items) <= 6
    assert len({item["skill_id"] for item in items}) == len(items)
    assert len({item["question"]["id"] for item in items}) == len(items)
    for item in items:
        assert item["step"] in {"review", "weak", "new", "check"}
        assert item["reason"]
        assert item["question"]["status"] == "verified"
        assert item["skill_title"]
    assert client.get("/api/session/today").status_code == 401


def test_session_includes_due_review(session_factory):
    with session_factory() as db:
        user = User(email="session-review@example.com", password_hash=hash_password("password123"), name="Ученик")
        db.add(user)
        db.commit()
        question = db.execute(
            select(Question).where(Question.type == "short_answer", Question.status == "verified")
        ).scalars().first()
        answer = validators.display_answer(question.type, question.answer_spec, question.options)
        started = utcnow() - timedelta(days=5)
        record_attempt(db, user, question, answer=answer, created_at=started, now=started)
        data = today_session(db, user)
        steps = [item["step"] for item in data["items"]]
        assert steps[0] == "review"
        assert data["items"][0]["skill_id"] == question.skills[0].skill_id
        assert all(item["question"]["status"] == "verified" for item in data["items"])


# --- recommendations with links -------------------------------------------------------------


def test_recommendation_gives_way_to_weak_prerequisite(session_factory):
    with session_factory() as db:
        user = User(email="links@example.com", password_hash=hash_password("password123"), name="Ученик")
        db.add(user)
        db.commit()
        contexts = {c.skill.id: c for c in skill_contexts(db, user.id)}
        relations = list(
            db.execute(
                select(KnowledgeRelation).where(
                    KnowledgeRelation.relation_type == "PREREQUISITE",
                    KnowledgeRelation.is_confirmed.is_(True),
                )
            ).scalars()
        )
        candidates = [
            rel
            for rel in relations
            if rel.skill_id in contexts
            and rel.related_skill_id in contexts
            and sum(
                1
                for other in relations
                if other.related_skill_id == rel.related_skill_id and other.skill_id in contexts
            )
            == 1
        ]
        assert candidates, "need a prerequisite link inside the built-in content"
        rel = candidates[0]

        recs = build_recommendations(db, user, limit=100)
        by_skill = {rec["skill_id"]: rec for rec in recs}
        dependent = by_skill[rel.related_skill_id]
        prerequisite = by_skill[rel.skill_id]
        assert dependent["prerequisite_blocked"] is True
        assert rel.skill_id in dependent["weak_prerequisites"]
        assert "предшественник" in dependent["explanation"]["short"]
        assert prerequisite["score"] > dependent["score"]

        # A strong prerequisite does not block the dependent skill.
        db.add(user)
        question = None
        for q in db.execute(select(Question).where(Question.status == "verified")).scalars():
            if any(m.skill_id == rel.skill_id for m in q.skills) and q.type == "short_answer":
                question = q
                break
        assert question is not None
        answer = validators.display_answer(question.type, question.answer_spec, question.options)
        record_attempt(db, user, question, answer=answer, hints_used=False, solution_seen=False)
        recs_after = build_recommendations(db, user, limit=100)
        by_skill_after = {rec["skill_id"]: rec for rec in recs_after}
        if rel.related_skill_id in by_skill_after:
            assert by_skill_after[rel.related_skill_id]["prerequisite_blocked"] is False


# --- error analytics -------------------------------------------------------------------------


def test_errors_report_counts_weeks_and_filter(client, register):
    headers, _ = register("errors-report@example.com")
    _skill, question = pick_skill_and_question(client, headers)
    first = wrong_answer(client, headers, question)
    second = wrong_answer(client, headers, question)
    third = wrong_answer(client, headers, question)

    client.post(
        f"/api/attempts/{first['attempt']['id']}/reason",
        json={"error_type": "calculation"},
        headers=headers,
    )
    client.post(
        f"/api/attempts/{second['attempt']['id']}/reason",
        json={"error_type": "other", "note": "спешил"},
        headers=headers,
    )
    assert third["attempt"]["error_type"] is None

    no_auth = client.get("/api/analytics/errors")
    assert no_auth.status_code == 401

    report = client.get("/api/analytics/errors", headers=headers).json()
    assert report["total_wrong"] == 3
    assert report["total_classified"] == 2
    counts = {item["code"]: item["count"] for item in report["types"]}
    assert counts["calculation"] == 1
    assert counts["other"] == 1
    assert counts["unknown"] == 1
    assert counts["inattention"] == 0
    assert len(report["weeks"]) == 8
    assert report["weeks"][-1]["total"] == 3
    assert report["weeks"][-1]["counts"] == {"calculation": 1, "other": 1, "unknown": 1}
    assert len(report["recent"]) == 3

    filtered = client.get(
        "/api/analytics/errors", params={"error_type": "calculation"}, headers=headers
    ).json()
    assert len(filtered["recent"]) == 1
    assert filtered["recent"][0]["error_type"] == "calculation"
    assert filtered["recent"][0]["correct_answer"]
    assert filtered["total_wrong"] == 3

    unknown = client.get(
        "/api/analytics/errors", params={"error_type": "unknown"}, headers=headers
    ).json()
    assert [item["error_note"] for item in unknown["recent"]] == [None]

    bad_filter = client.get(
        "/api/analytics/errors", params={"error_type": "nope"}, headers=headers
    ).json()
    assert bad_filter["recent"] == []


# --- knowledge links -------------------------------------------------------------------------


def test_skill_detail_shows_prerequisites_and_unlocks(client, register):
    headers, _ = register("links-api@example.com")
    relations = client.get("/api/knowledge/relations", headers=headers).json()["relations"]
    relation = next(rel for rel in relations if rel["type"] == "PREREQUISITE")

    base = client.get(f"/api/knowledge/skills/{relation['skill_id']}", headers=headers).json()
    assert {"skill_id": relation["related_skill_id"], "type": "PREREQUISITE"} in [
        {"skill_id": item["skill_id"], "type": item["type"]} for item in base["unlocks"]
    ]
    dependent = client.get(
        f"/api/knowledge/skills/{relation['related_skill_id']}", headers=headers
    ).json()
    assert {"skill_id": relation["skill_id"], "type": "PREREQUISITE"} in [
        {"skill_id": item["skill_id"], "type": item["type"]} for item in dependent["prerequisites"]
    ]


# --- import of own questions -----------------------------------------------------------------


def make_own_skill(client, headers, title: str) -> tuple[int, int]:
    subject = client.post("/api/knowledge/subjects", json={"title": title}, headers=headers)
    assert subject.status_code == 201, subject.text
    subject_id = subject.json()["id"]
    topic = client.post(
        "/api/knowledge/topics", json={"subject_id": subject_id, "title": "Тема"}, headers=headers
    )
    assert topic.status_code == 201, topic.text
    concept = client.post(
        "/api/knowledge/concepts", json={"topic_id": topic.json()["id"], "title": "Понятие"}, headers=headers
    )
    assert concept.status_code == 201, concept.text
    group = client.post(
        "/api/knowledge/skill-groups", json={"concept_id": concept.json()["id"], "title": "Группа"}, headers=headers
    )
    assert group.status_code == 201, group.text
    skill = client.post(
        "/api/knowledge/skills", json={"skill_group_id": group.json()["id"], "title": "Навык"}, headers=headers
    )
    assert skill.status_code == 201, skill.text
    return subject_id, skill.json()["id"]


def own_question_payload(skill_id: int, prompt: str = "Сколько будет 2 + 2?") -> dict:
    return {
        "prompt": prompt,
        "type": "short_answer",
        "options": None,
        "answer_spec": {"mode": "number", "value": "4"},
        "explanation": "Два плюс два — четыре.",
        "difficulty": 1,
        "language": "ru",
        "skills": [{"skill_id": skill_id, "weight": 1.0, "is_primary": True}],
    }


def test_import_questions_into_own_subject(client, register, session_factory):
    headers, _ = register("import@example.com")
    _subject_id, skill_id = make_own_skill(client, headers, "Мой предмет")

    good = client.post(
        "/api/questions/import",
        json={"questions": [own_question_payload(skill_id), own_question_payload(skill_id, "Сколько будет 3 + 3?")]},
        headers=headers,
    )
    assert good.status_code == 201, good.text
    assert good.json()["imported"] == 2
    mine = client.get("/api/questions", params={"scope": "mine"}, headers=headers).json()["questions"]
    assert len(mine) == 2
    assert all(q["status"] == "user_submitted" for q in mine)

    # A broken file changes nothing: all or nothing.
    broken = client.post(
        "/api/questions/import",
        json={
            "questions": [
                own_question_payload(skill_id, "Хорошее задание"),
                own_question_payload(999999, "Чужой навык"),
            ]
        },
        headers=headers,
    )
    assert broken.status_code == 422
    assert broken.json()["detail"] == "import_failed"
    assert broken.json()["errors"][0]["index"] == 1
    mine_after = client.get("/api/questions", params={"scope": "mine"}, headers=headers).json()["questions"]
    assert len(mine_after) == 2

    # Empty list is rejected.
    empty = client.post("/api/questions/import", json={"questions": []}, headers=headers)
    assert empty.status_code == 422

    # Built-in subject cannot receive imports.
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    builtin = next(subject for subject in tree["subjects"] if subject["is_builtin"])
    builtin_skill = next(
        skill["id"]
        for topic in builtin["topics"]
        for concept in topic["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
    )
    forbidden = client.post(
        "/api/questions/import",
        json={"subject_id": builtin["id"], "questions": [own_question_payload(builtin_skill)]},
        headers=headers,
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "only_own_subject"

    # An unknown explicit subject is reported clearly.
    missing = client.post(
        "/api/questions/import",
        json={"subject_id": 999999, "questions": [own_question_payload(skill_id)]},
        headers=headers,
    )
    assert missing.status_code == 404

    assert client.post("/api/questions/import", json={"questions": []}).status_code == 401


# --- migration and translations --------------------------------------------------------------


def test_migrations_add_error_columns_to_attempts(tmp_path):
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
    columns = {column["name"] for column in inspect(engine).get_columns("attempts")}
    assert {"error_type", "error_note", "suggested_error_type"} <= columns


def test_v14_translation_keys_exist_in_all_languages():
    def keys(name: str) -> set[str]:
        text = (ROOT_DIR / "frontend" / "src" / "i18n" / name).read_text(encoding="utf-8")
        return set(
            re.findall(
                r"^  ((?:session|errorReason|errorType|import|anErrors|anNoReason|kmUnlock)[A-Za-z0-9_]*):",
                text,
                re.MULTILINE,
            )
        )

    ru, en, kk = keys("ru.ts"), keys("en.ts"), keys("kk.ts")
    assert len(ru) >= 30
    assert ru == en == kk

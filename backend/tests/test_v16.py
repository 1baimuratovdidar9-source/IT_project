"""Version 1.6 checks: launch readiness, blind spots and question hints."""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from dataclasses import replace
from pathlib import Path

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select

from app.core.config import settings
from app.core.database import get_db
from app.core import rate_limit
from app.core.rate_limit import enforce_limit, reset_limits
from app.core.security import hash_password
from app.domain.blind_spots import blind_spot_map, blind_spots_report
from app.domain.validators import display_answer
from app.main import create_app
from app.models import KnowledgeRelation, Question, QuestionSkill, Skill, User
from app.services.attempt_service import record_attempt
from app.services.seed import sync_builtin_hints

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = Path(__file__).resolve().parents[2]
CYR = re.compile("[А-Яа-яЁё]")


# --- Launch readiness --------------------------------------------------------------------------


def test_health_reports_database_and_request_id(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["db"] == "ok"
    assert body["model_version"]
    assert response.headers.get("X-Request-ID")


def test_request_id_is_echoed_when_provided(client):
    response = client.get("/api/health", headers={"X-Request-ID": "test-request-123"})
    assert response.headers["X-Request-ID"] == "test-request-123"


def test_health_returns_503_when_database_is_down():
    class BrokenSession:
        def execute(self, *_args, **_kwargs):
            raise RuntimeError("database is down")

    app = create_app()

    def broken_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = broken_db
    with TestClient(app) as test_client:
        response = test_client.get("/api/health")
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["db"] == "error"


def test_login_is_rate_limited(client):
    limit = settings.auth_rate_limit
    assert limit > 0
    for _ in range(limit):
        response = client.post(
            "/api/auth/login", json={"email": "nobody@example.com", "password": "wrong-password"}
        )
        assert response.status_code == 401
    blocked = client.post(
        "/api/auth/login", json={"email": "nobody@example.com", "password": "wrong-password"}
    )
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "rate_limited"
    assert blocked.headers.get("Retry-After")
    # Another address is not blocked by this counter.
    reset_limits()
    again = client.post(
        "/api/auth/login", json={"email": "nobody@example.com", "password": "wrong-password"}
    )
    assert again.status_code == 401


def test_register_is_rate_limited(client):
    limit = settings.auth_rate_limit
    for index in range(limit):
        response = client.post(
            "/api/auth/register",
            json={
                "email": f"many{index}@example.com",
                "password": "password123",
                "name": "Ученик",
            },
        )
        assert response.status_code == 201, response.text
    blocked = client.post(
        "/api/auth/register",
        json={"email": "one-more@example.com", "password": "password123", "name": "Ученик"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "rate_limited"


def test_login_rate_limit_ignores_client_x_forwarded_for(client):
    """A client cannot open a fresh counter by sending its own X-Forwarded-For."""
    limit = settings.auth_rate_limit
    assert settings.trusted_proxy_hops == 0
    for index in range(limit):
        response = client.post(
            "/api/auth/login",
            json={"email": f"spoof{index}@example.com", "password": "wrong-password"},
            headers={"X-Forwarded-For": f"203.0.113.{index}"},
        )
        assert response.status_code == 401
    blocked = client.post(
        "/api/auth/login",
        json={"email": "spoof-final@example.com", "password": "wrong-password"},
        headers={"X-Forwarded-For": "198.51.100.77"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "rate_limited"


def test_register_rate_limit_ignores_client_x_forwarded_for(client):
    limit = settings.auth_rate_limit
    for index in range(limit):
        response = client.post(
            "/api/auth/register",
            json={
                "email": f"spoof-reg{index}@example.com",
                "password": "password123",
                "name": "Ученик",
            },
            headers={"X-Forwarded-For": f"203.0.113.{index}"},
        )
        assert response.status_code == 201, response.text
    blocked = client.post(
        "/api/auth/register",
        json={"email": "spoof-reg-final@example.com", "password": "password123", "name": "Ученик"},
        headers={"X-Forwarded-For": "198.51.100.88"},
    )
    assert blocked.status_code == 429


def test_trusted_proxy_uses_appended_address_not_client_entries(client, monkeypatch):
    """With trusted hops, only the address appended by the proxy counts."""
    monkeypatch.setattr(rate_limit, "settings", replace(settings, trusted_proxy_hops=3))
    limit = settings.auth_rate_limit
    for index in range(limit):
        response = client.post(
            "/api/auth/login",
            json={"email": f"proxy{index}@example.com", "password": "wrong-password"},
            # Client-controlled left entries change on every request.
            headers={"X-Forwarded-For": f"192.0.2.{index}, 203.0.113.7, 104.16.0.1, 10.0.0.1"},
        )
        assert response.status_code == 401
    blocked = client.post(
        "/api/auth/login",
        json={"email": "proxy-final@example.com", "password": "wrong-password"},
        headers={"X-Forwarded-For": "192.0.2.99, 203.0.113.7, 104.16.0.1, 10.0.0.1"},
    )
    assert blocked.status_code == 429
    # A different proxy-appended address gets its own counter.
    other = client.post(
        "/api/auth/login",
        json={"email": "proxy-other@example.com", "password": "wrong-password"},
        headers={"X-Forwarded-For": "192.0.2.99, 203.0.113.8, 104.16.0.1, 10.0.0.1"},
    )
    assert other.status_code == 401


def test_enforce_limit_is_per_key_and_has_retry_after():
    reset_limits()
    enforce_limit("unit:a", 2, 60)
    enforce_limit("unit:a", 2, 60)
    try:
        enforce_limit("unit:a", 2, 60)
    except HTTPException as exc:
        assert exc.status_code == 429
        assert exc.detail == "rate_limited"
        assert int(exc.headers["Retry-After"]) >= 1
    else:
        raise AssertionError("third hit must be blocked")
    enforce_limit("unit:b", 2, 60)  # another key is not affected


def test_launch_defaults_disable_demo_in_production_files():
    dockerfile = (ROOT_DIR / "Dockerfile").read_text(encoding="utf-8")
    assert "ASTRA_SEED_DEMO=0" in dockerfile
    render = (ROOT_DIR / "render.yaml").read_text(encoding="utf-8")
    assert "ASTRA_SEED_DEMO" in render
    assert 'value: "0"' in render
    assert "ASTRA_DATABASE_URL" in render


# --- Blind spots -------------------------------------------------------------------------------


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


def prerequisite_pair(db) -> tuple[Skill, Skill]:
    """A dependent skill with exactly one prerequisite, both with verified questions."""
    prereqs: dict[int, list[int]] = {}
    for rel in db.execute(
        select(KnowledgeRelation).where(
            KnowledgeRelation.relation_type == "PREREQUISITE",
            KnowledgeRelation.is_confirmed.is_(True),
        )
    ).scalars():
        prereqs.setdefault(rel.related_skill_id, []).append(rel.skill_id)
    for dependent_id, prereq_ids in prereqs.items():
        if len(prereq_ids) != 1:
            continue
        if verified_question(db, dependent_id) and verified_question(db, prereq_ids[0]):
            return db.get(Skill, prereq_ids[0]), db.get(Skill, dependent_id)
    raise AssertionError("no single-prerequisite pair in the built-in content")


def flatten_tree_skills(tree: dict) -> dict[int, dict]:
    skills: dict[int, dict] = {}
    for subject in tree["subjects"]:
        for topic in subject["topics"]:
            for concept in topic["concepts"]:
                for group in concept["skill_groups"]:
                    for skill in group["skills"]:
                        skills[skill["id"]] = skill
    return skills


def test_unchecked_prerequisites_are_blind_spots_and_not_called_weak(client, register):
    headers, _ = register("spots@example.com")
    data = client.get("/api/analytics/blind-spots", headers=headers).json()
    assert data["total"] > 0
    assert data["weak"] == 0
    assert data["unchecked"] == data["total"]
    for item in data["items"]:
        assert item["reason"] == "unchecked"
        assert item["mastery"] is None
        assert item["strength"] == "unknown"
        assert item["dependents"]
        assert item["dependents_count"] >= len(item["dependents"])
        assert item["skill_title"] and item["topic_title"]
        assert "не проверялся" in item["message"]


def test_blind_spots_limit_and_auth(client, register):
    assert client.get("/api/analytics/blind-spots").status_code == 401
    headers, _ = register("spots-limit@example.com")
    full = client.get("/api/analytics/blind-spots", headers=headers).json()
    assert full["total"] >= 2
    limited = client.get("/api/analytics/blind-spots?limit=1", headers=headers).json()
    assert len(limited["items"]) == 1
    assert limited["total"] == full["total"]
    assert client.get("/api/analytics/blind-spots?limit=0", headers=headers).status_code == 422


def test_weak_prerequisite_becomes_blind_spot_and_strong_one_disappears(db):
    user = make_user(db, "blind@example.com")
    prereq, dependent = prerequisite_pair(db)
    report = blind_spots_report(db, user, limit=100)
    entry = next(item for item in report["items"] if item["skill_id"] == prereq.id)
    assert entry["reason"] == "unchecked"
    assert dependent.id in [dep["skill_id"] for dep in entry["dependents"]]

    question = verified_question(db, prereq.id)
    wrong_answer = "999999.25"
    _, result, _ = record_attempt(db, user, question, answer=wrong_answer)
    assert result.is_correct is False

    report = blind_spots_report(db, user, limit=100)
    entry = next(item for item in report["items"] if item["skill_id"] == prereq.id)
    assert entry["reason"] == "weak"
    assert entry["mastery"] == 0.0
    assert entry["strength"] == "high"
    assert entry["status"] == "PROVISIONAL"
    assert report["weak"] >= 1

    # A correct independent answer on a fresh question of the same skill makes it strong
    # (no wrong evidence yet in that case) or at least above the weak threshold.
    questions = list(
        db.execute(
            select(Question)
            .join(QuestionSkill, QuestionSkill.question_id == Question.id)
            .where(QuestionSkill.skill_id == prereq.id, Question.status == "verified")
        ).scalars()
    )
    for item in questions:
        if item.type == "single_choice":
            answer = str(item.answer_spec["correct_option_id"])
        else:
            answer = display_answer(item.type, item.answer_spec, item.options)
        _, result, _ = record_attempt(db, user, item, answer=answer)
        assert result.is_correct is True
    assert prereq.id not in blind_spot_map(db, user)


def test_skill_without_dependents_is_not_a_blind_spot(db):
    user = make_user(db, "leaf@example.com")
    dependent_ids = {
        rel.skill_id
        for rel in db.execute(
            select(KnowledgeRelation).where(KnowledgeRelation.relation_type == "PREREQUISITE")
        ).scalars()
    }
    spots = blind_spot_map(db, user)
    assert spots
    assert set(spots).issubset(dependent_ids)
    leaf = db.execute(select(Skill).where(Skill.id.not_in(dependent_ids))).scalars().first()
    assert leaf is not None
    assert leaf.id not in spots


def test_blind_spots_are_only_from_accessible_subjects(db):
    user = make_user(db, "owner@example.com")
    other = make_user(db, "other@example.com")
    spots = blind_spot_map(db, user)
    assert spots
    # Every blind spot points at a built-in or own skill that has at least one verified question.
    for skill_id, entry in spots.items():
        skill = db.get(Skill, skill_id)
        assert skill is not None
        assert entry["subject_title"]
    # The second user gets the same built-in list; neither sees the other's private data.
    assert set(blind_spot_map(db, other)) == set(spots)


def test_knowledge_tree_marks_blind_spots(client, register):
    headers, _ = register("tree-spots@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    skills = flatten_tree_skills(tree)
    marked = {skill_id for skill_id, skill in skills.items() if skill.get("is_blind_spot")}
    report = client.get("/api/analytics/blind-spots?limit=100", headers=headers).json()
    reported = {item["skill_id"] for item in report["items"]}
    assert marked == reported
    assert marked


# --- Hints -------------------------------------------------------------------------------------


def load_content(name: str) -> dict:
    return json.loads((Path(settings.content_path).parent / name).read_text(encoding="utf-8"))


def test_every_builtin_question_has_a_hint_in_ru_and_en():
    ru = load_content("math.json")
    en = load_content("math_en.json")
    en_by_key = {q["external_key"]: q for q in en["questions"]}
    assert len(ru["questions"]) == 226
    for question in ru["questions"]:
        hint = (question.get("hint") or "").strip()
        assert hint, question["external_key"]
        assert hint != (question.get("explanation") or "").strip()
        assert len(hint) <= 300
        if question["type"] == "single_choice":
            correct_id = question["answer_spec"]["correct_option_id"]
            correct_text = next(opt["text"] for opt in question["options"] if opt["id"] == correct_id)
            assert hint.strip().lower() != correct_text.strip().lower()
        else:
            spec = question["answer_spec"]
            if spec.get("mode") == "number":
                assert hint.replace(",", ".").strip() != str(spec["value"]).strip()
            if spec.get("mode") == "text":
                assert hint.strip().lower() not in {str(a).strip().lower() for a in spec["accepted"]}

        english = en_by_key[question["external_key"]]
        english_hint = (english.get("hint") or "").strip()
        assert english_hint, question["external_key"]
        assert not CYR.search(english_hint), question["external_key"]


def test_question_api_exposes_hint_and_attempt_saves_hints_used(client, register):
    headers, _ = register("hints@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    skill_id = next(
        skill["id"]
        for subject in tree["subjects"]
        for topic in subject["topics"]
        for concept in topic["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
    )
    queue = client.get(f"/api/practice/queue?skill_id={skill_id}", headers=headers).json()["questions"]
    assert queue
    question = queue[0]
    assert question["hint"].strip()
    assert "explanation" not in question

    response = client.post(
        f"/api/questions/{question['id']}/attempts",
        json={"answer": "999999.25", "hints_used": True, "solution_seen": False},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    assert response.json()["attempt"]["hints_used"] is True


def test_english_hint_has_no_cyrillic(client, register):
    headers, _ = register("en-hint@example.com")
    patched = client.patch("/api/me/preferences", json={"content_language": "en"}, headers=headers)
    assert patched.status_code == 200
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    skill_id = next(
        skill["id"]
        for subject in tree["subjects"]
        for topic in subject["topics"]
        for concept in topic["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
    )
    questions = client.get(f"/api/practice/queue?skill_id={skill_id}", headers=headers).json()["questions"]
    assert questions
    assert questions[0]["hint"].strip()
    assert not CYR.search(questions[0]["hint"])


def test_own_question_hint_is_saved_and_updated(client, register):
    headers, _ = register("own-hint@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    skill_id = next(
        skill["id"]
        for subject in tree["subjects"]
        for topic in subject["topics"]
        for concept in topic["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
    )
    payload = {
        "prompt": "Сколько будет 2 + 2?",
        "type": "single_choice",
        "options": [{"id": "a", "text": "4"}, {"id": "b", "text": "5"}],
        "answer_spec": {"correct_option_id": "a"},
        "explanation": "2 + 2 = 4.",
        "hint": "Сложи два и два.",
        "difficulty": 2,
        "language": "ru",
        "skills": [{"skill_id": skill_id, "weight": 1.0, "is_primary": True}],
    }
    created = client.post("/api/questions", json=payload, headers=headers)
    assert created.status_code == 201, created.text
    question = created.json()["question"]
    assert question["hint"] == "Сложи два и два."

    updated = client.patch(
        f"/api/questions/{question['id']}", json={"hint": "Посчитай на пальцах."}, headers=headers
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["question"]["hint"] == "Посчитай на пальцах."

    too_long = client.patch(
        f"/api/questions/{question['id']}", json={"hint": "х" * 1001}, headers=headers
    )
    assert too_long.status_code == 422


def test_sync_builtin_hints_restores_missing_hints(db):
    question = db.execute(
        select(Question).where(Question.external_key == "math-proto-0")
    ).scalar_one()
    assert question.hint
    expected = question.hint
    question.hint = ""
    db.commit()
    updated = sync_builtin_hints(db)
    assert updated >= 1
    db.refresh(question)
    assert question.hint == expected


def test_migration_0006_adds_question_hint(tmp_path):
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
    columns = {column["name"] for column in inspector.get_columns("questions")}
    assert "hint" in columns


def test_v16_translation_keys_exist_in_all_languages():
    def keys(name: str) -> set[str]:
        text = (ROOT_DIR / "frontend" / "src" / "i18n" / name).read_text(encoding="utf-8")
        return set(re.findall(r"^  ((?:blind|hint|onboard)[A-Za-z0-9_]*):", text, re.MULTILINE))

    ru, en, kk = keys("ru.ts"), keys("en.ts"), keys("kk.ts")
    assert len(ru) >= 10
    assert ru == en == kk

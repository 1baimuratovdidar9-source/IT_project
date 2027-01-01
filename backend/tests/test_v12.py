"""Version 1.2 checks: content integrity, theory, new topics, i18n, naming, migrations."""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

from sqlalchemy import create_engine, inspect

from app.core.config import settings
from app.domain.validators import validate_answer, validate_question_payload

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = Path(__file__).resolve().parents[2]

THEORY_DIAGRAM_TYPES = {
    "number_line",
    "fraction_bar",
    "rectangle",
    "right_triangle",
    "cuboid",
    "bar_chart",
    "coordinate_plane",
    "balance",
    "square_area",
    "route",
    "area_model",
    "function_graph",
    "unit_circle",
    "tangent_line",
    "area_under_curve",
    "tree_diagram",
}


def load_math_content() -> dict:
    return json.loads(Path(settings.content_path).read_text(encoding="utf-8"))


def flatten_content(data: dict):
    topics = []
    skills = {}
    for topic in data["topics"]:
        topics.append(topic)
        for concept in topic["concepts"]:
            for group in concept["skill_groups"]:
                for skill in group["skills"]:
                    skills[skill["slug"]] = (skill, topic)
    return topics, skills


def flatten_tree(tree: dict) -> tuple[dict, dict]:
    topics = {}
    skills = {}
    for subject in tree["subjects"]:
        for topic in subject["topics"]:
            topics[topic["title"]] = topic
            for concept in topic["concepts"]:
                for group in concept["skill_groups"]:
                    for skill in group["skills"]:
                        skills[skill["title"]] = skill
    return topics, skills


# --- Content integrity ----------------------------------------------------------------------


def test_content_counts_and_grade_levels():
    data = load_math_content()
    topics, skills = flatten_content(data)
    assert len(topics) == 29
    assert len(skills) == 88
    assert len(data["questions"]) == 226

    grade_5 = [t for t in topics if t["grade"] == 5]
    grade_6 = [t for t in topics if t["grade"] == 6]
    grade_10 = [t for t in topics if t["grade"] == 10]
    grade_11 = [t for t in topics if t["grade"] == 11]
    assert len(grade_5) == 6
    assert len(grade_6) == 7
    assert len(grade_10) == 4
    assert len(grade_11) == 3
    for topic in topics:
        assert 5 <= topic["grade"] <= 11, topic["slug"]

    # Every old 5-6 grade topic got a grade mark.
    assert {t["slug"] for t in topics if t["slug"] in {"fractions", "percents", "proportions", "word_problems"}} <= {
        t["slug"] for t in topics if t["grade"] in (5, 6)
    }


def test_content_unique_slugs_and_questions():
    data = load_math_content()
    topics, skills = flatten_content(data)
    all_slugs: list[str] = []
    for topic in topics:
        all_slugs.append(topic["slug"])
        for concept in topic["concepts"]:
            all_slugs.append(concept["slug"])
            for group in concept["skill_groups"]:
                all_slugs.append(group["slug"])
                all_slugs.extend(s["slug"] for s in group["skills"])
    assert len(all_slugs) == len(set(all_slugs)), "slug must be unique"

    external_keys = [q["external_key"] for q in data["questions"]]
    assert len(external_keys) == len(set(external_keys))

    slug_to_id = {slug: index + 1 for index, slug in enumerate(skills)}
    skill_ids: dict[str, int] = {}

    covered: set[str] = set()
    for q in data["questions"]:
        qtype = q["type"]
        assert qtype in {"single_choice", "short_answer"}
        assert 1 <= q["difficulty"] <= 4
        assert q["language"] == "ru"
        assert q["prompt"].strip()
        assert q["explanation"].strip()

        mapped = []
        for index, mapping in enumerate(q["skills"]):
            assert mapping["slug"] in skills, f"unknown skill {mapping['slug']} in {q['external_key']}"
            skill_ids[mapping["slug"]] = slug_to_id[mapping["slug"]]
            mapped.append(
                {
                    "skill_id": slug_to_id[mapping["slug"]],
                    "weight": mapping.get("weight", 1.0),
                    "is_primary": mapping.get("is_primary", False),
                }
            )
            covered.add(mapping["slug"])
        validate_question_payload(
            {
                "type": qtype,
                "prompt": q["prompt"],
                "difficulty": q["difficulty"],
                "language": q["language"],
                "options": q.get("options"),
                "answer_spec": q["answer_spec"],
                "skills": mapped,
            }
        )

        # The stored correct answer must pass the deterministic validator.
        if qtype == "single_choice":
            correct = q["answer_spec"]["correct_option_id"]
            ok = validate_answer(qtype, q["answer_spec"], q["options"], correct)
            assert ok.is_correct, q["external_key"]
            wrong_id = next(opt["id"] for opt in q["options"] if opt["id"] != correct)
            assert not validate_answer(qtype, q["answer_spec"], q["options"], wrong_id).is_correct
        else:
            assert q["answer_spec"]["mode"] == "number"
            value = str(q["answer_spec"]["value"])
            ok = validate_answer(qtype, q["answer_spec"], None, value)
            assert ok.is_correct, q["external_key"]
            assert not validate_answer(qtype, q["answer_spec"], None, str(float(value) + 1)).is_correct

    missing = set(skills) - covered
    assert not missing, f"skills without questions: {sorted(missing)}"


def test_new_topics_have_eight_questions_each():
    data = load_math_content()
    new_slugs = {
        "natural_numbers",
        "decimals",
        "area_volume",
        "average",
        "powers",
        "divisibility",
        "negative_numbers",
        "equations_basic",
        "coordinates",
    }
    topics, skills = flatten_content(data)
    new_skills = {slug for slug, (_skill, topic) in skills.items() if topic["slug"] in new_slugs}
    assert len(new_skills) == 33
    for slug in new_slugs:
        topic_skills = {s for s in new_skills if skills[s][1]["slug"] == slug}
        count = sum(
            1
            for q in data["questions"]
            if any(m["slug"] in topic_skills for m in q["skills"])
        )
        assert count == 8, f"{slug}: {count} questions"


def test_relations_are_valid():
    data = load_math_content()
    _topics, skills = flatten_content(data)
    assert data["relations"]
    for relation in data["relations"]:
        assert relation["from"] in skills, relation
        assert relation["to"] in skills, relation
        assert relation["type"].strip()
        assert relation["from"] != relation["to"]


def test_theory_present_for_all_topics():
    data = load_math_content()
    topics, _skills = flatten_content(data)
    for topic in topics:
        theory = topic.get("theory")
        assert theory, f"topic {topic['slug']} has no theory"
        assert theory["title"].strip()
        assert len(theory["body"]) >= 150, topic["slug"]
        assert theory["formulas"], topic["slug"]
        assert all(isinstance(item, str) and item.strip() for item in theory["formulas"])
        assert theory["examples"], topic["slug"]
        for example in theory["examples"]:
            assert example.get("steps") and all(str(step).strip() for step in example["steps"])
        for diagram in theory.get("diagrams", []):
            assert diagram["type"] in THEORY_DIAGRAM_TYPES, diagram["type"]
            assert isinstance(diagram.get("params", {}), dict)


# --- Theory and new content API -------------------------------------------------------------


def get_tree(client, headers):
    response = client.get("/api/knowledge/tree", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_theory_api_builtin_is_read_only(client, register):
    headers, _ = register("theory@example.com")
    tree = get_tree(client, headers)
    topics, skills = flatten_tree(tree)
    assert len(topics) == 29
    assert len(skills) == 88

    response = client.get("/api/knowledge/theory", params={"topic_id": topics["Дроби"]["id"]}, headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["editable"] is False
    assert body["topic"]["title"] == "Дроби"
    assert body["topic"]["grade"] == 5
    assert len(body["cards"]) == 1
    card = body["cards"][0]
    assert card["body"] and card["formulas"] and card["examples"]
    assert card["editable"] is False

    # Every built-in topic has theory with at least one card.
    for title, topic in topics.items():
        res = client.get("/api/knowledge/theory", params={"topic_id": topic["id"]}, headers=headers)
        assert res.status_code == 200, title
        assert len(res.json()["cards"]) >= 1, title

    # Skill lookup returns the topic theory too.
    skill_id = skills["Умножать и делить десятичные дроби"]["id"]
    res = client.get("/api/knowledge/theory", params={"skill_id": skill_id}, headers=headers)
    assert res.status_code == 200
    assert res.json()["topic"]["title"] == "Десятичные дроби"
    assert res.json()["skill"]["title"] == "Умножать и делить десятичные дроби"
    assert len(res.json()["cards"]) >= 1

    # Validation and missing targets.
    assert client.get("/api/knowledge/theory", headers=headers).status_code == 422
    assert client.get("/api/knowledge/theory", params={"topic_id": 999999}, headers=headers).status_code == 404

    # Built-in theory cannot be changed.
    builtin_topic = topics["Дроби"]["id"]
    created = client.post(
        "/api/knowledge/theory",
        json={"topic_id": builtin_topic, "title": "X", "body": "Y"},
        headers=headers,
    )
    assert created.status_code == 403
    assert (
        client.patch(f"/api/knowledge/theory/{card['id']}", json={"title": "X"}, headers=headers).status_code == 403
    )
    assert client.request("DELETE", f"/api/knowledge/theory/{card['id']}", headers=headers).status_code == 403


def test_own_theory_crud_and_permissions(client, register):
    headers, _ = register("writer@example.com")
    subject = client.post("/api/knowledge/subjects", json={"title": "Мой курс"}, headers=headers).json()
    topic = client.post(
        "/api/knowledge/topics", json={"subject_id": subject["id"], "title": "Моя тема"}, headers=headers
    ).json()
    concept = client.post(
        "/api/knowledge/concepts", json={"topic_id": topic["id"], "title": "Понятие"}, headers=headers
    ).json()
    group = client.post(
        "/api/knowledge/skill-groups", json={"concept_id": concept["id"], "title": "Группа"}, headers=headers
    ).json()
    skill = client.post(
        "/api/knowledge/skills", json={"skill_group_id": group["id"], "title": "Навык"}, headers=headers
    ).json()

    empty = client.get("/api/knowledge/theory", params={"topic_id": topic["id"]}, headers=headers)
    assert empty.status_code == 200
    assert empty.json()["cards"] == []
    assert empty.json()["editable"] is True

    created = client.post(
        "/api/knowledge/theory",
        json={
            "topic_id": topic["id"],
            "title": "Моя теория",
            "body": "Первое объяснение.",
            "formulas": ["a + b = b + a"],
            "examples": [{"title": "Пример", "steps": ["1 + 2 = 3"]}],
            "diagrams": [{"type": "number_line", "params": {"min": 0, "max": 3, "step": 1}}],
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    card = created.json()["card"]
    assert card["editable"] is True
    assert card["topic_id"] == topic["id"]

    updated = client.patch(
        f"/api/knowledge/theory/{card['id']}",
        json={"title": "Новая теория", "body": "Новое объяснение.", "formulas": ["x = 1"]},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["card"]["title"] == "Новая теория"
    assert updated.json()["card"]["formulas"] == ["x = 1"]
    assert updated.json()["card"]["examples"][0]["title"] == "Пример"

    skill_card = client.post(
        "/api/knowledge/theory",
        json={"skill_id": skill["id"], "title": "К навыку", "body": "Подсказка для навыка."},
        headers=headers,
    )
    assert skill_card.status_code == 201, skill_card.text
    assert skill_card.json()["card"]["skill_id"] == skill["id"]

    by_skill = client.get("/api/knowledge/theory", params={"skill_id": skill["id"]}, headers=headers).json()
    assert {c["title"] for c in by_skill["cards"]} == {"Новая теория", "К навыку"}

    # Exactly one target is required.
    assert client.post(
        "/api/knowledge/theory", json={"title": "X", "body": "Y"}, headers=headers
    ).status_code == 422
    assert client.post(
        "/api/knowledge/theory",
        json={"topic_id": topic["id"], "skill_id": skill["id"], "title": "X", "body": "Y"},
        headers=headers,
    ).status_code == 422

    # Another learner cannot read or change own theory.
    other_headers, _ = register("stranger@example.com")
    assert (
        client.get("/api/knowledge/theory", params={"topic_id": topic["id"]}, headers=other_headers).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/knowledge/theory/{card['id']}", json={"title": "Взлом"}, headers=other_headers
        ).status_code
        in (403, 404)
    )
    assert (
        client.request("DELETE", f"/api/knowledge/theory/{card['id']}", headers=other_headers).status_code
        in (403, 404)
    )

    deleted = client.request("DELETE", f"/api/knowledge/theory/{skill_card.json()['card']['id']}", headers=headers)
    assert deleted.status_code == 204
    after = client.get("/api/knowledge/theory", params={"topic_id": topic["id"]}, headers=headers).json()
    assert [c["title"] for c in after["cards"]] == ["Новая теория"]


def test_new_skill_practice_and_attempt(client, register):
    headers, _ = register("newskill@example.com")
    tree = get_tree(client, headers)
    _topics, skills = flatten_tree(tree)
    skill = skills["Умножать и делить десятичные дроби"]
    assert skill["verified_questions"] == 2

    queue = client.get(
        "/api/practice/queue", params={"skill_id": skill["id"], "count": 5}, headers=headers
    )
    assert queue.status_code == 200
    questions = queue.json()["questions"]
    assert len(questions) == 2
    assert all("answer_spec" not in q for q in questions)

    first = next(q for q in questions if q["prompt"].startswith("Вычисли: 0,6"))
    result = client.post(
        f"/api/questions/{first['id']}/attempts", json={"answer": "0,24"}, headers=headers
    )
    assert result.status_code == 201, result.text
    assert result.json()["validation"]["is_correct"] is True
    state = flatten_tree(get_tree(client, headers))[1]["Умножать и делить десятичные дроби"]["state"]
    assert state["attempts_count"] == 1
    assert state["status"] == "PROVISIONAL"

    # Another new skill with a single-choice question.
    powers = flatten_tree(get_tree(client, headers))[1]["Соблюдать порядок действий"]
    queue = client.get(
        "/api/practice/queue", params={"skill_id": powers["id"], "count": 5}, headers=headers
    ).json()["questions"]
    assert len(queue) == 2
    question = next(q for q in queue if q["type"] == "single_choice")
    correct = next(o["id"] for o in question["options"] if o["text"] == "Деление")
    attempt = client.post(
        f"/api/questions/{question['id']}/attempts", json={"answer": correct}, headers=headers
    )
    assert attempt.status_code == 201
    assert attempt.json()["validation"]["is_correct"] is True


# --- i18n and naming ------------------------------------------------------------------------


def parse_i18n(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    pattern = re.compile(r"^  ([A-Za-z0-9_]+):\s*(?:'([^']*)'|\"([^\"]*)\")\s*,?$", re.MULTILINE)
    result: dict[str, str] = {}
    for key, single, double in pattern.findall(text):
        result[key] = single if single else double
    return result


def test_i18n_dictionaries_have_same_keys_and_no_empty_values():
    ru = parse_i18n(ROOT_DIR / "frontend" / "src" / "i18n" / "ru.ts")
    en = parse_i18n(ROOT_DIR / "frontend" / "src" / "i18n" / "en.ts")
    kk = parse_i18n(ROOT_DIR / "frontend" / "src" / "i18n" / "kk.ts")
    assert len(ru) > 100
    assert set(ru) == set(en) == set(kk)
    for name, dictionary in (("ru", ru), ("en", en), ("kk", kk)):
        empty = [key for key, value in dictionary.items() if not value.strip()]
        assert not empty, f"{name} has empty values: {empty}"
    # The theory UI keys exist in all languages.
    for key in ("theory", "theoryTitle", "theoryEmpty", "gradeN", "theoryFormulas", "theoryExamples"):
        assert key in ru and key in en and key in kk


def test_old_project_name_is_not_used_anymore():
    old_name = "ax" + "iom"
    new_name = "as" + "tra"
    skip_dirs = {".git", "node_modules", ".venv", "dist", "shots", "__pycache__", ".pytest_cache", ".vite"}
    hits: list[str] = []
    new_name_hits = 0
    for base, dirs, files in os.walk(ROOT_DIR):
        dirs[:] = [d for d in dirs if d not in skip_dirs]
        for name in files:
            path = Path(base) / name
            if path.suffix.lower() in {".db", ".png", ".jpg", ".jpeg", ".ico", ".pyc", ".sqlite3"}:
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            lower = text.lower()
            if old_name in lower:
                hits.append(str(path.relative_to(ROOT_DIR)))
            if new_name in lower:
                new_name_hits += 1
    assert hits == [], f"old project name is still present in: {hits}"
    assert new_name_hits > 5
    assert (ROOT_DIR / "frontend" / "index.html").read_text(encoding="utf-8").count("Astra") >= 1


# --- Migrations -----------------------------------------------------------------------------


def test_migrations_create_theory_table_and_grade(tmp_path):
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
    tables = set(inspector.get_table_names())
    assert "theory_cards" in tables
    topic_columns = {column["name"] for column in inspector.get_columns("topics")}
    assert "grade" in topic_columns
    theory_columns = {column["name"] for column in inspector.get_columns("theory_cards")}
    assert {"title", "body", "formulas", "examples", "diagrams", "topic_id", "skill_id", "owner_id"} <= theory_columns

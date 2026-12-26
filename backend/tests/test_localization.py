"""English built-in content and extra color themes."""
from __future__ import annotations

import json
import re
from pathlib import Path

from app.core.config import settings

CYR = re.compile(r"[\u0400-\u04FF]")


def _en() -> dict:
    return json.loads((Path(settings.content_path).parent / "math_en.json").read_text(encoding="utf-8"))


def _has_no_cyrillic(value, path: str = "") -> None:
    if isinstance(value, str):
        assert not CYR.search(value), f"Russian text at {path}: {value[:80]}"
    elif isinstance(value, dict):
        for key, item in value.items():
            if key not in ("slug", "external_key", "id"):
                _has_no_cyrillic(item, f"{path}/{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            _has_no_cyrillic(item, f"{path}/{index}")


def test_english_content_is_complete():
    en = _en()
    assert len(en["topics"]) == 22
    assert len(en["questions"]) == 156
    skills = [
        skill
        for topic in en["topics"]
        for concept in topic["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
    ]
    assert len(skills) == 67
    assert all(topic.get("theory") for topic in en["topics"])
    _has_no_cyrillic(en)


def test_english_content_for_learning_flow(client, register):
    headers, _ = register()
    response = client.patch(
        "/api/me/preferences",
        json={"ui_language": "en", "content_language": "en"},
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["user"]["content_language"] == "en"

    tree = client.get("/api/knowledge/tree", headers=headers).json()
    math = next(subject for subject in tree["subjects"] if subject["title"] == "Mathematics")
    topic_titles = [topic["title"] for topic in math["topics"]]
    assert "Fractions" in topic_titles
    assert "Дроби" not in topic_titles
    _has_no_cyrillic(math["topics"])

    fractions = next(topic for topic in math["topics"] if topic["title"] == "Fractions")
    skill = fractions["concepts"][0]["skill_groups"][0]["skills"][0]
    assert skill["title"] == "Add and subtract fractions"

    detail = client.get(f"/api/knowledge/skills/{skill['id']}", headers=headers).json()
    assert detail["skill"]["title"] == "Add and subtract fractions"
    assert detail["path"]["topic"]["title"] == "Fractions"
    _has_no_cyrillic(detail["questions"])

    theory = client.get(f"/api/knowledge/theory?topic_id={fractions['id']}", headers=headers).json()
    assert theory["topic"]["title"] == "Fractions"
    card = theory["cards"][0]
    assert card["title"] == "Fractions"
    assert not CYR.search(card["body"])
    _has_no_cyrillic(card["examples"])
    _has_no_cyrillic(card["diagrams"])

    queue = client.get(f"/api/practice/queue?skill_id={skill['id']}", headers=headers).json()
    assert queue["skill"]["title"] == "Add and subtract fractions"
    question = queue["questions"][0]
    assert not CYR.search(question["prompt"])
    assert all("," not in choice for choice in question["choices"])

    listed = client.get("/api/questions?type=single_choice&limit=200", headers=headers).json()
    choice_question = listed["questions"][0]
    assert not CYR.search(choice_question["prompt"])
    _has_no_cyrillic(choice_question["options"])
    _has_no_cyrillic(choice_question["skills"])
    attempt = client.post(
        f"/api/questions/{choice_question['id']}/attempts",
        json={"answer": choice_question["options"][0]["id"]},
        headers=headers,
    )
    assert attempt.status_code == 201
    result = attempt.json()
    assert not CYR.search(result["explanation"])
    assert not CYR.search(result["correct_answer"])

    history = client.get("/api/attempts", headers=headers).json()["attempts"]
    assert history
    _has_no_cyrillic([item["prompt"] for item in history])
    _has_no_cyrillic([item["skill_title"] for item in history])

    goal = client.post(
        "/api/goals", json={"title": "Algebra", "subject_id": math["id"]}, headers=headers
    )
    assert goal.status_code == 201
    assert goal.json()["goal"]["subject_title"] == "Mathematics"

    overview = client.get("/api/analytics/overview", headers=headers).json()
    _has_no_cyrillic([entry["title"] for entry in overview["topics"]])
    _has_no_cyrillic([entry["prompt"] for entry in overview["recent_attempts"]])
    _has_no_cyrillic([entry["explanation_short"] for entry in overview["needing_attention"]])

    plan = client.get("/api/planner/today", headers=headers).json()
    assert plan["goals"][0]["subject_title"] == "Mathematics"
    _has_no_cyrillic([rec["skill_title"] for rec in plan["recommendations"]])
    _has_no_cyrillic([rec["explanation"]["short"] for rec in plan["recommendations"]])
    _has_no_cyrillic([rec["explanation"]["detailed"] for rec in plan["recommendations"]])

    # Back to Russian returns the original material.
    client.patch("/api/me/preferences", json={"content_language": "ru"}, headers=headers)
    ru_tree = client.get("/api/knowledge/tree", headers=headers).json()
    ru_math = next(subject for subject in ru_tree["subjects"] if subject["title"] == "Математика")
    assert "Дроби" in [topic["title"] for topic in ru_math["topics"]]


def test_new_color_themes_are_saved(client, register):
    headers, _ = register()
    for theme in ("ocean", "sunset"):
        response = client.patch("/api/me/preferences", json={"theme": theme}, headers=headers)
        assert response.status_code == 200
        assert response.json()["user"]["theme"] == theme
        me = client.get("/api/auth/me", headers=headers).json()
        assert me["user"]["theme"] == theme
    bad = client.patch("/api/me/preferences", json={"theme": "neon"}, headers=headers)
    assert bad.status_code == 422

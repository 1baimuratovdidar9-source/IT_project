"""Version 1.3 checks: AI tutor endpoints, limits, history, export and migration."""
from __future__ import annotations

import dataclasses
import json
import os
import subprocess
import sys
from pathlib import Path

import httpx
from sqlalchemy import create_engine, inspect

from app.core import config as config_module
from app.core.config import settings
from app.services import tutor as tutor_service

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = Path(__file__).resolve().parents[2]

PIECES = ("Первый шаг: ", "приведи дроби к общему знаменателю.")


def configure_llm(monkeypatch, *, limit: int = 5, key: str = "test-key") -> None:
    patched = dataclasses.replace(
        settings,
        llm_base_url="https://llm.test/v1" if key else "",
        llm_api_key=key,
        llm_model="test-model" if key else "",
        tutor_daily_limit=limit,
    )
    monkeypatch.setattr(config_module, "settings", patched)


def fake_llm(monkeypatch, pieces=PIECES, captured: list | None = None, status: int = 200) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if captured is not None:
            captured.append(str(request.url))
            captured.append(json.loads(request.content.decode("utf-8")))
        if status != 200:
            return httpx.Response(status, json={"error": {"message": "nope"}})

        async def body():
            for piece in pieces:
                chunk = {"choices": [{"delta": {"content": piece}}]}
                yield f"data: {json.dumps(chunk, ensure_ascii=False)}\n\n".encode("utf-8")
            yield b"data: [DONE]\n\n"

        return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=body())

    def factory() -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(handler))

    monkeypatch.setattr(tutor_service, "make_client", factory)


def flatten_tree(tree: dict) -> tuple[dict, dict]:
    topics: dict[str, dict] = {}
    skills: dict[str, dict] = {}
    for subject in tree["subjects"]:
        for topic in subject["topics"]:
            topics[topic["title"]] = topic
            for concept in topic["concepts"]:
                for group in concept["skill_groups"]:
                    for skill in group["skills"]:
                        skills[skill["title"]] = skill
    return topics, skills


def pick_skill_and_question(client, headers) -> tuple[dict, dict]:
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    topics, skills = flatten_tree(tree)
    for skill in sorted(skills.values(), key=lambda item: item["id"]):
        if skill["verified_questions"] < 1:
            continue
        queue = client.get(
            "/api/practice/queue", params={"skill_id": skill["id"], "count": 5}, headers=headers
        ).json()["questions"]
        for question in queue:
            if question["type"] == "short_answer":
                return skill, question
    raise AssertionError("no short_answer question found")


def submit_wrong_answer(client, headers, question: dict) -> str:
    for answer in ("999999", "заведомо неверный ответ"):
        result = client.post(
            f"/api/questions/{question['id']}/attempts", json={"answer": answer}, headers=headers
        )
        if result.status_code == 422:
            continue
        assert result.status_code == 201, result.text
        assert result.json()["validation"]["is_correct"] is False
        return answer
    raise AssertionError("no accepted wrong answer format")


# --- status and access -----------------------------------------------------------------------


def test_status_disabled_without_key(client, register, monkeypatch):
    configure_llm(monkeypatch, key="")
    headers, _ = register("tutor-off@example.com")
    status = client.get("/api/tutor/status", headers=headers)
    assert status.status_code == 200
    data = status.json()
    assert data["enabled"] is False
    assert data["daily_limit"] >= 1

    ask = client.post("/api/tutor/ask", json={"mode": "hint", "topic_id": 1}, headers=headers)
    assert ask.status_code == 503
    assert ask.json()["detail"] == "tutor_not_configured"


def test_tutor_requires_authentication(client, monkeypatch):
    configure_llm(monkeypatch)
    assert client.get("/api/tutor/status").status_code == 401
    assert client.post("/api/tutor/ask", json={"mode": "hint", "topic_id": 1}).status_code == 401
    assert client.get("/api/tutor/history", params={"topic_id": 1}).status_code == 401


def test_status_reports_limit(client, register, monkeypatch):
    configure_llm(monkeypatch, limit=3)
    headers, _ = register("tutor-status@example.com")
    data = client.get("/api/tutor/status", headers=headers).json()
    assert data == {"enabled": True, "daily_limit": 3, "used_today": 0, "remaining": 3}


# --- hint mode -------------------------------------------------------------------------------


def test_hint_streams_answer_and_keeps_answer_secret(client, register, monkeypatch):
    configure_llm(monkeypatch)
    captured: list = []
    fake_llm(monkeypatch, captured=captured)
    headers, _ = register("tutor-hint@example.com")
    skill, question = pick_skill_and_question(client, headers)

    response = client.post(
        "/api/tutor/ask",
        json={"mode": "hint", "skill_id": skill["id"], "question_id": question["id"]},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.text == "".join(PIECES)

    url, payload = captured
    assert url == "https://llm.test/v1/chat/completions"
    assert payload["model"] == "test-model"
    assert payload["stream"] is True
    system, user = payload["messages"][0], payload["messages"][-1]
    assert system["role"] == "system"
    assert "Не называй итоговый ответ" in system["content"]
    assert "русский" in system["content"]
    assert user["role"] == "user"
    assert "Задание: " + question["prompt"] in user["content"]
    assert skill["title"] in user["content"]
    assert "Правильный ответ" not in user["content"]

    history = client.get(
        "/api/tutor/history", params={"question_id": question["id"]}, headers=headers
    ).json()["messages"]
    assert [(m["role"], m["mode"], m["content"]) for m in history] == [
        ("user", "hint", "Дай подсказку"),
        ("assistant", "hint", "".join(PIECES)),
    ]

    status = client.get("/api/tutor/status", headers=headers).json()
    assert status["used_today"] == 1
    assert status["remaining"] == 4


# --- explain, topic, custom modes ------------------------------------------------------------


def test_explain_uses_theory_and_interface_language(client, register, monkeypatch):
    configure_llm(monkeypatch)
    captured: list = []
    fake_llm(monkeypatch, captured=captured)
    headers, _ = register("tutor-explain@example.com")
    client.patch(
        "/api/me/preferences", json={"ui_language": "en", "content_language": "en"}, headers=headers
    )
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    topics, _skills = flatten_tree(tree)
    topic = next(iter(topics.values()))

    response = client.post(
        "/api/tutor/ask", json={"mode": "explain", "topic_id": topic["id"]}, headers=headers
    )
    assert response.status_code == 200, response.text
    payload = captured[1]
    system, user = payload["messages"][0], payload["messages"][-1]
    assert "English" in system["content"]
    assert "Теория" in user["content"]
    assert topic["title"] in user["content"]


def test_custom_question_validation_and_context(client, register, monkeypatch):
    configure_llm(monkeypatch)
    captured: list = []
    fake_llm(monkeypatch, captured=captured)
    headers, _ = register("tutor-custom@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    _topics, skills = flatten_tree(tree)
    skill = next(iter(skills.values()))

    empty = client.post(
        "/api/tutor/ask",
        json={"mode": "custom", "skill_id": skill["id"], "text": "   "},
        headers=headers,
    )
    assert empty.status_code == 422
    assert empty.json()["detail"] == "validation"

    no_context = client.post(
        "/api/tutor/ask", json={"mode": "explain"}, headers=headers
    )
    assert no_context.status_code == 422
    assert no_context.json()["detail"] == "context_required"

    ok = client.post(
        "/api/tutor/ask",
        json={"mode": "custom", "skill_id": skill["id"], "text": "Почему знаменатель общий?"},
        headers=headers,
    )
    assert ok.status_code == 200, ok.text
    user = captured[1]["messages"][-1]
    assert "Вопрос ученика: Почему знаменатель общий?" in user["content"]
    history = client.get(
        "/api/tutor/history", params={"skill_id": skill["id"]}, headers=headers
    ).json()["messages"]
    assert history[0]["role"] == "user"
    assert history[0]["content"] == "Почему знаменатель общий?"


def test_follow_up_question_gets_previous_messages(client, register, monkeypatch):
    configure_llm(monkeypatch)
    captured: list = []
    fake_llm(monkeypatch, captured=captured)
    headers, _ = register("tutor-follow@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    _topics, skills = flatten_tree(tree)
    skill = next(iter(skills.values()))

    first = client.post(
        "/api/tutor/ask", json={"mode": "explain", "skill_id": skill["id"]}, headers=headers
    )
    assert first.status_code == 200
    second = client.post(
        "/api/tutor/ask",
        json={"mode": "custom", "skill_id": skill["id"], "text": "А можно пример?"},
        headers=headers,
    )
    assert second.status_code == 200
    roles = [message["role"] for message in captured[3]["messages"]]
    assert roles == ["system", "user", "assistant", "user"]
    assert captured[3]["messages"][1]["content"] == "Объясни проще"
    assert captured[3]["messages"][2]["content"] == "".join(PIECES)


# --- mistake mode ----------------------------------------------------------------------------


def test_mistake_mode_needs_a_failed_attempt(client, register, monkeypatch):
    configure_llm(monkeypatch)
    captured: list = []
    fake_llm(monkeypatch, captured=captured)
    headers, _ = register("tutor-mistake@example.com")
    skill, question = pick_skill_and_question(client, headers)

    no_question = client.post(
        "/api/tutor/ask", json={"mode": "mistake", "skill_id": skill["id"]}, headers=headers
    )
    assert no_question.status_code == 422
    assert no_question.json()["detail"] == "question_required"

    without_attempt = client.post(
        "/api/tutor/ask",
        json={"mode": "mistake", "skill_id": skill["id"], "question_id": question["id"]},
        headers=headers,
    )
    assert without_attempt.status_code == 422
    assert without_attempt.json()["detail"] == "no_attempt"

    wrong = submit_wrong_answer(client, headers, question)
    ok = client.post(
        "/api/tutor/ask",
        json={"mode": "mistake", "skill_id": skill["id"], "question_id": question["id"]},
        headers=headers,
    )
    assert ok.status_code == 200, ok.text
    user = captured[1]["messages"][-1]
    assert f"Последний ответ ученика: {wrong}" in user["content"]
    assert "Правильный ответ:" in user["content"]


# --- limits, upstream errors, privacy --------------------------------------------------------


def test_daily_limit_returns_429(client, register, monkeypatch):
    configure_llm(monkeypatch, limit=1)
    fake_llm(monkeypatch)
    headers, _ = register("tutor-limit@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    _topics, skills = flatten_tree(tree)
    skill = next(iter(skills.values()))

    first = client.post(
        "/api/tutor/ask", json={"mode": "explain", "skill_id": skill["id"]}, headers=headers
    )
    assert first.status_code == 200
    second = client.post(
        "/api/tutor/ask", json={"mode": "explain", "skill_id": skill["id"]}, headers=headers
    )
    assert second.status_code == 429
    assert second.json()["detail"] == "tutor_limit_reached"
    assert client.get("/api/tutor/status", headers=headers).json()["remaining"] == 0


def test_upstream_error_returns_502_and_saves_nothing(client, register, monkeypatch):
    configure_llm(monkeypatch)
    fake_llm(monkeypatch, status=500)
    headers, _ = register("tutor-fail@example.com")
    tree = client.get("/api/knowledge/tree", headers=headers).json()
    _topics, skills = flatten_tree(tree)
    skill = next(iter(skills.values()))

    response = client.post(
        "/api/tutor/ask", json={"mode": "explain", "skill_id": skill["id"]}, headers=headers
    )
    assert response.status_code == 502
    assert response.json()["detail"] == "tutor_unavailable"
    history = client.get(
        "/api/tutor/history", params={"skill_id": skill["id"]}, headers=headers
    ).json()["messages"]
    assert history == []
    assert client.get("/api/tutor/status", headers=headers).json()["used_today"] == 0


def test_history_is_private_and_export_includes_messages(client, register, monkeypatch):
    configure_llm(monkeypatch)
    fake_llm(monkeypatch)
    owner, _ = register("tutor-owner@example.com")
    other, _ = register("tutor-other@example.com")
    skill, question = pick_skill_and_question(client, owner)

    ask = client.post(
        "/api/tutor/ask",
        json={"mode": "hint", "skill_id": skill["id"], "question_id": question["id"]},
        headers=owner,
    )
    assert ask.status_code == 200

    other_history = client.get(
        "/api/tutor/history", params={"question_id": question["id"]}, headers=other
    ).json()["messages"]
    assert other_history == []

    missing = client.get("/api/tutor/history", headers=owner)
    assert missing.status_code == 422

    export = client.get("/api/me/export", headers=owner).json()
    assert [m["role"] for m in export["tutor_messages"]] == ["user", "assistant"]
    assert export["tutor_messages"][1]["content"] == "".join(PIECES)


# --- migration and translations --------------------------------------------------------------


def test_migrations_create_tutor_messages_table(tmp_path):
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
    assert "tutor_messages" in inspector.get_table_names()
    columns = {column["name"] for column in inspector.get_columns("tutor_messages")}
    assert {"user_id", "skill_id", "question_id", "topic_id", "mode", "role", "content", "created_at"} <= columns


def test_tutor_translation_keys_exist_in_all_languages():
    import re

    def keys(name: str) -> set[str]:
        text = (ROOT_DIR / "frontend" / "src" / "i18n" / name).read_text(encoding="utf-8")
        return set(re.findall(r"^  (tutor[A-Za-z0-9_]*):", text, re.MULTILINE))

    ru, en, kk = keys("ru.ts"), keys("en.ts"), keys("kk.ts")
    assert len(ru) >= 10
    assert ru == en == kk

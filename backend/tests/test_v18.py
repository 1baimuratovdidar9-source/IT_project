"""Version 1.8 checks: public feedback form, public config and Kazakh content fallback."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, select

from app.core.config import settings
from app.models import FeedbackMessage
from app.services import email as email_service

BACKEND_DIR = Path(__file__).resolve().parents[1]
CONTENT_DIR = Path(settings.content_path).parent


@pytest.fixture()
def mailbox(monkeypatch):
    messages: list[dict] = []
    monkeypatch.setattr(email_service, "is_enabled", lambda: True)
    monkeypatch.setattr(email_service, "feedback_recipient", lambda: "owner@example.com")

    def stub(to: str, subject: str, text: str) -> None:
        messages.append({"to": to, "subject": subject, "text": text})

    monkeypatch.setattr(email_service, "send_email", stub)
    return messages


def test_public_config_shows_feedback_email(client, monkeypatch):
    monkeypatch.setattr(email_service, "feedback_recipient", lambda: "")
    assert client.get("/api/public/config").json() == {"feedback_email": ""}
    monkeypatch.setattr(email_service, "feedback_recipient", lambda: "owner@example.com")
    assert client.get("/api/public/config").json() == {"feedback_email": "owner@example.com"}


def test_feedback_is_stored_and_sent_to_owner(client, db, mailbox):
    response = client.post(
        "/api/public/feedback",
        json={
            "name": "Айдана",
            "email": "aidana@example.com",
            "page": "/learn",
            "message": "Не открывается теория по дробям.",
        },
    )
    assert response.status_code == 201, response.text
    assert response.json() == {"ok": True}
    row = db.execute(select(FeedbackMessage)).scalar_one()
    assert row.message == "Не открывается теория по дробям."
    assert row.email == "aidana@example.com"
    assert len(mailbox) == 1
    assert mailbox[0]["to"] == "owner@example.com"
    assert "Не открывается теория по дробям." in mailbox[0]["text"]
    assert "aidana@example.com" in mailbox[0]["text"]


def test_feedback_is_stored_when_email_is_off(client, db):
    assert settings.email_enabled is False
    response = client.post(
        "/api/public/feedback", json={"message": "Хочу казахский контент."}
    )
    assert response.status_code == 201
    assert db.execute(select(FeedbackMessage)).scalar_one().message == "Хочу казахский контент."


def test_feedback_validates_message(client):
    short = client.post("/api/public/feedback", json={"message": "abc"})
    assert short.status_code == 422
    empty = client.post("/api/public/feedback", json={"message": "     "})
    assert empty.status_code == 422
    assert empty.json()["detail"] == "feedback_too_short"


def test_feedback_is_rate_limited(client):
    for index in range(5):
        response = client.post(
            "/api/public/feedback", json={"message": f"Сообщение номер {index}"}
        )
        assert response.status_code == 201, response.text
    blocked = client.post("/api/public/feedback", json={"message": "Ещё одно сообщение"})
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "rate_limited"
    assert blocked.headers.get("Retry-After")


def test_migration_0011_adds_feedback_messages(tmp_path):
    db_path = tmp_path / "migrate_111.db"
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
    inspector = inspect(create_engine(f"sqlite:///{db_path}"))
    assert "feedback_messages" in inspector.get_table_names()
    columns = {column["name"] for column in inspector.get_columns("feedback_messages")}
    assert {"name", "email", "page", "message", "created_at"} <= columns


def test_kazakh_content_falls_back_to_russian_without_file(client, register):
    headers, _ = register("kk@example.com")
    response = client.patch(
        "/api/me/preferences",
        json={"ui_language": "kk", "content_language": "kk"},
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["user"]["content_language"] == "kk"

    tree = client.get("/api/knowledge/tree", headers=headers).json()
    math = tree["subjects"][0]
    assert math["title"] == "Математика"
    assert len(math["topics"]) == 29

    overview = client.get("/api/public/overview", params={"lang": "kk"}).json()
    assert overview["topics_total"] == 29
    assert overview["questions_total"] == 226

    skill_id = math["topics"][0]["concepts"][0]["skill_groups"][0]["skills"][0]["id"]
    queue = client.get("/api/practice/queue", params={"skill_id": skill_id}, headers=headers)
    assert queue.status_code == 200
    assert queue.json()["questions"][0]["language"] == "kk"


@pytest.mark.skipif(
    not (CONTENT_DIR / "math_kk.json").is_file(), reason="math_kk.json is not written yet"
)
def test_kazakh_content_file_is_complete_when_present():
    kk = json.loads((CONTENT_DIR / "math_kk.json").read_text(encoding="utf-8"))
    assert len(kk["topics"]) == 29
    assert len(kk["questions"]) == 226
    skills = [
        skill
        for topic in kk["topics"]
        for concept in topic["concepts"]
        for group in concept["skill_groups"]
        for skill in group["skills"]
    ]
    assert len(skills) == 88
    assert all(topic.get("theory") for topic in kk["topics"])

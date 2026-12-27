"""Version 1.7 checks: item 1 (email), item 2 (graphs on the server) and item 3 (placement)."""
from __future__ import annotations

import os
import re
import subprocess
import sys
from datetime import timedelta
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, select

from app.core.config import settings
from app.core.timeutil import utcnow
from app.models import EmailToken
from app.services import email as email_service

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = Path(__file__).resolve().parents[2]


@pytest.fixture()
def mailbox(monkeypatch):
    """Stub sender: no network, every letter is kept in a list."""
    messages: list[dict] = []
    monkeypatch.setattr(email_service, "is_enabled", lambda: True)

    def stub(to: str, subject: str, text: str) -> None:
        messages.append({"to": to, "subject": subject, "text": text})

    monkeypatch.setattr(email_service, "send_email", stub)
    return messages


def token_from(text: str, path: str) -> str:
    match = re.search(re.escape(path) + r"\?token=([A-Za-z0-9_\-]+)", text)
    assert match, text
    return match.group(1)


def test_register_sends_verification_letter(client, register, mailbox):
    headers, user = register("first@example.com")
    assert user["email_verified"] is False
    assert len(mailbox) == 1
    assert mailbox[0]["to"] == "first@example.com"
    token = token_from(mailbox[0]["text"], "/verify-email")
    assert token
    me = client.get("/api/auth/me", headers=headers).json()["user"]
    assert me["email_verified"] is False


def test_password_reset_flow_closes_sessions_and_works_once(client, register, mailbox):
    headers, _ = register("reset@example.com")
    mailbox.clear()

    request = client.post("/api/auth/password-reset/request", json={"email": "Reset@Example.com"})
    assert request.status_code == 200
    assert request.json() == {"ok": True}
    assert len(mailbox) == 1
    assert mailbox[0]["to"] == "reset@example.com"
    token = token_from(mailbox[0]["text"], "/reset-password")

    confirmed = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": token, "new_password": "new-password-123"},
    )
    assert confirmed.status_code == 200
    assert confirmed.json() == {"ok": True}

    # Old session token is gone.
    assert client.get("/api/auth/me", headers=headers).status_code == 401

    # The link works only once.
    again = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": token, "new_password": "another-password-123"},
    )
    assert again.status_code == 400
    assert again.json()["detail"] == "reset_token_invalid"

    old_password = client.post(
        "/api/auth/login", json={"email": "reset@example.com", "password": "password123"}
    )
    assert old_password.status_code == 401
    new_password = client.post(
        "/api/auth/login", json={"email": "reset@example.com", "password": "new-password-123"}
    )
    assert new_password.status_code == 200
    assert new_password.json()["token"]


def test_password_reset_request_hides_unknown_address(client, mailbox):
    response = client.post(
        "/api/auth/password-reset/request", json={"email": "nobody@example.com"}
    )
    assert response.status_code == 200
    assert response.json() == {"ok": True}
    assert mailbox == []


def test_reset_token_checks_purpose_and_expiry(client, register, mailbox, db):
    register("expiry@example.com")
    verify_token = token_from(mailbox[0]["text"], "/verify-email")
    wrong_purpose = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": verify_token, "new_password": "new-password-123"},
    )
    assert wrong_purpose.status_code == 400
    assert wrong_purpose.json()["detail"] == "reset_token_invalid"

    mailbox.clear()
    client.post("/api/auth/password-reset/request", json={"email": "expiry@example.com"})
    token = token_from(mailbox[-1]["text"], "/reset-password")
    record = db.execute(select(EmailToken).where(EmailToken.purpose == "reset")).scalar_one()
    record.expires_at = utcnow() - timedelta(minutes=1)
    db.commit()

    expired = client.post(
        "/api/auth/password-reset/confirm",
        json={"token": token, "new_password": "new-password-123"},
    )
    assert expired.status_code == 400
    assert expired.json()["detail"] == "reset_token_invalid"


def test_verify_email_flow_marks_address_and_works_once(client, register, mailbox):
    headers, _ = register("verify@example.com")
    token = token_from(mailbox[0]["text"], "/verify-email")

    confirmed = client.get(f"/api/auth/verify-email?token={token}")
    assert confirmed.status_code == 200
    assert confirmed.json() == {"ok": True, "email": "verify@example.com"}
    me = client.get("/api/auth/me", headers=headers).json()["user"]
    assert me["email_verified"] is True
    assert me["email_verified_at"]

    again = client.get(f"/api/auth/verify-email?token={token}")
    assert again.status_code == 400
    assert again.json()["detail"] == "verify_token_invalid"

    missing = client.get("/api/auth/verify-email")
    assert missing.status_code == 400
    assert missing.json()["detail"] == "verify_token_invalid"


def test_verify_email_resend_replaces_link_and_is_limited(client, register, mailbox):
    headers, _ = register("resend@example.com")
    old_token = token_from(mailbox[0]["text"], "/verify-email")
    mailbox.clear()

    first = client.post("/api/auth/verify-email/request", headers=headers)
    assert first.status_code == 200
    assert len(mailbox) == 1
    new_token = token_from(mailbox[0]["text"], "/verify-email")
    assert new_token != old_token

    # The old link is no longer valid.
    stale = client.get(f"/api/auth/verify-email?token={old_token}")
    assert stale.status_code == 400

    # A second letter within the cooldown is rejected.
    second = client.post("/api/auth/verify-email/request", headers=headers)
    assert second.status_code == 429
    assert second.json()["detail"] == "rate_limited"
    assert second.headers.get("Retry-After")

    # The new link still works.
    assert client.get(f"/api/auth/verify-email?token={new_token}").status_code == 200


def test_verify_request_does_not_send_when_address_is_confirmed(client, register, mailbox):
    headers, _ = register("done@example.com")
    token = token_from(mailbox[0]["text"], "/verify-email")
    assert client.get(f"/api/auth/verify-email?token={token}").status_code == 200
    mailbox.clear()
    sent = client.post("/api/auth/verify-email/request", headers=headers)
    assert sent.status_code == 200
    assert mailbox == []


def test_password_reset_request_is_limited_per_ip(client, mailbox):
    limit = settings.email_rate_limit
    assert limit > 0
    for index in range(limit):
        response = client.post(
            "/api/auth/password-reset/request", json={"email": f"many{index}@example.com"}
        )
        assert response.status_code == 200
    blocked = client.post(
        "/api/auth/password-reset/request", json={"email": "many-over@example.com"}
    )
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "rate_limited"


def test_password_reset_request_has_cooldown_per_address(client, mailbox):
    first = client.post("/api/auth/password-reset/request", json={"email": "cool@example.com"})
    assert first.status_code == 200
    second = client.post("/api/auth/password-reset/request", json={"email": "cool@example.com"})
    assert second.status_code == 429
    assert second.headers.get("Retry-After")


def test_email_endpoints_return_503_without_smtp(client, register):
    headers, _ = register("smtp-off@example.com")
    assert settings.email_enabled is False

    reset = client.post(
        "/api/auth/password-reset/request", json={"email": "smtp-off@example.com"}
    )
    assert reset.status_code == 503
    assert reset.json()["detail"] == "email_not_configured"

    verify = client.post("/api/auth/verify-email/request", headers=headers)
    assert verify.status_code == 503
    assert verify.json()["detail"] == "email_not_configured"

    anonymous = client.post("/api/auth/verify-email/request")
    assert anonymous.status_code == 401


def test_smtp_sender_refuses_without_settings():
    assert settings.smtp_host == ""
    try:
        email_service.send_email("learner@example.com", "subject", "text")
    except email_service.EmailNotConfigured:
        pass
    else:
        raise AssertionError("send_email must refuse when SMTP is not configured")


def test_reset_letter_uses_user_language(client, register, mailbox):
    headers, _ = register("lang@example.com")
    client.patch("/api/me/preferences", json={"ui_language": "en"}, headers=headers)
    mailbox.clear()
    response = client.post(
        "/api/auth/password-reset/request", json={"email": "lang@example.com"}
    )
    assert response.status_code == 200
    assert mailbox[0]["subject"] == "Astra: password reset"
    token = token_from(mailbox[0]["text"], "/reset-password")
    assert token


def test_migration_0007_adds_email_tokens_and_verified_at(tmp_path):
    db_path = tmp_path / "migrate17.db"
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
    assert "email_tokens" in inspector.get_table_names()
    token_columns = {column["name"] for column in inspector.get_columns("email_tokens")}
    assert {"user_id", "token_hash", "purpose", "expires_at", "used_at"} <= token_columns
    user_columns = {column["name"] for column in inspector.get_columns("users")}
    assert "email_verified_at" in user_columns


def test_v17_translation_keys_exist_in_all_languages():
    def keys(name: str) -> set[str]:
        text = (ROOT_DIR / "frontend" / "src" / "i18n" / name).read_text(encoding="utf-8")
        pattern = r"^  ((?:authForgotLink|forgot|reset|verify|setEmail|setVerify|err_reset|err_verify|err_email|err_rate)[A-Za-z0-9_]*):"
        return set(re.findall(pattern, text, re.MULTILINE))

    ru, en, kk = keys("ru.ts"), keys("en.ts"), keys("kk.ts")
    assert len(ru) >= 15
    assert ru == en == kk


def test_v17_graph_translation_keys_exist_in_all_languages():
    def keys(name: str) -> set[str]:
        text = (ROOT_DIR / "frontend" / "src" / "i18n" / name).read_text(encoding="utf-8")
        pattern = r"^  ((?:graphShare|graphShared|graphSaved)[A-Za-z0-9_]*):"
        return set(re.findall(pattern, text, re.MULTILINE))

    ru, en, kk = keys("ru.ts"), keys("en.ts"), keys("kk.ts")
    assert len(ru) >= 12
    assert ru == en == kk


# ---------------------------------------------------------------- item 2: graphs

def graph_state(input_text: str = "x^2") -> dict:
    return {
        "version": 1,
        "mode": "graph",
        "expressions": [{"id": "e1", "input": input_text, "color": "var(--blue)", "visible": True}],
        "sliders": [{"name": "a", "min": -5, "max": 5, "step": 0.5, "value": 2, "initial": 1, "playing": True}],
        "viewport": {"xMin": -10, "xMax": 10, "yMin": -6.5, "yMax": 6.5},
        "selectedId": "e1",
        "guided": {"scenarioId": None, "completed": [], "answers": {}},
        "geometry": {"objects": []},
        "skillId": None,
        "skillTitle": "Квадратичная функция",
        "topicTitle": None,
        "updatedAt": "2026-12-27T10:00:00.000Z",
        "extra": "dropped",
    }


def create_graph_request(client, headers, name="Парабола", state=None):
    return client.post(
        "/api/graphs", json={"name": name, "state": state or graph_state()}, headers=headers
    )


def test_graph_create_list_open_update_delete(client, register):
    headers, _ = register("graphs@example.com")
    created = create_graph_request(client, headers)
    assert created.status_code == 201, created.text
    graph = created.json()["graph"]
    graph_id = graph["id"]
    assert graph["name"] == "Парабола"
    assert graph["state"]["expressions"][0]["input"] == "x^2"
    # The state is checked and cleaned on the server.
    assert "extra" not in graph["state"]
    assert graph["state"]["sliders"][0]["playing"] is False

    listed = client.get("/api/graphs", headers=headers)
    assert listed.status_code == 200
    items = listed.json()["graphs"]
    assert len(items) == 1
    assert items[0]["id"] == graph_id
    assert items[0]["skill_title"] == "Квадратичная функция"
    assert "state" not in items[0]
    assert items[0]["shared"] is False

    opened = client.get(f"/api/graphs/{graph_id}", headers=headers)
    assert opened.status_code == 200
    assert opened.json()["graph"]["state"]["version"] == 1

    updated = client.put(
        f"/api/graphs/{graph_id}",
        json={"name": "Новая парабола", "state": graph_state("x^2 + 1")},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["graph"]["name"] == "Новая парабола"
    assert updated.json()["graph"]["state"]["expressions"][0]["input"] == "x^2 + 1"

    removed = client.delete(f"/api/graphs/{graph_id}", headers=headers)
    assert removed.status_code == 204
    assert client.get(f"/api/graphs/{graph_id}", headers=headers).status_code == 404
    assert client.get("/api/graphs", headers=headers).json()["count"] == 0


def test_graph_is_private_to_owner(client, register):
    owner_headers, _ = register("owner@example.com")
    other_headers, _ = register("other@example.com")
    graph_id = create_graph_request(client, owner_headers).json()["graph"]["id"]

    assert client.get(f"/api/graphs/{graph_id}", headers=other_headers).status_code == 404
    assert (
        client.put(f"/api/graphs/{graph_id}", json={"name": "Чужой"}, headers=other_headers).status_code
        == 404
    )
    assert client.delete(f"/api/graphs/{graph_id}", headers=other_headers).status_code == 404
    assert (
        client.post(
            f"/api/graphs/{graph_id}/share", json={"enabled": True}, headers=other_headers
        ).status_code
        == 404
    )
    assert client.get("/api/graphs", headers=other_headers).json()["graphs"] == []
    # Not shared: an unknown link gives nothing.
    assert client.get("/api/graphs/shared/not-a-real-token-123").status_code == 404
    # Without sign-in the list and the graph are closed.
    assert client.get("/api/graphs").status_code == 401
    assert client.get(f"/api/graphs/{graph_id}").status_code == 401


def test_graph_share_link_is_read_only_and_can_be_closed(client, register):
    headers, _ = register("share@example.com")
    graph_id = create_graph_request(client, headers).json()["graph"]["id"]

    enabled = client.post(f"/api/graphs/{graph_id}/share", json={"enabled": True}, headers=headers)
    assert enabled.status_code == 200
    data = enabled.json()
    assert data["shared"] is True
    token = data["token"]
    assert token and len(token) >= 20
    # The server keeps only the hash of the link.
    listed = client.get("/api/graphs", headers=headers).json()["graphs"][0]
    assert listed["shared"] is True
    assert "token" not in listed and "share_token" not in listed

    shared = client.get(f"/api/graphs/shared/{token}")
    assert shared.status_code == 200
    body = shared.json()
    assert body["name"] == "Парабола"
    assert body["state"]["expressions"][0]["input"] == "x^2"
    assert "user_id" not in body and "email" not in body
    # The public link gives no way to change or delete the graph.
    assert client.put(f"/api/graphs/shared/{token}", json={"name": "hack"}).status_code in (404, 405)
    assert client.delete(f"/api/graphs/shared/{token}").status_code in (404, 405)

    disabled = client.post(f"/api/graphs/{graph_id}/share", json={"enabled": False}, headers=headers)
    assert disabled.json() == {"shared": False, "token": None}
    assert client.get(f"/api/graphs/shared/{token}").status_code == 404

    # A new link replaces the old one.
    first = client.post(f"/api/graphs/{graph_id}/share", json={"enabled": True}, headers=headers).json()["token"]
    second = client.post(f"/api/graphs/{graph_id}/share", json={"enabled": True}, headers=headers).json()["token"]
    assert first != second
    assert client.get(f"/api/graphs/shared/{first}").status_code == 404
    assert client.get(f"/api/graphs/shared/{second}").status_code == 200


def test_graph_limits_count_and_size(client, register):
    headers, _ = register("limits@example.com")
    for index in range(20):
        response = create_graph_request(client, headers, name=f"График {index}")
        assert response.status_code == 201, response.text
    over = create_graph_request(client, headers, name="Лишний")
    assert over.status_code == 422
    assert over.json()["detail"] == "graph_limit"

    other_headers, _ = register("biggraph@example.com")
    big = graph_state("x" * (210 * 1024))
    too_big = create_graph_request(client, other_headers, name="Большой", state=big)
    assert too_big.status_code == 413
    assert too_big.json()["detail"] == "graph_state_too_large"


def test_graph_state_validation(client, register):
    headers, _ = register("state@example.com")
    bad_version = graph_state()
    bad_version["version"] = 2
    assert create_graph_request(client, headers, state=bad_version).status_code == 422

    bad_viewport = graph_state()
    bad_viewport["viewport"] = {"xMin": 5, "xMax": 5, "yMin": -1, "yMax": 1}
    response = create_graph_request(client, headers, state=bad_viewport)
    assert response.status_code == 422
    assert response.json()["detail"] == "graph_state_invalid"

    assert client.post("/api/graphs", json={"name": "", "state": graph_state()}, headers=headers).status_code == 422


def test_export_includes_graphs(client, register):
    headers, _ = register("exportgraphs@example.com")
    graph_id = create_graph_request(client, headers).json()["graph"]["id"]
    client.post(f"/api/graphs/{graph_id}/share", json={"enabled": True}, headers=headers)

    export = client.get("/api/me/export", headers=headers)
    assert export.status_code == 200
    graphs = export.json()["graphs"]
    assert len(graphs) == 1
    assert graphs[0]["name"] == "Парабола"
    assert graphs[0]["state"]["expressions"][0]["input"] == "x^2"
    assert graphs[0]["shared"] is True
    assert "share_token_hash" not in graphs[0]


def test_migration_0008_adds_graphs(tmp_path):
    db_path = tmp_path / "migrate18.db"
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
    assert "graphs" in inspector.get_table_names()
    columns = {column["name"] for column in inspector.get_columns("graphs")}
    assert {"user_id", "name", "state", "share_token_hash", "created_at", "updated_at"} <= columns
    indexes = {index["name"]: index for index in inspector.get_indexes("graphs")}
    assert indexes["ix_graphs_share_token_hash"]["unique"]


# --- item 3: placement check ---------------------------------------------------------------


def test_placement_queue_needs_login_and_returns_eight_questions_without_answers(client, register):
    assert client.get("/api/placement/queue").status_code == 401
    headers, user = register("placement@example.com")
    assert user["placement_done"] is False

    response = client.get("/api/placement/queue", headers=headers)
    assert response.status_code == 200
    data = response.json()
    assert data["done"] is False
    assert data["placement_done_at"] is None
    assert data["count"] == 8
    items = data["items"]
    assert len(items) == 8
    assert len({item["skill_id"] for item in items}) == 8
    assert len({item["question"]["id"] for item in items}) == 8
    for item in items:
        question = item["question"]
        assert question["status"] == "verified"
        assert "answer_spec" not in question
        assert "explanation" not in question
        assert item["skill_title"]
        assert item["topic_title"]
        assert item["skill_id"] in [skill["skill_id"] for skill in question["skills"]]


def test_placement_answers_are_normal_attempts_and_complete(client, register):
    headers, _ = register("placement-flow@example.com")
    items = client.get("/api/placement/queue", headers=headers).json()["items"]

    for item in items:
        question = item["question"]
        question_id = question["id"]
        # A choice needs an option id; a short numeric answer needs a number.
        answer = question["options"][0]["id"] if question["type"] == "single_choice" else "0"
        attempt = client.post(
            f"/api/questions/{question_id}/attempts",
            json={"answer": answer, "hints_used": False, "solution_seen": False},
            headers=headers,
        )
        assert attempt.status_code == 201, attempt.text
        body = attempt.json()
        assert body["attempt"]["question_id"] == question_id
        assert body["attempt"]["hints_used"] is False
        assert body["skill_updates"]

    history = client.get("/api/attempts?limit=50", headers=headers).json()["attempts"]
    assert len(history) >= 8
    answered_ids = {item["question"]["id"] for item in items}
    assert answered_ids <= {attempt["question_id"] for attempt in history}

    # Before the check is finished the profile still says it is not done.
    me = client.get("/api/auth/me", headers=headers).json()["user"]
    assert me["placement_done"] is False
    assert me["placement_done_at"] is None

    done = client.post("/api/placement/complete", headers=headers)
    assert done.status_code == 200
    first = done.json()
    assert first["ok"] is True
    assert first["placement_done"] is True
    assert first["placement_done_at"]

    again = client.post("/api/placement/complete", headers=headers)
    assert again.status_code == 200
    assert again.json()["placement_done_at"] == first["placement_done_at"]

    me = client.get("/api/auth/me", headers=headers).json()["user"]
    assert me["placement_done"] is True
    assert me["placement_done_at"] == first["placement_done_at"]
    assert client.get("/api/placement/queue", headers=headers).json()["done"] is True
    assert client.post("/api/placement/complete").status_code == 401


def test_migration_0009_adds_placement_done_at(tmp_path):
    db_path = tmp_path / "migrate19.db"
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
    columns = {column["name"] for column in inspector.get_columns("users")}
    assert "placement_done_at" in columns

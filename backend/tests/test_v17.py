"""Version 1.7 checks, item 1: email password reset and address confirmation."""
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

"""Email delivery for password reset and address confirmation.

Sending goes through plain SMTP. Set ASTRA_SMTP_HOST, ASTRA_EMAIL_FROM and, when the server
needs them, ASTRA_SMTP_PORT, ASTRA_SMTP_USER and ASTRA_SMTP_PASSWORD. Without a host and a
sender address the email endpoints return 503 and login works as before.

Tests replace send_email with a stub that writes messages to a list. No test touches the network.
"""
from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

import httpx

from ..core.config import settings

logger = logging.getLogger("astra")

RESET_TTL_MINUTES = 30
VERIFY_TTL_HOURS = 24


class EmailNotConfigured(RuntimeError):
    pass


def is_enabled() -> bool:
    return settings.email_enabled


def app_url() -> str:
    return settings.app_url.rstrip("/")


def reset_link(token: str) -> str:
    return f"{app_url()}/reset-password?token={token}"


def verify_link(token: str) -> str:
    return f"{app_url()}/verify-email?token={token}"


def password_reset_message(user, token: str) -> tuple[str, str]:
    """Return the subject and the plain text of the password reset letter."""
    link = reset_link(token)
    lang = (user.ui_language or "ru").lower()
    if lang == "en":
        subject = "Astra: password reset"
        text = (
            f"Hello, {user.name}!\n\n"
            "You asked to reset the password of your Astra account.\n"
            f"Open this link to set a new password: {link}\n\n"
            f"The link is valid for {RESET_TTL_MINUTES} minutes and works only once.\n"
            "If you did not ask for a reset, ignore this letter. Your password stays the same.\n"
        )
    elif lang == "kk":
        subject = "Astra: құпиясөзді қалпына келтіру"
        text = (
            f"Сәлем, {user.name}!\n\n"
            "Сен Astra аккаунтыңның құпиясөзін қалпына келтіруді сұрадың.\n"
            f"Жаңа құпиясөз қою үшін сілтемені аш: {link}\n\n"
            f"Сілтеме {RESET_TTL_MINUTES} минут жарамды және бір рет қана жұмыс істейді.\n"
            "Егер сен сұрамаған болсаң, бұл хатты елеме. Құпиясөзің өзгермейді.\n"
        )
    else:
        subject = "Astra: сброс пароля"
        text = (
            f"Здравствуй, {user.name}!\n\n"
            "Ты запросил сброс пароля от аккаунта Astra.\n"
            f"Открой ссылку, чтобы задать новый пароль: {link}\n\n"
            f"Ссылка действует {RESET_TTL_MINUTES} минут и работает один раз.\n"
            "Если ты не запрашивал сброс, просто проигнорируй это письмо. Пароль останется прежним.\n"
        )
    return subject, text


def verify_message(user, token: str) -> tuple[str, str]:
    """Return the subject and the plain text of the address confirmation letter."""
    link = verify_link(token)
    lang = (user.ui_language or "ru").lower()
    if lang == "en":
        subject = "Astra: confirm your email"
        text = (
            f"Hello, {user.name}!\n\n"
            "Confirm the address of your Astra account.\n"
            f"Open this link: {link}\n\n"
            f"The link is valid for {VERIFY_TTL_HOURS} hours and works only once.\n"
            "If you did not create an account, ignore this letter.\n"
        )
    elif lang == "kk":
        subject = "Astra: email мекенжайын растау"
        text = (
            f"Сәлем, {user.name}!\n\n"
            "Astra аккаунтыңның email мекенжайын раста.\n"
            f"Сілтемені аш: {link}\n\n"
            f"Сілтеме {VERIFY_TTL_HOURS} сағат жарамды және бір рет қана жұмыс істейді.\n"
            "Егер аккаунт ашпаған болсаң, бұл хатты елеме.\n"
        )
    else:
        subject = "Astra: подтверждение адреса"
        text = (
            f"Здравствуй, {user.name}!\n\n"
            "Подтверди адрес своего аккаунта Astra.\n"
            f"Открой ссылку: {link}\n\n"
            f"Ссылка действует {VERIFY_TTL_HOURS} часа и работает один раз.\n"
            "Если ты не создавал аккаунт, просто проигнорируй это письмо.\n"
        )
    return subject, text


def feedback_recipient() -> str:
    """Address that receives messages from the public feedback form."""
    return settings.feedback_email.strip()


def feedback_message(name: str, email: str, page: str, text: str) -> tuple[str, str]:
    """Return the subject and the plain text of a feedback letter to the owner."""
    sender = name.strip() or "без имени"
    reply = email.strip() or "не указан"
    subject = f"Astra: обратная связь от {sender}"
    body = (
        f"Новое сообщение с сайта Astra.\n\n"
        f"Имя: {sender}\n"
        f"Почта для ответа: {reply}\n"
        f"Страница: {page.strip() or 'не указана'}\n\n"
        f"{text.strip()}\n"
    )
    return subject, body


def _deliver(to: str, subject: str, text: str) -> None:
    if not settings.email_enabled:
        raise EmailNotConfigured("email is not configured")
    if settings.brevo_api_key.strip():
        response = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={
                "api-key": settings.brevo_api_key,
                "content-type": "application/json",
                "accept": "application/json",
            },
            json={
                "sender": {"email": settings.email_from},
                "to": [{"email": to}],
                "subject": subject,
                "textContent": text,
            },
            timeout=15.0,
        )
        if response.status_code >= 400:
            raise RuntimeError(
                f"brevo api error {response.status_code}: {response.text}"
            )
        return
    message = EmailMessage()
    message["From"] = settings.email_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)
        return
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        smtp.ehlo()
        if smtp.has_extn("starttls"):
            smtp.starttls()
            smtp.ehlo()
        if settings.smtp_user:
            smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(message)


def send_email(to: str, subject: str, text: str) -> None:
    """Send one plain-text email. Tests replace this function with a stub."""
    _deliver(to, subject, text)

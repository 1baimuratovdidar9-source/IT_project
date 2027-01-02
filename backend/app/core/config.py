"""Application settings. Values come from environment variables."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    database_url: str
    app_name: str
    token_ttl_days: int
    auto_create: bool
    seed_demo: bool
    seed_on_start: bool
    community_url: str
    content_path: Path
    llm_base_url: str
    llm_api_key: str
    llm_model: str
    tutor_daily_limit: int
    auth_rate_limit: int
    auth_rate_window_seconds: int
    tutor_rate_limit: int
    tutor_rate_window_seconds: int
    trusted_proxy_hops: int
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    brevo_api_key: str
    email_from: str
    app_url: str
    feedback_email: str
    admin_token: str
    use_cookies: bool
    email_rate_limit: int
    email_rate_window_seconds: int
    email_cooldown_seconds: int

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def tutor_enabled(self) -> bool:
        """The AI tutor is on only when the LLM service is fully configured."""
        return bool(self.llm_base_url.strip() and self.llm_api_key.strip() and self.llm_model.strip())

    @property
    def email_enabled(self) -> bool:
        """Email sending is on when a sender address is set and either Brevo API or SMTP host is configured."""
        return bool(self.email_from.strip() and (self.brevo_api_key.strip() or self.smtp_host.strip()))


def load_settings() -> Settings:
    db_url = os.getenv("ASTRA_DATABASE_URL", "sqlite:///./astra_mvp.db")
    return Settings(
        database_url=db_url,
        app_name="Astra",
        token_ttl_days=int(os.getenv("ASTRA_TOKEN_TTL_DAYS", "30")),
        auto_create=_bool("ASTRA_AUTO_CREATE", True),
        seed_demo=_bool("ASTRA_SEED_DEMO", True),
        seed_on_start=_bool("ASTRA_SEED_ON_START", False),
        community_url=os.getenv("ASTRA_COMMUNITY_URL", "https://t.me/Astra_learning").strip(),
        content_path=BASE_DIR / "app" / "content" / "math.json",
        llm_base_url=os.getenv("LLM_BASE_URL", "").strip(),
        llm_api_key=os.getenv("LLM_API_KEY", "").strip(),
        llm_model=os.getenv("LLM_MODEL", "").strip(),
        tutor_daily_limit=int(os.getenv("ASTRA_TUTOR_DAILY_LIMIT", "30")),
        auth_rate_limit=int(os.getenv("ASTRA_AUTH_RATE_LIMIT", "20")),
        auth_rate_window_seconds=int(os.getenv("ASTRA_AUTH_RATE_WINDOW_SECONDS", "60")),
        tutor_rate_limit=int(os.getenv("ASTRA_TUTOR_RATE_LIMIT", "20")),
        tutor_rate_window_seconds=int(os.getenv("ASTRA_TUTOR_RATE_WINDOW_SECONDS", "60")),
        trusted_proxy_hops=max(0, int(os.getenv("ASTRA_TRUSTED_PROXY_HOPS", "0"))),
        smtp_host=os.getenv("ASTRA_SMTP_HOST", "").strip(),
        smtp_port=int(os.getenv("ASTRA_SMTP_PORT", "587")),
        smtp_user=os.getenv("ASTRA_SMTP_USER", "").strip(),
        smtp_password=os.getenv("ASTRA_SMTP_PASSWORD", ""),
        brevo_api_key=os.getenv("ASTRA_BREVO_API_KEY", "").strip(),
        email_from=os.getenv("ASTRA_EMAIL_FROM", "").strip(),
        app_url=os.getenv("ASTRA_APP_URL", "http://localhost:3001").strip(),
        feedback_email=os.getenv("ASTRA_FEEDBACK_EMAIL", "1baimuratovdidar9@gmail.com").strip(),
        admin_token=os.getenv("ASTRA_ADMIN_TOKEN", "").strip(),
        use_cookies=_bool("ASTRA_USE_COOKIES", True),
        email_rate_limit=int(os.getenv("ASTRA_EMAIL_RATE_LIMIT", "5")),
        email_rate_window_seconds=int(os.getenv("ASTRA_EMAIL_RATE_WINDOW_SECONDS", "3600")),
        email_cooldown_seconds=int(os.getenv("ASTRA_EMAIL_COOLDOWN_SECONDS", "60")),
    )


settings = load_settings()

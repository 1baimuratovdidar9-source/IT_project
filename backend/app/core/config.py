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

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def tutor_enabled(self) -> bool:
        """The AI tutor is on only when the LLM service is fully configured."""
        return bool(self.llm_base_url.strip() and self.llm_api_key.strip() and self.llm_model.strip())


def load_settings() -> Settings:
    db_url = os.getenv("ASTRA_DATABASE_URL", "sqlite:///./astra_mvp.db")
    return Settings(
        database_url=db_url,
        app_name="Astra",
        token_ttl_days=int(os.getenv("ASTRA_TOKEN_TTL_DAYS", "30")),
        auto_create=_bool("ASTRA_AUTO_CREATE", True),
        seed_demo=_bool("ASTRA_SEED_DEMO", True),
        seed_on_start=_bool("ASTRA_SEED_ON_START", False),
        community_url=os.getenv("ASTRA_COMMUNITY_URL", "").strip(),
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
    )


settings = load_settings()

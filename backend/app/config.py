"""
ExamAI — Python/FastAPI Backend Settings
Reads all configuration from the project-root .env file.
"""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


# Locate .env two levels up from backend/ (project root)
_ROOT = Path(__file__).resolve().parents[2]
_ENV_FILE = _ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ── Server ────────────────────────────────────────────
    node_env: str = "development"
    port: int = 5001
    client_url: str = "http://localhost:3000"

    # ── Database ──────────────────────────────────────────
    mongodb_uri: str = "mongodb://127.0.0.1:27017/examai"

    # ── JWT ───────────────────────────────────────────────
    jwt_secret: str = "examai_dev_secret"
    jwt_expires_in: str = "15m"
    jwt_refresh_secret: str = "examai_refresh_dev_secret"
    jwt_refresh_expires_in: str = "7d"

    # Used once to create the first administrator in an empty database.
    bootstrap_admin_name: str = ""
    bootstrap_admin_email: str = ""
    bootstrap_admin_password: str = ""

    # ── Security ──────────────────────────────────────────
    bcrypt_rounds: int = 12
    rate_limit_window_ms: int = 900_000
    rate_limit_max: int = 100
    rate_limit_auth_max: int = 10

    # ── Logging ───────────────────────────────────────────
    log_level: str = "info"
    log_file: str = "logs/app.log"

    # ── Computed helpers ──────────────────────────────────
    @property
    def is_production(self) -> bool:
        return self.node_env == "production"

    @property
    def is_development(self) -> bool:
        return self.node_env == "development"

    def jwt_expire_seconds(self, val: str | None = None) -> int:
        """Convert '15m', '7d', '1h' strings to seconds."""
        s = val or self.jwt_expires_in
        if s.endswith("m"):
            return int(s[:-1]) * 60
        if s.endswith("h"):
            return int(s[:-1]) * 3600
        if s.endswith("d"):
            return int(s[:-1]) * 86400
        return int(s)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()

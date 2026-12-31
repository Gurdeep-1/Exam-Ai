"""
ExamAI — Python/FastAPI Backend Settings
Reads all configuration from the project-root .env file.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import PositiveInt, field_validator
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
    preview_client_urls: str = ""

    @field_validator("client_url")
    @classmethod
    def frontend_origin(cls, value):
        origin = value.strip().rstrip("/")
        parsed = urlsplit(origin)
        if (parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username is not None
                or parsed.path or "?" in origin or "#" in origin or any(c.isspace() for c in origin)
                or parsed.netloc.endswith(":") or "\\" in origin or "*" in origin or "," in origin):
            raise ValueError("Use the frontend origin without a path for CLIENT_URL")
        # Match browser Origin serialization for both CORS and Socket.IO.
        host = parsed.hostname.encode("idna").decode("ascii")
        if ":" in host:
            host = f"[{host}]"
        port = parsed.port
        default = 443 if parsed.scheme == "https" else 80
        suffix = f":{port}" if port is not None and port != default else ""
        return f"{parsed.scheme}://{host}{suffix}"

    @field_validator("preview_client_urls")
    @classmethod
    def normalize_previews(cls, value: str) -> str:
        origins = [cls.frontend_origin(item) for item in value.split(",") if item.strip()]
        if any(not origin.startswith("https://") for origin in origins):
            raise ValueError("Use exact HTTPS origins for PREVIEW_CLIENT_URLS")
        return ",".join(dict.fromkeys(origins))

    @property
    def client_origins(self) -> list[str]:
        # Invitations always use client_url. Only listed preview sites share browser access.
        return [self.client_url, *(url for url in self.preview_client_urls.split(",") if url and url != self.client_url)]

    # ── Database ──────────────────────────────────────────
    database_url: str = "postgresql:///examai"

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
    rate_limit_auth_max: PositiveInt = 10
    rate_limit_student_ip_max: PositiveInt = 1500
    rate_limit_student_failures_per_minute: PositiveInt = 60

    ollama_model: str = ""
    ollama_port: PositiveInt = 11434

    brevo_api_key: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    notification_email: str = ""
    sms_webhook_url: str = ""
    sms_webhook_token: str = ""
    sms_to: str = ""

    @field_validator("smtp_port", mode="before")
    @classmethod
    def parse_smtp_port(cls, value):
        # A bad optional port disables mail without preventing exams from starting.
        try:
            return int(str(value).strip())
        except ValueError:
            return 0  # reported as SMTP_PORT by the delivery checker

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

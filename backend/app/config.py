"""Application settings, read from environment variables (see .env.example)."""
from __future__ import annotations

import secrets
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "RigVerse"
    # SQLite by default so the app starts with zero setup; use PostgreSQL in production.
    database_url: str = "sqlite:///./data/animated.db"
    data_dir: str = "./data"
    secret_key: str | None = None
    access_token_minutes: int = 60 * 8
    bcrypt_rounds: int = 12
    # Therapist accounts can only be created with this code (or by seeding).
    therapist_invite_code: str | None = None
    # Creates demo accounts + sample plan. Turn OFF for any real deployment.
    seed_demo: bool = False
    demo_password: str = "demo12345"
    # "auto" -> Secure cookie when the request is HTTPS, "true"/"false" to force.
    cookie_secure: str = "auto"
    cors_origins: str = ""  # comma separated; empty = same-origin only
    frontend_dist: str = "../frontend/dist"
    csp_enabled: bool = True
    enable_docs: bool = True  # Swagger UI at /api/docs
    max_body_bytes: int = 2_000_000
    login_attempts_per_minute: int = 10

    @property
    def sqlalchemy_url(self) -> str:
        url = self.database_url
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        return url

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def resolved_secret(self) -> str:
        """Use SECRET_KEY if set, otherwise generate one once and keep it in the data dir."""
        if self.secret_key:
            return self.secret_key
        path = Path(self.data_dir) / "secret.key"
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            return path.read_text().strip()
        key = secrets.token_urlsafe(48)
        path.write_text(key)
        try:
            path.chmod(0o600)
        except OSError:
            pass
        return key


@lru_cache
def get_settings() -> Settings:
    return Settings()

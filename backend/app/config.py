from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://user:password@localhost:5432/voiceops"

    @field_validator("database_url")
    @classmethod
    def _use_psycopg3_driver(cls, v: str) -> str:
        # Neon (and most providers) hand out a plain "postgresql://" string, which makes
        # SQLAlchemy default to psycopg2 — we install psycopg3 instead, so rewrite the scheme.
        if v.startswith("postgresql://"):
            return v.replace("postgresql://", "postgresql+psycopg://", 1)
        return v
    port: int = 8000

    s3_bucket: str | None = None
    s3_region: str | None = None
    s3_access_key_id: str | None = None
    s3_secret_access_key: str | None = None

    # KB document storage falls back to local disk until S3 credentials are provided —
    # fine for Phase 1 dev/demo, not for a real multi-instance deployment.
    storage_dir: str = "storage"

    openai_api_key: str | None = None
    sarvam_api_key: str | None = None
    gemini_api_key: str | None = None
    anthropic_api_key: str | None = None
    elevenlabs_api_key: str | None = None
    google_stt_api_key: str | None = None
    inworld_api_key: str | None = None

    vobiz_outbound_sip_host: str | None = None
    vobiz_outbound_sip_username: str | None = None
    vobiz_outbound_sip_password: str | None = None


settings = Settings()

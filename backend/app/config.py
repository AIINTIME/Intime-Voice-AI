from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# The name the LiveKit worker (backend/livekit_worker/worker.py) registers under, and the name
# app/services/livekit_dispatch.py must request when explicitly dispatching a job — a plain shared
# constant (not a secret/per-deployment setting) so both sides can import it from one place
# without livekit_dispatch.py (used inside the main backend) needing the heavy livekit-agents SDK
# the worker depends on. See livekit_dispatch.py's docstring for why explicit dispatch is used
# instead of relying on LiveKit's "automatic dispatch" default.
LIVEKIT_AGENT_NAME = "omnibound-agent"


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
    cartesia_api_key: str | None = None
    deepgram_api_key: str | None = None
    soniox_api_key: str | None = None
    smallest_api_key: str | None = None
    groq_api_key: str | None = None
    openrouter_api_key: str | None = None
    # LiveKit Agents — the parallel, opt-in realtime engine (backend/livekit_worker/,
    # app/services/livekit_dispatch.py). Not used by any agent unless its realtime_engine="livekit".
    livekit_url: str | None = None  # e.g. wss://<project>.livekit.cloud
    livekit_api_key: str | None = None
    livekit_api_secret: str | None = None
    # The Vobiz SIP trunk (distinct from the REST API used by the "custom" engine, see
    # app/services/vobiz.py) that LiveKit dispatches outbound calls through, and the caller-id
    # number to originate from on that trunk.
    livekit_sip_trunk_id: str | None = None
    livekit_sip_caller_id: str | None = None

    # Raw-SIP path (superseded — see app/services/vobiz.py for the real REST API integration).
    vobiz_outbound_sip_host: str | None = None
    vobiz_outbound_sip_username: str | None = None
    vobiz_outbound_sip_password: str | None = None

    # Vobiz REST API — the actual documented integration path.
    vobiz_auth_id: str | None = None
    vobiz_auth_token: str | None = None
    # Public base URL Vobiz can reach for webhooks (answer_url) and the WebSocket stream.
    # Needs a real HTTPS/WSS-reachable URL (e.g. an ngrok tunnel or deployed host) — Vobiz's
    # servers must be able to call back into this, so localhost will not work.
    public_base_url: str | None = None
    vobiz_caller_id: str | None = None  # the "from" number Vobiz assigns for outbound calls

    @field_validator("public_base_url")
    @classmethod
    def _strip_trailing_slash(cls, v: str | None) -> str | None:
        # Client-supplied deployment URLs tend to have a trailing slash (e.g. from a browser
        # address bar) — strip it so answer_url/stream_url concatenation never double-slashes.
        return v.rstrip("/") if v else v

    # --- Active-call capacity (see backend/app/services/call_guard.py) ---
    # How many outbound calls can be active at once. Deliberately backend-only — not exposed to
    # or editable by end users — so it can be bumped later purely by changing this default/env
    # value once the Vobiz account's own concurrency limit is increased. Currently 3, matching
    # the account's real Vobiz "Capacity limits" concurrency cap as of 2026-08-26 (raising this
    # past what Vobiz actually allows just means the extra calls get rejected on their end).
    max_active_calls: int = 3
    # A Call stuck at disposition="in_progress" longer than this (crash, dropped webhook, etc.)
    # is treated as stale and reaped so it can't permanently occupy one of the limited slots.
    max_call_age_minutes: int = 10

    # Orchestration-level timeouts — these bound stages that only had provider-SDK-level (or no)
    # timeouts before, so a hung call can never wait forever on any single stage.
    ws_start_timeout_s: float = 10.0
    stt_timeout_s: float = 15.0
    llm_timeout_s: float = 5.0
    tts_timeout_s: float = 10.0
    kb_timeout_s: float = 3.0
    turn_timeout_s: float = 30.0
    caller_silence_timeout_s: float = 10.0
    greeting_playback_timeout_s: float = 20.0
    playback_checkpoint_timeout_s: float = 15.0

    # STT transcript text can be sensitive (caller PII) — off by default, opt-in per deployment.
    log_stt_transcripts: bool = False

    # --- Knowledge Base retrieval — Pinecone (integrated embedding), see app/services/vector_store.py ---
    # Ingestion is still manual for now (via the Pinecone console, not our own upload pipeline) —
    # only retrieval has moved off pgvector. Everything currently lives in one flat namespace
    # rather than one per collection; revisit once our own ingestion also writes to Pinecone.
    pinecone_api_key: str | None = None
    pinecone_index_host: str | None = None
    pinecone_namespace: str = "__default__"

    # Sample rate for outbound TTS audio sent to Vobiz's playAudio (both greeting and per-turn
    # replies). Was hardcoded at 24000 — Vobiz's own docs warn a 24kHz payload isn't guaranteed to
    # reach the handset at 24kHz (the phone-facing SIP/PSTN leg downsamples it), which is the
    # likely source of reported buzzing/distortion on real calls. 16000 matches the rate already
    # negotiated for inbound caller audio; drop to 8000 (classic narrowband PSTN rate) if 16000
    # still shows artifacts. See providers/tts/openai_tts.py and elevenlabs_tts.py.
    tts_output_sample_rate: int = 16000


settings = Settings()

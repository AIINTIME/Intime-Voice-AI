import os
from typing import Literal

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# The name the LiveKit worker (backend/app/livekit/worker.py) registers under, and the name
# app/services/livekit_dispatch.py must request when explicitly dispatching a job — a plain shared
# constant (not a secret/per-deployment setting) so both sides can import it from one place
# without livekit_dispatch.py (used inside the main backend) needing the heavy livekit-agents SDK
# the worker depends on. See livekit_dispatch.py's docstring for why explicit dispatch is used
# instead of relying on LiveKit's "automatic dispatch" default.
#
# Prefixed with NAME_PREFIX (set by the CI deploy, e.g. "dev_" for the DEV-FINAL stack, empty for
# main) so dev and prod workers register under different agent names on the same shared LiveKit
# Cloud project. Without this, both stacks' workers compete for the same "omnibound-agent" jobs,
# and LiveKit can hand a dev-originated call to the prod worker (or vice versa) — that worker then
# can't find the Call row in its own database, logs LIVEKIT_JOB_NO_AGENT, and the caller gets a
# connected call with no voice at all. Read directly from os.environ (not Settings) for the same
# reason this stayed a plain constant: no heavy pydantic/livekit-agents coupling required.
LIVEKIT_AGENT_NAME = f"{os.environ.get('NAME_PREFIX', '')}omnibound-agent-v2"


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

    # CORS (app/main.py). "*" (default) is fine for local dev — nothing other than your own
    # browser talks to a locally-running backend. Production must set this to the real dashboard
    # origin(s), e.g. CORS_ALLOW_ORIGINS=["https://hiandhello.ai","https://app.hiandhello.ai"]
    # (JSON array; pydantic-settings parses a list field from an env var the same way it already
    # does for livekit_outbound_trunk_ids below). Least-privilege, not just style: a wildcard origin
    # lets any arbitrary website's JavaScript call this API directly from a visitor's browser.
    cors_allow_origins: list[str] = ["*"]

    # Celery broker/result backend (app/celery_app.py) — the scheduler/campaign/integration-delivery
    # ticks that used to run as in-process asyncio loops (app/main.py) now run as Celery Beat
    # periodic tasks instead, so a Celery worker must be running alongside the API for calls to
    # actually get dialed. Points at whatever Redis the deployment provisions — a managed one (e.g.
    # Upstash, over rediss://) or a self-hosted one (e.g. on the app's own VPS, over redis://);
    # defaults to a local Redis for a from-scratch dev setup.
    redis_url: str = "redis://localhost:6379/0"

    # AliasChoices also accepts the AWS_-prefixed names already present in this deployment's real
    # .env (AWS_S3_BUCKET/AWS_REGION/AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY, added earlier for an
    # unrelated project's LMS media bucket) — reusing that same account/credential rather than
    # asking for a second set, per real decision 2026-09-30. s3_* remains the primary/canonical
    # name for any future, S3-specific-only credential.
    s3_bucket: str | None = Field(default=None, validation_alias=AliasChoices("s3_bucket", "AWS_S3_BUCKET"))
    s3_region: str | None = Field(default=None, validation_alias=AliasChoices("s3_region", "AWS_REGION"))
    s3_access_key_id: str | None = Field(
        default=None, validation_alias=AliasChoices("s3_access_key_id", "AWS_ACCESS_KEY_ID")
    )
    s3_secret_access_key: str | None = Field(
        default=None, validation_alias=AliasChoices("s3_secret_access_key", "AWS_SECRET_ACCESS_KEY")
    )
    # Real per-decision isolation (2026-09-30): call recordings are sensitive (candidate/customer
    # audio) and share the bucket above with an unrelated app's LMS media — every recording is
    # written under this key prefix so the two are never mixed, without needing a second bucket.
    s3_recordings_prefix: str = "voiceai-recordings"
    # Same isolation pattern, own prefix — uploaded Knowledge Base documents (2026-10-15). Three
    # real tenants now share this one bucket (the unrelated LMS app, recordings, KB documents),
    # each confined to its own prefix so none can ever read/overwrite another's files.
    s3_kb_documents_prefix: str = "voiceai-kb-documents"
    # Customer Support ticket attachments (screenshots, logs) — same bucket, own prefix.
    s3_ticket_attachments_prefix: str = "voiceai-ticket-attachments"
    # Where NEW ticket attachments are written. "legacy" = the older shapes (kept so deploying the code changes nothing until
    # cut-over). "tenant_tree" = <prefix>/<tenant_id>/images|files/HH-0004_image1.jpeg. Old rows keep resolving either way: each
    # row's storage_key is authoritative. Note: the Super Admin app accepts only the tenant_tree shape.
    ticket_attachment_layout: str = "legacy"

    # KB document storage falls back to local disk only when S3 credentials aren't set (e.g.
    # local dev without AWS creds) — not used in any environment where S3 is configured.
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
    fish_api_key: str | None = None  # FISH_API_KEY — Fish Audio TTS (PRD §3.49)
    smallest_api_key: str | None = None
    groq_api_key: str | None = None
    openrouter_api_key: str | None = None
    # LiveKit Agents — the platform's calling engine (app/livekit/, app/services/livekit_dispatch.py).
    livekit_url: str | None = None  # e.g. wss://<project>.livekit.cloud
    livekit_api_key: str | None = None
    livekit_api_secret: str | None = None
    # The Vobiz SIP trunk that LiveKit dispatches outbound calls through, and the caller-id number
    # to originate from on that trunk.
    livekit_sip_trunk_id: str | None = None
    livekit_sip_caller_id: str | None = None
    # Extra LiveKit outbound trunks, by the number_providers key a number was bought from — e.g.
    # LIVEKIT_OUTBOUND_TRUNK_IDS={"twilio":"ST_xxxx"}. A call whose Caller ID number came from one
    # of these providers dials out through that provider's trunk; everything else (Vobiz numbers,
    # manually added numbers, no mapping) keeps using livekit_sip_trunk_id above.
    livekit_outbound_trunk_ids: dict[str, str] = {}

    # Integrations (outbound webhooks) POST to a URL a user typed in, from this server. By default
    # that URL may not point at loopback/private/link-local addresses (SSRF: it would let anyone
    # with access to the Integrations page probe this server's internal network and cloud metadata
    # endpoint). Set true ONLY for local development, e.g. to test against a receiver on localhost.
    integrations_allow_private_urls: bool = False
    # The address shown on Developers → MCP as the server endpoint. Leave unset to use whatever address the
    # page was reached on (fine locally); set it to the public https URL once the backend is deployed,
    # e.g. https://api.yourcompany.com — MCP clients on other machines need a reachable address.
    mcp_public_base_url: str | None = None
    # --- Login (app/routers/auth.py, app/services/auth.py) ---
    # Secret that signs the login (access + refresh) tokens. REQUIRED for login to work; use a long random
    # value, e.g.  python -c "import secrets; print(secrets.token_urlsafe(48))"  Changing it logs everyone out.
    jwt_secret: str | None = None
    jwt_algorithm: str = "HS256"
    # How long a login stays valid without renewing: the access token lives this many minutes, then the
    # app silently swaps its refresh token for a new pair. The refresh token is what lets a session
    # outlive the access token; set refresh_token_days low to force a real re-login sooner.
    access_token_minutes: int = 30
    refresh_token_days: int = 7
    # Whether POST /api/auth/register is open. Every sign-up is a plain User, never an Admin.
    allow_signup: bool = True
    # How long a self-service password-reset link stays usable (app/routers/auth.py forgot-password/reset-password).
    password_reset_token_hours: int = 1

    # --- Firebase (password credential backend, app/services/firebase_auth.py) ---
    # Web API key only (Identity Toolkit REST API) — no service-account/Admin SDK key on this backend.
    # The other FIREBASE_* values already in .env (FIREBASE_AUTH_DOMAIN, FIREBASE_PROJECT_ID, ...) are
    # for the frontend's Firebase Web SDK config and are not read here.
    firebase_api_key: str | None = None

    # --- Email (app/services/email_service.py) — every outbound email (new-user notice, password reset, ...)
    # goes through Mailtrap's Sending API (https://mailtrap.io), so there is exactly one place that knows how
    # to send one. MAILTRAP_HOST/MAILTRAP_API_TOKEN are already in the real .env; mail_from_* and
    # frontend_base_url have working local defaults but production must set its own (the sending address needs
    # to be a domain verified in Mailtrap, and the link in an email must point at the real app, not localhost).
    mailtrap_host: str = "send.api.mailtrap.io"
    mailtrap_api_token: str | None = None
    mail_from_email: str = "no-reply@hiandhello.ai"
    mail_from_name: str = "Hi & Hello"
    # Base URL of the frontend app a password-reset or new-account email links back to (no trailing slash).
    frontend_base_url: str = "http://localhost:3000"

    # Fernet key that encrypts connector credentials (Salesforce / Microsoft 365 / Google Drive /
    # SQL passwords and keys) at rest. Generate one with:
    #   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    # Losing it makes saved credentials unreadable (they'd have to be re-entered), so back it up.
    integrations_encryption_key: str | None = None

    # Root secret for Contact PII encryption (name/phone/email) — see app/services/pii_crypto.py.
    # Not used directly: each tenant's actual key is derived from this one via HKDF, keyed by
    # tenant_id, so no per-tenant key is ever stored anywhere (no "lost the key" failure mode
    # beyond losing this one secret). No cloud KMS — generate it the same way as the key above:
    #   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    # Losing or changing it makes every encrypted contact unreadable — back it up.
    pii_encryption_master_key: str | None = None

    # Key that opens the LLM/STT/TTS provider API keys the Super Admin application stores in its `sa_llm_providers` /
    # `sa_stt_providers` / `sa_tts_providers` rows (AES-256-GCM, 32 bytes, base64). The same value as LLM_KEY_ENCRYPTION_KEY
    # there. This application only DECRYPTS with it, in memory, for one call: see app/services/provider_key_crypto.py. Never
    # log it. There is no fallback to the server's own provider keys: with no key here, or a key that does not open a row,
    # the call fails with a clear error.
    llm_key_encryption_key: str | None = None

    # Key that opens the telephony carrier credentials the Super Admin application stores in `sa_telephony_providers`
    # (AES-256-GCM, 32 bytes, base64). Separate from llm_key_encryption_key above - telephony rows are never encrypted
    # with the LLM key, and vice versa. The same value as TELEPHONY_ENCRYPTION_KEY there. This application only DECRYPTS
    # with it, in memory, for one call: see app/services/provider_key_crypto.py. Never log it.
    telephony_encryption_key: str | None = None

    # --- "Buy Phone Numbers" (app/services/number_providers/) ---
    # Carrier credentials (Twilio, Vobiz, AVOXI, Telnyx) are no longer set here: the Super Admin sets and rotates them
    # on the Telephony Providers screen, stored encrypted in `sa_telephony_providers` (its own telephony_encryption_key
    # above) and read per request by app/services/telephony_resolver.py. Which carriers are enabled is their `is_active`
    # flag there, not an env value.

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
    # Outbound campaigns: the engine ticks this often, and no campaign may be set to call outside these local
    # hours regardless of what its creator types (server-enforced). Default 09:00-21:00 - have your compliance
    # owner confirm the legal hours for your use case and change them here if needed.
    campaign_tick_seconds: int = 5
    campaign_earliest_hour: int = 9
    campaign_latest_hour: int = 21
    # Bulk Call from CSV (2026-10-15): dialing is rate-limited to 1 call/sec (CPS_SPACING_SECONDS)
    # and runs inside the single HTTP request placing the batch, so a file with more rows than this
    # would keep that request open long enough to trip a reverse-proxy timeout (confirmed: a
    # 371-row file produced a real nginx 504, not a bug in the dialing logic itself). At or under
    # this many rows, every row is still dialed immediately in the same request, exactly as before
    # — real-time placed/failed feedback, unchanged. Above it, every row is queued as a pending
    # ScheduledCall instead (same row shape/poller used for the existing "no free slot" overflow
    # case in app/routers/scheduled_calls.py::dial_or_queue) and the request returns immediately;
    # the already-running scheduler poller (app/services/scheduler.py) dials them over the
    # following minutes, respecting the same capacity/CPS/outbound-window rules it already does.
    bulk_call_sync_threshold: int = 20

    # Orchestration-level timeouts used by app/livekit/agent_session.py — bound stages that would
    # otherwise have no timeout of their own, so a hung call can never wait forever on one stage.
    # Lowered from 3.0 (2026-10-29): real production session_events showed KB-grounded agents
    # hitting this ceiling on every turn (on_user_turn_completed_delay measured up to exactly
    # 3.000s), fully blocking the reply. worker.py's own cold/warm KB-search measurement
    # (~1.4s warm) still fits comfortably under this tighter bound; a genuinely cold/slow search
    # now degrades gracefully (the agent replies without that turn's KB context) well before it
    # becomes a multi-second, caller-visible stall.
    kb_timeout_s: float = 1.5
    # Skip the KB search for pure acknowledgement turns ("yes", "haan", "ok", ...) - see
    # app/livekit/kb_gate.py. Set false to restore searching on every turn.
    kb_skip_fillers: bool = True
    # Before every KB search, re-check that each attached collection is still not sitting in the recycle bin
    # (`deleted_at IS NULL` — app/services/prompt_context.py::live_collection_ids). Why: a call's attached
    # collections are resolved once, at session start, and never refreshed otherwise — a collection recycle-binned
    # mid-call would otherwise keep being searched against live Pinecone data for the rest of that call. Off by
    # default: this adds one indexed Postgres lookup per search (negligible next to the ~1.4s Pinecone round trip
    # it guards), but it is a new, not yet battle-tested code path — turn on deliberately.
    kb_mid_call_revalidation_enabled: bool = False
    # How long a KB search may run before an enabled agent speaks a "thinking phrase"
    # (Agent.thinking_phrases_enabled). A search that finishes sooner plays nothing.
    thinking_phrase_delay_s: float = 0.6

    # --- Call-feel pass (PRD §3.43-§3.46) ---
    # Greeting audio: pre-synthesize the opening line (outbound: while the phone rings; inbound
    # static greeting: cached in S3 + an in-process LRU) so it plays the instant the call is answered.
    greeting_cache_enabled: bool = True
    greeting_presynth_enabled: bool = True
    s3_greeting_cache_prefix: str = "voiceai-greeting-cache"
    # Shared Redis tier for static greeting audio (lookup order: in-process LRU, Redis, S3). Uses redis_url. Fails open:
    # a short timeout per command and a 60s cool-down after any failure. Keys carry a hash only, never greeting text.
    greeting_redis_cache_enabled: bool = True
    greeting_redis_prefix: str = "voiceai:greeting"
    greeting_redis_ttl_s: int = 7 * 24 * 3600
    greeting_redis_timeout_s: float = 0.25
    greeting_redis_max_bytes: int = 1_500_000  # a longer greeting stays in S3 only
    # How long an outbound call may ring before the greeting plays anyway (fail-open bound).
    greeting_answer_wait_s: float = 60.0
    # H12 audio cache (app/tts/): fixed lines (acknowledgements, fillers, close) turned into audio once, stored encrypted per
    # tenant, replayed on lookup. Off by default. Limits, expiry and word lists live in app/tts/audio_cache_config.json.
    # Flag name proposed [TO CONFIRM with Swapnil].
    audio_cache_enabled: bool = False
    # H17 conversation dynamics (app/dynamics/): master switch plus one flag per behaviour. All off by default. A behaviour runs
    # only when the master switch AND its own flag are on. Flag names are proposed [TO CONFIRM with Swapnil].
    # Smart interruption (bargein) follows each agent's own Adaptive Interruption switch; its env flag and the master switch are only
    # emergency off switches and default on. The other behaviours stay off until their own flag is set.
    dynamics_enabled: bool = True
    dynamics_bargein_enabled: bool = True
    dynamics_acks_enabled: bool = False
    dynamics_fillers_enabled: bool = False
    dynamics_endpointing_enabled: bool = False
    dynamics_pacing_enabled: bool = False
    dynamics_lexicon_enabled: bool = False

    # --- Call-start latency (docs: step 1 of the call-start latency plan) ---
    # Database pool. The first three keep SQLAlchemy's own defaults so nothing changes until you tune them. A LiveKit worker
    # holds one connection per live call, so size it from: worker processes x (pool_size + max_overflow) must stay well under
    # the database's max_connections (run `SHOW max_connections;` in Adminer). For the worker try DB_POOL_SIZE=3,
    # DB_POOL_MAX_OVERFLOW=2, DB_POOL_TIMEOUT_S=5 (a full pool then fails fast with a log line instead of hanging).
    db_pool_size: int = 5
    db_pool_max_overflow: int = 10
    db_pool_timeout_s: float = 30.0
    # Replace a connection older than this before the network or the server drops it quietly. 0 = never.
    db_pool_recycle_s: int = 1800
    # TCP keepalives, so a firewall or NAT does not silently drop an idle connection (libpq keepalives_* parameters).
    db_tcp_keepalives_enabled: bool = True
    # Open DB connections when a worker process starts (prewarm), before any call arrives, and keep them warm while idle.
    # Off by default: switch on with DB_WARMUP_ENABLED=true. Fails open: a failed warm-up never stops the worker.
    db_warmup_enabled: bool = False
    db_warmup_connections: int = 2
    db_warmup_timeout_s: float = 6.0  # prewarm never waits longer than this for the warm-up (a worker's prewarm has its own limit)
    db_keepwarm_interval_s: int = 240  # one SELECT 1 per warmed connection this often while idle; 0 = no keep-warm thread
    # Parallel call start. On: the greeting audio is prepared right after the agent is built (in parallel with the session
    # start), call recording starts in the background instead of blocking the greeting, and the KB lookup reuses the call's
    # DB session. Off by default: switch on with CALL_START_PARALLEL_ENABLED=true, try one internal agent first.
    call_start_parallel_enabled: bool = False
    # With parallel start on, the greeting waits for the recording to start for at most this long, then speaks anyway. Keeps
    # most of the first seconds on the recording without bringing the old delay back. 0 = never wait.
    recording_start_max_wait_s: float = 0.5
    # Text-to-speech normalizer (numbers, currency, abbreviations, URLs -> speakable text).
    tts_normalize_enabled: bool = True
    # Speculative KB retrieval: start the search on the live (interim) transcript.
    # Debug only, default off. When on, a BROWSER TEST CALL logs what the speech-to-text heard (LIVEKIT_HEARD_TEST). Never for real calls.
    log_test_call_words: bool = False
    # Smart interruption (app/dynamics/): with Adaptive Interruption on, the agent stops as soon as the audio detector sees a real
    # interruption lasting this many seconds (LiveKit's own default is 0.5). The word count is not used (0).
    interrupt_min_duration_s: float = 0.5
    kb_speculative_enabled: bool = True
    kb_speculative_min_words: int = 3
    kb_speculative_debounce_ms: int = 250
    # Shared Knowledge Base search cache (app/kbcache/). Both switches must be true for the cache to be used; with either one
    # false the live call behaves exactly as before. Entries hold company knowledge text only (never anything about the caller),
    # are keyed by tenant, collections and each collection's `kb_revision`, and live in REDIS_URL, encrypted per tenant.
    voice_cache_enabled: bool = False
    voice_exact_cache_enabled: bool = False
    voice_cache_metrics_enabled: bool = True  # one LIVEKIT_KB_SEARCH line per search and one summary per call, cache on or off
    voice_cache_default_ttl_seconds: int = 600  # a backstop only: the revision in the key is what stops an old answer
    voice_cache_lookup_timeout_ms: int = 150  # hard limit for any Redis call of the cache; over it counts as a miss
    voice_cache_revision_ttl_seconds: int = 5  # how long a worker trusts a collection revision it has read
    voice_cache_max_entries: int = 512  # per call memory
    voice_cache_scope: str = "collections"  # "collections" (agents with the same collections share) or "agent"
    voice_cache_encrypt_values: bool = True  # needs PII_ENCRYPTION_MASTER_KEY, otherwise the shared tier stays off
    # Retired (2026-09-30): moved to Agent.caller_silence_timeout_s, a real per-agent Agent
    # Studio setting, since one fixed platform-wide value didn't fit every agent's real STT/
    # LLM/TTS round-trip latency. Kept, unused, rather than removed — same established pattern
    # as every other retired field on this schema.
    caller_silence_timeout_s: float = 10.0
    # After an answered bridge transfer the AI stays silent while the caller talks to the human, speaking only when the
    # caller addresses it by name or the human leaves (app/livekit/bridge.py). False = the old behaviour (the AI keeps
    # answering the caller); an emergency switch, not expected to be turned off.
    transfer_stay_silent: bool = True
    # While the AI is silent during a bridge, also listen to the HUMAN's audio (a second speech-recognition stream, extra
    # cost) so the human can wake the AI by saying its name (app/livekit/human_listener.py). Needs transfer_stay_silent.
    transfer_human_wake_enabled: bool = True
    # How long after the AI answers someone that they can ask a quick follow-up WITHOUT saying its name again (0 = off).
    transfer_follow_up_s: float = 8.0
    # Inside that window a nameless sentence longer than this many words is treated as the caller talking to the human,
    # not a quick follow-up for the AI (0 = no limit).
    transfer_follow_up_max_words: int = 8
    # The human can tell the AI to stop and wait ("Sahos, one second", "please be silent"): it cuts itself off, says a
    # short "Okay." and stays hushed until told to go ahead, or for this many seconds, whichever comes first. A caller
    # saying the AI's name still overrides the hush (app/livekit/bridge.py).
    transfer_hush_enabled: bool = True
    transfer_hush_s: float = 60.0
    # When the AI's name is mentioned and it is unclear whether it is being addressed, ask "Did you need me?" (at most
    # once per 45 s) instead of staying silent. Clear descriptions ("we built Sahos for safety") never trigger it.
    transfer_check_in_enabled: bool = True

    # STT transcript text can be sensitive (caller PII) — off by default, opt-in per deployment.
    log_stt_transcripts: bool = False

    # --- Knowledge Base — Pinecone with integrated embedding (llama-text-embed-v2), see app/services/vector_store.py ---
    # Pinecone turns text into vectors itself on both upload and search, so no embedding provider
    # (OpenAI or other) is called for the Knowledge Base. Each collection uses its own namespace;
    # `pinecone_namespace` is only the fallback when a caller passes none.
    pinecone_api_key: str | None = None
    pinecone_index_host: str | None = None
    pinecone_namespace: str = "__default__"
    # The index's text field (shown on the index's Schema tab in the Pinecone console). Must match it exactly.
    pinecone_text_field: str = "chunk_text"

    # --- Dial gateway (app/services/dial_gateway.py) ---
    # The one checkpoint every outbound call passes before it can reach the phone carrier.
    #   off      (default) nothing is checked: behaviour is exactly what it was before the gateway existed.
    #   shadow   every call is checked and the decision is logged ("would refuse"), but no call is stopped.
    #   enforce  a number on the do-not-call list is refused and no call is placed.
    # Roll out off -> shadow -> enforce, and read the DIAL_GATEWAY log lines in shadow before enforcing.
    dial_gateway_mode: Literal["off", "shadow", "enforce"] = "off"

    # --- Per-tenant storage (Settings > Database Setup, app/services/tenant_storage.py) ---
    # There is no server switch: each company's own choice (a flag on the consents table, app/services/storage_choice.py) decides
    # whether its Knowledge Base files and search use the platform S3 bucket and Pinecone index above or its own. The company's own
    # keys are encrypted with PII_ENCRYPTION_MASTER_KEY.
    # How long the voice worker (a separate process) may keep a tenant's storage settings before reading them again.
    tenant_storage_cache_seconds: int = 60
    # Largest Knowledge Base file accepted, in MB. Keep it at or below nginx's client_max_body_size for /api/.
    kb_max_upload_mb: int = 20
    kb_structured_enabled: bool = False  # enable only after the additive kb_structured_records migration

    # --- Blended model routing (app/livekit/model_router.py) ---
    # Per agent (agents.llm_routing_mode column, set by engineering; there is no screen for it): off | shadow | on. Shadow only LOGS the tier each caller turn would
    # get; "on" sends greetings to a canned reply, simple turns to the family's light model, the rest to the agent's own model.
    # This is the master switch: false forces every agent to "off" without touching the database (kill switch).
    llm_routing_enabled: bool = True
    # A turn longer than this many words is never sent to the light model.
    llm_routing_light_max_words: int = 20
    # Light-tier models for families whose light model is not one of this app's own dropdown entries. Gemini's name
    # is an alias; confirm it exists for your key (Google's model list) before turning routing "on" for Gemini agents. OpenRouter has no
    # default: it is a router over many vendors, so routing stays off for it until a model slug is set here.
    gemini_light_model: str = "gemini-flash-lite-latest"
    openrouter_light_model: str = ""

    # --- Struggle signals, escalation and human handoff (app/livekit/escalation.py) ---
    # Runs only for agents whose llm_routing_mode is "shadow" or "on". In this phase everything is shadow: each caller turn
    # is scored and LOGGED (LIVEKIT_ESCALATION), nothing is injected, no model is forced, no transfer is started.
    # All numbers below are starting values [TO CONFIRM]; tune them on labelled shadow calls.
    # Points added to a call's trouble score when a signal is seen (a clean turn takes 1 point off, floor 0).
    llm_routing_weight_repeat: int = 2
    llm_routing_weight_frustration: int = 3
    llm_routing_weight_hedge: int = 2
    llm_routing_weight_tool_failure: int = 2
    llm_routing_weight_kb_empty: int = 1
    llm_routing_weight_interruptions: int = 1
    # Score at which the call would move to the agent's own (bigger) model, and for how many following turns it stays.
    llm_routing_escalate_score: int = 2
    llm_routing_sticky_turns: int = 3
    # Score at which a human would be offered (only after the bigger model has answered at least once).
    llm_routing_handoff_score: int = 5
    llm_routing_handoff_cooldown_turns: int = 3
    # "offer" asks the caller first; "now" transfers straight away. An explicit "get me a human" always transfers at once.
    llm_routing_handoff_style: str = "offer"
    # off | shadow | on. "off" (default) hides handoff decisions entirely. "shadow" logs what would happen. "on" is held at
    # "shadow" unless the agent id is listed in llm_routing_handoff_agent_ids (comma separated). Acting on a handoff is a
    # later phase; until then "on" behaves like "shadow".
    llm_routing_handoff_mode: str = "off"
    llm_routing_handoff_agent_ids: str = ""

    # --- H19: tool guard and price guard (app/guard/) ---
    # Per agent (agents.guard_mode column): off | shadow | on. Shadow only LOGS what the guards would block and changes nothing; on
    # blocks. This is the master switch: false forces every agent to "off" without touching the database (kill switch).
    guard_enabled: bool = True
    # Optional code-level mode for EVERY agent. Empty (default) = each agent uses its own agents.guard_mode. off | shadow | on forces
    # that mode for all agents without touching the database. guard_enabled=false still wins. An invalid value is ignored (logged).
    guard_mode_override: str = ""
    # Tool guard: a write tool needs the caller's clean yes to that exact action. The reservation of an action in flight expires
    # after this many seconds (so a worker that died mid-call cannot block a retry for long); a finished action is remembered
    # for the second number of seconds (a duplicate inside that time is blocked).
    guard_reserve_s: int = 120
    guard_done_s: int = 86_400
    # Longest text value a tool argument may carry.
    guard_max_arg_chars: int = 500
    # Idempotency keys go to Redis when it is reachable; otherwise the guard uses memory inside the worker and logs it.
    guard_redis_enabled: bool = True
    guard_redis_timeout_s: float = 0.25
    # Price guard. Numbers in a tool result count as evidence only under these JSON keys (case-insensitive, comma separated).
    # The real tool schemas are H20 [TO CONFIRM]; free-text keys such as note or comment are deliberately not listed.
    guard_evidence_tool_keys: str = "price,amount,fee,cost,rate,total,emi,availability,available,slots,slot,date,time"
    # A number directly followed by one of these words is never checked (comma separated, case-insensitive) [TO CONFIRM].
    guard_harmless_units: str = "bhk"
    # Off (strict): only knowledge base chunks and tool results are evidence. On: numbers written in the agent's own prompt count too.
    guard_trust_prompt_numbers: bool = False
    # Played when a reply with an unverifiable number could not be regenerated without one.
    guard_specialist_line: str = "I will have a specialist confirm that for you."

    # --- Prompt caching (docs: h11-prompt-caching-implementation-plan) ---
    # Cached-token logging: after every LLM turn, one LIVEKIT_LLM_CACHE log line (prompt, cached and cache-write tokens, the
    # model that served the turn, time to first token) and one LIVEKIT_LLM_CACHE_SUMMARY line per model at call end. Numbers
    # only, never caller words. It changes nothing about the call; false switches it off.
    llm_cache_logging_enabled: bool = True
    # Provider prompt caching. Today only Claude needs a switch (caching="ephemeral"); OpenAI and Gemini cache on their own.
    # On for every agent (decision: platform-wide, no per-agent pilot). A Claude cache WRITE costs more than a normal read, so
    # watch the LIVEKIT_LLM_CACHE_SUMMARY lines for short-call agents; LLM_PROMPT_CACHE_ENABLED=false in the env switches it off.
    llm_prompt_cache_enabled: bool = True
    # "light": with blended routing "on", only the light model is cached (it serves most turns); the bigger model is not.
    # "all": every Claude model the call can use is cached. Without routing, the agent's own model is always cached.
    llm_prompt_cache_scope: str = "light"

    # --- Consumption logging (docs: PRD.md 3.74 and 3.75) ---
    # This switch controls the LOG LINES only. On: every LLM request, STT audio report and TTS synthesis of a call prints one
    # CALL_USAGE_EVENT line while the call runs, a CALL_USAGE_START line when it begins, and the call end prints CALL_USAGE_SUMMARY
    # (per service, provider, model), CALL_USAGE_TOTAL (per service) and CALL_USAGE_CROSSCHECK (our sum against LiveKit's own session
    # total) between two star banners. Phone calls and browser test calls both log. Off (default): none of these lines are printed.
    # Numbers, provider and model names and ids only, never caller words, prompts or keys.
    # The database save does NOT depend on this switch. Every call, switch on or off, saves its usage to call_usage and
    # call_usage_items at call end (db_change.md section 22), after the call is finalized, so a slow database never holds the call
    # up. A failed save is logged (CALL_USAGE_SAVE_FAILED) and never touches the call. CONSUMPTION_LOGGING_ENABLED=true in the env
    # turns the log lines on, which is how to check while debugging that the usage reports are coming.
    consumption_logging_enabled: bool = False

    # Per turn delay and consumption, for debugging only (app/livekit/turn_latency.py). true: each reply prints one block between two star
    # banners (LATENCY_TURN_BEGIN ... LATENCY_TURN_END) with the time of every step and the tokens, characters and audio it used, and each
    # call ends with a LATENCY_CALL_SUMMARY block (p50, p95, max per step). Nothing is stored and nothing is shown in the app.
    latency_logging_enabled: bool = False

    # Sample rate for outbound TTS audio sent to Vobiz's playAudio (both greeting and per-turn
    # replies). Was hardcoded at 24000 — Vobiz's own docs warn a 24kHz payload isn't guaranteed to
    # reach the handset at 24kHz (the phone-facing SIP/PSTN leg downsamples it), which is the
    # likely source of reported buzzing/distortion on real calls. 16000 matches the rate already
    # negotiated for inbound caller audio; drop to 8000 (classic narrowband PSTN rate) if 16000
    # still shows artifacts. See providers/tts/openai_tts.py and elevenlabs_tts.py.
    tts_output_sample_rate: int = 16000

    # The agent behind the landing hero's "Talk with Ola" and "Get a Call from Ola" buttons (app/routers/public_demo.py):
    # an agent id or its exact Agent Studio name (AGENT_FOR_HERO_PAGE). The hero's country list is the countries of the numbers
    # mapped as outbound to this agent. Stand-in for the Admin page's choice until that page exists. When unset, the older
    # demo_agent_id / demo_agent_name below are used.
    agent_for_hero_page: str | None = None

    # Landing-page "Try an agent" demo call (app/routers/public_demo.py). Optional: the agent that
    # places the call. When unset, the agent named demo_agent_name below is looked up instead.
    demo_agent_id: str | None = None
    demo_agent_name: str = "Hi&HelloSales Agent"

    # Landing-page carousel voice demos (app/routers/public_demo.py). Optional JSON map of
    # {slug: agent_id} in the env (DEMO_VOICE_AGENT_IDS) to pin a slug to a specific agent instead of
    # looking it up by its name in Agent Studio.
    demo_voice_agent_ids: dict[str, str] = {}

    # --- Data retention job (app/services/call_retention.py, app/tasks.py::cleanup_expired_records) ---
    # Cleans the transcript and our-bucket recording of every call older than its company's retention days (sa_tenant_data_retention,
    # set by the Super Admin; no row = 90). It is OFF until RETENTION_ENABLED=true, and while RETENTION_DRY_RUN=true (the default) it only
    # counts and logs what it would clean. Real deletion needs RETENTION_ENABLED=true AND RETENTION_DRY_RUN=false. To stop it at any time:
    # RETENTION_ENABLED=false and restart the celery-worker container.
    retention_enabled: bool = False
    retention_dry_run: bool = True
    # How often the job runs (Celery Beat).
    retention_interval_minutes: int = 60
    # Calls cleaned and committed at one time.
    retention_batch_size: int = 500
    # Most calls one run may clean, in total, across all companies.
    retention_max_records_per_run: int = 5000
    # Seconds after which a run stops cleanly (no new batch starts), and after which Celery kills the task.
    retention_soft_time_limit: int = 120
    retention_hard_time_limit: int = 180

    # --- Recycle Bin auto-purge (app/services/recycle_bin.py::sweep_expired_kb, app/tasks.py) ---
    # A Knowledge Base sitting in a company's own recycle bin (Settings > Recycle Bin) longer than this many days
    # is purged automatically — same code a human's own Purge button uses (app/services/recycle_bin.py::_purge_one),
    # same retention.keep_after_purge check. 0 (the default) disables the sweep entirely: a deleted collection then
    # stays in the bin, Pinecone vectors and S3 files untouched, until a human empties it, exactly as before this
    # existed. Deliberately off by default and KB-only for now — the same recycle bin also holds agents, telephony
    # numbers, tools and contacts, each a bigger thing to auto-delete without being asked; widen this later only if
    # asked to.
    kb_recycle_bin_auto_purge_days: int = 0
    # How often the sweep runs (Celery Beat). Irrelevant while the line above is 0.
    kb_recycle_bin_auto_purge_interval_minutes: int = 60


settings = Settings()

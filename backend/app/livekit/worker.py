"""LiveKit Agents worker entrypoint — runs as its own container/process (the `livekit-worker`
service in docker-compose.yml, sharing the same image as the `backend` service via a `command:`
override — not run inside the FastAPI process itself). Registers with LiveKit and is dispatched
one job per room.

Two ways a job's Call/Agent row is recovered, no separate job-metadata channel needed for the
first: outbound (app/services/livekit_dispatch.py names the room "call-{call_id}" when it
originates the call, and the Call row already exists) vs. inbound (app/services/
livekit_inbound.py's dispatch rule embeds `{"phone_number_id": ...}` as real LiveKit job
metadata — confirmed via inspecting the installed package that `ctx.job.metadata` carries
whatever a SIPDispatchRule's `room_config.agents[].metadata` set — and no Call row exists yet
until this entrypoint creates one on the spot, since nobody on our side dialed out).

Run with: python -m app.livekit.worker dev   (or `start` for production; see LiveKit's own
`agents.cli.run_app` docs for the full subcommand list — unchanged from stock LiveKit usage).

This is now the platform's only calling engine — the previous "custom" Vobiz REST+VoiceXML+WS
engine has been removed after being fully verified and migrated off of.
"""

import asyncio
import contextlib
import json
import logging
import re
import threading
import time
import uuid
from datetime import datetime, timezone

from livekit import agents, rtc
from livekit.plugins import silero
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.orm import Session

from app import database
from app.config import LIVEKIT_AGENT_NAME, settings
from app.database import SessionLocal
from app.tenant_guard import bind_session
from app.livekit.agent_session import (
    attach_call_diagnostics,
    build_agent,
    build_background_audio,
    build_noise_cancellation,
    build_session,
    prepare_opening_greeting,
    record_conversation_transcript,
    speak_protected_greeting,
    watch_caller_silence,
)
from app.livekit import greeting_audio
from app.livekit.call_finalizer import finalize_livekit_call
from app.livekit.call_usage_log import CallUsageLog, role_hints
from app.livekit.turn_latency import TurnLatency
from app.livekit.llm_cache_stats import LlmCacheStats
from app.models.agent import Agent as AgentModel
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.call import Call
from app.models.contact import Contact
from app.models.phone_number import PhoneNumber
from app.services import agent_versions, call_usage_store, contact_pii
from app.services.livekit_dispatch import start_call_recording, stop_call_recording
from app.services.prompt_context import get_agent_kb_collection_ids
from app.services.s3_storage import recording_destination as s3_recording_destination
from app.services.s3_storage import recording_object_key as s3_recording_object_key

logger = logging.getLogger("livekit_worker")


def prewarm(proc: agents.JobProcess) -> None:
    """Runs once per worker process, before any job is dispatched to it — LiveKit's documented
    place for loading expensive models exactly once instead of paying that cost on every call.
    Confirmed necessary directly from production: the previous per-call silero.VAD.load() call
    was caught by LiveKit's own event-loop watchdog as real, multi-hundred-ms-to-1.6s+ blocking
    with substantial real CPU time consumed, across multiple worker processes in the same short
    window.

    Also warms the Pinecone client KB retrieval depends on
    (app/services/vector_store.py lazily creates a global singleton client on first real use;
    Pinecone embeds the query itself, so no embeddings client is involved) — measured directly
    (when an OpenAI embeddings client was also created here): a genuinely cold first KB search took
    ~7.5s versus ~1.4s for a real, different-query search once the clients were already warm. Without this,
    that cold-start cost lands on whichever caller's turn happens to be the first KB-grounded
    turn a freshly-dispatched process ever handles, instead of during idle startup. Goes through
    the same _cached_kb_search_texts() real calls use, so this is the exact same code path, not
    a separate warm-up mechanism that could drift from it."""
    proc.userdata["vad"] = silero.VAD.load()
    try:
        # _cached_kb_search_texts() now needs real collection ids (each collection is its own Pinecone namespace), so the
        # old `_cached_kb_search_texts("__prewarm__", 1)` raised TypeError on every start. Without a real collection there is
        # nothing to search, so just build the Pinecone client a first KB search would otherwise create (no network call).
        from app.services import vector_store

        vector_store._get_index()
    except Exception:
        logger.exception("LIVEKIT_KB_PREWARM_FAILED — first real KB search on this process will pay the cold-start cost instead")
    warm_database()


def warm_database() -> int:
    """Opens the database connections now, while the process is idle, instead of on the first call (a new TLS + login round
    trip to RDS Mumbai measured 0.83 s, and the first call also needs a second connection for its KB lookup). Then starts the
    keep-warm thread so they do not go stale between calls. Off unless DB_WARMUP_ENABLED=true. Runs in a thread with a time
    limit, so an unreachable database can never push prewarm past the worker's own limit. Never raises; returns how many
    connections were warmed (0 when off, failed or timed out)."""
    if not settings.db_warmup_enabled:
        return 0
    result: dict[str, int] = {}
    started = time.monotonic()
    thread = threading.Thread(target=lambda: result.update(n=database.warm_connections()), name="db-warmup", daemon=True)
    thread.start()
    thread.join(settings.db_warmup_timeout_s)
    warmed = result.get("n", 0)
    ms = int((time.monotonic() - started) * 1000)
    if thread.is_alive():
        logger.warning("LIVEKIT_DB_WARMUP_TIMEOUT after %dms — continuing, the first call opens its own connection", ms)
        return 0
    logger.info("LIVEKIT_DB_WARMUP warmed=%d ms=%d", warmed, ms)
    if warmed:
        database.start_keepwarm_thread()
    return warmed


def _pause_hold_args(agent) -> dict:
    """Keyword arguments for watch_caller_silence: the pause check and the hold time, when the H17 controller exists. {} otherwise,
    so an agent without the controller runs the watchdog exactly as before."""
    dyn = getattr(agent, "dynamics", None)
    if dyn is None:
        return {}
    return {"is_paused": dyn.is_paused, "pause_hold_s": dyn.pause_hold_seconds()}


def is_bridge_human(participant) -> bool:
    """True for the SIP participant a bridge transfer dials into the room ("transfer-<call id>", see
    livekit_dispatch.build_transfer_dial_request): the human colleague, not the caller."""
    return str(getattr(participant, "identity", "") or "").startswith("transfer-")


def _call_id_from_room_name(room_name: str) -> uuid.UUID | None:
    """Outbound rooms only — app/services/livekit_dispatch.py names them "call-{call_id}".
    Inbound rooms are named "call-in-{random}" by the dispatch rule's room_prefix
    (app/services/livekit_inbound.py), which this deliberately does NOT match, since an inbound
    room has no pre-existing Call row to recover this way at all (see _phone_number_id_from_job_
    metadata instead)."""
    if not room_name.startswith("call-") or room_name.startswith("call-in-"):
        return None
    try:
        return uuid.UUID(room_name.removeprefix("call-"))
    except ValueError:
        return None


def _test_agent_id_from_job_metadata(metadata: str | None) -> uuid.UUID | None:
    """Real-time VOICE test sessions (app/routers/agents.py::create_test_call_token) — a browser
    joins a real LiveKit room over WebRTC, no phone/SIP leg involved at all. The room is created
    with `{"test_agent_id": ...}` embedded directly in its agent dispatch metadata (same
    `RoomAgentDispatch.metadata` mechanism inbound SIP dispatch rules use), so this is the exact
    same real, confirmed `ctx.job.metadata` pass-through already relied on for
    `_routing_rule_id_from_job_metadata` — just a different key, since a test session names the
    Agent directly rather than going through a Telephony Agent Mapping rule at all."""
    if not metadata:
        return None
    try:
        return uuid.UUID(json.loads(metadata)["test_agent_id"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None


def _test_user_id_from_job_metadata(metadata: str | None) -> uuid.UUID | None:
    """The logged-in person who started a browser test call: `test_user_id` in the same room dispatch metadata as `test_agent_id`
    (app/routers/agents.py::build_test_call_token). Missing for the public landing-page demo, which has no logged-in person.
    Only stored with the call's usage (call_usage.user_id), after the worker checks the person belongs to the call's company."""
    if not metadata:
        return None
    try:
        return uuid.UUID(json.loads(metadata)["test_user_id"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None


def _finish_usage(usage_log: CallUsageLog, call_id: uuid.UUID, session) -> dict:
    """End of a call: the rows to save and the cross-check against LiveKit's own total (`session` is None when setup failed early).
    The CALL_USAGE final block (between two star banners) is printed only when the collector's log_lines is on
    (CONSUMPTION_LOGGING_ENABLED); the rows are built either way, because the database save never depends on that switch."""
    try:
        session_usage = session.usage if session is not None else None  # LiveKit's own cumulative total
    except Exception:
        session_usage = None
    if usage_log.log_lines:
        for line in usage_log.final_lines(call_id, session_usage):
            logger.info(line)
    return {
        "items": usage_log.rows(role_hints(session)),
        "crosscheck_match": usage_log.crosscheck_match(session_usage),
    }


def _routing_rule_id_from_job_metadata(metadata: str | None) -> uuid.UUID | None:
    """Real LiveKit job metadata for an inbound call — set by app/services/livekit_inbound.py's
    dispatch rule (`room_config.agents[].metadata`) at provisioning time, confirmed via
    inspecting the installed package that `JobContext.job.metadata` carries this through
    unchanged to the dispatched worker. This is the only routing signal used for inbound — no
    guessing from the room name or SIP headers. Identifies the specific AgentRoutingRule (not
    just the phone number) since a number can now have rules for multiple agents — see
    app/models/agent_routing_rule.py."""
    if not metadata:
        return None
    try:
        return uuid.UUID(json.loads(metadata)["routing_rule_id"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None


def _caller_phone_from_room(room: rtc.Room) -> str | None:
    """Best-effort: `sip.phoneNumber` is the real SIP participant attribute LiveKit populates for
    the caller's own number on an inbound call — confirmed directly against the installed
    livekit-agents package (voice/agent_session.py checks this exact key). Never raises; a
    missing attribute (e.g. no SIP participant yet, or a non-telephony test room) must not fail
    call setup, so this returns None rather than propagating."""
    for participant in room.remote_participants.values():
        phone = participant.attributes.get("sip.phoneNumber")
        if phone:
            return phone
    return None


def _find_contact_by_phone(db, caller_phone: str | None, tenant_id: uuid.UUID | None = None) -> Contact | None:
    """Matches an inbound caller's number against the existing Contacts list, so a known caller
    is recognized the same way an outbound Contact already is (see worker.py's outbound branch,
    which loads Contact straight from Call.contact_id). Tries an exact match first (the common
    case — both sides use E.164), then falls back to comparing the last 10 digits so small
    formatting differences (missing "+", a different/missing country code) don't hide a real
    match. Returns None (not a KeyError/exception) for no match or no caller_phone at all — an
    unrecognized inbound caller is a completely normal, expected case, not an error.

    pii_encrypted contacts can't be matched by an indexed SQL predicate (their phone column is
    ciphertext) — those are decrypted and compared in Python instead, but only that (normally
    small, growing only as rows are individually edited) subset, not every contact. This file's
    own docstrings document how latency-sensitive call setup is (a 2050ms freeze was a real
    production incident), so the fast, indexed path for plain-text contacts — the overwhelming
    majority, at least for a long while after this shipped — stays exactly as it was."""
    if not caller_phone:
        return None
    # Only the contacts of the tenant that owns the number the caller dialed: a caller to one company must never be matched
    # (and greeted by name) from another company's contact list.
    in_tenant = [Contact.tenant_id == tenant_id] if tenant_id is not None else []
    base = db.query(Contact).filter(Contact.deleted_at.is_(None), *in_tenant)

    exact = base.filter(Contact.pii_encrypted.is_(False), Contact.phone == caller_phone).first()
    if exact:
        return exact

    digits = re.sub(r"\D", "", caller_phone)
    last10 = digits[-10:] if len(digits) >= 10 else None
    if last10:
        suffix_match = base.filter(Contact.pii_encrypted.is_(False), Contact.phone.like(f"%{last10}")).first()
        if suffix_match:
            return suffix_match

    for contact in base.filter(Contact.pii_encrypted.is_(True)).all():
        plain = contact_pii.plain_phone(contact)
        if plain == caller_phone or (last10 and plain and plain.endswith(last10)):
            return contact
    return None


def _create_inbound_call(db, routing_rule_id: uuid.UUID, caller_phone: str | None) -> tuple[uuid.UUID, AgentModel] | None:
    """No Call row exists yet for an inbound call — nobody on our side dialed out — so this
    creates one on the spot, resolving which Agent to use from the specific Telephony "Agent
    Mapping" rule (app/models/agent_routing_rule.py::AgentRoutingRule) the dispatch rule's
    embedded metadata points at. Returns None (logged, caller hangs up gracefully by the
    entrypoint returning) if that rule was disabled/deleted, or its number/agent was, after the
    dispatch rule was created but before this particular call landed."""
    rule = db.get(AgentRoutingRule, routing_rule_id)
    if not rule or not rule.enabled or rule.direction != "inbound":
        logger.warning("LIVEKIT_INBOUND_RULE_MISSING routing_rule_id=%s", routing_rule_id)
        return None
    # Everything below is read from, and created in, the tenant that owns this mapping: its number, its agent, its contacts.
    # A number or agent that belongs to another tenant simply does not resolve (and the call is refused as "missing").
    bind_session(db, rule.tenant_id)
    phone = db.get(PhoneNumber, rule.phone_number_id)
    if not phone or not phone.enabled:
        logger.warning("[rule=%s] LIVEKIT_INBOUND_NUMBER_DISABLED", routing_rule_id)
        return None
    agent_row = db.get(AgentModel, rule.agent_id)
    if not agent_row or agent_row.deleted_at is not None:
        logger.warning("[phone=%s] LIVEKIT_INBOUND_AGENT_MISSING agent_id=%s", phone.number, rule.agent_id)
        return None

    contact = _find_contact_by_phone(db, caller_phone, rule.tenant_id)
    call = Call(
        tenant_id=rule.tenant_id,
        contact_id=contact.id if contact else None,
        agent_id=agent_row.id,
        direction="inbound",
        started_at=datetime.now(timezone.utc),
        disposition="in_progress",
    )
    db.add(call)
    db.commit()
    db.refresh(call)
    logger.info(
        "[call=%s] LIVEKIT_INBOUND_CALL_CREATED phone=%s agent=%s caller=%s contact=%s",
        call.id, phone.number, agent_row.name, caller_phone, contact_pii.plain_name(contact) if contact else None,
    )
    return call.id, agent_row


def _resolve_call_setup(
    ctx: agents.JobContext, call_id: uuid.UUID | None, _retry: bool = True
) -> tuple[Session, uuid.UUID | None, AgentModel | None, str | None, bool, str | None]:
    """All the synchronous DB/room lookups needed before a call can start — split out so
    entrypoint() can run it via asyncio.to_thread instead of directly on the async event loop.
    Confirmed necessary from real production evidence (2026-09-30): a freshly-spawned worker
    process's very first database connection incurs a real, synchronous round trip to Neon
    (SQLAlchemy's own one-time `first_connect` dialect-init hook) — measured at 2050ms in
    production — and every db.get() after that still costs real network time to a remote DB.
    All of this used to run directly inside entrypoint()'s coroutine, freezing live call audio
    for however long each query took. Returns (db, call_id, agent_row, caller_phone, is_test,
    caller_name); call_id/agent_row are None on any resolution failure — callers already handle
    that as "nothing to run", same as before this was split out.

    A dropped database connection (OperationalError/InterfaceError: a stale pooled connection, a brief network blip) is
    retried ONCE on a fresh session before the call is given up on. The retry is skipped on the inbound path, which creates
    the Call row: a failure after that insert could otherwise create a second row for the same call."""
    db = SessionLocal()
    original_call_id = call_id
    creates_call_row = False
    agent_row: AgentModel | None = None
    caller_phone: str | None = None
    caller_name: str | None = None
    is_test = False
    try:
        if call_id is not None:
            # Outbound — the Call row already exists (created before we dialed out).
            call = db.get(Call, call_id)
            if call is not None:
                bind_session(db, call.tenant_id)  # the agent and contact below are read from the call's own tenant
            agent_row = db.get(AgentModel, call.agent_id) if call and call.agent_id else None
            # Used for Call Transfers (app/livekit/agent_session.py::build_transfer_tools) and for greeting the caller by
            # name (apply_known_context_vars). A missing/deleted Contact must not fail call setup,
            # so this is resolved separately from agent_row above. Falls back to the Call row's
            # own ad_hoc_caller_name/ad_hoc_caller_phone for Bulk Call from CSV rows, which
            # deliberately have no Contact (contact_id stays None by design).
            contact = db.get(Contact, call.contact_id) if call and call.contact_id else None
            caller_phone = contact_pii.plain_phone(contact) if contact else (call.ad_hoc_caller_phone if call else None)
            caller_name = contact_pii.plain_name(contact) if contact else (call.ad_hoc_caller_name if call else None)
        else:
            # No pre-existing Call row — either a real-time voice test session (browser, no
            # phone/SIP leg) or a real inbound call. Tried first since both are resolved purely
            # from job metadata with no room-name signal to distinguish them otherwise.
            test_agent_id = _test_agent_id_from_job_metadata(ctx.job.metadata)
            if test_agent_id is not None:
                agent_row = db.get(AgentModel, test_agent_id)
                if not agent_row or agent_row.deleted_at is not None:
                    logger.warning("LIVEKIT_TEST_CALL_AGENT_MISSING agent_id=%s", test_agent_id)
                    return db, None, None, None, False, None
                bind_session(db, agent_row.tenant_id)  # a test session works inside the agent's own tenant
                # Same "test the published version, not unsaved draft edits" behavior as the
                # text-only Test Agent chat (app/routers/agents.py::test_chat).
                agent_versions.resolve_effective_agent(db, agent_row)
                call_id = uuid.uuid4()  # local id for logging only — never persisted as a Call row
                is_test = True
                logger.info(
                    "[call=%s] LIVEKIT_TEST_CALL_STARTED room=%s agent=%s", call_id, ctx.room.name, agent_row.name
                )
            else:
                # Inbound — no pre-existing Call row; resolve which agent answers from the
                # dispatch rule's job metadata and create the Call row now.
                routing_rule_id = _routing_rule_id_from_job_metadata(ctx.job.metadata)
                logger.info("LIVEKIT_INBOUND_JOB_RECEIVED room=%s routing_rule_id=%s", ctx.room.name, routing_rule_id)
                if routing_rule_id is None:
                    logger.warning(
                        "LIVEKIT_JOB_UNRECOGNIZED_ROOM room=%s — not one of our calls, skipping", ctx.room.name
                    )
                    return db, None, None, None, False, None
                caller_phone = _caller_phone_from_room(ctx.room)
                creates_call_row = True
                resolved = _create_inbound_call(db, routing_rule_id, caller_phone)
                if resolved is None:
                    return db, None, None, None, False, None
                call_id, agent_row = resolved
    except Exception as exc:
        if _retry and not creates_call_row and isinstance(exc, (OperationalError, InterfaceError)):
            logger.warning(
                "[call=%s] LIVEKIT_JOB_SETUP_RETRY database connection error (%s) — retrying once on a fresh session",
                call_id, type(exc).__name__,
            )
            with contextlib.suppress(Exception):
                db.close()
            return _resolve_call_setup(ctx, original_call_id, _retry=False)
        # Previously uncaught: a failure here (DB hiccup, connection pool issue, etc.) used
        # to propagate all the way out of entrypoint() with zero logging from our code —
        # found by re-reading this function after a real test call left absolutely no trace
        # anywhere in this worker's logs, not even a failure. Every path through this
        # function must now log something, so a silent call can never happen again.
        logger.exception("[call=%s] LIVEKIT_JOB_SETUP_FAILED — could not load Call/Agent rows", call_id)
        return db, None, None, None, False, None
    return db, call_id, agent_row, caller_phone, is_test, caller_name


def _start_greeting_prep(
    agent, agent_row: AgentModel, call_id: uuid.UUID, outbound: bool
) -> tuple[asyncio.Task | None, float]:
    """Starts preparing the opening greeting's audio (PRD §3.43) and returns (task, grace seconds the pickup path may wait
    for it). Outbound: synthesized while the phone still rings. Inbound: only a static greeting is looked up in the cache,
    with a short grace wait. None when neither applies. Never raises: any failure means "speak normally right now"."""
    try:
        static_greeting = greeting_audio.is_static_greeting(agent_row.welcome_message)
        if outbound and settings.greeting_presynth_enabled:
            return asyncio.create_task(prepare_opening_greeting(agent, agent_row, call_id)), 0.0
        if (not outbound) and settings.greeting_cache_enabled and static_greeting:
            return asyncio.create_task(prepare_opening_greeting(agent, agent_row, call_id)), 0.3
    except Exception:
        logger.exception("[call=%s] LIVEKIT_GREETING_PRESYNTH_FALLBACK setup failed", call_id)
    return None, 0.0


async def _timed_recording_start(
    room_name: str, call_id: uuid.UUID, job_t0: float, timing: dict, object_key: str | None = None, own_storage=None
) -> str | None:
    """start_call_recording as a background task, noting when it finished (seconds since the job started) in `timing` so the
    call-start log can show whether the recording was up before the greeting. start_call_recording itself never raises."""
    egress_id = await start_call_recording(room_name, call_id, object_key, own_storage)
    timing["ready_s"] = time.monotonic() - job_t0
    return egress_id


async def _settle_recording(task: asyncio.Task, call_id: uuid.UUID, timeout_s: float = 5.0) -> str | None:
    """The egress id of a background recording start, for stop_call_recording and the Call row. Waits at most `timeout_s`
    for a start that is still in flight (the call ended very early); a start that has not finished by then is cancelled
    and the call simply has no recording, same as a failed start. Never raises."""
    try:
        if not task.done():
            await asyncio.wait({task}, timeout=timeout_s)
        if not task.done():
            task.cancel()
            logger.warning("[call=%s] LIVEKIT_RECORDING_START_TIMEOUT — still starting %.0fs after the call ended", call_id, timeout_s)
            return None
        if task.cancelled():
            return None
        return task.result()
    except Exception:
        logger.exception("[call=%s] LIVEKIT_RECORDING_SETTLE_FAILED", call_id)
        return None


async def entrypoint(ctx: agents.JobContext) -> None:
    job_t0 = time.monotonic()  # origin for LIVEKIT_CALL_START_MS
    await ctx.connect()

    call_id = _call_id_from_room_name(ctx.room.name)
    outbound = call_id is not None
    db, call_id, agent_row, caller_phone, is_test, caller_name = await asyncio.to_thread(
        _resolve_call_setup, ctx, call_id
    )
    direction = "outbound" if outbound else ("test" if is_test else "inbound")
    try:
        if not agent_row:
            logger.warning("[call=%s] LIVEKIT_JOB_NO_AGENT — nothing to run", call_id)
            return

        logger.info("[call=%s] LIVEKIT_JOB_STARTED room=%s direction=%s", call_id, ctx.room.name, direction)

        transcript_log: list[dict] = []
        events_log: list[dict] = []
        force_failed = False
        background_audio = None
        call_audio = None  # H12 audio cache handle (app/tts/call_audio.py); None when the cache is off
        recording_egress_id: str | None = None
        recording_object_key: str | None = None
        cache_stats = None  # cached-token logging (app/livekit/llm_cache_stats.py), created below when switched on
        usage_log = None  # per-call usage collector (app/livekit/call_usage_log.py), created below for EVERY call; the switch only decides the log lines
        usage_started_at = datetime.now(timezone.utc)  # stored consumption (app/services/call_usage_store.py): when the call began
        usage_snapshot: dict = {}  # the agent's configured providers, copied once at call start
        usage_payload: dict | None = None  # the rows and cross-check, built at call end and saved after the call is finalized
        # Parallel call start (CALL_START_PARALLEL_ENABLED, off by default): recording starts in the background right away,
        # the greeting audio is prepared as soon as the agent exists, and the KB lookup reuses this call's DB session. Off, the
        # steps below run in their original order exactly as before.
        parallel = settings.call_start_parallel_enabled
        greeting_prep: asyncio.Task | None = None
        greeting_grace_s = 0.0
        recording_task: asyncio.Task | None = None
        recording_timing: dict = {}
        # Where this call's audio is saved: the company's folder in the recordings folder (voiceai-recordings/tenant_<last 6>/<call id>.mp3).
        # Worked out once, before the recording starts, so the key stored on the Call row is the key the egress writes to.
        # On "Use Your Own Services" the recording goes to the company's OWN bucket (its saved AWS keys, tested when it saved them in
        # Settings). If those details cannot be read the call goes on with no recording: never a quiet save to our bucket instead.
        planned_recording_key: str | None = None
        recording_storage = "platform"  # saved on the call: which bucket holds the file
        recording_own_storage = None
        if not is_test:
            try:
                recording_storage, recording_own_storage = await asyncio.to_thread(s3_recording_destination, agent_row.tenant_id)
                planned_recording_key = await asyncio.to_thread(
                    s3_recording_object_key, str(call_id), agent_row.tenant_id, recording_storage == "custom"
                )
            except Exception:
                logger.exception("[call=%s] LIVEKIT_RECORDING_DESTINATION_UNREADABLE — continuing without recording", call_id)
        if parallel and not is_test and planned_recording_key:
            # Needs only the room name and call id, so it can run during the whole setup below instead of blocking the greeting.
            recording_task = asyncio.create_task(_timed_recording_start(ctx.room.name, call_id, job_t0, recording_timing, planned_recording_key, recording_own_storage))
        try:
            session = build_session(agent_row, ctx.proc.userdata["vad"])
            # events_log skipped for test sessions (no Call row to store it on) — same
            # "test the voice, don't bother persisting" posture as recording/finalize below.
            diag_t0 = time.monotonic()  # same clock origin as the call's events_log (attach_call_diagnostics starts it here)
            if settings.llm_cache_logging_enabled:
                cache_stats = LlmCacheStats()
            # Always on, phone calls and browser test calls alike: the totals are saved to the database at call end. The
            # CALL_USAGE log lines (start, one per report, final block) are printed only when CONSUMPTION_LOGGING_ENABLED is on.
            usage_log = CallUsageLog(log_lines=settings.consumption_logging_enabled)
            if usage_log.log_lines:
                with contextlib.suppress(Exception):
                    logger.info(usage_log.start_line(call_id, direction, agent_row))
            usage_snapshot = call_usage_store.usage_snapshot(agent_row)
            # LATENCY_LOGGING_ENABLED: one block per reply and one per call between star banners (debugging only, logs only).
            turn_latency = TurnLatency(call_id) if settings.latency_logging_enabled else None
            attach_call_diagnostics(
                session, call_id, events_log=None if is_test else events_log, cache_stats=cache_stats, usage_log=usage_log,
                turn_latency=turn_latency,
            )
            if parallel:
                # Same session the call already holds: no second connection (a cold one costs a full new TLS + login).
                kb_collection_ids = await asyncio.to_thread(get_agent_kb_collection_ids, agent_row.id, call_id, db)
            else:
                kb_collection_ids = await asyncio.to_thread(get_agent_kb_collection_ids, agent_row.id)
            # build_agent() itself runs a real, synchronous DB query when the agent has any
            # Tools-tab webhook tools attached (agent_session.py::build_custom_tools) — same
            # off-the-event-loop treatment as the call/agent lookups above, for the same reason.
            agent = await asyncio.to_thread(
                build_agent,
                agent_row,
                kb_collection_ids=kb_collection_ids,
                vad=ctx.proc.userdata["vad"],
                db=db,
                session=session,
                room=ctx.room,
                call_id=call_id,
                caller_phone=caller_phone,
                caller_name=caller_name,
            )
            if turn_latency is not None:
                with contextlib.suppress(Exception):  # the Knowledge Base searches report their time into the same debugging block
                    agent._kb_stats.on_search = turn_latency.note_kb
            # H12 audio cache: renders the agent's fixed lines once in the background and loads them into memory. Off by default
            # (AUDIO_CACHE_ENABLED). Fails open: no handle means no cached clips, and the call is exactly as before. H17 reads
            # the handle as agent.call_audio.
            try:
                from app.dynamics import flags as dyn_flags
                from app.dynamics.lexicon_db import lexicon_version_for
                from app.tts.call_audio import start_call_audio

                # The tenant's lexicon version is part of the cached-clip voice fingerprint (H17 + H12): an edited lexicon must
                # never replay clips made with the old one. Blocking DB read, so off the event loop.
                lexicon_version = ""
                if dyn_flags.behaviour_enabled("lexicon"):
                    with contextlib.suppress(Exception):
                        lexicon_version = await asyncio.to_thread(lexicon_version_for, agent_row)
                call_audio = start_call_audio(agent_row, getattr(agent, "tts", None), call_id, lexicon_version=lexicon_version)
                agent.call_audio = call_audio
            except Exception:
                logger.exception("[call=%s] AUDIO_CACHE_START_FAILED", call_id)
            if parallel:
                # The agent (and its TTS) now exists, so greeting audio can be prepared in parallel with the session start
                # and everything after it, instead of only after they are all done.
                greeting_prep, greeting_grace_s = _start_greeting_prep(agent, agent_row, call_id, outbound)
            noise_cancellation = build_noise_cancellation(agent_row)
            # record=False on BOTH starts (a test keeps it that way): without it the SDK follows the LiveKit Cloud project's
            # "agent observability" switch and, when that is on, uploads the call's audio, transcript, traces and logs to
            # LiveKit. Customer call data must stay in our own S3 bucket and database (DPDP), so this never depends on a
            # dashboard setting. It does not affect our own recording (the egress to S3 below) or the transcript we save.
            if noise_cancellation is not None:
                await session.start(
                    agent,
                    room=ctx.room,
                    room_input_options=agents.RoomInputOptions(noise_cancellation=noise_cancellation),
                    record=False,
                )
            else:
                await session.start(agent, room=ctx.room, record=False)

            # Real call recording (Calls tab "Recording" panel) — a LiveKit Room Composite
            # Egress uploading directly to S3 (app/services/livekit_dispatch.py::
            # start_call_recording); the object's key is deterministic
            # (app/services/s3_storage.py::recording_object_key), computed here and stored on
            # the Call row immediately rather than waiting for the egress to finish uploading —
            # a presigned URL is generated fresh from that key whenever the recording is
            # actually requested (app/routers/calls.py), never stored as a fixed URL. None
            # (recording_object_key stays None) if S3 isn't configured or starting the egress
            # failed — same "real enhancement, never breaks the call" posture as noise
            # cancellation and background audio. Skipped entirely for test sessions — there's
            # no Call row to attach a recording to, and a user iterating on a prompt doesn't
            # need every test take saved to S3.
            if not is_test and recording_task is None and planned_recording_key:
                # Original, blocking order (parallel start off). With it on, the recording was started above as a background
                # task and its egress id is collected when the call ends.
                recording_egress_id = await start_call_recording(ctx.room.name, call_id, planned_recording_key, recording_own_storage)
                recording_object_key = planned_recording_key if recording_egress_id else None

            background_audio = build_background_audio(agent_row)
            if background_audio is not None:
                await background_audio.start(room=ctx.room, agent_session=session)

            # Real, full transcript capture — every caller and agent turn for the whole call, not
            # just the greeting (see record_conversation_transcript's own docstring for the real
            # gap this closes). Registered before the greeting is spoken so the greeting itself
            # is captured through this same path, not hand-appended separately.
            record_conversation_transcript(session, transcript_log)

            # Instant pickup (PRD §3.43). Outbound: the opening line is synthesized while the phone is
            # still ringing and played the moment the callee answers. Inbound: only a static
            # greeting is looked up in the cache (a short grace wait; never a live synthesis).
            # Every step fails open to today's behaviour (speak normally right now).
            if not parallel:
                greeting_prep, greeting_grace_s = _start_greeting_prep(agent, agent_row, call_id, outbound)
            answer_t = job_t0  # when the callee picked up (outbound) — inbound and test sessions start from the job itself
            try:
                if outbound and settings.greeting_presynth_enabled:
                    await greeting_audio.wait_for_callee_answer(ctx.room, settings.greeting_answer_wait_s)
                    answer_t = time.monotonic()
            except Exception:
                logger.exception("[call=%s] LIVEKIT_GREETING_PRESYNTH_FALLBACK setup failed", call_id)
            if recording_task is not None and settings.recording_start_max_wait_s > 0 and not recording_task.done():
                # Bounded wait, then speak anyway: the first seconds mostly make it onto the recording without the old delay.
                await asyncio.wait({recording_task}, timeout=settings.recording_start_max_wait_s)

            def _log_call_start() -> None:
                now = time.monotonic()
                if recording_task is None:
                    recording = "n/a"
                elif recording_task.done():
                    recording = f"ready_at_{int(recording_timing.get('ready_s', 0) * 1000)}ms"
                else:
                    recording = "pending"
                logger.info(
                    "[call=%s] LIVEKIT_CALL_START_MS since_job=%d since_answer=%d parallel=%s recording=%s",
                    call_id, int((now - job_t0) * 1000), int((now - answer_t) * 1000), parallel, recording,
                )

            await speak_protected_greeting(
                session, agent_row, call_id, prepared=greeting_prep, prepared_grace_s=greeting_grace_s,
                on_started=_log_call_start,
            )

            # Real, confirmed bug fixed here (2026-09-30): `ctx.wait_for_participant()` returns
            # IMMEDIATELY if the participant has already joined (confirmed via its own docstring
            # and via production evidence — every single call's Call.duration_sec/transcript
            # showed only ~13-19s / one entry, the time to speak the greeting, regardless of how
            # long the real conversation in LiveKit's own dashboard actually ran). By the time this
            # entrypoint runs, the caller's SIP participant is already in the room for both
            # inbound and outbound calls, so that call was resolving on the spot and finalizing
            # the call right after the greeting — while the real audio/LLM conversation kept
            # going in LiveKit, invisible to our own Call row from that point on. Fixed by
            # actually waiting for the call to end: either the caller's participant leaves
            # ("participant_disconnected", confirmed real event name via the installed livekit
            # rtc package) or the room itself disconnects ("disconnected" — fires when
            # watch_caller_silence's own room.disconnect() ends the call, or an end_call tool
            # deletes the room).
            call_ended = asyncio.Event()
            def _on_participant_left(participant=None, *_a) -> None:
                # The human of a bridge transfer hanging up must NOT end the call: the caller is still here and the AI
                # resumes (agent_session._make_transfer_tool). Anyone else leaving ends it.
                if is_bridge_human(participant):
                    return
                call_ended.set()

            ctx.room.on("participant_disconnected", _on_participant_left)
            ctx.room.on("disconnected", lambda *_a: call_ended.set())

            silence_watchdog = asyncio.create_task(
                watch_caller_silence(
                    session, ctx.room, call_id, agent_row.caller_silence_timeout_s, bridge=getattr(agent, "bridge", None),
                    **_pause_hold_args(agent),
                )
            )
            try:
                await call_ended.wait()
            finally:
                silence_watchdog.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await silence_watchdog
        except Exception:
            logger.exception("[call=%s] LIVEKIT_JOB_FAILED", call_id)
            force_failed = True
        finally:
            if greeting_prep is not None:  # an early greeting task the call never reached (setup failed first)
                with contextlib.suppress(Exception):
                    if not greeting_prep.done():
                        greeting_prep.cancel()
                    elif not greeting_prep.cancelled():
                        greeting_prep.exception()  # retrieved so asyncio does not log "exception was never retrieved"
            if recording_task is not None:
                recording_egress_id = await _settle_recording(recording_task, call_id)
                recording_object_key = planned_recording_key if recording_egress_id else None
            if background_audio is not None:
                with contextlib.suppress(Exception):
                    await background_audio.aclose()
            with contextlib.suppress(Exception):  # blended routing: one summary line per call (never affects the call)
                from app.livekit import escalation as escalation_mod, model_router

                router = model_router.find_router(session.llm)
                line = model_router.summary_line(call_id, router) if router is not None else None
                if line:
                    logger.info(line)
                # Struggle signals (shadow): one summary line, and the decisions added to the call's audit trail.
                # Signal names and numbers only, never the caller's words.
                esc_state = getattr(agent, "escalation", None)
                if esc_state is not None and esc_state.history:
                    logger.info("[call=%s] LIVEKIT_ESCALATION_SUMMARY %s", call_id, escalation_mod.summary_fragment(esc_state))
                if not is_test:
                    new_id = lambda: f"evt_{uuid.uuid4().hex[:12]}"  # noqa: E731 (same id shape as agent_session._new_event_id)
                    if router is not None and router.decisions:
                        events_log.extend(model_router.audit_events(router, diag_t0, new_id))
                    if esc_state is not None and esc_state.history:
                        events_log.extend(escalation_mod.audit_events(esc_state, diag_t0, new_id))
            with contextlib.suppress(Exception):  # H19 tool guard and price guard: one summary line and the audit events (never affects the call)
                from app.guard import events as guard_events

                guard_state = getattr(agent, "guard", None)
                if guard_state is not None and guard_state.events:
                    logger.info("[call=%s] LIVEKIT_GUARD_SUMMARY mode=%s %s", call_id, guard_state.mode, guard_events.summary_fragment(guard_state))
                    if not is_test:
                        events_log.extend(
                            guard_events.audit_events(guard_state, diag_t0, lambda: f"evt_{uuid.uuid4().hex[:12]}")
                        )
            with contextlib.suppress(Exception):  # H12 audio cache: one counters-only summary line per call (never affects the call)
                if call_audio is not None:
                    call_audio.finish()
            with contextlib.suppress(Exception):  # latency debugging: the turns still waiting, then the call's summary block (never affects the call)
                if turn_latency is not None:
                    turn_latency.finish()
            with contextlib.suppress(Exception):  # Knowledge Base search cache: one counters-only summary line per call (never affects the call)
                kb_stats = getattr(agent, "_kb_stats", None)
                if kb_stats is not None:
                    kb_line = kb_stats.summary_line(call_id)
                    if kb_line:
                        logger.info(kb_line)
            with contextlib.suppress(Exception):  # cached-token summary: one line per model, then a total (never affects the call)
                if cache_stats is not None:
                    for line in cache_stats.summary_lines(call_id):
                        logger.info(line)
            with contextlib.suppress(Exception):  # consumption: the log block (switch) and the rows to save (always); never affects the call
                if usage_log is not None:
                    live_session = None
                    try:
                        live_session = session  # unbound if setup failed early: then there is no session and no LiveKit total
                    except NameError:
                        pass
                    # Built here, while the session is still alive. Saved below, after the call is finalized, so a slow database
                    # can never hold up finalize_livekit_call (which frees the call slot).
                    usage_payload = _finish_usage(usage_log, call_id, live_session)
            # Test sessions have no Call row (call_id is a local-only uuid4, never persisted) —
            # nothing to finalize. The real production Call lifecycle (duration, transcript,
            # disposition, post-call extraction) only applies to actual phone calls.
            #
            # finalize_livekit_call runs BEFORE stop_call_recording on purpose (2026-12-02):
            # finalize is what flips Call.disposition off "in_progress", which is what frees this
            # call's call_guard slot (max_active_calls=3) — it must never be skipped. The LiveKit
            # Agents worker forcibly cancels an entrypoint that doesn't exit promptly ("entrypoint
            # did not exit in time, cancelling" — seen in production), and since Python 3.8
            # asyncio.CancelledError is a BaseException, it passes straight through
            # `contextlib.suppress(Exception)` below — so a hang in the egress-stop HTTP call used
            # to abort this finally block before finalize ever ran, leaving the Call stuck
            # in_progress until the 10-minute stale-call reaper cleared it, starving the other 2
            # slots in the meantime. Recording-stop is "belt-and-braces" per its own docstring
            # (LiveKit auto-stops egress when the room closes anyway), so it's safe to run last.
            if not is_test:
                await asyncio.to_thread(
                    finalize_livekit_call,
                    call_id,
                    transcript_log,
                    session_events=events_log,
                    recording_object_key=recording_object_key,
                    recording_storage=recording_storage,
                    force_failed=force_failed,
                    llm_provider=agent_row.llm_primary,
                    stt_provider=agent_row.stt_primary,
                    tts_provider=agent_row.tts_primary_voice,
                    agent=agent_row,
                )
            else:
                logger.info("[call=%s] LIVEKIT_TEST_CALL_ENDED agent=%s", call_id, agent_row.name)
            if usage_payload is not None and usage_snapshot.get("tenant_id") is not None:  # consumption saved to the database: never raises, bounded wait, after finalize on purpose
                with contextlib.suppress(Exception):
                    await asyncio.wait_for(
                        asyncio.to_thread(
                            call_usage_store.save_call_usage,
                            usage_id=call_id,
                            tenant_id=usage_snapshot["tenant_id"],
                            is_test=is_test,
                            direction=direction,
                            call_id=None if is_test else call_id,
                            test_user_id=_test_user_id_from_job_metadata(ctx.job.metadata) if is_test else None,
                            started_at=usage_started_at,
                            ended_at=datetime.now(timezone.utc),
                            agent_snapshot=usage_snapshot,
                            items=usage_payload["items"],
                            crosscheck_match=usage_payload["crosscheck_match"],
                        ),
                        timeout=10,
                    )
            if recording_egress_id is not None:
                with contextlib.suppress(Exception):
                    await stop_call_recording(recording_egress_id, call_id)
    finally:
        db.close()


def run() -> None:
    agents.cli.run_app(
        agents.WorkerOptions(
            entrypoint_fnc=entrypoint,
            prewarm_fnc=prewarm,
            agent_name=LIVEKIT_AGENT_NAME,
            # Defaults to 4 in production mode. Reduced to 1 for the current solo-testing phase —
            # real production evidence showed one prewarm process (pid 42) timing out and being
            # auto-killed/replaced while 4 processes warmed up simultaneously, on top of two
            # earlier findings of event-loop contention under this same 4-process load. Revisit
            # once call volume justifies more than one warm process standing by.
            num_idle_processes=1,
            ws_url=settings.livekit_url,
            api_key=settings.livekit_api_key,
            api_secret=settings.livekit_api_secret,
        )
    )


if __name__ == "__main__":
    run()

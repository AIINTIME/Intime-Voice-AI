"""Per-call in-memory state for the live conversation pipeline — one instance per WebSocket
connection, discarded when the call ends. `Call.transcript` is the durable copy (written
incrementally by app/services/conversation_turn.py), this is just the working state.
"""

import asyncio
import logging
import uuid
from dataclasses import dataclass, field
from enum import Enum

from app.models.agent import Agent

logger = logging.getLogger("call_session")


class CallState(str, Enum):
    """Explicit, loggable view of where a call currently is. Additive to the existing boolean
    flags below (greeting_in_progress, is_agent_speaking, turn_in_flight, utterance_started),
    which still gate real behavior — this enum doesn't replace them, it makes their combined
    meaning visible in logs as one value instead of having to reconstruct it by hand."""

    CONNECTED = "connected"
    GREETING_GENERATING = "greeting_generating"
    GREETING_PLAYING = "greeting_playing"
    LISTENING = "listening"
    USER_SPEAKING = "user_speaking"
    STT_PROCESSING = "stt_processing"
    KB_PROCESSING = "kb_processing"
    LLM_PROCESSING = "llm_processing"
    TTS_PROCESSING = "tts_processing"
    AGENT_SPEAKING = "agent_speaking"
    ENDING = "ending"
    COMPLETED = "completed"
    FAILED = "failed"


@dataclass
class CallSession:
    call_id: uuid.UUID
    agent: Agent | None
    stream_id: str | None = None
    inbound_sample_rate: int = 8000
    # From the linked Contact (if any) — used only for the narrow {{context.candidate_name}}/
    # {{context.caller_number}} substitution in conversation_turn.py, not a general template
    # system. None on ad-hoc test calls with no contact_id.
    contact_name: str | None = None
    contact_phone: str | None = None
    # Vobiz's own call identifier (Call.vobiz_call_uuid) — carried onto the session so
    # conversation_turn.py can hang up via the REST API (see vobiz.hangup_call) without an extra
    # DB round-trip when every TTS provider fails mid-call.
    vobiz_call_uuid: str | None = None

    state: CallState = CallState.CONNECTED

    history: list[dict] = field(default_factory=list)
    transcript_log: list[dict] = field(default_factory=list)

    audio_buffer: bytearray = field(default_factory=bytearray)
    utterance_started: bool = False
    first_speech_ts: float | None = None
    last_speech_ts: float | None = None
    # Proxy for "caller is dictating digits/words with pauses between them" — counts how many
    # times speech resumes after a brief pause within the current, still-open utterance. Used
    # by Agent.wait_for_more_input to extend endpointing tolerance instead of cutting them off.
    speech_segment_count: int = 0
    prev_frame_was_speech: bool = False

    turn_in_flight: bool = False
    is_agent_speaking: bool = False
    # True only while the greeting is actively playing (from the moment we start sending it until
    # Vobiz's playedStream confirms it finished). Barge-in is fully disabled during this window —
    # the greeting must always complete, regardless of what the customer says. See telephony.py.
    greeting_in_progress: bool = False
    # When greeting_in_progress was set — used as a timeout safety-net so a missing/delayed
    # playedStream confirmation from Vobiz can't leave a call silently deaf for its whole
    # duration. See settings.greeting_playback_timeout_s in telephony.py.
    greeting_started_at: float | None = None
    barge_speech_start_ts: float | None = None
    # The currently-running handle_turn() task, so a confirmed barge-in can cancel it directly
    # (stop LLM/TTS generation and outbound audio immediately) instead of only asking Vobiz to
    # stop playback of what's already been sent.
    current_turn_task: "asyncio.Task | None" = None
    # Last time we actually sent a playAudio frame — used for a short echo-suppression window
    # on inbound VAD right after, since there's no confirmed acoustic echo cancellation on this
    # media path and the agent's own voice can otherwise bleed back up the line.
    last_agent_audio_sent_at: float | None = None
    # When the agent's currently-queued audio is expected to actually FINISH playing on the
    # caller's line (monotonic clock) — distinct from last_agent_audio_sent_at, which only marks
    # when a chunk was sent (near-instant), not how long it takes to play out. The echo-
    # suppression window needs to stay open for the latter, not the former, or a multi-second
    # TTS sentence's own echo can false-trigger a barge-in partway through playback. See
    # conversation_turn._pcm_duration_s and its call sites.
    agent_audio_playing_until: float | None = None

    # The `name` of the checkpoint event we're currently waiting on a matching playedStream for
    # (e.g. "greeting_done", "turn_3_done") — only one playback is ever in flight at a time in
    # this single-call design, so a single pending name (not a queue/set) is enough to avoid a
    # stale/mismatched playedStream incorrectly clearing state for a different chunk.
    pending_checkpoint_name: str | None = None
    pending_checkpoint_started_at: float | None = None
    # Incremented once per finalized caller utterance — used to name that turn's completion
    # checkpoint uniquely (turn_<n>_done).
    turn_counter: int = 0

    # When the call last entered LISTENING with no speech yet detected — used by the
    # caller-silence reprompt/end-call logic in telephony.py. Reset on every real speech frame.
    listening_since: float | None = None
    consecutive_silence_timeouts: int = 0

    last_stt_provider: str | None = None
    last_llm_provider: str | None = None
    last_tts_provider: str | None = None

    # Whether this call's agent has any Knowledge Base collection attached — checked once (a
    # blocking Postgres query) on the first turn and cached here, instead of re-querying on
    # every single turn. None means "not checked yet".
    has_kb: bool | None = None

    # In-flight realtime STT stream for the utterance currently being spoken — started the
    # moment speech begins (see conversation_turn.maybe_start_stt_stream), fed frame-by-frame as
    # audio arrives, and drained in handle_turn once VAD fires "endpoint" instead of only
    # starting transcription then. None/None whenever no stream is active (e.g. the agent's STT
    # provider is batch-only) — that's the built-in fallback to today's exact behavior.
    stt_stream_task: "asyncio.Task | None" = None
    stt_stream_queue: "asyncio.Queue | None" = None
    stt_stream_provider_id: str | None = None
    stt_stream_finals: list = field(default_factory=list)

    # Set when a fatal in-call failure (e.g. every TTS provider failed) forces the call to end —
    # overrides finalize_call's normal "completed if any transcript exists" disposition logic.
    force_failed_disposition: bool = False


def transition_state(session: CallSession, new_state: CallState) -> None:
    old = session.state
    session.state = new_state
    if old != new_state:
        logger.info("[call=%s] STATE %s -> %s", session.call_id, old.value, new_state.value)

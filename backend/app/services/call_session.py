"""Per-call in-memory state for the live conversation pipeline — one instance per WebSocket
connection, discarded when the call ends. `Call.transcript` is the durable copy (written
incrementally by app/services/conversation_turn.py), this is just the working state.
"""

import asyncio
import uuid
from dataclasses import dataclass, field

from app.models.agent import Agent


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
    barge_speech_start_ts: float | None = None
    # The currently-running handle_turn() task, so a confirmed barge-in can cancel it directly
    # (stop LLM/TTS generation and outbound audio immediately) instead of only asking Vobiz to
    # stop playback of what's already been sent.
    current_turn_task: "asyncio.Task | None" = None
    # Last time we actually sent a playAudio frame — used for a short echo-suppression window
    # on inbound VAD right after, as a secondary guard alongside the real AEC below.
    last_agent_audio_sent_at: float | None = None

    # Real AEC (see app/services/aec.py) — lazily created off the first inbound "media" frame's
    # actual byte length, since Speex needs a fixed frame_size and Vobiz's chunking isn't
    # documented. aec_frame_size is in samples (not bytes).
    echo_canceller: object | None = None
    aec_frame_size: int | None = None
    # Rolling buffer of recently-sent outbound audio, already resampled down to
    # inbound_sample_rate — the AEC "reference" signal. Trimmed from the front as it's consumed
    # so it can't grow unbounded across a long agent turn.
    reference_buffer: bytearray = field(default_factory=bytearray)

    last_stt_provider: str | None = None
    last_llm_provider: str | None = None
    last_tts_provider: str | None = None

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
    # When greeting_in_progress was set — used as a timeout safety-net so a missing/delayed
    # playedStream confirmation from Vobiz can't leave a call silently deaf for its whole
    # duration. See GREETING_TIMEOUT_S in telephony.py.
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

    last_stt_provider: str | None = None
    last_llm_provider: str | None = None
    last_tts_provider: str | None = None

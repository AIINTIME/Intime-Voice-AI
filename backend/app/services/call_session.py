"""Per-call in-memory state for the live conversation pipeline — one instance per WebSocket
connection, discarded when the call ends. `Call.transcript` is the durable copy (written
incrementally by app/services/conversation_turn.py), this is just the working state.
"""

import uuid
from dataclasses import dataclass, field

from app.models.agent import Agent


@dataclass
class CallSession:
    call_id: uuid.UUID
    agent: Agent | None
    stream_id: str | None = None
    inbound_sample_rate: int = 8000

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
    barge_speech_start_ts: float | None = None

    last_stt_provider: str | None = None
    last_llm_provider: str | None = None
    last_tts_provider: str | None = None

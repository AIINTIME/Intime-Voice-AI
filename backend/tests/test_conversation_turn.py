"""Unit tests for the turn-orchestration failure/recovery paths added by the single-active-call
stabilization work (see PLAN.md). These deliberately avoid touching a real database or real
STT/LLM/TTS providers — every external call is monkeypatched — so they run anywhere, fast.

Scenarios NOT covered here because they require a live Vobiz call (see the stabilization plan's
"Tests" section for the manual procedure): normal successful call, fast-answer race, caller
speaking immediately after the greeting checkpoint, and Vobiz never sending "start".
"""

import asyncio
import time
import uuid

import pytest

from app.config import settings
from app.models.agent import Agent
from app.services import conversation_turn as ct
from app.services.call_session import CallSession, CallState


class FakeWebSocket:
    def __init__(self):
        self.sent: list[dict] = []
        self.closed = False

    async def send_json(self, data):
        self.sent.append(data)

    async def close(self):
        self.closed = True


class FakeLLMProvider:
    def __init__(self, deltas=None, raise_exc=None):
        self.deltas = deltas or []
        self.raise_exc = raise_exc

    async def generate_reply_stream(self, **kwargs):
        if self.raise_exc:
            raise self.raise_exc
        for d in self.deltas:
            yield d


class FakeTTSProvider:
    def __init__(self, chunks=None, raise_exc=None):
        self.chunks = chunks or []
        self.raise_exc = raise_exc

    async def synthesize_stream(self, text, voice=None, output_format="pcm"):
        if self.raise_exc:
            raise self.raise_exc
        for c in self.chunks:
            yield c


def make_agent(**overrides):
    defaults = dict(
        id=uuid.uuid4(),
        system_prompt="You are a helpful assistant.",
        guardrails=None,
        llm_primary="fake-llm",
        llm_fallback=None,
        temperature=0.3,
        max_tokens=512,
        stt_primary="fake-stt",
        stt_fallback=None,
        stt_language=None,
        tts_primary_voice="fake-tts",
        tts_fallback_voice=None,
        welcome_message=None,
    )
    defaults.update(overrides)
    return Agent(**defaults)


def make_session(agent):
    session = CallSession(call_id=uuid.uuid4(), agent=agent)
    session.stream_id = "stream-1"
    return session


@pytest.fixture(autouse=True)
def _no_db_side_effects(monkeypatch):
    # KB retrieval and transcript persistence both touch a real DB — irrelevant to what these
    # tests are checking (turn-orchestration failure/recovery behavior), so bypass them.
    monkeypatch.setattr(ct, "_agent_has_kb", lambda agent_id, call_id=None: False)
    monkeypatch.setattr(ct, "_retrieve_kb_context", lambda query, call_id=None: ("", 0))
    monkeypatch.setattr(ct, "_persist_transcript", lambda call_id, transcript_log: None)


async def test_stt_total_failure_speaks_recovery_not_silence(monkeypatch):
    """Was: `if not transcript: return` — a silent drop with no caller-facing feedback at all."""
    agent = make_agent()
    session = make_session(agent)
    ws = FakeWebSocket()

    monkeypatch.setattr(ct, "_transcribe", lambda agent, wav_bytes, call_id=None: (None, None))
    monkeypatch.setattr(ct, "synthesize_speech", lambda agent, text: (b"audio-bytes", "fake-tts"))

    await ct.handle_turn(session, ws, b"\x00\x00" * 100)

    checkpoints = [m for m in ws.sent if m.get("event") == "checkpoint"]
    assert checkpoints, "STT total failure must speak a recovery message, not return silently"
    assert checkpoints[0]["name"] == "turn_1_stt_retry_done"
    assert session.is_agent_speaking is True
    assert session.pending_checkpoint_name == "turn_1_stt_retry_done"
    assert session.transcript_log[-1]["content"] == ct.STT_RETRY_MESSAGE
    assert session.turn_in_flight is False


async def test_stt_timeout_speaks_recovery(monkeypatch):
    agent = make_agent()
    session = make_session(agent)
    ws = FakeWebSocket()
    monkeypatch.setattr(settings, "stt_timeout_s", 0.05)

    def slow_transcribe(agent, wav_bytes, call_id=None):
        time.sleep(0.2)
        return "too late", "fake-stt"

    monkeypatch.setattr(ct, "_transcribe", slow_transcribe)
    monkeypatch.setattr(ct, "synthesize_speech", lambda agent, text: (b"audio-bytes", "fake-tts"))

    await ct.handle_turn(session, ws, b"\x00\x00" * 100)

    checkpoints = [m for m in ws.sent if m.get("event") == "checkpoint"]
    assert checkpoints and checkpoints[0]["name"] == "turn_1_stt_timeout_done"


async def test_llm_empty_response_is_actually_spoken(monkeypatch):
    """Was: FALLBACK_REPLY written into the transcript but TTS already ran on zero chunks —
    never actually spoken. Must now be synthesized and played."""
    agent = make_agent()
    session = make_session(agent)
    ws = FakeWebSocket()

    monkeypatch.setattr(ct, "_transcribe", lambda agent, wav_bytes, call_id=None: ("hello", "fake-stt"))
    monkeypatch.setattr(ct, "synthesize_speech", lambda agent, text: (b"audio-bytes", "fake-tts"))
    monkeypatch.setattr(ct, "get_llm_provider", lambda provider_id: FakeLLMProvider(deltas=[]))
    monkeypatch.setattr(ct, "get_tts_provider", lambda provider_id: FakeTTSProvider(chunks=[]))

    await ct.handle_turn(session, ws, b"\x00\x00" * 100)

    checkpoints = [m for m in ws.sent if m.get("event") == "checkpoint"]
    assert checkpoints and checkpoints[-1]["name"] == "turn_1_fallback_done"
    assert any(e.get("content") == ct.FALLBACK_REPLY for e in session.transcript_log)
    assert session.force_failed_disposition is False


async def test_total_tts_failure_hangs_up_instead_of_going_silent(monkeypatch):
    """LLM produced real text, but every TTS provider failed to synthesize any of it — distinct
    from the empty-LLM case: nothing can be spoken, so the call must be ended via the real Vobiz
    hangup endpoint (keepCallAlive="true" means closing the socket alone would just leave the
    caller connected to dead air)."""
    agent = make_agent()
    session = make_session(agent)
    session.vobiz_call_uuid = "vobiz-call-123"
    ws = FakeWebSocket()

    monkeypatch.setattr(ct, "_transcribe", lambda agent, wav_bytes, call_id=None: ("hello", "fake-stt"))
    monkeypatch.setattr(ct, "get_llm_provider", lambda provider_id: FakeLLMProvider(deltas=["Hello there."]))
    monkeypatch.setattr(ct, "get_tts_provider", lambda provider_id: FakeTTSProvider(chunks=[]))

    hangup_calls = []
    monkeypatch.setattr(ct.vobiz, "hangup_call", lambda call_uuid: hangup_calls.append(call_uuid))

    await ct.handle_turn(session, ws, b"\x00\x00" * 100)

    assert session.force_failed_disposition is True
    assert session.state == CallState.ENDING
    assert hangup_calls == ["vobiz-call-123"]
    assert ws.closed is True
    assert any(e.get("tts_failed") for e in session.transcript_log)


async def test_end_call_via_vobiz_without_uuid_is_a_safe_noop(monkeypatch):
    agent = make_agent()
    session = make_session(agent)
    session.vobiz_call_uuid = None
    called = []
    monkeypatch.setattr(ct.vobiz, "hangup_call", lambda call_uuid: called.append(call_uuid))

    ct.end_call_via_vobiz(session)  # must not raise

    assert called == []


async def test_speak_recovery_message_when_tts_also_fails_does_not_crash(monkeypatch):
    agent = make_agent()
    session = make_session(agent)
    ws = FakeWebSocket()
    monkeypatch.setattr(ct, "synthesize_speech", lambda agent, text: (None, None))

    await ct.speak_recovery_message(session, ws, agent, "are you there?", "silence_prompt_done")

    assert ws.sent == []
    assert session.is_agent_speaking is False
    assert session.transcript_log[-1]["content"] == "are you there?"


async def test_llm_timeout_falls_back_to_second_provider(monkeypatch):
    agent = make_agent(llm_fallback="fake-llm-2")
    session = make_session(agent)
    ws = FakeWebSocket()
    monkeypatch.setattr(settings, "llm_timeout_s", 0.05)

    async def hung_stream(**kwargs):
        await asyncio.sleep(0.2)
        yield "unreachable"

    providers = {"fake-llm": FakeLLMProvider(deltas=[]), "fake-llm-2": FakeLLMProvider(deltas=["ok"])}
    providers["fake-llm"].generate_reply_stream = hung_stream

    monkeypatch.setattr(ct, "_transcribe", lambda agent, wav_bytes, call_id=None: ("hello", "fake-stt"))
    monkeypatch.setattr(ct, "get_llm_provider", lambda provider_id: providers[provider_id])
    monkeypatch.setattr(ct, "get_tts_provider", lambda provider_id: FakeTTSProvider(chunks=[b"\x00\x01"]))

    await ct.handle_turn(session, ws, b"\x00\x00" * 100)

    assert session.last_llm_provider == "fake-llm-2"
    checkpoints = [m for m in ws.sent if m.get("event") == "checkpoint"]
    assert checkpoints and checkpoints[-1]["name"] == "turn_1_done"

"""Greeting audio (PRD §3.43): cache keys, static-vs-variable rule, fail-open synthesis, and the
pickup path never waiting on a slow synthesis. Mock-based: no TTS vendor, no S3."""

import asyncio
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
from livekit import rtc

from app.livekit import greeting_audio as ga

agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")


def _row(**o):
    base = dict(
        welcome_message="Namaskar, HIT Admissions.", system_prompt="x", tts_primary_voice="inworld-tts-1",
        tts_primary_voice_id="Ashley", tts_speaking_rate=1.0, tts_temperature=1.0, tts_emotions=[],
        tts_fallback_language=None, primary_language="Hindi", languages=[], stt_language=None,
    )
    base.update(o)
    return SimpleNamespace(**base)


def _frame(n=2400):
    return rtc.AudioFrame(data=b"\x01\x00" * n, sample_rate=24000, num_channels=1, samples_per_channel=n)


class FakeStream:
    def __init__(self, frame):
        self.frame = frame

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def collect(self):
        return self.frame


class FakeTTS:
    def __init__(self, frame=None, delay=0.0, fail=False):
        self.frame, self.delay, self.fail, self.calls = frame or _frame(), delay, fail, []

    def synthesize(self, text):
        self.calls.append(text)
        if self.fail:
            raise RuntimeError("tts down")
        return FakeStream(self.frame)


@pytest.fixture(autouse=True)
def _clean_lru(monkeypatch):
    # The Redis tier is off for every test unless a test installs a fake client (see FakeRedis below).
    monkeypatch.setattr(ga.settings, "greeting_redis_cache_enabled", False)
    ga._redis_client, ga._redis_down_until = None, 0.0
    ga._lru.clear()
    yield
    ga._lru.clear()
    ga._redis_client, ga._redis_down_until = None, 0.0


# ---------- cache key ----------

def test_key_changes_with_text_voice_provider_language_and_tuning():
    base = ga.cache_key_for_agent(_row(), "Hello", "hindi")
    assert base == ga.cache_key_for_agent(_row(), "Hello", "hindi")
    assert base != ga.cache_key_for_agent(_row(), "Hello!", "hindi")
    assert base != ga.cache_key_for_agent(_row(tts_primary_voice_id="Other"), "Hello", "hindi")
    assert base != ga.cache_key_for_agent(_row(tts_primary_voice="openai-tts"), "Hello", "hindi")
    assert base != ga.cache_key_for_agent(_row(), "Hello", "bengali")
    assert base != ga.cache_key_for_agent(_row(tts_speaking_rate=1.2), "Hello", "hindi")


def test_key_changes_when_a_pinned_model_changes():
    base = ga.cache_key_for_agent(_row(), "Hello", "hindi")
    with patch.object(ga.tts_models, "INWORLD_MODEL", "inworld-tts-9"):
        assert ga.cache_key_for_agent(_row(), "Hello", "hindi") != base


def test_key_changes_when_the_pronunciation_dictionary_changes():
    base = ga.cache_key_for_agent(_row(), "Hello", "hindi")
    with patch.object(ga.tts_normalizer, "dictionary_fingerprint", return_value="different"):
        assert ga.cache_key_for_agent(_row(), "Hello", "hindi") != base


def test_only_static_greetings_without_variables_are_cacheable():
    assert ga.is_static_greeting("Namaskar, HIT Admissions.")
    assert not ga.is_static_greeting("Hello {{context.candidate_name}}")
    assert not ga.is_static_greeting("")
    assert not ga.is_static_greeting(None)  # LLM-written opening line


# ---------- wav round trip ----------

def test_wav_round_trip_preserves_audio():
    f = _frame(4800)
    frames = ga.wav_to_frames(ga.frame_to_wav(f))
    assert sum(fr.samples_per_channel for fr in frames) == 4800
    assert frames[0].sample_rate == 24000 and frames[0].num_channels == 1
    assert b"".join(bytes(fr.data) for fr in frames) == bytes(f.data)


# ---------- prepare_greeting ----------

def test_static_greeting_is_synthesized_once_then_served_from_cache():
    tts = FakeTTS()
    row = _row()
    with patch.object(ga.s3_storage, "is_configured", return_value=False):
        first = asyncio.run(ga.prepare_greeting(tts, row.welcome_message, agent_row=row, language="hindi", cacheable=True, call_id="c1"))
        second = asyncio.run(ga.prepare_greeting(tts, row.welcome_message, agent_row=row, language="hindi", cacheable=True, call_id="c2"))
    assert first and second
    assert len(tts.calls) == 1  # second call was a cache hit


def test_s3_cache_is_read_and_written_off_the_event_loop():
    tts = FakeTTS()
    row = _row()
    store: dict[str, bytes] = {}
    with patch.object(ga.s3_storage, "is_configured", return_value=True), \
         patch.object(ga.s3_storage, "get_greeting_audio", side_effect=lambda k: store.get(k)), \
         patch.object(ga.s3_storage, "put_greeting_audio", side_effect=lambda k, d: store.__setitem__(k, d)):
        asyncio.run(ga.prepare_greeting(tts, "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
        assert len(store) == 1 and next(iter(store)).startswith("voiceai-greeting-cache/")
        ga._lru.clear()  # a fresh worker process: only S3 has it
        asyncio.run(ga.prepare_greeting(tts, "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
    assert len(tts.calls) == 1


def test_variable_or_generated_greetings_are_never_cached():
    tts = FakeTTS()
    row = _row()
    with patch.object(ga.s3_storage, "is_configured", return_value=True), \
         patch.object(ga.s3_storage, "put_greeting_audio") as put, \
         patch.object(ga.s3_storage, "get_greeting_audio", return_value=None) as get:
        asyncio.run(ga.prepare_greeting(tts, "Hello Ravi", agent_row=row, language="hindi", cacheable=False, call_id="c"))
        asyncio.run(ga.prepare_greeting(tts, "Hello Ravi", agent_row=row, language="hindi", cacheable=False, call_id="c"))
    put.assert_not_called()
    get.assert_not_called()
    assert len(tts.calls) == 2  # synthesized for each call


def test_cache_disabled_flag_skips_the_cache_but_still_synthesizes():
    tts = FakeTTS()
    row = _row()
    with patch.object(ga.settings, "greeting_cache_enabled", False), \
         patch.object(ga.s3_storage, "is_configured", return_value=False):
        asyncio.run(ga.prepare_greeting(tts, "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
        asyncio.run(ga.prepare_greeting(tts, "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
    assert len(tts.calls) == 2


def test_synthesis_failure_returns_none_so_the_caller_speaks_normally():
    row = _row()
    with patch.object(ga.s3_storage, "is_configured", return_value=False):  # never touch real S3 in tests
        out = asyncio.run(ga.prepare_greeting(FakeTTS(fail=True), "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
    assert out is None


def test_greeting_is_normalized_before_synthesis():
    tts = FakeTTS()
    row = _row()
    with patch.object(ga.s3_storage, "is_configured", return_value=False):
        asyncio.run(ga.prepare_greeting(tts, "Fee ₹5,000", agent_row=row, language="english", cacheable=False, call_id="c"))
    assert tts.calls == ["Fee five thousand rupees"]


# ---------- the pickup path ----------

class FakeSession:
    def __init__(self):
        self.said = []

    def say(self, text, **kw):
        self.said.append((text, kw))
        handle = MagicMock()
        handle.wait_for_playout = AsyncMock()
        return handle


def test_ready_prepared_audio_is_played_directly():
    async def go():
        frames = ga.wav_to_frames(ga.frame_to_wav(_frame()))
        prepared = asyncio.get_running_loop().create_future()
        prepared.set_result(("Namaskar", frames))
        session = FakeSession()
        text = await agent_session.speak_protected_greeting(session, _row(), "c", prepared=prepared)
        return text, session

    text, session = asyncio.run(go())
    assert text == "Namaskar"
    assert "audio" in session.said[0][1] and session.said[0][1]["allow_interruptions"] is False


def test_slow_synthesis_is_never_awaited_the_greeting_is_spoken_normally():
    async def slow():
        await asyncio.sleep(30)
        return ("late", [])

    async def go():
        prepared = asyncio.create_task(slow())
        session = FakeSession()
        started = asyncio.get_running_loop().time()
        with patch.object(agent_session, "resolve_greeting_text", AsyncMock(return_value="Namaskar")):
            text = await agent_session.speak_protected_greeting(
                session, _row(welcome_message=None), "c", prepared=prepared, prepared_grace_s=0.05
            )
        return text, session, asyncio.get_running_loop().time() - started, prepared

    text, session, elapsed, prepared = asyncio.run(go())
    assert text == "Namaskar" and "audio" not in session.said[0][1]
    assert elapsed < 1.0


def test_failed_prepare_falls_back_to_normal_speech():
    async def go():
        async def boom():
            raise RuntimeError("x")

        prepared = asyncio.create_task(boom())
        await asyncio.sleep(0)
        session = FakeSession()
        with patch.object(agent_session, "resolve_greeting_text", AsyncMock(return_value="Namaskar")):
            text = await agent_session.speak_protected_greeting(session, _row(), "c", prepared=prepared)
        return text, session

    text, session = asyncio.run(go())
    assert text == "Namaskar" and "audio" not in session.said[0][1]


def test_no_prepared_task_behaves_exactly_like_before():
    async def go():
        session = FakeSession()
        with patch.object(agent_session, "resolve_greeting_text", AsyncMock(return_value="Namaskar")):
            return await agent_session.speak_protected_greeting(session, _row(), "c"), session

    text, session = asyncio.run(go())
    assert text == "Namaskar" and session.said == [("Namaskar", {"allow_interruptions": False})]


def test_say_audio_failure_falls_back_to_plain_say():
    async def go():
        class Flaky(FakeSession):
            def say(self, text, **kw):
                if "audio" in kw:
                    raise RuntimeError("no audio")
                return super().say(text, **kw)

        frames = ga.wav_to_frames(ga.frame_to_wav(_frame()))
        prepared = asyncio.get_running_loop().create_future()
        prepared.set_result(("Namaskar", frames))
        session = Flaky()
        await agent_session.speak_protected_greeting(session, _row(), "c", prepared=prepared)
        return session

    session = asyncio.run(go())
    assert session.said == [("Namaskar", {"allow_interruptions": False})]


# ---------- waiting for the callee to answer ----------

class FakeParticipant:
    def __init__(self, attrs):
        self.attributes = attrs
        self.kind = rtc.ParticipantKind.PARTICIPANT_KIND_SIP


class FakeRoom:
    def __init__(self, participants):
        self.remote_participants = {str(i): p for i, p in enumerate(participants)}
        self.handlers: dict[str, list] = {}

    def on(self, name, cb):
        self.handlers.setdefault(name, []).append(cb)

    def off(self, name, cb):
        if cb in self.handlers.get(name, []):
            self.handlers[name].remove(cb)

    def fire(self, name, *args):
        for cb in list(self.handlers.get(name, [])):
            cb(*args)


def test_no_sip_participant_or_no_status_attribute_means_do_not_wait():
    assert asyncio.run(ga.wait_for_callee_answer(FakeRoom([]), 5)) is True
    assert asyncio.run(ga.wait_for_callee_answer(FakeRoom([FakeParticipant({})]), 5)) is True


def test_already_active_returns_at_once():
    room = FakeRoom([FakeParticipant({"sip.callStatus": "active"})])
    assert asyncio.run(ga.wait_for_callee_answer(room, 5)) is True


def test_waits_until_the_call_becomes_active():
    async def go():
        p = FakeParticipant({"sip.callStatus": "ringing"})
        room = FakeRoom([p])
        task = asyncio.create_task(ga.wait_for_callee_answer(room, 5))
        await asyncio.sleep(0.05)
        assert not task.done()
        p.attributes["sip.callStatus"] = "active"
        room.fire("participant_attributes_changed", {"sip.callStatus": "active"}, p)
        return await task

    assert asyncio.run(go()) is True


def test_times_out_instead_of_waiting_forever():
    room = FakeRoom([FakeParticipant({"sip.callStatus": "dialing"})])
    assert asyncio.run(ga.wait_for_callee_answer(room, 0.1)) is False


# ---------- shared Redis tier ----------

class FakeRedis:
    def __init__(self, fail=False):
        self.store, self.ttls, self.fail = {}, {}, fail

    async def get(self, k):
        if self.fail:
            raise ConnectionError("redis down")
        return self.store.get(k)

    async def set(self, k, v, ex=None):
        if self.fail:
            raise ConnectionError("redis down")
        self.store[k], self.ttls[k] = v, ex


def _use_redis(monkeypatch, client):
    monkeypatch.setattr(ga.settings, "greeting_redis_cache_enabled", True)
    monkeypatch.setattr(ga, "_get_redis", lambda: client if time.monotonic() >= ga._redis_down_until else None)


def test_redis_is_filled_on_synthesis_and_serves_a_fresh_worker_without_s3(monkeypatch):
    fake, tts, row = FakeRedis(), FakeTTS(), _row()
    _use_redis(monkeypatch, fake)
    with patch.object(ga.s3_storage, "is_configured", return_value=False):
        asyncio.run(ga.prepare_greeting(tts, "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
        assert len(fake.store) == 1
        redis_key = next(iter(fake.store))
        assert redis_key.startswith("voiceai:greeting:") and "Hi" not in redis_key  # a hash, never the greeting text
        assert fake.ttls[redis_key] == ga.settings.greeting_redis_ttl_s
        ga._lru.clear()  # a fresh worker process: only Redis has it
        frames = asyncio.run(ga.prepare_greeting(tts, "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
    assert frames and len(tts.calls) == 1


def test_an_s3_hit_is_copied_up_into_redis(monkeypatch):
    fake, row = FakeRedis(), _row()
    _use_redis(monkeypatch, fake)
    wav = ga.frame_to_wav(_frame())
    key = ga.cache_key_for_agent(row, "Hi", "hindi")
    with patch.object(ga.s3_storage, "is_configured", return_value=True),          patch.object(ga.s3_storage, "get_greeting_audio", return_value=wav):
        assert asyncio.run(ga.get_cached_wav(key)) == wav
    assert fake.store[f"voiceai:greeting:{key}"] == wav


def test_a_dead_redis_fails_open_and_cools_down(monkeypatch):
    fake, tts, row = FakeRedis(fail=True), FakeTTS(), _row()
    _use_redis(monkeypatch, fake)
    with patch.object(ga.s3_storage, "is_configured", return_value=False):
        frames = asyncio.run(ga.prepare_greeting(tts, "Hi", agent_row=row, language="hindi", cacheable=True, call_id="c"))
    assert frames  # the greeting still came back, synthesized live
    assert ga._redis_down_until > time.monotonic()  # the tier is skipped until the cool-down ends
    assert asyncio.run(ga._redis_get("anything")) is None


def test_an_oversized_greeting_stays_out_of_redis(monkeypatch):
    fake = FakeRedis()
    _use_redis(monkeypatch, fake)
    monkeypatch.setattr(ga.settings, "greeting_redis_max_bytes", 10)
    asyncio.run(ga._redis_put("k", b"x" * 11))
    assert fake.store == {}


def test_redis_tier_is_off_when_the_switch_is_off():
    assert ga._get_redis() is None

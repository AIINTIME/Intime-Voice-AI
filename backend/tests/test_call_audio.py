"""H12: the per-call handle H17 uses (CallAudio), fixed-line registry, script version and synth adapter (written before the code)."""

from __future__ import annotations

import asyncio
import logging
from types import SimpleNamespace

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
from livekit import rtc

from app.config import settings
from app.tts import call_audio
from app.tts.audio_cache import AudioCache
from app.tts.call_audio import (
    CallAudio,
    clear_line_providers,
    fixed_lines_for_agent,
    make_synthesizer,
    register_line_provider,
    script_version_for,
    start_call_audio,
)
from app.tts.clip_crypto import ClipCrypto
from tests.audio_cache_fakes import FakeKeyMap, FakeStorage, fake_wav

TENANT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setattr(settings, "pii_encryption_master_key", "unit-test-master-key-not-a-secret")
    monkeypatch.setattr(settings, "audio_cache_enabled", True)
    clear_line_providers()
    call_audio._prerendered.clear()
    yield
    clear_line_providers()
    call_audio._prerendered.clear()


def _row(**o):
    base = dict(
        id="agent-1", tenant_id=TENANT, primary_language="Hindi", languages=[], stt_language=None,
        formality_level="medium", verbosity_level="low", thinking_phrases_enabled=True, thinking_phrases_custom=[],
        tts_primary_voice="inworld-tts-1", tts_primary_voice_id="Ashley", tts_speaking_rate=1.0, tts_temperature=1.0,
        tts_emotions=[], tts_fallback_language=None, tts_style_note=None, expressive_enabled=False,
    )
    base.update(o)
    return SimpleNamespace(**base)


def _frame(n=2400):
    return rtc.AudioFrame(data=b"\x01\x00" * n, sample_rate=24000, num_channels=1, samples_per_channel=n)


class _Stream:
    def __init__(self, frame):
        self.frame = frame

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def collect(self):
        return self.frame


class FakeTTS:
    sample_rate = 24000

    def __init__(self, fail=False):
        self.calls, self.fail = [], fail

    def synthesize(self, text):
        self.calls.append(text)
        if self.fail:
            raise RuntimeError("tts down")
        return _Stream(_frame())


def _cache(synth=None, **kw):
    return AudioCache(
        storage=FakeStorage(), fixed_storage=FakeStorage(), keymap=FakeKeyMap(), crypto=ClipCrypto(), synth=synth, **kw
    )


# ---- fixed-line registry ----------------------------------------------------------------------------------------
def test_filler_lines_come_from_the_agents_thinking_phrase_tier():
    lines = fixed_lines_for_agent(_row())
    assert set(lines) == {"hindi"} and lines["hindi"]
    from app.livekit import thinking_phrases as tp

    assert lines["hindi"] == list(tp.BANK["hindi"]["medium"][0])  # verbosity low -> short tier


def test_custom_thinking_phrases_win():
    lines = fixed_lines_for_agent(_row(thinking_phrases_custom=["Ek minute, main check karti hoon", " "]))
    assert lines == {"hindi": ["Ek minute, main check karti hoon"]}


def test_no_filler_lines_when_thinking_phrases_are_off():
    assert fixed_lines_for_agent(_row(thinking_phrases_enabled=False)) == {}


def test_language_with_no_bank_gives_no_lines():
    assert fixed_lines_for_agent(_row(primary_language="Klingon")) == {}


def test_registered_provider_lines_are_added_and_deduplicated():
    register_line_provider(lambda row: {"hindi": ["haan ji", "haan ji"], "bengali": ["ঠিক আছে"]})
    lines = fixed_lines_for_agent(_row(thinking_phrases_enabled=False))
    assert lines == {"hindi": ["haan ji"], "bengali": ["ঠিক আছে"]}


def test_a_failing_provider_is_ignored():
    def boom(row):
        raise RuntimeError("x")

    register_line_provider(boom)
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    assert fixed_lines_for_agent(_row(thinking_phrases_enabled=False)) == {"hindi": ["haan ji"]}


# ---- script version ----------------------------------------------------------------------------------------------
def test_script_version_is_stable_order_insensitive_and_changes_with_content():
    a = script_version_for({"hindi": ["x", "y"], "bengali": ["z"]})
    assert a == script_version_for({"bengali": ["z"], "hindi": ["y", "x"]})
    assert a != script_version_for({"hindi": ["x", "y2"], "bengali": ["z"]})
    assert a.startswith("sv1:")


# ---- synth adapter -------------------------------------------------------------------------------------------------
async def test_synthesizer_returns_wav_bytes_and_passes_language():
    tts = FakeTTS()
    synth = make_synthesizer(tts)
    wav = await synth("haan ji", language="hindi", voice="ignored", sample_rate=0)
    assert wav is not None and wav[:4] == b"RIFF"
    assert tts.calls  # synthesized with the agent's own TTS object


async def test_synthesizer_returns_none_on_tts_failure():
    synth = make_synthesizer(FakeTTS(fail=True))
    assert await synth("haan ji", language="hindi", voice="v", sample_rate=0) is None


# ---- start_call_audio gating --------------------------------------------------------------------------------------
async def test_returns_none_when_flag_is_off(monkeypatch):
    monkeypatch.setattr(settings, "audio_cache_enabled", False)
    assert start_call_audio(_row(), FakeTTS(), "c1", cache=_cache()) is None


async def test_returns_none_without_a_cache():
    assert start_call_audio(_row(), FakeTTS(), "c1", cache=None) is None


async def test_returns_none_without_tenant_or_tts_or_sample_rate():
    cache = _cache()
    assert start_call_audio(_row(tenant_id=None), FakeTTS(), "c1", cache=cache) is None
    assert start_call_audio(_row(), None, "c1", cache=cache) is None
    no_rate = FakeTTS()
    del FakeTTS.sample_rate
    try:
        assert start_call_audio(_row(), no_rate, "c1", cache=cache) is None
    finally:
        FakeTTS.sample_rate = 24000


# ---- the handle ------------------------------------------------------------------------------------------------------
async def test_background_prerender_then_get_returns_the_clip():
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    tts = FakeTTS()
    ca = start_call_audio(_row(), tts, "c1", cache=_cache(), synth=make_synthesizer(tts))
    assert isinstance(ca, CallAudio)
    await ca.ready()
    clip = await ca.get("haan ji", "hi")  # "hi" resolves to the "hindi" bank key
    assert clip is not None and clip[:4] == b"RIFF"


async def test_get_is_lookup_only_and_never_waits_for_tts():
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    tts = FakeTTS()
    ca = start_call_audio(_row(), tts, "c1", cache=_cache(), synth=make_synthesizer(tts), prerender=False)
    assert await ca.get("haan ji", "hindi") is None
    assert tts.calls == []  # a miss never synthesizes in the lookup


async def test_get_with_unknown_language_returns_none():
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    tts = FakeTTS()
    ca = start_call_audio(_row(), tts, "c1", cache=_cache(), synth=make_synthesizer(tts))
    await ca.ready()
    assert await ca.get("haan ji", "klingon") is None


async def test_get_with_no_language_uses_the_agents_language():
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    tts = FakeTTS()
    ca = start_call_audio(_row(), tts, "c1", cache=_cache(), synth=make_synthesizer(tts))
    await ca.ready()
    assert await ca.get("haan ji") is not None


async def test_prerender_runs_once_per_process_for_the_same_script():
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    tts = FakeTTS()
    cache = _cache()
    for call in ("c1", "c2", "c3"):
        ca = start_call_audio(_row(thinking_phrases_enabled=False), tts, call, cache=cache, synth=make_synthesizer(tts))
        await ca.ready()
    assert len(tts.calls) == 1


async def test_changed_line_changes_script_version_and_renders_again():
    tts = FakeTTS()
    cache = _cache()
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    row = _row(thinking_phrases_enabled=False)
    await start_call_audio(row, tts, "c1", cache=cache, synth=make_synthesizer(tts)).ready()
    clear_line_providers()
    register_line_provider(lambda row: {"hindi": ["haan ji", "theek hai"]})
    await start_call_audio(row, tts, "c2", cache=cache, synth=make_synthesizer(tts)).ready()
    assert len(tts.calls) == 3  # haan ji, then both lines of the new version


async def test_lexicon_version_is_part_of_the_voice():
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    tts = FakeTTS()
    cache = _cache()
    one = start_call_audio(_row(), tts, "c1", cache=cache, synth=make_synthesizer(tts), lexicon_version="v1")
    two = start_call_audio(_row(), tts, "c2", cache=cache, synth=make_synthesizer(tts), lexicon_version="v2")
    assert one.voice != two.voice


async def test_uncacheable_registered_lines_are_skipped_not_rendered(caplog):
    caplog.set_level(logging.INFO)
    register_line_provider(lambda row: {"hindi": ["haan ji", "Price is 65 lakh"]})
    tts = FakeTTS()
    ca = start_call_audio(_row(), tts, "c1", cache=_cache(), synth=make_synthesizer(tts))
    await ca.ready()
    assert all("65 lakh" not in c for c in tts.calls)
    joined = " ".join(r.getMessage() for r in caplog.records)
    assert "65 lakh" not in joined  # skipped lines are reported by count and index, never by text


async def test_finish_logs_the_call_summary_and_cancels_background_work(caplog):
    caplog.set_level(logging.INFO, logger="audio_cache")
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    tts = FakeTTS()
    ca = start_call_audio(_row(), tts, "c1", cache=_cache(), synth=make_synthesizer(tts))
    await ca.ready()
    await ca.get("haan ji", "hindi")
    summary = ca.finish()
    assert summary["cached_chars"] == len("haan ji")
    assert [r for r in caplog.records if "AUDIO_CACHE_CALL_SUMMARY" in r.getMessage()]


async def test_a_failing_prerender_never_raises():
    register_line_provider(lambda row: {"hindi": ["haan ji"]})
    ca = start_call_audio(_row(), FakeTTS(fail=True), "c1", cache=_cache(), synth=make_synthesizer(FakeTTS(fail=True)))
    await ca.ready()  # must not raise
    assert await ca.get("haan ji", "hindi") is None

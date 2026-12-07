"""H12: voice_fingerprint. Any change that alters how a cached line sounds must change the fingerprint (written before the code)."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")

from app.config import settings
from app.livekit import tts_normalizer
from app.providers.tts import models as tts_models
from app.tts.voice_fingerprint import voice_fingerprint


def _row(**o):
    base = dict(
        tts_primary_voice="inworld-tts-1",
        tts_primary_voice_id="Ashley-voice-id-7",
        tts_speaking_rate=1.0,
        tts_temperature=1.0,
        tts_emotions=[],
        tts_fallback_language=None,
        tts_style_note=None,
        expressive_enabled=False,
    )
    base.update(o)
    return SimpleNamespace(**base)


def test_format_and_stability():
    fp = voice_fingerprint(_row())
    assert fp.startswith("vf1:") and len(fp) == len("vf1:") + 32
    assert fp == voice_fingerprint(_row())


def test_raw_ids_are_not_visible_in_the_fingerprint():
    fp = voice_fingerprint(_row())
    assert "Ashley" not in fp and "inworld" not in fp


@pytest.mark.parametrize(
    "change",
    [
        {"tts_primary_voice": "openai-tts"},
        {"tts_primary_voice_id": "Other"},
        {"tts_speaking_rate": 1.2},
        {"tts_temperature": 0.7},
        {"tts_emotions": ["warm"]},
        {"tts_fallback_language": "hi"},
    ],
)
def test_each_voice_setting_changes_the_fingerprint(change):
    assert voice_fingerprint(_row(**change)) != voice_fingerprint(_row())


def test_style_note_counts_only_when_expressive_is_on():
    off_a = voice_fingerprint(_row(tts_style_note="warm", expressive_enabled=False))
    off_b = voice_fingerprint(_row(tts_style_note="stern", expressive_enabled=False))
    on_a = voice_fingerprint(_row(tts_style_note="warm", expressive_enabled=True))
    on_b = voice_fingerprint(_row(tts_style_note="stern", expressive_enabled=True))
    assert off_a == off_b and on_a != on_b and on_a != off_a


def test_pinned_tts_model_bump_changes_the_fingerprint(monkeypatch):
    before = voice_fingerprint(_row())
    monkeypatch.setattr(tts_models, "H12_TEST_PINNED_MODEL", "model-v2", raising=False)
    assert voice_fingerprint(_row()) != before


def test_pronunciation_dictionary_change_changes_the_fingerprint(monkeypatch):
    before = voice_fingerprint(_row())
    monkeypatch.setattr(tts_normalizer, "dictionary_fingerprint", lambda: "different-dictionary")
    assert voice_fingerprint(_row()) != before


def test_normaliser_off_changes_the_fingerprint(monkeypatch):
    monkeypatch.setattr(settings, "tts_normalize_enabled", True)
    on = voice_fingerprint(_row())
    monkeypatch.setattr(settings, "tts_normalize_enabled", False)
    assert voice_fingerprint(_row()) != on


def test_lexicon_version_changes_the_fingerprint():
    assert voice_fingerprint(_row(), lexicon_version="v3") != voice_fingerprint(_row(), lexicon_version="v4")
    assert voice_fingerprint(_row(), lexicon_version="") == voice_fingerprint(_row())


def test_missing_fields_do_not_raise():
    assert voice_fingerprint(SimpleNamespace()).startswith("vf1:")


def test_greeting_key_is_unchanged_by_the_refactor():
    """cache_key_for_agent now shares tuning_for_agent with the fingerprint. The greeting key must stay the same string."""
    import hashlib

    from app.livekit import greeting_audio as ga

    row = SimpleNamespace(
        tts_primary_voice="inworld-tts-1", tts_primary_voice_id="Ashley", tts_speaking_rate=1.0, tts_temperature=1.0,
        tts_emotions=["a", "b"], tts_fallback_language="hi", tts_style_note="warm", expressive_enabled=True,
    )
    tuning = "|".join(["1.0", "1.0", "a,b", "hi", "warm"])
    parts = [
        "Hello", "inworld-tts-1", "Ashley", ga._pinned_models_fingerprint(), "hindi", tuning,
        tts_normalizer.dictionary_fingerprint() if settings.tts_normalize_enabled else "raw",
    ]
    expected = hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()
    assert ga.cache_key_for_agent(row, "Hello", "hindi") == expected

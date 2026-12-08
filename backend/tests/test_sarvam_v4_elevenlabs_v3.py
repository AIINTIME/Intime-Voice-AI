"""Sarvam Bulbul v4 Flash (voice-choice expressiveness) and ElevenLabs v3 Conversational (audio tags):
catalog, registry, preview adapter, live mapping, tag helper and the listening-test script (PRD §3.48)."""

import asyncio
import importlib.util
import re
from collections import Counter
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
from app.config import settings
from app.livekit import expressive as ex
from app.livekit import provider_mapping as pm
from app.providers.tts import models, sarvam_v4_voices as v4
from app.providers.tts.registry import CATALOG, _HAS_ADAPTER, _SUPPORTS_STREAMING
from llm_helpers import SP, tts_adapter


@pytest.fixture(autouse=True)
def keys(monkeypatch):
    for k in ("sarvam_api_key", "elevenlabs_api_key"):
        monkeypatch.setattr(settings, k, "test-key")
    from app.providers.tts import registry

    for pid in ("sarvam-bulbul", "sarvam-bulbul-v4", "elevenlabs-v3"):
        monkeypatch.setitem(registry.CATALOG[pid], "configured", True)  # restored after each test


# ---------- Sarvam v4 voice catalog ----------

def test_catalog_has_the_documented_222_voices_and_per_language_counts():
    assert len(v4.VOICE_IDS) == 222 and len(set(v4.VOICE_IDS)) == 222
    assert Counter(v4.language_token(x) for x in v4.VOICE_IDS) == {
        "hi": 116, "en": 62, "enhi": 13, "mr": 9, "kn": 4, "pa": 4, "ta": 4, "te": 4, "bn": 3, "gu": 3,
    }


def test_every_id_follows_name_language_style_and_is_lowercase():
    pattern = re.compile(r"^[a-z]+_(hi|en|enhi|bn|mr|kn|pa|ta|te|gu)_[a-z]+(_[a-z]+)*$")
    assert all(pattern.match(x) for x in v4.VOICE_IDS)
    assert not any(v4.language_token(x) in ("ml", "od", "or", "as") for x in v4.VOICE_IDS)  # none exist on v4 Flash


def test_known_expressive_and_default_voices_are_listed():
    for vid in ("ratan_hi_customer_expressive", "ishita_enhi_customer_expressive", "simran_enhi_banking_expressive",
                "ritu_hi_customer", "ritu_hi_customer_warm", "arnab_bn_conversation", v4.DEFAULT_V4_SPEAKER):
        assert vid in v4.VOICE_IDS, vid


def test_language_code_comes_from_the_voice_id():
    assert v4.language_code_for_voice("ritu_hi_customer") == "hi-IN"
    assert v4.language_code_for_voice("ishita_enhi_customer") == "hi-IN"  # code-mixed pairs with hi-IN
    assert v4.language_code_for_voice("arnab_bn_conversation") == "bn-IN"
    assert v4.language_code_for_voice("simran_en_customer") == "en-IN"
    assert v4.language_code_for_voice("unknown", "ta-IN") == "ta-IN"
    assert v4.language_code_for_voice(None) == "hi-IN"


def test_picker_entries_are_readable():
    entry = next(e for e in v4.list_v4_voices() if e["id"] == "ritu_hi_customer_warm")
    assert entry == {"id": "ritu_hi_customer_warm", "name": "Ritu — customer warm (Hindi)", "language": "hi-IN"}


# ---------- registry and preview adapter ----------

def test_dropdown_lists_the_new_items_and_relabels_v3():
    assert CATALOG["sarvam-bulbul-v4"]["label"] == "Sarvam — Bulbul v4 Flash"
    assert CATALOG["sarvam-bulbul"]["label"] == "Sarvam — Bulbul v3"
    assert CATALOG["elevenlabs-v3"]["label"] == "ElevenLabs — v3 Conversational"
    for pid in ("sarvam-bulbul-v4", "elevenlabs-v3"):
        assert pid in _HAS_ADAPTER and pid in _SUPPORTS_STREAMING


def test_v4_provider_lists_the_catalog_and_v3_is_unchanged():
    assert len(tts_adapter("sarvam-bulbul-v4").list_voices()) == 222
    assert len(tts_adapter("sarvam-bulbul").list_voices()) == 37


def _post_capture(provider):
    captured = {}
    resp = MagicMock()
    resp.json.return_value = {"audios": []}
    provider._client = MagicMock()
    provider._client.post.side_effect = lambda url, json=None: captured.update(json or {}) or resp
    return captured


def test_v4_preview_uses_the_model_the_default_voice_and_its_language():
    p = tts_adapter("sarvam-bulbul-v4")
    body = _post_capture(p)
    p.synthesize("नमस्ते")
    assert body["model"] == "bulbul:v4-flash" and body["speaker"] == "shubh_enhi_ads" and body["target_language_code"] == "hi-IN"
    p.synthesize("আমি", voice="arnab_bn_conversation")
    assert body["speaker"] == "arnab_bn_conversation" and body["target_language_code"] == "bn-IN"


def test_v3_preview_behaviour_is_unchanged_and_accepts_a_language():
    p = tts_adapter("sarvam-bulbul")
    body = _post_capture(p)
    p.synthesize("Hello")
    assert body["model"] == "bulbul:v3" and body["speaker"] == "anand" and body["target_language_code"] == "en-IN"
    p.synthesize("नमस्ते", language="hi-IN")
    assert body["target_language_code"] == "hi-IN"


# ---------- live mapping ----------

def test_sarvam_v4_leaf_uses_v4_model_speaker_language_and_no_temperature():
    with patch.object(pm.sarvam, "TTS") as tts:
        pm._build_tts_leaf(SP("tts", "sarvam-bulbul-v4"), None, pm._TTSTuning(speaking_rate=1.1, temperature=0.9, language="en-IN"))
        kwargs = tts.call_args.kwargs
        assert kwargs["model"] == "bulbul:v4-flash" and kwargs["speaker"] == "shubh_enhi_ads"
        assert kwargs["target_language_code"] == "hi-IN" and kwargs["pace"] == 1.1 and "temperature" not in kwargs
        pm._build_tts_leaf(SP("tts", "sarvam-bulbul-v4"), "arnab_bn_conversation", pm._TTSTuning())
        assert tts.call_args.kwargs["target_language_code"] == "bn-IN" and "pace" not in tts.call_args.kwargs


def test_sarvam_v3_leaf_is_unchanged():
    with patch.object(pm.sarvam, "TTS") as tts:
        pm._build_tts_leaf(SP("tts", "sarvam-bulbul"), "ritu", pm._TTSTuning(temperature=0.7, speaking_rate=1.0, language="hi-IN"))
    kwargs = tts.call_args.kwargs
    assert kwargs["model"] == "bulbul:v3" and kwargs["temperature"] == 0.7 and kwargs["target_language_code"] == "hi-IN"


def test_elevenlabs_v3_leaf_passes_only_model_key_and_voice():
    with patch.object(pm.elevenlabs, "TTS") as tts:
        pm._build_tts_leaf(SP("tts", "elevenlabs-v3"), "voiceX", pm._TTSTuning(speaking_rate=1.2, language="hi"))
    kwargs = tts.call_args.kwargs
    assert kwargs == {"model": "eleven_v3_conversational", "api_key": "test-key", "voice_id": "voiceX"}


def test_elevenlabs_v3_preview_adapter_uses_the_same_model_as_live():
    assert tts_adapter("elevenlabs-v3")._model_id == models.ELEVENLABS_V3_MODEL == "eleven_v3_conversational"


def test_the_old_elevenlabs_item_is_unchanged():
    with patch.object(pm.elevenlabs, "TTS") as tts:
        pm._build_tts_leaf(SP("tts", "elevenlabs"), "voiceX", pm._TTSTuning(language="hi"))
    assert tts.call_args.kwargs["model"] == "eleven_flash_v2_5" and tts.call_args.kwargs["language"] == "hi"


# ---------- ElevenLabs v3 expression tags ----------

def _row(**o):
    base = dict(id="a1", expressive_enabled=True, tts_primary_voice="elevenlabs-v3", tts_fallback_voice=None, tts_style_note=None)
    base.update(o)
    return SimpleNamespace(**base)


def test_elevenlabs_v3_resolves_to_its_own_mode_and_respects_the_fallback_rule():
    assert ex.resolve_mode(_row()) == ("elevenlabs", None)
    assert ex.resolve_mode(_row(tts_fallback_voice="openai-tts")) == (None, "fallback_differs")
    assert ex.resolve_mode(_row(tts_fallback_voice="elevenlabs-v3")) == ("elevenlabs", None)
    assert ex.resolve_mode(_row(tts_primary_voice="elevenlabs")) == (None, "provider_unsupported")  # the Flash item has no tags


def test_prompt_block_teaches_only_documented_tags_and_says_use_sparingly():
    block = ex.prompt_block(_row())
    for tag in ("[happy]", "[sighs]", "[short pause]", "[long pause]", "[whispers]"):
        assert tag in block
    assert "<expr" not in block and "sparingly" in block and "English" in block


def test_known_tags_pass_and_invented_ones_are_dropped_for_elevenlabs():
    out = ex.to_speech_text("[sighs] Theek hai [calm] ji [short pause] ok [leaves rustling] bye [2]", "elevenlabs")
    assert "[sighs]" in out and "[short pause]" in out and "[2]" in out
    assert "[calm]" not in out and "[leaves rustling]" not in out
    # the same words are not valid Soniox tags, and vice versa: vocabularies are per vendor
    assert "[short pause]" not in ex.to_speech_text("[short pause] hi", "soniox")
    assert "[pause]" not in ex.to_speech_text("[pause] hi", "elevenlabs")


def test_elevenlabs_tag_split_across_chunks_stays_whole():
    async def gen():
        for c in ["Theek. [sig", "hs] Dhanyavad [short ", "pause] bye"]:
            yield c

    async def go():
        return "".join([p async for p in ex.make_expressive_transform("elevenlabs")(gen())])

    assert asyncio.run(go()) == "Theek. [sighs] Dhanyavad [short pause] bye"


def test_transcript_strips_every_vendor_vocabulary():
    assert ex.clean_transcript("[sighs] Theek hai [short pause] ji [happy] ok [pause]") == "Theek hai ji ok"


# ---------- listening-test script ----------

def _load_script():
    path = Path(__file__).resolve().parents[1] / "scripts" / "voice_bakeoff.py"
    spec = importlib.util.spec_from_file_location("voice_bakeoff_v4", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class FakeProvider:
    def __init__(self, pid):
        self.pid, self.calls = pid, []

    def synthesize(self, text, voice, language=None):
        self.calls.append((text, voice, language))
        return (b"AUDIO", "audio/mpeg")


def test_bakeoff_compares_sarvam_v3_and_v4_with_the_right_language_and_voice(tmp_path):
    bo = _load_script()
    fakes = {}
    rows = bo.generate(
        bo.load_sentences(bo.DEFAULT_SENTENCES, "hi"), ["sarvam-bulbul", "sarvam-bulbul-v4"], "hi", tmp_path,
        provider_factory=lambda pid: fakes.setdefault(pid, FakeProvider(pid)), seed=1,
    )
    assert {r["provider"] for r in rows} == {"sarvam-bulbul", "sarvam-bulbul-v4"}
    assert all(c[2] == "hi-IN" for f in fakes.values() for c in f.calls)           # v3 is not judged on en-IN
    assert all(c[1] == "ritu_hi_customer" for c in fakes["sarvam-bulbul-v4"].calls)  # default v4 voice for Hindi
    assert {r["voice"] for r in rows if r["provider"] == "sarvam-bulbul-v4"} == {"ritu_hi_customer"}


def test_bakeoff_skips_v4_for_languages_it_has_no_voices_for(tmp_path):
    bo = _load_script()
    fakes = {}
    for lang in ("or", "as"):
        rows = bo.generate(
            bo.load_sentences(bo.DEFAULT_SENTENCES, lang), ["sarvam-bulbul-v4", "sarvam-bulbul"], lang, tmp_path / lang,
            provider_factory=lambda pid: fakes.setdefault(pid, FakeProvider(pid)),
        )
        assert {r["provider"] for r in rows} == {"sarvam-bulbul"}


def test_bakeoff_voice_override_wins_and_elevenlabs_tags_are_rendered(tmp_path):
    bo = _load_script()
    fakes = {}
    rows = bo.generate(
        bo.load_sentences(bo.DEFAULT_SENTENCES, "en"), ["sarvam-bulbul-v4", "elevenlabs-v3"], "en", tmp_path,
        voices={"sarvam-bulbul-v4": "ishita_enhi_customer"}, with_tags=True,
        provider_factory=lambda pid: fakes.setdefault(pid, FakeProvider(pid)),
    )
    assert {r["voice"] for r in rows if r["provider"] == "sarvam-bulbul-v4"} == {"ishita_enhi_customer"}
    tagged = [r for r in rows if r["provider"] == "elevenlabs-v3" and r["tags"] == "yes"]
    assert tagged and all(r["text"].startswith(("[sighs]", "[short pause]")) for r in tagged)
    assert all(r["tags"] == "no" for r in rows if r["provider"] == "sarvam-bulbul-v4")  # Sarvam has no tags

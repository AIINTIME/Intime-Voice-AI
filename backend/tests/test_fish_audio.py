"""Fish Audio (PRD §3.49): the key setting, dropdown item, preview adapter, live leaf, expression tags and
the listening-test script. Mock-based: no real Fish key is used."""

import importlib.util
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
pytest.importorskip("livekit.plugins.fishaudio", reason="requires livekit-plugins-fishaudio")
from app.config import settings
from app.livekit import expressive as ex
from app.livekit import provider_mapping as pm
from app.providers.tts import models, registry
from app.providers.tts.fish_tts import FISH_MODELS_URL, FISH_TTS_URL, FishTTS


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setattr(settings, "fish_api_key", "test-key")
    monkeypatch.setattr(registry, "_instances", {})
    monkeypatch.setitem(registry.CATALOG["fish-audio-s2"], "configured", True)


# ---------- settings / dropdown ----------

def test_fish_key_setting_exists_and_defaults_to_none():
    from app.config import Settings

    assert Settings.model_fields["fish_api_key"].default is None


def test_dropdown_lists_fish_and_marks_it_configured_only_with_a_key():
    assert registry.CATALOG["fish-audio-s2"]["label"] == "Fish Audio — S2.1 Pro"
    assert "fish-audio-s2" in registry._HAS_ADAPTER
    assert models.FISH_MODEL == "s2.1-pro"


def test_provider_not_configured_without_a_key(monkeypatch):
    from app.providers.errors import ProviderNotConfigured

    monkeypatch.setitem(registry.CATALOG["fish-audio-s2"], "configured", False)
    with pytest.raises(ProviderNotConfigured):
        registry.get_tts_provider("fish-audio-s2")


# ---------- preview adapter ----------

def _adapter():
    p = registry.get_tts_provider("fish-audio-s2")
    assert isinstance(p, FishTTS)
    p._client = MagicMock()
    return p


def test_preview_posts_to_the_documented_endpoint_with_model_header_and_voice():
    p = _adapter()
    p._client.post.return_value = MagicMock(content=b"MP3DATA")
    audio, ctype = p.synthesize("नमस्ते", voice="abc123")
    (url,), kwargs = p._client.post.call_args
    assert url == FISH_TTS_URL == "https://api.fish.audio/v1/tts"
    assert kwargs["headers"] == {"model": "s2.1-pro"}
    assert kwargs["json"]["text"] == "नमस्ते" and kwargs["json"]["reference_id"] == "abc123" and kwargs["json"]["format"] == "mp3"
    assert (audio, ctype) == (b"MP3DATA", "audio/mpeg")


def test_preview_without_a_voice_omits_reference_id_and_pcm_asks_for_the_telephony_rate():
    p = _adapter()
    p._client.post.return_value = MagicMock(content=b"PCM")
    audio, ctype = p.synthesize("hi", output_format="pcm")
    body = p._client.post.call_args.kwargs["json"]
    assert "reference_id" not in body and body["format"] == "pcm" and body["sample_rate"] == settings.tts_output_sample_rate
    assert ctype == "audio/x-l16"


def test_preview_sends_the_bearer_key():
    p = registry.get_tts_provider("fish-audio-s2")
    assert p._client.headers["Authorization"] == "Bearer test-key"


def test_voice_list_is_parsed_defensively():
    p = _adapter()
    p._client.get.return_value = MagicMock(json=lambda: {"items": [
        {"_id": "v1", "title": "Anika", "languages": ["hi", "en"]},
        {"_id": "v2", "title": None},
        {"title": "no id"},
    ]})
    voices = p.list_voices()
    assert voices == [{"id": "v1", "name": "Anika", "language": "hi"}, {"id": "v2", "name": "v2", "language": None}]
    assert p._client.get.call_args.args[0] == FISH_MODELS_URL


# ---------- live leaf ----------

def test_leaf_uses_the_pinned_model_key_voice_and_speed_but_never_temperature():
    with patch.object(pm.fishaudio, "TTS") as tts:
        pm._build_tts_leaf("fish-audio-s2", "voice9", pm._TTSTuning(speaking_rate=1.1, temperature=1.0))
    assert tts.call_args.kwargs == {
        "model": "s2.1-pro", "api_key": "test-key", "latency_mode": "balanced", "voice_id": "voice9", "speed": 1.1,
    }


def test_leaf_without_voice_or_rate_passes_only_the_basics():
    with patch.object(pm.fishaudio, "TTS") as tts:
        pm._build_tts_leaf("fish-audio-s2", None, pm._TTSTuning())
    assert tts.call_args.kwargs == {"model": "s2.1-pro", "api_key": "test-key", "latency_mode": "balanced"}


def test_real_plugin_object_builds_with_the_pinned_model():
    assert pm._build_tts_leaf("fish-audio-s2", None).model == "s2.1-pro"


# ---------- expression tags ----------

def _row(**o):
    base = dict(id="a1", expressive_enabled=True, tts_primary_voice="fish-audio-s2", tts_fallback_voice=None)
    base.update(o)
    return SimpleNamespace(**base)


def test_fish_uses_livekits_fishaudio_dialect_and_the_fallback_rule():
    assert ex.resolve_mode(_row()) == ("fishaudio", None)
    assert ex.resolve_mode(_row(tts_fallback_voice="openai-tts")) == (None, "fallback_differs")
    assert ex.resolve_mode(_row(tts_fallback_voice="fish-audio-s2")) == ("fishaudio", None)


def test_prompt_block_teaches_expr_tags_sparingly():
    block = ex.prompt_block(_row())
    assert "<expr" in block and "sparingly" in block and "only symbols you may use" in block


def test_expr_tags_become_fish_bracket_cues_and_nothing_is_left_unconverted():
    out = ex.to_speech_text(
        'Namaste. <expr type="expression" label="empathetic"/> Do marks. <expr type="sound" label="sigh"/> <expr type="break" label="500ms"/> Par.',
        "fishaudio",
    )
    assert "[very empathetic]" in out and "[sighing]" in out and "[break]" in out and "<expr" not in out


def test_other_voices_are_unaffected():
    assert ex.resolve_mode(_row(tts_primary_voice="inworld-tts-2"))[0] == "inworld"
    assert ex.resolve_mode(_row(tts_primary_voice="deepgram-aura")) == (None, "provider_unsupported")


# ---------- listening-test script ----------

def _load_script():
    path = Path(__file__).resolve().parents[1] / "scripts" / "voice_bakeoff.py"
    spec = importlib.util.spec_from_file_location("voice_bakeoff_fish", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_bakeoff_renders_fish_with_and_without_tags(tmp_path):
    bo = _load_script()

    class Fake:
        texts: list = []

        def synthesize(self, text, voice):
            Fake.texts.append(text)
            return b"A", "audio/mpeg"

    rows = bo.generate(
        bo.load_sentences(bo.DEFAULT_SENTENCES, "en"), ["fish-audio-s2"], "en", tmp_path, with_tags=True,
        voices={"fish-audio-s2": "voice9"}, provider_factory=lambda pid: Fake(),
    )
    tagged = [r for r in rows if r["tags"] == "yes"]
    assert tagged and any("[sighing]" in r["text"] for r in tagged) and all("<expr" not in r["text"] for r in rows)
    assert any(r["tags"] == "no" for r in rows) and {r["voice"] for r in rows} == {"voice9"}

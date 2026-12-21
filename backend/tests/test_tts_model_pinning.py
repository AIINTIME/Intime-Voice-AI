"""Every live TTS leaf names its model explicitly (a plugin update can't change a voice), and the preview
adapters use the same model names as live calls. The name comes from the Super Admin's registry (the resolved model); the pinned name in
app/providers/tts/models.py is used only for a row that gives no model name."""

import pytest

from app.livekit import provider_mapping as pm
from app.providers.tts import models
from app.services.speech_text import build_tts_provider
from llm_helpers import SP

LIVE = {
    "openai-tts": models.OPENAI_TTS_MODEL,
    "openai-tts-hd": models.OPENAI_TTS_HD_MODEL,
    "openai-gpt-4o-mini-tts": models.OPENAI_MINI_TTS_MODEL,
    "cartesia-sonic": models.CARTESIA_MODEL,
    "inworld-tts-1": models.INWORLD_MODEL,
    "inworld-tts-2": models.INWORLD_TTS2_MODEL,
    "elevenlabs": models.ELEVENLABS_MODEL,
    "elevenlabs-v3": models.ELEVENLABS_V3_MODEL,
    "elevenlabs-v4": models.ELEVENLABS_V4_TURBO_MODEL,
    "sarvam-bulbul": models.SARVAM_MODEL,
    "sarvam-bulbul-v4": models.SARVAM_V4_MODEL,
    "soniox-tts": models.SONIOX_MODEL,
    "fish-audio-s2": models.FISH_MODEL,
}


@pytest.mark.parametrize("pid,expected", LIVE.items())
def test_live_leaf_uses_the_registry_model_name(pid, expected):
    leaf = pm._build_tts_leaf(SP("tts", pid, model="the-registry-name"), None)
    assert leaf.model == "the-registry-name"


@pytest.mark.parametrize("pid,expected", LIVE.items())
def test_live_leaf_uses_the_pinned_model_when_the_row_has_no_name(pid, expected):
    leaf = pm._build_tts_leaf(SP("tts", pid, model=None), None)
    assert leaf.model == expected


@pytest.mark.parametrize("pid,expected", LIVE.items())
def test_preview_adapter_uses_the_same_model_as_live(pid, expected):
    adapter = build_tts_provider(SP("tts", pid, model="the-registry-name"))
    assert (getattr(adapter, "_model_id", None) or adapter._model) == "the-registry-name"
    pinned = build_tts_provider(SP("tts", pid, model=None))
    assert (getattr(pinned, "_model_id", None) or pinned._model) == expected


def test_preview_adapters_match_live_models():
    from app.providers.tts.elevenlabs_tts import DEFAULT_MODEL_ID as eleven
    from app.providers.tts.inworld_tts import DEFAULT_MODEL_ID as inworld

    assert inworld == models.INWORLD_MODEL
    assert eleven == models.ELEVENLABS_MODEL

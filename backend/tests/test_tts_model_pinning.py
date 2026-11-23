"""Every live TTS leaf names its model explicitly (a plugin update can't change a voice), and the preview
adapters use the same model names as live calls."""

import pytest

from app.config import settings
from app.livekit import provider_mapping as pm
from app.providers.tts import models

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


@pytest.fixture(autouse=True)
def keys(monkeypatch):
    for k in ("openai_api_key", "cartesia_api_key", "inworld_api_key", "elevenlabs_api_key", "sarvam_api_key", "soniox_api_key", "fish_api_key"):
        monkeypatch.setattr(settings, k, "test-key")


@pytest.mark.parametrize("pid,expected", LIVE.items())
def test_live_leaf_uses_pinned_model(pid, expected):
    leaf = pm._build_tts_leaf(pid, None)
    assert leaf.model == expected


def test_preview_adapters_match_live_models():
    from app.providers.tts.elevenlabs_tts import DEFAULT_MODEL_ID as eleven
    from app.providers.tts.inworld_tts import DEFAULT_MODEL_ID as inworld

    assert inworld == models.INWORLD_MODEL
    assert eleven == models.ELEVENLABS_MODEL

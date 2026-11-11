"""ElevenLabs v4 Turbo (eleven_v4_turbo): the provider item, the live leaf, the preview adapter, the expressive-tag mode, and
the shim that teaches the pinned LiveKit plugin (1.8.2, which only knows eleven_v3*) to route v4 through text-to-dialogue."""

import sys
from types import SimpleNamespace
from unittest.mock import patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
from app.config import settings
from app.livekit import elevenlabs_compat as compat
from app.livekit import expressive as ex
from app.livekit import provider_mapping as pm
from app.providers.tts import models
from app.providers.tts.registry import CATALOG, _HAS_ADAPTER, _SUPPORTS_STREAMING, get_tts_provider


@pytest.fixture(autouse=True)
def keys(monkeypatch):
    monkeypatch.setattr(settings, "elevenlabs_api_key", "test-key")
    from app.providers.tts import registry

    monkeypatch.setattr(registry, "_instances", {})
    monkeypatch.setitem(registry.CATALOG["elevenlabs-v4"], "configured", True)  # restored after each test


# ---------- the dropdown item ----------

def test_the_new_item_sits_next_to_v3_with_the_same_style_of_label():
    assert CATALOG["elevenlabs-v4"]["label"] == "ElevenLabs — v4 Turbo"
    assert CATALOG["elevenlabs-v3"]["label"] == "ElevenLabs — v3 Conversational"
    assert "elevenlabs-v4" in _HAS_ADAPTER and "elevenlabs-v4" in _SUPPORTS_STREAMING
    ids = list(CATALOG)
    assert ids.index("elevenlabs-v4") == ids.index("elevenlabs-v3") + 1


def test_the_model_is_pinned_explicitly():
    assert models.ELEVENLABS_V4_TURBO_MODEL == "eleven_v4_turbo"


def test_preview_adapter_uses_the_same_model_as_live():
    assert get_tts_provider("elevenlabs-v4")._model_id == models.ELEVENLABS_V4_TURBO_MODEL


def test_existing_elevenlabs_items_are_unchanged():
    assert get_tts_provider("elevenlabs")._model_id == models.ELEVENLABS_MODEL == "eleven_flash_v2_5"
    assert get_tts_provider("elevenlabs-v3")._model_id == "eleven_v3_conversational"


# ---------- live mapping ----------

def test_the_live_leaf_passes_only_model_key_and_voice():
    with patch.object(pm.elevenlabs, "TTS") as tts:
        pm._build_tts_leaf("elevenlabs-v4", "voiceX", pm._TTSTuning(speaking_rate=1.2, language="hi"))
    assert tts.call_args.kwargs == {"model": "eleven_v4_turbo", "api_key": "test-key", "voice_id": "voiceX"}


def test_the_live_leaf_without_a_voice_omits_voice_id():
    with patch.object(pm.elevenlabs, "TTS") as tts:
        pm._build_tts_leaf("elevenlabs-v4", None, pm._TTSTuning())
    assert tts.call_args.kwargs == {"model": "eleven_v4_turbo", "api_key": "test-key"}


def test_building_the_leaf_makes_sure_v4_is_routed_through_text_to_dialogue():
    with patch.object(pm.elevenlabs, "TTS"), patch.object(pm.elevenlabs_compat, "ensure_v4_dialogue_routing") as ensure:
        pm._build_tts_leaf("elevenlabs-v4", "voiceX", pm._TTSTuning())
    ensure.assert_called_once()


# ---------- expressive audio tags ----------

def _row(**o):
    base = dict(id="a1", expressive_enabled=True, tts_primary_voice="elevenlabs-v4", tts_fallback_voice=None, tts_style_note=None)
    base.update(o)
    return SimpleNamespace(**base)


def test_v4_turbo_uses_the_elevenlabs_tag_mode_and_respects_the_fallback_rule():
    assert ex.resolve_mode(_row()) == ("elevenlabs", None)
    assert ex.resolve_mode(_row(tts_fallback_voice="openai-tts")) == (None, "fallback_differs")
    assert ex.resolve_mode(_row(tts_fallback_voice="elevenlabs-v4")) == ("elevenlabs", None)
    assert ex.prompt_block(_row()) is not None  # the LLM is taught the same documented tag subset as for v3


# ---------- the plugin shim ----------

def _plugin_modules():
    return [m for name, m in list(sys.modules.items())
            if name.startswith("livekit.plugins.elevenlabs") and getattr(m, "is_dialogue_model", None) is not None]


@pytest.fixture
def restore_plugin():
    saved = {m: m.is_dialogue_model for m in _plugin_modules()}
    yield
    for m, fn in saved.items():
        m.is_dialogue_model = fn


def test_the_shim_routes_v4_through_dialogue_and_keeps_v3_and_the_normal_models(restore_plugin):
    from livekit.plugins.elevenlabs import models as el_models, tts as el_tts

    compat.ensure_v4_dialogue_routing()
    for module in (el_models, el_tts):       # tts.py imported the function by name, so both must be changed
        assert module.is_dialogue_model("eleven_v4_turbo") is True
        assert module.is_dialogue_model("eleven_v4") is True
        assert module.is_dialogue_model("eleven_v3_conversational") is True
        assert module.is_dialogue_model("eleven_v3") is True
        assert module.is_dialogue_model("eleven_flash_v2_5") is False
        assert module.is_dialogue_model("eleven_turbo_v2_5") is False
        assert module.is_dialogue_model("eleven_multilingual_v2") is False


def test_the_shim_is_idempotent_and_reports_whether_it_changed_anything(restore_plugin):
    first = compat.ensure_v4_dialogue_routing()
    assert compat.ensure_v4_dialogue_routing() is False  # nothing left to change the second time
    assert first in (True, False)  # False only when the installed plugin already knows v4


def test_the_shim_is_a_no_op_when_the_plugin_already_routes_v4(restore_plugin):
    from livekit.plugins.elevenlabs import models as el_models

    el_models.is_dialogue_model = lambda model: model.startswith(("eleven_v3", "eleven_v4"))
    before = el_models.is_dialogue_model
    assert compat.ensure_v4_dialogue_routing() is False
    assert el_models.is_dialogue_model is before


def test_the_plugin_accepts_the_v4_model_name_and_picks_the_dialogue_path(restore_plugin):
    """The real TTS object (no network is used when constructing it) is built with the v4 model and the plugin's own
    check, which tts.py calls, now says dialogue."""
    from livekit.plugins import elevenlabs
    from livekit.plugins.elevenlabs import tts as el_tts

    compat.ensure_v4_dialogue_routing()
    tts = elevenlabs.TTS(model="eleven_v4_turbo", api_key="test-key", voice_id="voiceX")
    assert tts.model == "eleven_v4_turbo" and el_tts.is_dialogue_model(tts.model) is True

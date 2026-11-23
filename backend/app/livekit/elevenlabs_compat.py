"""Teaches the pinned ElevenLabs LiveKit plugin about Eleven v4.

Eleven v4 / v4 Turbo (released 2026-09-28) are synthesized through ElevenLabs' text-to-dialogue API, like Eleven v3. The
pinned `livekit-plugins-elevenlabs==1.8.2` only sends models starting with "eleven_v3" down that path
(`models.DIALOGUE_TTS_MODEL_PREFIX`); anything else goes to the ordinary text-to-speech websocket, which is not what v4
Turbo is built for. LiveKit's own fix (livekit/agents commit 7d3a907, 2026-09-29) is exactly this: accept the "eleven_v4"
prefix too. Upgrading the plugin would drag the whole pinned LiveKit stack to >= 1.8.11, so the same one-line change is
applied here instead. It does nothing once a plugin that already routes v4 is installed.
"""

import logging
import sys

logger = logging.getLogger("elevenlabs_compat")

DIALOGUE_MODEL_PREFIXES = ("eleven_v3", "eleven_v4")
_PROBE_MODEL = "eleven_v4_turbo"


def _is_dialogue_model(model: str) -> bool:
    """Whether `model` must be synthesized via the text-to-dialogue API."""
    return model.startswith(DIALOGUE_MODEL_PREFIXES)


def ensure_v4_dialogue_routing() -> bool:
    """Route eleven_v4* models through the dialogue API. Returns True if it changed anything. Idempotent."""
    try:
        from livekit.plugins.elevenlabs import models as el_models
    except Exception:
        logger.exception("ELEVENLABS_V4_COMPAT_SKIPPED — the ElevenLabs plugin could not be imported")
        return False
    if el_models.is_dialogue_model(_PROBE_MODEL):
        return False  # the installed plugin already knows v4 (a newer release), or this was already applied
    patched = []
    # `tts.py` imported the function by name, so replacing it on the models module alone would change nothing there:
    # replace it in every module of the plugin that holds a reference.
    for name, module in list(sys.modules.items()):
        if name.startswith("livekit.plugins.elevenlabs") and getattr(module, "is_dialogue_model", None) is not None:
            module.is_dialogue_model = _is_dialogue_model
            patched.append(name)
    logger.info("ELEVENLABS_V4_COMPAT_APPLIED eleven_v4* now routed via text-to-dialogue in %s", patched)
    return bool(patched)

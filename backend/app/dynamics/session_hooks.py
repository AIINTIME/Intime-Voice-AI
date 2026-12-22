"""The SDK-bound side of conversation dynamics (H17): session listeners, playing a cached line, and changing the speaking rate.

The controller (controller.py) decides. This module acts, so agent_session.py needs only a few calls. Everything here fails open:
a problem logs a counters-only line and the call carries on exactly as it would without H17.
"""

from __future__ import annotations

import contextlib
import inspect
import logging
from typing import Callable, Optional

from app.dynamics import flags
from app.dynamics.config import get_config
from app.dynamics.controller import DynamicsController

logger = logging.getLogger("livekit_dynamics")


# ---------------------------------------------------------------------------------------------
# Fixed lines for the audio cache (H12)
# ---------------------------------------------------------------------------------------------
def _dynamics_lines(agent_row) -> dict:
    """The fixed lines this agent may play from the cache: the acknowledgements (only if that behaviour is on) and the "please go
    ahead" lines for a barge-in (only if smart interruption is on for this agent)."""
    merged: dict = {}
    cfg = get_config()
    if flags.behaviour_enabled("acks"):
        for lang, words in cfg.ack_wording.items():
            merged.setdefault(lang, []).extend(words)
    if flags.behaviour_enabled("bargein", agent_row):
        for lang, lines in cfg.interrupt_lines.items():
            merged.setdefault(lang, []).extend(lines)
    return merged


def register_dynamics_lines() -> None:
    """Tell the audio cache which fixed lines to pre-render, keyed by language. Idempotent. Rendering still needs
    AUDIO_CACHE_ENABLED. [TO CONFIRM wording with the conversation design lead and a native speaker per language]"""
    from app.tts import call_audio

    if not call_audio.line_provider_registered(_dynamics_lines):
        call_audio.register_line_provider(_dynamics_lines)


# ---------------------------------------------------------------------------------------------
# Session listeners
# ---------------------------------------------------------------------------------------------
def attach_listeners(session, dyn: DynamicsController) -> Callable[[], None]:
    """Feed the controller from the session's own events. Returns a function that removes the listeners. Callbacks never raise."""

    def on_user_state(ev) -> None:
        try:
            old, new = ev.old_state, ev.new_state
            if new == "speaking" and old != "speaking":
                dyn.on_user_speech_start()
            elif old == "speaking" and new != "speaking":
                dyn.on_user_speech_end()
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_LISTENER_FAILED event=user_state")

    def on_agent_state(ev) -> None:
        try:
            old, new = ev.old_state, ev.new_state
            if new == "speaking" and old != "speaking":
                dyn.on_agent_audio_started()
            elif old == "speaking" and new != "speaking":
                dyn.on_agent_audio_stopped()
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_LISTENER_FAILED event=agent_state")

    def on_item(ev) -> None:
        try:
            item = ev.item
            text = getattr(item, "text_content", None)
            if getattr(item, "role", None) == "assistant" and text:
                dyn.on_agent_text(text)
                if getattr(item, "interrupted", False):
                    dyn.on_agent_interrupted()
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_LISTENER_FAILED event=item")

    def on_transcript(ev) -> None:
        try:
            if getattr(ev, "is_final", False):
                language = getattr(ev, "language", None)
                if language:
                    dyn.note_stt_language(str(language))
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_LISTENER_FAILED event=transcript")

    handlers = {
        "user_state_changed": on_user_state,
        "agent_state_changed": on_agent_state,
        "conversation_item_added": on_item,
        "user_input_transcribed": on_transcript,
    }
    for event, fn in handlers.items():
        session.on(event, fn)

    def detach() -> None:
        for event, fn in handlers.items():
            with contextlib.suppress(Exception):
                session.off(event, fn)

    return detach


# ---------------------------------------------------------------------------------------------
# Playing a cached line (acknowledgement or filler)
# ---------------------------------------------------------------------------------------------
async def play_cached_line(session, call_audio, text: str, language: Optional[str]) -> bool:
    """Play a pre-rendered clip through the session. True if it was handed to the session. False when there is no cache handle or
    no clip: the caller then plays nothing (an ack) or speaks live (a filler). Never synthesises, never raises. The line is kept out
    of the model's chat history."""
    if call_audio is None:
        return False
    try:
        clip = await call_audio.get(text, language)
        if not clip:
            return False
        from app.livekit import greeting_audio

        frames = greeting_audio.wav_to_frames(clip)
        session.say(text, audio=greeting_audio.frames_iter(frames), allow_interruptions=True, add_to_chat_ctx=False)
        return True
    except Exception:
        logger.warning("LIVEKIT_DYNAMICS_PLAY_FAILED")
        return False


# ---------------------------------------------------------------------------------------------
# Speaking rate
# ---------------------------------------------------------------------------------------------
class RateApplier:
    """Changes the TTS speaking rate mid-call, only for providers whose update_options takes a `speed` argument. In the installed
    plugins that is OpenAI and Cartesia. For any other provider (ElevenLabs v3 conversational ignores speed anyway) this does
    nothing and says so once. The agent's own configured rate is kept as a factor: new speed = agent rate x dynamics rate."""

    def __init__(self, base_rate: float = 1.0):
        self._base = base_rate if base_rate and base_rate > 0 else 1.0
        self._last: Optional[float] = None
        self._warned = False

    def apply(self, tts, rate: float) -> bool:
        try:
            target = round(self._base * rate, 4)
            if self._last is None and abs(target - self._base) < 1e-9:
                return False  # nothing to change yet
            if self._last == target:
                return False
            update = getattr(tts, "update_options", None)
            if update is None or "speed" not in inspect.signature(update).parameters:
                if not self._warned:
                    self._warned = True
                    logger.info("LIVEKIT_DYNAMICS_PACING_UNSUPPORTED provider_has_speed_option=false")
                return False
            update(speed=target)
            self._last = target
            return True
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_PACING_FAILED")
            return False

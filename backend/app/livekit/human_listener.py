"""Lets the HUMAN of a bridged transfer wake the AI by saying its name.

The agent session is linked only to the caller's phone leg, so the human who joined the transfer is never transcribed.
While a bridge is active this opens a second speech-to-text stream on the human's audio track only and tells the caller
side (via `on_wake`) when a final transcript contains one of the agent's wake words. It never raises into the call: any
failure just ends the listener (the caller can still wake the AI). It costs one extra speech-recognition stream for as
long as the human is on the call.
"""

import asyncio
import contextlib
import logging
import time
from typing import Any, Callable

from livekit import rtc
from livekit.agents import stt

from app.livekit.bridge import ANSWER, IGNORE

logger = logging.getLogger("livekit_human_listener")

AUDIO_SAMPLE_RATE = 16000
DEFAULT_COOLDOWN_S = 8.0
COMMAND_REPEAT_GUARD_S = 3.0  # the interim and the final transcript of one sentence must not both fire the command
DEFAULT_TRACK_WAIT_S = 15.0


class HumanWakeListener:
    def __init__(
        self,
        *,
        room: Any,
        human_identity: str,
        stt_obj: Any,
        vad: Any,
        decide: Callable[[str], str],
        on_action: Callable[[str, str], None],
        command: Callable[[str], str | None] | None = None,
        on_command: Callable[[str, str], None] | None = None,
        cooldown_s: float = DEFAULT_COOLDOWN_S,
        track_wait_s: float = DEFAULT_TRACK_WAIT_S,
        label: str = "",
    ) -> None:
        # decide(text) -> "answer" | "check_in" | "ignore" (app/livekit/bridge.py::decide); on_action(action, text) acts on it.
        # command(text) -> "hush" | "resume" | None (bridge.detect_command); it is also tried on INTERIM transcripts so
        # "Sahos, one second" stops the AI about half a second after the human starts, not after the sentence ends.
        self._command = command
        self._on_command = on_command
        self._last_command: float | None = None
        self._room = room
        self._identity = human_identity
        self._stt = stt_obj
        self._vad = vad
        self._decide = decide
        self._on_action = on_action
        self._cooldown_s = cooldown_s
        self._track_wait_s = track_wait_s
        self._label = label
        self._task: asyncio.Future | None = None
        self._last_wake: float | None = None

    # ---- lifecycle ----------------------------------------------------------------------------

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.ensure_future(self._run())

    def stop(self) -> None:
        if self._task is not None and not self._task.done():
            self._task.cancel()

    # ---- pieces tests replace -----------------------------------------------------------------

    def _current_audio_track(self) -> Any | None:
        participant = self._room.remote_participants.get(self._identity)
        if participant is None:
            return None
        for pub in participant.track_publications.values():
            if pub.kind == rtc.TrackKind.KIND_AUDIO and pub.track is not None:
                return pub.track
        return None

    def _open_audio(self, track: Any) -> Any:
        return rtc.AudioStream.from_track(track=track, sample_rate=AUDIO_SAMPLE_RATE, num_channels=1)

    def _open_stt(self) -> Any:
        engine = self._stt
        # A non-streaming vendor has no live stream of its own: wrap it with the voice-activity detector, as the
        # agent session itself does for the caller's leg.
        if not engine.capabilities.streaming:
            engine = stt.StreamAdapter(stt=engine, vad=self._vad)
        return engine.stream()

    # ---- internals ----------------------------------------------------------------------------

    async def _find_track(self) -> Any | None:
        track = self._current_audio_track()
        if track is not None:
            return track
        loop = asyncio.get_running_loop()
        found: asyncio.Future = loop.create_future()

        def _on_subscribed(new_track, _publication, participant) -> None:
            if getattr(participant, "identity", None) == self._identity and not found.done():
                if getattr(new_track, "kind", None) == rtc.TrackKind.KIND_AUDIO:
                    found.set_result(new_track)

        self._room.on("track_subscribed", _on_subscribed)
        try:
            track = self._current_audio_track()  # it may have arrived between the first look and the subscription
            if track is not None:
                return track
            return await asyncio.wait_for(found, self._track_wait_s)
        except asyncio.TimeoutError:
            return None
        finally:
            with contextlib.suppress(Exception):
                self._room.off("track_subscribed", _on_subscribed)

    async def _push(self, audio: Any, stream: Any) -> None:
        try:
            async for event in audio:
                stream.push_frame(event.frame)
        finally:
            with contextlib.suppress(Exception):
                stream.end_input()

    def _handle_command(self, text: str) -> bool:
        """True when `text` is a hush/resume command (it is then never also treated as a question for the AI)."""
        try:
            cmd = self._command(text) if self._command is not None else None
        except Exception:
            logger.exception("%s LIVEKIT_BRIDGE_COMMAND_DETECT_FAILED", self._label)
            return False
        if cmd is None:
            return False
        now = time.monotonic()
        if self._last_command is None or now - self._last_command >= COMMAND_REPEAT_GUARD_S:
            self._last_command = now
            try:
                self._on_command(cmd, text)
            except Exception:
                logger.exception("%s LIVEKIT_BRIDGE_COMMAND_FAILED", self._label)
        return True

    def _handle(self, event: Any) -> None:
        etype = getattr(event, "type", None)
        alternatives = getattr(event, "alternatives", None)
        if etype == stt.SpeechEventType.INTERIM_TRANSCRIPT and alternatives and self._on_command is not None:
            text = (alternatives[0].text or "").strip()
            if text:
                self._handle_command(text)  # interim text may only STOP the AI; it never makes it answer
            return
        if etype != stt.SpeechEventType.FINAL_TRANSCRIPT or not alternatives:
            return  # interim text is unstable; only a finished sentence may wake the AI
        text = (event.alternatives[0].text or "").strip()
        if not text:
            return
        if self._on_command is not None and self._handle_command(text):
            return  # "Sahos, one second" is a command, not a question: do not also answer it
        try:
            action = self._decide(text)
        except Exception:
            logger.exception("%s LIVEKIT_BRIDGE_DECIDE_FAILED", self._label)
            return
        if action == IGNORE:
            return
        if action == ANSWER:
            now = time.monotonic()
            if self._last_wake is not None and now - self._last_wake < self._cooldown_s:
                return  # one answer per exchange: a repeated phrase must not make the AI talk twice
            self._last_wake = now
        try:
            self._on_action(action, text)
        except Exception:
            logger.exception("%s LIVEKIT_BRIDGE_WAKE_CALLBACK_FAILED", self._label)

    async def _run(self) -> None:
        started = time.monotonic()
        audio = stream = pusher = None
        try:
            track = await self._find_track()
            if track is None:
                logger.warning("%s LIVEKIT_BRIDGE_LISTEN_NO_AUDIO human=%s", self._label, self._identity)
                return
            audio, stream = self._open_audio(track), self._open_stt()
            logger.info("%s LIVEKIT_BRIDGE_LISTEN_STARTED human=%s", self._label, self._identity)
            pusher = asyncio.ensure_future(self._push(audio, stream))
            async for event in stream:
                self._handle(event)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("%s LIVEKIT_BRIDGE_LISTEN_FAILED", self._label)
        finally:
            if pusher is not None:
                pusher.cancel()
            for closable in (stream, audio):
                if closable is not None:
                    with contextlib.suppress(Exception):
                        await closable.aclose()
            logger.info("%s LIVEKIT_BRIDGE_LISTEN_STOPPED duration_s=%.1f", self._label, time.monotonic() - started)

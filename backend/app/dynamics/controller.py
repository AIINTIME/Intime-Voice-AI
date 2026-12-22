"""DynamicsController (H17): the one object agent_session.py touches. One per call. Fails open: no method raises.

It decides. It does not play audio and does not call the SDK, so it is testable without a call. agent_session.py reads each decision
and acts on it (plays an ack clip, adds a one-turn instruction, changes the speaking rate).

Each behaviour has its own flag (app/dynamics/flags.py) behind a master switch. Off means that behaviour does nothing.
Signals such as speed or hesitation are probabilities, never facts: none of them decides a high-impact action.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from typing import Callable, Optional

from app.dynamics import flags
from app.dynamics.acks import AckPolicy, classify_agent_line
from app.dynamics.bargein import StopTimer, is_backchannel
from app.dynamics.config import DynamicsConfig, get_config
from app.dynamics.endpointing import CUTOFF, LONG_WAIT, EndpointAdapter, detect_cutoff, detect_long_wait
from app.dynamics.fillers import FillerPolicy
from app.dynamics.lexicon import Lexicon
from app.dynamics import interrupt as interrupt_rules
from app.dynamics.logging_events import log_event
from app.dynamics.pacing import PacingPolicy
from app.dynamics.state import CallerState

logger = logging.getLogger("livekit_dynamics")

_NO_LANGUAGE_REPORTED = ("", "unknown", "auto", "multi")


@dataclass
class TurnDecision:
    ack_text: Optional[str] = None  # play this cached line first, in the caller's language
    add_instruction: Optional[str] = None  # add to this turn's context, one turn only
    speaking_rate: Optional[float] = None  # 0.9 to 1.1, or None when pacing is off
    interrupt_line: Optional[str] = None  # a barge-in that was only "wait" / "please listen": play this cached line and make no reply


class DynamicsController:
    def __init__(
        self,
        agent_row,
        *,
        call_audio=None,
        clock: Callable[[], float] = time.monotonic,
        tier: Optional[str] = None,
        lexicon_getter: Optional[Callable[[], Optional[Lexicon]]] = None,
        call_id=None,
        config: Optional[DynamicsConfig] = None,
    ):
        from app.livekit import thinking_phrases

        self.cfg = config or get_config()
        self._row = agent_row  # read by flags.behaviour_enabled (smart interruption follows the agent's Adaptive Interruption switch)
        self.call_audio = call_audio
        self.agent_id = str(getattr(agent_row, "id", "?"))
        self.call_id = str(call_id) if call_id is not None else "?"
        self._clock = clock
        self._lexicon_getter = lexicon_getter
        self.acks = AckPolicy(self.cfg)
        self.fillers = FillerPolicy(self.cfg)
        self.pacing = PacingPolicy(self.cfg)
        self.endpointing = EndpointAdapter(self.cfg)
        self.timer = StopTimer(clock=clock)
        self.state = CallerState(
            endpoint_ms=self.cfg.start_endpoint_ms(tier, getattr(agent_row, "endpointing_timeout_ms", None)),
            language=thinking_phrases.resolve_language(
                getattr(agent_row, "primary_language", None),
                getattr(agent_row, "languages", None),
                getattr(agent_row, "stt_language", None),
            ),
        )
        self._start_endpoint_ms = self.state.endpoint_ms
        self._stt_language: Optional[str] = None
        self._formality = getattr(agent_row, "formality_level", None)
        self._verbosity = getattr(agent_row, "verbosity_level", None)
        self._custom_fillers = getattr(agent_row, "thinking_phrases_custom", None)
        self._turn_start: Optional[float] = None
        self._last_user_end: Optional[float] = None
        self._agent_active = False
        self._agent_started_at: Optional[float] = None
        self._cutoff_handled = False
        self._pending_interruption = False
        self._span_running = False
        self._recent_agent_text: Optional[str] = None  # in memory only, for echo detection. Never logged.

    # ---- helpers ---------------------------------------------------------------------------------
    def _now(self, now: Optional[float]) -> float:
        return self._clock() if now is None else now

    @property
    def endpoint_ms(self) -> int:
        return self.state.endpoint_ms

    def note_stt_language(self, language) -> None:
        """The language STT reported on the latest final transcript. Used when a turn gives none of its own."""
        try:
            if isinstance(language, str) and language.strip():
                self._stt_language = language.strip()
        except Exception:
            pass

    def _update_language(self, reported, text) -> None:
        """Every turn: the language STT reports, else the dominant script of the text, else the last known one."""
        from app.livekit import thinking_phrases, tts_normalizer

        lang = None
        if isinstance(reported, str) and reported.strip().lower() not in _NO_LANGUAGE_REPORTED:
            lang = thinking_phrases.resolve_language(reported, None, None)
        if lang is None and isinstance(text, str):
            lang = self.cfg.language_by_script.get(tts_normalizer.detect_script(text) or "")
        if lang:
            self.state.language = lang

    # ---- events from the call -------------------------------------------------------------------
    def on_user_speech_start(self, now: Optional[float] = None) -> None:
        try:
            now = self._now(now)
            self.timer.on_user_speech_start()
            if self._turn_start is None:
                self._turn_start = now
            if (
                flags.behaviour_enabled("endpointing")
                and self._agent_active
                and self._agent_started_at is not None
                and not self._cutoff_handled
            ):
                played = now - self._agent_started_at
                if detect_cutoff(self._agent_started_at, now, played, self.cfg):
                    self._cutoff_handled = True
                    ms = self.endpointing.on_event(self.state, CUTOFF)
                    log_event("LIVEKIT_DYNAMICS_ENDPOINT", agent=self.agent_id, call=self.call_id, event="cutoff", endpoint_ms=ms)
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=speech_start")

    def on_user_speech_end(self, now: Optional[float] = None) -> None:
        try:
            self._last_user_end = self._now(now)
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=speech_end")

    def on_agent_audio_started(self, now: Optional[float] = None) -> None:
        try:
            now = self._now(now)
            self._agent_active = True
            self._agent_started_at = now
            self._cutoff_handled = False
            self.timer.on_agent_audio_frame_out()
            if flags.behaviour_enabled("endpointing") and self._last_user_end is not None:
                if detect_long_wait(self._last_user_end, now, self.cfg):
                    ms = self.endpointing.on_event(self.state, LONG_WAIT)
                    log_event("LIVEKIT_DYNAMICS_ENDPOINT", agent=self.agent_id, call=self.call_id, event="long_wait", endpoint_ms=ms)
            self._last_user_end = None
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=agent_start")

    def on_agent_audio_stopped(self, now: Optional[float] = None, interrupted: bool = False) -> None:
        try:
            sample = self.timer.on_agent_audio_stopped()
            self._agent_active = False
            if interrupted:
                self.on_agent_interrupted(stop_ms=sample)
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=agent_stop")

    def on_agent_interrupted(self, stop_ms: Optional[float] = None) -> None:
        """The caller talked over the agent and the agent stopped. Counts it and remembers it, so the caller's turn can be handled
        as a barge-in (an interrupt phrase gets a short "please go ahead" line)."""
        try:
            if not flags.behaviour_enabled("bargein", self._row):
                return
            self.state.talkovers += 1
            self._pending_interruption = True
            log_event(
                "LIVEKIT_DYNAMICS_TALKOVER", agent=self.agent_id, call=self.call_id, n=self.state.talkovers,
                stop_ms=round(stop_ms) if stop_ms is not None else "na",
            )
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=interrupted")

    def on_agent_text(self, text: str) -> None:
        """The agent finished a line. Remember what kind of line it was (a question for a name, a price, a confirmation...)."""
        try:
            if not isinstance(text, str):
                return
            self.state.last_agent_kind = classify_agent_line(text, self.cfg)
            self._recent_agent_text = text[:600]
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=agent_text")

    def next_interrupt_line(self) -> Optional[str]:
        """The next "please go ahead" line in the caller's language, rotating through the list. None when the language has none."""
        lines = self.cfg.interrupt_lines.get(self.state.language or "") or []
        if not lines:
            return None
        return lines[self.state.interrupt_lines % len(lines)]

    def is_backchannel(self, text: str, agent_speaking: bool) -> bool:
        try:
            return is_backchannel(text, agent_speaking, self._recent_agent_text, self.cfg)
        except Exception:
            return False

    def on_user_turn_completed(self, text: str, language=None, now: Optional[float] = None) -> TurnDecision:
        decision = TurnDecision()
        try:
            now = self._now(now)
            st = self.state
            self._update_language(language if language is not None else self._stt_language, text)
            turn_seconds = None
            if self._turn_start is not None:
                end = self._last_user_end if self._last_user_end is not None else now
                turn_seconds = max(0.0, end - self._turn_start)
            words = len(text.split()) if isinstance(text, str) else 0
            if flags.behaviour_enabled("pacing"):
                before = st.repeat_count
                self.pacing.observe_turn(st, text, words, turn_seconds)
                if st.repeat_count > before:
                    log_event("LIVEKIT_DYNAMICS_REPEAT_REQUEST", agent=self.agent_id, call=self.call_id, n=st.repeat_count)
                decision.speaking_rate = self.pacing.rate(st)
            if flags.behaviour_enabled("bargein", self._row) and self._pending_interruption:
                # The caller cut the agent off with this turn. One of three things, decided by what was said:
                #  1. only an interrupt phrase ("wait wait", "please listen", "sorry"): a short "please go ahead" line, no model reply;
                #  2. only a listening word ("okay", "hmm") that stopped the agent by mistake: the model carries on where it stopped;
                #  3. anything else: an ordinary turn, the model simply answers.
                self._pending_interruption = False
                st.recoveries += 1
                if isinstance(text, str) and interrupt_rules.is_interrupt_phrase(text, self.cfg):
                    line = self.next_interrupt_line()
                    if line:
                        st.interrupt_lines += 1
                        decision.interrupt_line = line
                        log_event("LIVEKIT_DYNAMICS_INTERRUPT_LINE", agent=self.agent_id, call=self.call_id, n=st.interrupt_lines, language=st.language or "na")
                        return decision
                elif isinstance(text, str) and self.is_backchannel(text, True):
                    decision.add_instruction = self.cfg.instruction_resume_after_ack or None
                    log_event("LIVEKIT_DYNAMICS_RECOVERY", agent=self.agent_id, call=self.call_id, n=st.recoveries, kind="ack")
                else:
                    log_event("LIVEKIT_DYNAMICS_RECOVERY", agent=self.agent_id, call=self.call_id, n=st.recoveries, kind="answer")

            if flags.behaviour_enabled("acks") and self.acks.should_ack(st, turn_seconds, st.last_agent_kind, text, now):
                wording = self.acks.ack_text(st.language, st.acks_played)
                if wording:
                    decision.ack_text = wording
                    st.last_ack_ts = now
                    st.acks_played += 1
                    log_event("LIVEKIT_DYNAMICS_ACK", agent=self.agent_id, call=self.call_id, language=st.language or "na", n=st.acks_played)
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=turn_completed")
        finally:
            self._turn_start = None
        return decision

    def on_tool_span_start(self, expected_ms, language: Optional[str] = None) -> Optional[str]:
        """A tool or retrieval span has started and is expected to take `expected_ms`. Returns a filler line or None."""
        try:
            self._span_running = True
            if not flags.behaviour_enabled("fillers"):
                return None
            lang = language if language in ("hindi", "english", "bengali") else self.state.language
            phrase = self.fillers.should_fill(
                True, expected_ms, lang, line_kind=self.state.last_agent_kind, counter=self.state.fillers_played,
                formality=self._formality, verbosity=self._verbosity, custom=self._custom_fillers,
            )
            if phrase:
                self.state.fillers_played += 1
                log_event("LIVEKIT_DYNAMICS_FILLER", agent=self.agent_id, call=self.call_id, language=lang or "na", n=self.state.fillers_played)
            return phrase
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=tool_start")
            return None

    def on_tool_span_end(self) -> None:
        self._span_running = False

    # ---- endpointing, applied to the content-aware profile ----------------------------------------
    def apply_to_profile(self, profile: dict) -> dict:
        """The content-aware profile sets the base. This caller's offset (current endpoint minus the starting one) is added to its
        min_delay, then the result is clamped to the bounds. Returns a new dict. The input and module constants are never mutated."""
        try:
            if not flags.behaviour_enabled("endpointing") or "min_delay" not in profile:
                return profile
            offset_ms = self.state.endpoint_ms - self._start_endpoint_ms
            wanted = profile["min_delay"] * 1000.0 + offset_ms
            new_ms = max(float(self.cfg.endpoint_min_ms), min(float(self.cfg.endpoint_max_ms), wanted))
            out = dict(profile)
            out["min_delay"] = new_ms / 1000.0
            if "max_delay" in out:
                out["max_delay"] = max(out["max_delay"], out["min_delay"])
            return out
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=apply_profile")
            return profile

    # ---- TTS text ---------------------------------------------------------------------------------
    def get_lexicon(self) -> Optional[Lexicon]:
        try:
            if not flags.behaviour_enabled("lexicon") or self._lexicon_getter is None:
                return None
            return self._lexicon_getter()
        except Exception:
            return None

    def tts_transform(self, text):
        """Apply the tenant's pronunciation lexicon to text bound for TTS. Chat history keeps the original text."""
        try:
            if not isinstance(text, str) or not flags.behaviour_enabled("lexicon") or self._lexicon_getter is None:
                return text
            lex = self._lexicon_getter()
            return lex.apply(text) if lex is not None else text
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_EVENT_FAILED where=tts_transform")
            return text


def build_dynamics(
    agent_row,
    *,
    call_audio=None,
    clock: Callable[[], float] = time.monotonic,
    tier: Optional[str] = None,
    lexicon_getter: Optional[Callable[[], Optional[Lexicon]]] = None,
    call_id=None,
) -> Optional[DynamicsController]:
    """None when the master switch is off or no behaviour is on: an agent in that state runs exactly as before."""
    try:
        if not flags.any_enabled(agent_row):
            return None
        return DynamicsController(
            agent_row, call_audio=call_audio, clock=clock, tier=tier, lexicon_getter=lexicon_getter, call_id=call_id
        )
    except Exception:
        logger.warning("LIVEKIT_DYNAMICS_BUILD_FAILED")
        return None

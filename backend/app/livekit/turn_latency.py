"""Per turn delay and consumption for one call (for debugging only, nothing is stored and nothing is shown in the app).

LiveKit already reports the time of every stage as separate metrics (end of speech wait, LLM first word, voice first sound). This
module puts them side by side for each turn and prints ONE block per reply between two star banners, so the log answers
"where did the time go?" at a glance. At the end of the call it prints a second block with p50, p95 and max per stage and the
tokens, characters and audio seconds the call used.

Switch: LATENCY_LOGGING_ENABLED (off by default). Numbers, model names and counters only: never what anyone said.

How a turn is put together (all from LiveKit's own metrics, matched by `speech_id`):
  1. wait after caller stopped     EOUMetrics.end_of_utterance_delay
  2. agent work before the LLM     EOUMetrics.on_user_turn_completed_delay (the Knowledge Base search is waited for inside it)
  3. LLM first word                LLMMetrics.ttft
  4. voice first sound             TTSMetrics.ttfb
The total is 1 + 2 + 3 + 4 and is a SERVER SIDE estimate: network, phone line and audio playback are not in it.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any, Callable

from app.livekit.llm_cache_stats import percentile

logger = logging.getLogger("turn_latency")

STAR = "*" * 20
STAGES = (
    ("wait", "1. wait after caller stopped talking"),
    ("callback", "2. agent work before the LLM"),
    ("llm", "3. LLM first word"),
    ("tts", "4. voice first sound"),
)
LATE_LLM_GRACE_S = 1.0  # a voice metric normally arrives after the LLM one; wait this long for a late LLM metric, then print what we have


def _ms(seconds: Any) -> float | None:
    """Seconds from LiveKit to milliseconds. LiveKit uses -1 (and sometimes 0.0) for "not measured"."""
    try:
        value = float(seconds)
    except (TypeError, ValueError):
        return None
    return None if value < 0 else value * 1000.0


def _fmt(value: float | None) -> str:
    return "n/a" if value is None else f"{value:,.0f}"


def _raw(value: float | None) -> str:
    """The same number for the machine line (no thousands comma)."""
    return "n/a" if value is None else f"{value:.0f}"


@dataclass
class _Turn:
    key: str
    wait: float | None = None
    callback: float | None = None
    llm: float | None = None
    tts: float | None = None
    transcript: float | None = None  # how long the caller's words took to arrive after speech ended (inside step 1, shown as a note)
    kb: list[tuple[float, str]] = field(default_factory=list)  # (ms, source) of the searches that served this turn
    model: str = "unknown"
    prompt: int = 0
    cached: int = 0
    completion: int = 0
    llm_cancelled: bool = False
    tts_chars: int = 0
    tts_audio_s: float = 0.0
    has_eou: bool = False
    has_llm: bool = False
    has_tts: bool = False
    emitted: bool = False
    number: int = 0

    @property
    def kind(self) -> str:
        return "reply" if self.has_eou else "greeting"

    def parts(self) -> dict[str, float | None]:
        return {"wait": self.wait, "callback": self.callback, "llm": self.llm, "tts": self.tts}

    def total(self) -> float | None:
        values = [v for v in self.parts().values() if v is not None]
        return sum(values) if values else None

    def complete(self) -> bool:
        return all(v is not None for v in self.parts().values())


class TurnLatency:
    """One per call. Not thread-safe: LiveKit runs a call on one event loop. Every public method swallows its own errors."""

    def __init__(self, call_id: Any = None, emit: Callable[[str], None] | None = None) -> None:
        self.call_id = call_id
        self._emit = emit or logger.info
        self._turns: dict[str, _Turn] = {}
        self._order: list[_Turn] = []
        self._kb_pending: list[tuple[float, str]] = []
        self._anon = 0
        self._open_eou: _Turn | None = None  # an end-of-speech report that had no speech id, waiting for its LLM and voice numbers
        self._numbered = 0
        # whole call consumption (counted when the metric arrives, so a late metric is never lost)
        self.llm_requests = 0
        self.prompt = 0
        self.cached = 0
        self.completion = 0
        self.tts_chars = 0
        self.tts_audio_s = 0.0
        self.stt_audio_s = 0.0

    # ---- input ------------------------------------------------------------------------------------------------------------
    def note_kb(self, ms: float, source: str) -> None:
        """Called by the Knowledge Base search for every search it runs. Attached to the next turn that reports its end-of-speech numbers."""
        try:
            self._kb_pending.append((float(ms), str(source)))
        except Exception:  # noqa: BLE001
            logger.exception("[call=%s] LATENCY_NOTE_KB_FAILED", self.call_id)

    def feed(self, m: Any) -> None:
        """Takes one LiveKit metrics object. Never raises."""
        try:
            self._feed(m)
        except Exception:  # noqa: BLE001
            logger.exception("[call=%s] LATENCY_FEED_FAILED", self.call_id)

    def _turn(self, speech_id: str | None, *, after_eou: bool = False) -> _Turn:
        """The turn for a speech id. `after_eou` (LLM and voice metrics): when the id is new but an end-of-speech report that carried no
        id is still waiting, the two belong together, so the LLM and voice numbers join that turn instead of starting a second one."""
        if speech_id is None:
            self._anon += 1
            speech_id = f"anon-{self._anon}"
        turn = self._turns.get(speech_id)
        if turn is None:
            if after_eou and self._open_eou is not None:
                turn, self._open_eou = self._open_eou, None
                self._turns[speech_id] = turn
            else:
                turn = self._turns[speech_id] = _Turn(key=speech_id)
                self._order.append(turn)
        return turn

    def _feed(self, m: Any) -> None:
        kind = getattr(m, "type", type(m).__name__)
        speech_id = getattr(m, "speech_id", None)
        if kind == "stt_metrics":
            self.stt_audio_s += float(getattr(m, "audio_duration", 0.0) or 0.0)
        elif kind == "eou_metrics":
            turn = self._turn(speech_id)
            self._open_eou = turn if speech_id is None else None
            turn.has_eou = True
            turn.wait = _ms(getattr(m, "end_of_utterance_delay", None))
            turn.callback = _ms(getattr(m, "on_user_turn_completed_delay", None))
            turn.transcript = _ms(getattr(m, "transcription_delay", None))
            turn.kb, self._kb_pending = self._kb_pending, []
        elif kind == "llm_metrics":
            turn = self._turn(speech_id, after_eou=True)
            turn.has_llm = True
            turn.llm = _ms(getattr(m, "ttft", None))
            meta = getattr(m, "metadata", None)
            turn.model = getattr(meta, "model_name", None) or "unknown"
            turn.prompt = int(getattr(m, "prompt_tokens", 0) or 0)
            turn.cached = int(getattr(m, "prompt_cached_tokens", 0) or 0)
            turn.completion = int(getattr(m, "completion_tokens", 0) or 0)
            turn.llm_cancelled = bool(getattr(m, "cancelled", False))
            self.llm_requests += 1
            self.prompt += turn.prompt
            self.cached += turn.cached
            self.completion += turn.completion
            if turn.has_tts:
                self._emit_turn(turn)
        elif kind == "tts_metrics":
            turn = self._turn(speech_id, after_eou=True)
            chars = int(getattr(m, "characters_count", 0) or 0)
            audio = float(getattr(m, "audio_duration", 0.0) or 0.0)
            turn.tts_chars += chars
            turn.tts_audio_s += audio
            self.tts_chars += chars
            self.tts_audio_s += audio
            if not turn.has_tts:  # a reply can be spoken in several pieces: the first one gives "time to first sound"
                turn.has_tts = True
                turn.tts = _ms(getattr(m, "ttfb", None))
                if turn.has_llm:
                    self._emit_turn(turn)
                else:
                    self._later(turn)

    def _later(self, turn: _Turn) -> None:
        """The LLM metric of this turn has not arrived yet: print what we have after a short wait (or when the LLM metric comes)."""
        try:
            asyncio.get_running_loop().call_later(LATE_LLM_GRACE_S, self._emit_turn, turn)
        except RuntimeError:  # no running loop (a unit test): the block is printed by flush()
            pass

    # ---- output -----------------------------------------------------------------------------------------------------------
    def _emit_turn(self, turn: _Turn) -> None:
        if turn.emitted:
            return
        turn.emitted = True
        self._numbered += 1
        turn.number = self._numbered
        try:
            self._emit(self.turn_block(turn))
        except Exception:  # noqa: BLE001
            logger.exception("[call=%s] LATENCY_EMIT_FAILED", self.call_id)

    def flush(self) -> None:
        """Call end: print any turn that has not been printed yet (an interrupted or never-spoken reply)."""
        for turn in self._order:
            if not turn.emitted and (turn.has_tts or turn.has_llm or turn.has_eou):
                self._emit_turn(turn)

    def _p(self, text: str) -> str:
        return f"[call={self.call_id}] {text}"

    def turn_block(self, t: _Turn) -> str:
        total = t.total()
        slow_key, slow_ms = None, 0.0
        for key, _label in STAGES:
            value = t.parts()[key]
            if value is not None and value > slow_ms:
                slow_key, slow_ms = key, value
        labels = dict(STAGES)
        lines = [f"{STAR} LATENCY_TURN_BEGIN turn={t.number} kind={t.kind} {STAR}"]
        if t.kind == "greeting":
            lines.append("LATENCY  opening greeting (the caller had not spoken yet)")
            lines.append(f"LATENCY    {labels['tts']:<40}: {_fmt(t.tts):>7} ms")
        else:
            lines.append("LATENCY  DELAY in milliseconds, one step after the other")
            for key, label in STAGES:
                extra = ""
                if key == "callback" and t.kb:
                    biggest = max(t.kb)
                    extra = f"   (Knowledge Base search {_fmt(biggest[0])} ms, source={biggest[1]}, searches={len(t.kb)})"
                lines.append(f"LATENCY    {label:<40}: {_fmt(t.parts()[key]):>7} ms{extra}")
            share = f" ({100.0 * slow_ms / total:.0f}% of total)" if total and slow_key else ""
            partial = "" if t.complete() else "   [partial: a step was not reported]"
            lines.append(f"LATENCY    {'TOTAL until the caller hears the reply':<40}: {_fmt(total):>7} ms{partial}")
            if slow_key:
                lines.append(f"LATENCY    slowest step: {labels[slow_key]}{share}")
            if t.transcript is not None:
                lines.append(f"LATENCY    note: the caller's words arrived {_fmt(t.transcript)} ms after speech ended (inside step 1)")
        if t.has_llm or t.has_tts:
            lines.append("LATENCY  CONSUMPTION")
            if t.has_llm:
                cancelled = "   [interrupted]" if t.llm_cancelled else ""
                lines.append(f"LATENCY    LLM  model={t.model}  input={t.prompt:,} tokens (cached {t.cached:,})  output={t.completion:,} tokens{cancelled}")
            if t.has_tts:
                lines.append(f"LATENCY    TTS  characters={t.tts_chars:,}  audio={t.tts_audio_s:.1f} s")
        kb_ms = max(t.kb)[0] if t.kb else 0.0
        lines.append(
            "LATENCY_DATA "
            f"turn={t.number} kind={t.kind} wait={_raw(t.wait)} callback={_raw(t.callback)} kb={kb_ms:.0f} llm={_raw(t.llm)} tts={_raw(t.tts)} "
            f"total={_raw(total)} model={t.model} in={t.prompt} cached={t.cached} out={t.completion} chars={t.tts_chars}"
        )
        lines.append(f"{STAR} LATENCY_TURN_END turn={t.number} {STAR}")
        return "\n".join(self._p(line) for line in lines)

    def summary_block(self) -> str | None:
        replies = [t for t in self._order if t.emitted and t.kind == "reply" and t.total() is not None]
        greeting = next((t for t in self._order if t.emitted and t.kind == "greeting" and t.tts is not None), None)
        if not replies and greeting is None and not self.llm_requests:
            return None
        lines = [f"{STAR} LATENCY_CALL_SUMMARY_BEGIN {STAR}"]
        if greeting is not None:
            lines.append(f"LATENCY  opening greeting: voice first sound {_fmt(greeting.tts)} ms")
        if replies:
            totals = [t.total() for t in replies]
            lines.append(f"LATENCY  replies measured: {len(replies)} (the greeting is not counted)")
            lines.append(
                f"LATENCY  TOTAL until the caller hears the reply, ms:  p50={_fmt(percentile(totals, 50))}  "
                f"p95={_fmt(percentile(totals, 95))}  max={_fmt(max(totals))}"
            )
            lines.append(f"LATENCY    {'step':<40} {'p50':>7} {'p95':>7} {'max':>7} {'share':>7}")
            grand = sum(totals) or 1.0
            best_key, best_sum = None, -1.0
            for key, label in STAGES:
                values = [t.parts()[key] for t in replies if t.parts()[key] is not None]
                if not values:
                    lines.append(f"LATENCY    {label:<40} {'n/a':>7} {'n/a':>7} {'n/a':>7} {'n/a':>7}")
                    continue
                stage_sum = sum(values)
                if stage_sum > best_sum:
                    best_key, best_sum = key, stage_sum
                lines.append(
                    f"LATENCY    {label:<40} {_fmt(percentile(values, 50)):>7} {_fmt(percentile(values, 95)):>7} "
                    f"{_fmt(max(values)):>7} {100.0 * stage_sum / grand:>6.0f}%"
                )
            kb_values = [max(t.kb)[0] for t in replies if t.kb]
            if kb_values:
                lines.append(
                    f"LATENCY    {'   of step 2: Knowledge Base search':<40} {_fmt(percentile(kb_values, 50)):>7} "
                    f"{_fmt(percentile(kb_values, 95)):>7} {_fmt(max(kb_values)):>7}   (turns with a search: {len(kb_values)})"
                )
            if best_key:
                lines.append(f"LATENCY  biggest share of the waiting: {dict(STAGES)[best_key]}")
        lines.append("LATENCY  CONSUMPTION for the whole call")
        lines.append(
            f"LATENCY    LLM  requests={self.llm_requests}  input={self.prompt:,} tokens (cached {self.cached:,})  output={self.completion:,} tokens"
        )
        lines.append(f"LATENCY    TTS  characters={self.tts_chars:,}  audio={self.tts_audio_s:.1f} s")
        lines.append(f"LATENCY    STT  audio={self.stt_audio_s:.1f} s")
        lines.append(f"{STAR} LATENCY_CALL_SUMMARY_END {STAR}")
        return "\n".join(self._p(line) for line in lines)

    def finish(self) -> None:
        """Call end: print the turns still waiting, then the summary. Never raises."""
        try:
            self.flush()
            block = self.summary_block()
            if block:
                self._emit(block)
        except Exception:  # noqa: BLE001
            logger.exception("[call=%s] LATENCY_SUMMARY_FAILED", self.call_id)

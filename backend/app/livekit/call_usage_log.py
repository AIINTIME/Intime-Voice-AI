"""Per-call consumption for LLM, STT and TTS: the collector always runs and its totals are saved to the database at call end; the CALL_USAGE log lines are printed only when CONSUMPTION_LOGGING_ENABLED is on (off by default).

LiveKit's agent framework emits one usage report per provider request ("metrics_collected": LLMMetrics, STTMetrics, TTSMetrics).
This module turns each report into one log line while the call runs, adds the reports up per service, provider and model, and at call
end gives the totals plus a cross-check against the framework's own running total (AgentSession.usage).

What is counted, straight from the installed livekit-agents 1.8.2 metric objects (livekit/agents/metrics/base.py):
- LLM: prompt tokens (cached tokens are inside them), completion tokens, cached read tokens, cache write tokens, reasoning tokens.
- STT: audio seconds pushed to the provider (streaming plugins report in chunks; batch plugins report once per speech segment).
- TTS: characters (the framework's len(text) count, not a provider-billed count) and generated audio seconds. Token counts only when the
  plugin reports them (OpenAI gpt-4o-mini-tts); otherwise they print as na.

Limits worth knowing when reading the lines (the same limits the framework has, nothing here hides them):
- Requests the provider bills but the framework never reports (failed attempts, some cancelled streams, fallback recovery probes) are
  missing. A cancelled request usually carries 0 or partial tokens.
- A 0 can mean "not reported" for some providers (for example cache write tokens on OpenAI, reasoning tokens on Gemini and Anthropic).
  Every line names the provider and model so that is readable.
- Credits and cost are not computed here. Numbers and names only, never caller words, prompts or keys.

Every field is read defensively: an SDK that renames or drops one must not break the call's metrics handler. Not thread-safe: LiveKit
runs one call on one event loop and each call owns its own CallUsageLog.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

UNKNOWN = "unknown"
NA = "na"

# Cross-check tolerance for seconds: the framework and this collector add the same floats, so only float noise can differ.
_SECONDS_TOLERANCE = 0.01


def _text(value: Any, default: str = NA) -> str:
    """A log-safe token: no spaces, so every line stays key=value parseable. Empty becomes `na`."""
    s = str(value).strip() if value is not None else ""
    return s.replace(" ", "_") if s else default


def _int(value: Any) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def _float(value: Any) -> float:
    try:
        return float(value or 0.0)
    except (TypeError, ValueError):
        return 0.0


@dataclass
class _Totals:
    """Running sums for one (service, provider, model). Fields a service does not use stay 0."""

    events: int = 0
    cancelled: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cached_tokens: int = 0
    cache_creation_tokens: int = 0
    reasoning_tokens: int = 0
    audio_seconds: float = 0.0
    characters: int = 0
    tokens_reported: bool = False  # TTS and STT: some plugin gave a token count, so 0 is a real 0 and not "na"

    def add(self, other: "_Totals") -> None:
        self.events += other.events
        self.cancelled += other.cancelled
        self.input_tokens += other.input_tokens
        self.output_tokens += other.output_tokens
        self.cached_tokens += other.cached_tokens
        self.cache_creation_tokens += other.cache_creation_tokens
        self.reasoning_tokens += other.reasoning_tokens
        self.audio_seconds += other.audio_seconds
        self.characters += other.characters
        self.tokens_reported = self.tokens_reported or other.tokens_reported


class CallUsageLog:
    """Per-call accumulator. One instance per call, always created: its totals are saved to the database at call end
    (app/services/call_usage_store.py). `log_lines` says whether the CALL_USAGE log lines are printed (the worker passes
    CONSUMPTION_LOGGING_ENABLED); it never changes what is counted or saved."""

    def __init__(self, log_lines: bool = True) -> None:
        self.log_lines = log_lines
        self._totals: dict[tuple[str, str, str], _Totals] = {}

    # ---- one usage report -> one line -------------------------------------------------------------------------------------

    def record(self, call_id: Any, m: Any) -> str | None:
        """Takes one LiveKit metrics object. Returns the CALL_USAGE_EVENT line to log, or None for a metric that is not LLM, STT or TTS
        usage (and for the STT connection-timing report, which carries no audio)."""
        kind = getattr(m, "type", None)
        meta = getattr(m, "metadata", None)
        provider = _text(getattr(meta, "model_provider", None), UNKNOWN)
        model = _text(getattr(meta, "model_name", None), UNKNOWN)
        request_id = _text(getattr(m, "request_id", None))
        prefix = f"[call={call_id}] CALL_USAGE_EVENT"

        if kind == "llm_metrics":
            cancelled = bool(getattr(m, "cancelled", False))
            t = _Totals(
                events=1,
                cancelled=1 if cancelled else 0,
                input_tokens=_int(getattr(m, "prompt_tokens", 0)),
                output_tokens=_int(getattr(m, "completion_tokens", 0)),
                cached_tokens=_int(getattr(m, "prompt_cached_tokens", 0)),
                cache_creation_tokens=_int(getattr(m, "cache_creation_tokens", 0)),
                reasoning_tokens=_int(getattr(m, "reasoning_tokens", 0)),
            )
            self._add("llm", provider, model, t)
            return (
                f"{prefix} service=llm provider={provider} model={model} request_id={request_id} "
                f"speech_id={_text(getattr(m, 'speech_id', None))} input_tokens={t.input_tokens} output_tokens={t.output_tokens} "
                f"cached_tokens={t.cached_tokens} cache_creation_tokens={t.cache_creation_tokens} "
                f"reasoning_tokens={t.reasoning_tokens} cancelled={cancelled}"
            )

        if kind == "stt_metrics":
            seconds = _float(getattr(m, "audio_duration", 0.0))
            tokens_in = _int(getattr(m, "input_tokens", 0))
            tokens_out = _int(getattr(m, "output_tokens", 0))
            if seconds <= 0 and not tokens_in and not tokens_out:
                return None  # the per-stream connection-timing report: no audio, nothing consumed
            t = _Totals(
                events=1,
                input_tokens=tokens_in,
                output_tokens=tokens_out,
                audio_seconds=seconds,
                tokens_reported=bool(tokens_in or tokens_out),
            )
            self._add("stt", provider, model, t)
            tokens = f" input_tokens={tokens_in} output_tokens={tokens_out}" if t.tokens_reported else ""
            return (
                f"{prefix} service=stt provider={provider} model={model} request_id={request_id} "
                f"audio_seconds={seconds:.3f} streamed={bool(getattr(m, 'streamed', False))}{tokens}"
            )

        if kind == "tts_metrics":
            cancelled = bool(getattr(m, "cancelled", False))
            tokens_in = _int(getattr(m, "input_tokens", 0))
            tokens_out = _int(getattr(m, "output_tokens", 0))
            t = _Totals(
                events=1,
                cancelled=1 if cancelled else 0,
                input_tokens=tokens_in,
                output_tokens=tokens_out,
                audio_seconds=_float(getattr(m, "audio_duration", 0.0)),
                characters=_int(getattr(m, "characters_count", 0)),
                tokens_reported=bool(tokens_in or tokens_out),
            )
            self._add("tts", provider, model, t)
            shown_in = str(tokens_in) if t.tokens_reported else NA
            shown_out = str(tokens_out) if t.tokens_reported else NA
            return (
                f"{prefix} service=tts provider={provider} model={model} request_id={request_id} "
                f"speech_id={_text(getattr(m, 'speech_id', None))} characters={t.characters} audio_seconds={t.audio_seconds:.3f} "
                f"input_tokens={shown_in} output_tokens={shown_out} cancelled={cancelled}"
            )

        return None

    def _add(self, service: str, provider: str, model: str, t: _Totals) -> None:
        self._totals.setdefault((service, provider, model), _Totals()).add(t)

    # ---- call start -> one line -------------------------------------------------------------------------------------------

    @staticmethod
    def start_line(call_id: Any, direction: Any, agent: Any) -> str:
        """CALL_USAGE_START: the call began and consumption logging is on, with the providers the agent is configured to use (the
        configured ids, not necessarily the model that ends up serving a turn: a fallback or routing can change that). Ids only."""
        return (
            f"[call={call_id}] CALL_USAGE_START direction={_text(direction)} agent={_text(getattr(agent, 'name', None))} "
            f"llm={_text(getattr(agent, 'llm_primary', None))} llm_fallback={_text(getattr(agent, 'llm_fallback', None))} "
            f"stt={_text(getattr(agent, 'stt_primary', None))} stt_fallback={_text(getattr(agent, 'stt_fallback', None))} "
            f"tts={_text(getattr(agent, 'tts_primary_voice', None))} tts_fallback={_text(getattr(agent, 'tts_fallback_voice', None))}"
        )

    # ---- call end -> summary, totals, cross-check -------------------------------------------------------------------------

    @staticmethod
    def _banner(call_id: Any, label: str) -> str:
        return f"[call={call_id}] {'*' * 20} {label} {'*' * 20}"

    def final_lines(self, call_id: Any, session_usage: Any = None) -> list[str]:
        """The whole end-of-call block, wrapped in two star banners (CALL_USAGE_FINAL_BEGIN and CALL_USAGE_FINAL_END) so the result of a
        disconnected call stands out in a busy log. The banners carry CALL_USAGE, so `grep CALL_USAGE` still finds them."""
        return [
            self._banner(call_id, "CALL_USAGE_FINAL_BEGIN"),
            *self.summary_lines(call_id, session_usage),
            self._banner(call_id, "CALL_USAGE_FINAL_END"),
        ]

    # ---- call end -> rows for the database --------------------------------------------------------------------------------

    def rows(self, role_hints: dict[str, list[tuple[str, str]]] | None = None) -> list[dict[str, Any]]:
        """One dict per (service, provider, model), shaped like the call_usage_items columns (app/models/call_usage.py). Empty when
        the call reported no usage. LLM counters are always numbers. STT and TTS token counters are None unless the plugin reported
        them (None means "not reported", never zero). `role_hints` comes from role_hints(): per service, the (provider, model) the
        agent was set to use, primary first then fallback."""
        out: list[dict[str, Any]] = []
        for (service, provider, model) in sorted(self._totals):
            t = self._totals[(service, provider, model)]
            row: dict[str, Any] = {
                "service": service,
                "provider": provider,
                "model": model,
                "role": self._role(service, provider, model, role_hints),
                "requests": t.events,
                "cancelled": t.cancelled,
                "input_tokens": None,
                "output_tokens": None,
                "cached_tokens": None,
                "cache_creation_tokens": None,
                "reasoning_tokens": None,
                "audio_seconds": None,
                "characters": None,
            }
            if service == "llm":
                row.update(
                    input_tokens=t.input_tokens, output_tokens=t.output_tokens, cached_tokens=t.cached_tokens,
                    cache_creation_tokens=t.cache_creation_tokens, reasoning_tokens=t.reasoning_tokens,
                )
            else:
                row["audio_seconds"] = round(t.audio_seconds, 3)
                if t.tokens_reported:
                    row.update(input_tokens=t.input_tokens, output_tokens=t.output_tokens)
                if service == "tts":
                    row["characters"] = t.characters
            out.append(row)
        return out

    @staticmethod
    def _role(service: str, provider: str, model: str, role_hints: dict[str, list[tuple[str, str]]] | None) -> str:
        """primary, fallback or other. Best effort: matches the reported provider and model against the instances the agent's session
        was built with (first is the primary, second the fallback). Anything that matches neither is `other` (a router, an unknown name)."""
        hints = (role_hints or {}).get(service) or []
        for index, (hint_provider, hint_model) in enumerate(hints[:2]):
            if (hint_provider, hint_model) == (provider, model):
                return "primary" if index == 0 else "fallback"
        return "other"

    def crosscheck_match(self, session_usage: Any = None) -> bool | None:
        """True when our totals equal LiveKit's own running totals, False when they differ, None when that total is not available."""
        mismatches = self._crosscheck_mismatches(self._per_service(), session_usage)
        return None if mismatches is None else not mismatches

    def _per_service(self) -> dict[str, _Totals]:
        per_service: dict[str, _Totals] = {}
        for (service, _provider, _model) in sorted(self._totals):
            per_service.setdefault(service, _Totals()).add(self._totals[(service, _provider, _model)])
        return per_service

    def summary_lines(self, call_id: Any, session_usage: Any = None) -> list[str]:
        """CALL_USAGE_SUMMARY per service, provider and model, CALL_USAGE_TOTAL per service, then one CALL_USAGE_CROSSCHECK line when the
        framework's own session usage is passed. Never empty: a call that reported no usage (for example a test call cancelled before the
        first STT, LLM or TTS report) still prints one `CALL_USAGE_TOTAL service=none events=0` line, so the end of every call shows."""
        lines: list[str] = []
        per_service: dict[str, _Totals] = {}
        for (service, provider, model) in sorted(self._totals):
            t = self._totals[(service, provider, model)]
            lines.append(f"[call={call_id}] CALL_USAGE_SUMMARY service={service} provider={provider} model={model} {self._fields(service, t)}")
            per_service.setdefault(service, _Totals()).add(t)
        for service in ("llm", "stt", "tts"):
            if service in per_service:
                lines.append(f"[call={call_id}] CALL_USAGE_TOTAL service={service} {self._fields(service, per_service[service])}")
        if not per_service:
            lines.append(f"[call={call_id}] CALL_USAGE_TOTAL service=none events=0 note=no_usage_reported_for_this_call")
        crosscheck = self._crosscheck_line(call_id, per_service, session_usage)
        if crosscheck:
            lines.append(crosscheck)
        return lines

    @staticmethod
    def _fields(service: str, t: _Totals) -> str:
        if service == "llm":
            return (
                f"requests={t.events} input_tokens={t.input_tokens} output_tokens={t.output_tokens} cached_tokens={t.cached_tokens} "
                f"cache_creation_tokens={t.cache_creation_tokens} reasoning_tokens={t.reasoning_tokens} cancelled={t.cancelled}"
            )
        if service == "stt":
            tokens = f" input_tokens={t.input_tokens} output_tokens={t.output_tokens}" if t.tokens_reported else ""
            return f"reports={t.events} audio_seconds={t.audio_seconds:.3f}{tokens}"
        shown_in = str(t.input_tokens) if t.tokens_reported else NA
        shown_out = str(t.output_tokens) if t.tokens_reported else NA
        return (
            f"syntheses={t.events} characters={t.characters} audio_seconds={t.audio_seconds:.3f} "
            f"input_tokens={shown_in} output_tokens={shown_out} cancelled={t.cancelled}"
        )

    @classmethod
    def _crosscheck_line(cls, call_id: Any, per_service: dict[str, _Totals], session_usage: Any) -> str | None:
        """Compares our sums with LiveKit's cumulative AgentSession.usage. Match means the two independent adders agree, so no event was
        dropped or double counted by this collector. It says nothing about what the provider billed."""
        mismatches = cls._crosscheck_mismatches(per_service, session_usage)
        if mismatches is None:
            return None
        if mismatches:
            return f"[call={call_id}] CALL_USAGE_CROSSCHECK match=false mismatches={';'.join(mismatches)}"
        return f"[call={call_id}] CALL_USAGE_CROSSCHECK match=true"

    @staticmethod
    def _crosscheck_mismatches(per_service: dict[str, _Totals], session_usage: Any) -> list[str] | None:
        """The fields where our sums and LiveKit's differ (empty list = they agree). None when LiveKit's total was not passed."""
        if session_usage is None:
            return None
        sdk = {"llm": _Totals(), "stt": _Totals(), "tts": _Totals()}
        for item in getattr(session_usage, "model_usage", None) or []:
            kind = getattr(item, "type", None)
            if kind == "llm_usage":
                s = sdk["llm"]
                s.input_tokens += _int(getattr(item, "input_tokens", 0))
                s.output_tokens += _int(getattr(item, "output_tokens", 0))
                s.cached_tokens += _int(getattr(item, "input_cached_tokens", 0))
            elif kind == "stt_usage":
                sdk["stt"].audio_seconds += _float(getattr(item, "audio_duration", 0.0))
            elif kind == "tts_usage":
                sdk["tts"].characters += _int(getattr(item, "characters_count", 0))
                sdk["tts"].audio_seconds += _float(getattr(item, "audio_duration", 0.0))
        ours = {s: per_service.get(s, _Totals()) for s in ("llm", "stt", "tts")}
        pairs = [
            ("llm.input_tokens", ours["llm"].input_tokens, sdk["llm"].input_tokens, 0),
            ("llm.output_tokens", ours["llm"].output_tokens, sdk["llm"].output_tokens, 0),
            ("llm.cached_tokens", ours["llm"].cached_tokens, sdk["llm"].cached_tokens, 0),
            ("stt.audio_seconds", ours["stt"].audio_seconds, sdk["stt"].audio_seconds, _SECONDS_TOLERANCE),
            ("tts.characters", ours["tts"].characters, sdk["tts"].characters, 0),
            ("tts.audio_seconds", ours["tts"].audio_seconds, sdk["tts"].audio_seconds, _SECONDS_TOLERANCE),
        ]
        mismatches = [f"{name}(ours={a:.3f},livekit={b:.3f})" if tol else f"{name}(ours={int(a)},livekit={int(b)})"
                      for name, a, b, tol in pairs if abs(a - b) > tol]
        return mismatches


def role_hints(session: Any) -> dict[str, list[tuple[str, str]]]:
    """For each service, the (provider, model) pairs the agent's session was built with, primary first, then the fallback. Read from
    the framework's fallback adapters (the instance list, then each instance's metrics metadata: the same names its usage reports
    carry). A session with no fallback gives one pair. Never raises: anything unreadable gives no hint, and the role becomes `other`."""
    hints: dict[str, list[tuple[str, str]]] = {}
    for service in ("llm", "stt", "tts"):
        try:
            component = getattr(session, service, None)
            if component is None:
                continue
            instances = getattr(component, f"_{service}_instances", None) or [component]
            pairs: list[tuple[str, str]] = []
            for inst in instances:
                meta = getattr(inst, "metrics_metadata", None)
                provider = getattr(meta, "model_provider", None) if meta is not None else getattr(inst, "provider", None)
                model = getattr(meta, "model_name", None) if meta is not None else getattr(inst, "model", None)
                pairs.append((_text(provider, UNKNOWN), _text(model, UNKNOWN)))
            hints[service] = pairs
        except Exception:
            continue
    return hints

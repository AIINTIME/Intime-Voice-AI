"""Cached-token logging for one call (docs: h11-prompt-caching-implementation-plan, Phase 1).

LiveKit reports, for every LLM request, how many input tokens the provider read from its prompt cache
(`prompt_cached_tokens`) and, for Claude, how many it wrote (`cache_creation_tokens`). This module keeps those numbers per
model for one call, so the cached share can be read in the worker log, per model.

Why per model: a provider keeps a separate cache for each model. With blended routing a call can use a light model and a
bigger one, and the bigger model usually starts cold. An average over both would hide that.

"0 cached" is ambiguous on OpenAI and Gemini: it can mean a miss or "not reported". Claude reports both fields.

This only counts and logs. It never touches a call, and it stores numbers and model names only, never caller words.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

UNKNOWN_MODEL = "unknown"


def share_pct(cached: int, prompt: int) -> float | None:
    """Cached input as a percentage of all input, or None when there was no input to measure."""
    if prompt <= 0:
        return None
    return round(100.0 * cached / prompt, 1)


def percentile(values: list[float], q: float) -> float | None:
    """Nearest-rank percentile (q between 0 and 100) of a list of numbers, or None for an empty list."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, -(-len(ordered) * q // 100))  # ceiling without importing math
    return ordered[min(int(rank), len(ordered)) - 1]


def _fmt_share(value: float | None) -> str:
    return "n/a" if value is None else f"{value:.1f}%"


def _fmt_seconds(value: float | None) -> str:
    return "n/a" if value is None else f"{value:.3f}s"


@dataclass
class _ModelStats:
    provider: str = UNKNOWN_MODEL
    requests: int = 0
    prompt: int = 0
    cached: int = 0
    created: int = 0
    completion: int = 0
    cancelled: int = 0
    ttfts: list[float] = field(default_factory=list)


class LlmCacheStats:
    """Per-call accumulator. Not thread-safe: LiveKit runs one call on one event loop."""

    def __init__(self) -> None:
        self._models: dict[str, _ModelStats] = {}
        self._first_request: tuple[int, int] | None = None  # (prompt tokens, cached tokens) of the call's first request

    def record_metrics(self, m: Any) -> dict:
        """Takes one LiveKit LLMMetrics object and returns the numbers worth logging for that request.

        Every field is read defensively: an SDK that drops one must not break the call's metrics handler."""
        meta = getattr(m, "metadata", None)
        model = getattr(meta, "model_name", None) or UNKNOWN_MODEL
        provider = getattr(meta, "model_provider", None) or UNKNOWN_MODEL
        prompt = int(getattr(m, "prompt_tokens", 0) or 0)
        cached = int(getattr(m, "prompt_cached_tokens", 0) or 0)
        created = int(getattr(m, "cache_creation_tokens", 0) or 0)
        completion = int(getattr(m, "completion_tokens", 0) or 0)
        raw_ttft = getattr(m, "ttft", None)
        ttft = float(raw_ttft) if raw_ttft is not None else -1.0
        cancelled = bool(getattr(m, "cancelled", False))

        stats = self._models.setdefault(model, _ModelStats())
        stats.provider = provider
        stats.requests += 1
        if cancelled:
            # A request cut off by the caller speaking over the agent has partial numbers. Count it, keep it out of the share.
            stats.cancelled += 1
        else:
            stats.prompt += prompt
            stats.cached += cached
            stats.created += created
            stats.completion += completion
            if ttft >= 0:
                stats.ttfts.append(ttft)
            if self._first_request is None:
                self._first_request = (prompt, cached)
        return {
            "model": model,
            "provider": provider,
            "prompt_tokens": prompt,
            "cached_tokens": cached,
            "cache_creation_tokens": created,
            "completion_tokens": completion,
            "cached_share_pct": share_pct(cached, prompt),
            "ttft": ttft,
            "cancelled": cancelled,
        }

    @staticmethod
    def turn_line(call_id: Any, info: dict) -> str:
        """The per-request log line. Numbers and model names only."""
        return (
            f"[call={call_id}] LIVEKIT_LLM_CACHE model={info['model']} provider={info['provider']} "
            f"prompt={info['prompt_tokens']} cached={info['cached_tokens']} created={info['cache_creation_tokens']} "
            f"share={_fmt_share(info['cached_share_pct'])} ttft={_fmt_seconds(info['ttft'] if info['ttft'] >= 0 else None)} "
            f"cancelled={info['cancelled']}"
        )

    def summary_lines(self, call_id: Any) -> list[str]:
        """One line per model that served a request, then one total line. Empty when the call made no LLM request."""
        if not self._models:
            return []
        lines: list[str] = []
        total = _ModelStats(provider="all")
        all_ttfts: list[float] = []
        for model in sorted(self._models):
            s = self._models[model]
            lines.append(self._summary_line(call_id, model, s))
            total.requests += s.requests
            total.prompt += s.prompt
            total.cached += s.cached
            total.created += s.created
            total.completion += s.completion
            total.cancelled += s.cancelled
            all_ttfts.extend(s.ttfts)
        total.ttfts = all_ttfts
        first = ""
        if self._first_request is not None:
            first = f" first_request_share={_fmt_share(share_pct(self._first_request[1], self._first_request[0]))}"
        lines.append(self._summary_line(call_id, "ALL", total) + first)
        return lines

    @staticmethod
    def _summary_line(call_id: Any, model: str, s: _ModelStats) -> str:
        return (
            f"[call={call_id}] LIVEKIT_LLM_CACHE_SUMMARY model={model} provider={s.provider} requests={s.requests} "
            f"prompt={s.prompt} cached={s.cached} share={_fmt_share(share_pct(s.cached, s.prompt))} created={s.created} "
            f"cancelled={s.cancelled} ttft_p50={_fmt_seconds(percentile(s.ttfts, 50))} "
            f"ttft_p95={_fmt_seconds(percentile(s.ttfts, 95))}"
        )

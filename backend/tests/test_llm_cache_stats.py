"""Cached-token logging (app/livekit/llm_cache_stats.py) and the Claude prompt-caching switch in provider_mapping.
No network: LiveKit's own LLMMetrics objects feed the accumulator, and the Anthropic client class is replaced by a fake.
"""

import uuid

import pytest
from livekit.agents import llm as lk_llm
from livekit.agents.metrics import LLMMetrics
from livekit.agents.metrics.base import Metadata

from app.config import settings
from app.livekit import provider_mapping as pm
from app.livekit.llm_cache_stats import LlmCacheStats, percentile, share_pct
from llm_helpers import R


def _m(model="gpt-4o", provider="openai", prompt=1000, cached=0, created=0, completion=50, ttft=0.4, cancelled=False):
    return LLMMetrics(
        label="x",
        request_id=uuid.uuid4().hex,
        timestamp=0.0,
        duration=1.0,
        ttft=ttft,
        cancelled=cancelled,
        completion_tokens=completion,
        prompt_tokens=prompt,
        prompt_cached_tokens=cached,
        cache_creation_tokens=created,
        total_tokens=prompt + completion,
        tokens_per_second=30.0,
        metadata=Metadata(model_name=model, model_provider=provider),
    )


# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------


def test_share_is_a_percentage_and_none_when_there_was_no_input():
    assert share_pct(750, 1000) == 75.0
    assert share_pct(0, 1000) == 0.0
    assert share_pct(0, 0) is None


def test_percentile_uses_nearest_rank():
    assert percentile([], 50) is None
    assert percentile([0.5], 95) == 0.5
    values = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]
    assert percentile(values, 50) == 0.5
    assert percentile(values, 95) == 1.0
    assert percentile(list(reversed(values)), 90) == 0.9  # order of arrival does not matter


# ---------------------------------------------------------------------------------------------
# the accumulator
# ---------------------------------------------------------------------------------------------


def test_one_request_reports_its_numbers():
    stats = LlmCacheStats()
    info = stats.record_metrics(_m(prompt=2000, cached=1500, created=100))
    assert info["model"] == "gpt-4o" and info["provider"] == "openai"
    assert info["prompt_tokens"] == 2000 and info["cached_tokens"] == 1500 and info["cache_creation_tokens"] == 100
    assert info["cached_share_pct"] == 75.0 and info["cancelled"] is False


def test_numbers_are_summed_per_model_so_a_cold_second_model_is_not_hidden():
    stats = LlmCacheStats()
    for _ in range(3):
        stats.record_metrics(_m(model="small", prompt=1000, cached=900))
    stats.record_metrics(_m(model="big", prompt=1000, cached=0, created=1000))
    lines = stats.summary_lines("c1")
    big = next(line for line in lines if "model=big " in line)
    small = next(line for line in lines if "model=small " in line)
    total = next(line for line in lines if "model=ALL " in line)
    assert "requests=3 prompt=3000 cached=2700 share=90.0%" in small
    assert "requests=1 prompt=1000 cached=0 share=0.0% created=1000" in big
    assert "requests=4 prompt=4000 cached=2700 share=67.5% created=1000" in total


def test_the_first_request_of_the_call_is_reported_on_its_own():
    stats = LlmCacheStats()
    stats.record_metrics(_m(prompt=1000, cached=0))  # a cold start
    stats.record_metrics(_m(prompt=1100, cached=1000))
    total = stats.summary_lines("c1")[-1]
    assert "first_request_share=0.0%" in total and "share=47.6%" in total


def test_a_cancelled_request_is_counted_but_kept_out_of_the_share():
    stats = LlmCacheStats()
    stats.record_metrics(_m(prompt=1000, cached=800))
    info = stats.record_metrics(_m(prompt=500, cached=0, cancelled=True, ttft=-1.0))
    assert info["cancelled"] is True
    line = next(line for line in stats.summary_lines("c1") if "model=gpt-4o " in line)
    assert "requests=2 prompt=1000 cached=800 share=80.0%" in line and "cancelled=1" in line


def test_a_request_with_no_input_does_not_divide_by_zero():
    stats = LlmCacheStats()
    info = stats.record_metrics(_m(prompt=0, cached=0))
    assert info["cached_share_pct"] is None
    assert "share=n/a" in LlmCacheStats.turn_line("c1", info)


def test_missing_metadata_is_reported_as_unknown():
    stats = LlmCacheStats()
    m = _m()
    m.metadata = None
    assert stats.record_metrics(m)["model"] == "unknown"


def test_an_sdk_object_missing_fields_does_not_break_logging():
    stats = LlmCacheStats()
    bare = type("M", (), {"prompt_tokens": 10})()
    info = stats.record_metrics(bare)
    assert info["prompt_tokens"] == 10 and info["cached_tokens"] == 0 and info["model"] == "unknown"


def test_ttft_percentiles_come_from_non_cancelled_requests_that_produced_a_token():
    stats = LlmCacheStats()
    for ttft in (0.2, 0.4, 0.6, 0.8):
        stats.record_metrics(_m(ttft=ttft))
    stats.record_metrics(_m(ttft=-1.0))  # no token generated: no ttft to count
    line = next(line for line in stats.summary_lines("c1") if "model=gpt-4o " in line)
    assert "ttft_p50=0.400s" in line and "ttft_p95=0.800s" in line


def test_a_call_with_no_llm_request_has_no_summary():
    assert LlmCacheStats().summary_lines("c1") == []


def test_log_lines_hold_numbers_and_model_names_only():
    stats = LlmCacheStats()
    info = stats.record_metrics(_m(prompt=1234, cached=1000))
    line = LlmCacheStats.turn_line("c1", info)
    assert line.startswith("[call=c1] LIVEKIT_LLM_CACHE model=gpt-4o provider=openai prompt=1234 cached=1000")
    assert "share=81.0%" in line


# ---------------------------------------------------------------------------------------------
# the Claude prompt-caching switch
# ---------------------------------------------------------------------------------------------


class _FakeLLM(lk_llm.LLM):
    def __init__(self, name, **kwargs):
        super().__init__()
        self.name = name
        self.kwargs = kwargs

    @property
    def model(self):
        return self.name

    @property
    def provider(self):
        return "fake"

    def chat(self, *, chat_ctx, tools=None, conn_options=None, **kwargs):  # never called in these tests
        raise NotImplementedError


@pytest.fixture
def claude_clients(monkeypatch):
    """Replaces the Anthropic and OpenAI client classes; records the keyword arguments each one was built with."""
    built = []

    def make(kind):
        def factory(**kw):
            # Record only what the tests look at. Never keep api_key: a failing assertion prints these dicts.
            built.append((kind, {"model": kw["model"], "caching": kw.get("caching"), "prompt_cache": kw.get("prompt_cache")}))
            return _FakeLLM(kw["model"])

        return factory

    monkeypatch.setattr(pm.anthropic, "LLM", make("anthropic"))
    monkeypatch.setattr(pm.openai, "LLM", make("openai"))
    monkeypatch.setattr(settings, "llm_routing_enabled", True)
    monkeypatch.setattr(settings, "llm_prompt_cache_enabled", True)
    monkeypatch.setattr(settings, "llm_prompt_cache_scope", "light")
    return built


def _cached(built):
    """{model: caching value or None} for every Claude client built."""
    return {kw["model"]: kw.get("caching") for kind, kw in built if kind == "anthropic"}


def test_switched_off_by_default_nothing_is_passed(claude_clients, monkeypatch):
    monkeypatch.setattr(settings, "llm_prompt_cache_enabled", False)
    pm.build_llm(R("claude-sonnet-5"), None, routing_mode="off")
    assert _cached(claude_clients) == {"claude-sonnet-5": None}


def test_the_setting_defaults_are_on_and_light():
    assert type(settings).model_fields["llm_prompt_cache_enabled"].default is True
    assert type(settings).model_fields["llm_prompt_cache_scope"].default == "light"
    assert type(settings).model_fields["llm_cache_logging_enabled"].default is True


def test_without_routing_the_agents_own_claude_model_is_cached(claude_clients):
    pm.build_llm(R("claude-sonnet-5"), None, routing_mode="off")
    assert _cached(claude_clients) == {"claude-sonnet-5": "ephemeral"}


def test_in_shadow_mode_the_agents_own_model_still_serves_every_turn_so_it_is_cached(claude_clients):
    pm.build_llm(R("claude-sonnet-5"), None, routing_mode="shadow")
    sonnet = [kw["caching"] for kind, kw in claude_clients if kw["model"] == "claude-sonnet-5"]
    assert sonnet[0] == "ephemeral"  # the first one built is the agent's own model, the one serving every turn in shadow


def test_with_routing_on_and_scope_light_only_the_light_model_is_cached(claude_clients):
    pm.build_llm(R("claude-sonnet-5"), None, routing_mode="on")
    got = {}
    for kind, kw in claude_clients:
        got.setdefault(kw["model"], []).append(kw.get("caching"))
    assert got["claude-haiku-4-5-20251001"] == ["ephemeral"]  # the light model
    assert got["claude-sonnet-5"] == [None, None]  # the agent's own model and its copy behind the light model


def test_scope_all_caches_every_claude_model_in_the_call(claude_clients, monkeypatch):
    monkeypatch.setattr(settings, "llm_prompt_cache_scope", "all")
    pm.build_llm(R("claude-sonnet-5"), None, routing_mode="on")
    assert all(kw.get("caching") == "ephemeral" for kind, kw in claude_clients if kind == "anthropic")


def test_a_model_with_no_lighter_partner_serves_every_turn_so_it_is_cached(claude_clients):
    pm.build_llm(R("claude-haiku-4-5"), None, routing_mode="on")
    assert _cached(claude_clients) == {"claude-haiku-4-5-20251001": "ephemeral"}


def test_the_fallback_model_is_cached_only_for_scope_all(claude_clients, monkeypatch):
    pm.build_llm(R("openai-gpt-4o"), R("claude-sonnet-5"), routing_mode="off")
    assert _cached(claude_clients) == {"claude-sonnet-5": None}
    claude_clients.clear()
    monkeypatch.setattr(settings, "llm_prompt_cache_scope", "all")
    pm.build_llm(R("openai-gpt-4o"), R("claude-sonnet-5"), routing_mode="off")
    assert _cached(claude_clients) == {"claude-sonnet-5": "ephemeral"}


def test_openai_and_gemini_clients_never_receive_a_caching_argument(claude_clients):
    pm.build_llm(R("openai-gpt-4o"), None, routing_mode="off")
    openai_clients = [kw for kind, kw in claude_clients if kind == "openai"]
    assert openai_clients and all(kw["caching"] is None and kw["prompt_cache"] is None for kw in openai_clients)

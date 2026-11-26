"""Real behavioral tests for the multi-lane Recording timeline's event capture
(attach_call_diagnostics's events_log param, 2026-10-01) — confirms Agent/User speaking segments,
Delay metric markers, and Events-lane conversation items are built correctly from real session
event shapes.
"""

import uuid

import pytest

agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents")
agent_session = pytest.importorskip("app.livekit.agent_session")


class _FakeSession:
    def __init__(self):
        self._handlers: dict[str, list] = {}

    def on(self, event, handler=None):
        if handler is None:
            def decorator(fn):
                self._handlers.setdefault(event, []).append(fn)
                return fn
            return decorator
        self._handlers.setdefault(event, []).append(handler)

    def emit(self, event, **kwargs):
        ev = type("Ev", (), kwargs)()
        for handler in self._handlers.get(event, []):
            handler(ev)


def _metrics(kind, **fields):
    m = type("Metrics", (), {"type": kind, **fields})()
    return m


def test_agent_speaking_segment_captured_with_start_and_end():
    session = _FakeSession()
    events_log: list[dict] = []
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log)

    session.emit("agent_state_changed", old_state="listening", new_state="speaking")
    session.emit("agent_state_changed", old_state="speaking", new_state="listening")

    agent_events = [e for e in events_log if e["lane"] == "agent"]
    assert len(agent_events) == 1
    assert agent_events[0]["type"] == "agent_turn"
    assert agent_events[0]["end"] >= agent_events[0]["start"]


def test_user_speaking_segment_captured_with_start_and_end():
    session = _FakeSession()
    events_log: list[dict] = []
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log)

    session.emit("user_state_changed", old_state="listening", new_state="speaking")
    session.emit("user_state_changed", old_state="speaking", new_state="listening")

    user_events = [e for e in events_log if e["lane"] == "user"]
    assert len(user_events) == 1
    assert user_events[0]["type"] == "user_turn"


def test_metrics_collected_produces_delay_lane_entry_with_real_fields():
    session = _FakeSession()
    events_log: list[dict] = []
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log)

    m = _metrics("eou_metrics", end_of_utterance_delay=1.2, transcription_delay=0.5, on_user_turn_completed_delay=1.5)
    session.emit("metrics_collected", metrics=m)

    delay_events = [e for e in events_log if e["lane"] == "delay"]
    assert len(delay_events) == 1
    assert delay_events[0]["type"] == "eou_metrics"
    assert delay_events[0]["data"]["end_of_utterance_delay"] == 1.2


def test_conversation_item_added_produces_events_lane_entry():
    session = _FakeSession()
    events_log: list[dict] = []
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log)

    item = type("Item", (), {"role": "user", "text_content": "Hello there", "id": "item_123"})()
    session.emit("conversation_item_added", item=item)

    conv_events = [e for e in events_log if e["type"] == "conversation_item"]
    assert len(conv_events) == 1
    assert conv_events[0]["lane"] == "events"
    assert conv_events[0]["data"]["content"] == "Hello there"


def test_overlapping_speech_produces_events_lane_entry():
    session = _FakeSession()
    events_log: list[dict] = []
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log)

    session.emit("overlapping_speech", is_interruption=True, detection_delay=0.1, total_duration=0.8, probability=0.9)

    overlap_events = [e for e in events_log if e["type"] == "overlapping_speech"]
    assert len(overlap_events) == 1
    assert overlap_events[0]["data"]["is_interruption"] is True


def test_none_events_log_disables_capture_without_error():
    """Passing events_log=None (the default, and what test-call sessions use) must not build any
    timeline data, and must not error — logging-only behavior stays exactly as before."""
    session = _FakeSession()
    agent_session.attach_call_diagnostics(session, uuid.uuid4())  # events_log omitted

    # None of these should raise even with no events_log to append to.
    session.emit("agent_state_changed", old_state="listening", new_state="speaking")
    session.emit("user_state_changed", old_state="listening", new_state="speaking")
    m = _metrics("stt_metrics", duration=0.1, audio_duration=1.0)
    session.emit("metrics_collected", metrics=m)


# ---------------------------------------------------------------------------------------------
# cached-token logging in the metrics handler (docs: h11-prompt-caching-implementation-plan)
# ---------------------------------------------------------------------------------------------


def _llm_metrics(**fields):
    base = dict(ttft=0.4, duration=1.0, tokens_per_second=30.0)
    base.update(fields)
    return _metrics("llm_metrics", **base)


def _cache_metadata(name="gpt-4o", provider="openai"):
    return type("Meta", (), {"model_name": name, "model_provider": provider})()


def test_llm_metrics_without_cache_stats_keep_exactly_the_old_timeline_entry():
    session = _FakeSession()
    events_log: list[dict] = []
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log)
    session.emit("metrics_collected", metrics=_llm_metrics())
    assert events_log[0]["data"] == {"ttft": 0.4, "duration": 1.0, "tokens_per_second": 30.0}


def test_llm_metrics_with_cache_stats_add_the_cached_token_numbers_and_keep_the_old_ones(caplog):
    import logging

    from app.livekit.llm_cache_stats import LlmCacheStats

    session = _FakeSession()
    events_log: list[dict] = []
    stats = LlmCacheStats()
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log, cache_stats=stats)
    m = _llm_metrics(
        prompt_tokens=2000, prompt_cached_tokens=1500, cache_creation_tokens=0, completion_tokens=40,
        cancelled=False, metadata=_cache_metadata(),
    )
    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        session.emit("metrics_collected", metrics=m)
    data = events_log[0]["data"]
    assert data["ttft"] == 0.4 and data["duration"] == 1.0  # the old keys are unchanged
    assert data["model"] == "gpt-4o" and data["prompt_tokens"] == 2000 and data["cached_tokens"] == 1500
    assert any("LIVEKIT_LLM_CACHE " in r.getMessage() and "share=75.0%" in r.getMessage() for r in caplog.records)
    assert any("LIVEKIT_METRIC llm" in r.getMessage() for r in caplog.records)  # the old line is still written
    assert stats.summary_lines("c")[-1].startswith("[call=c] LIVEKIT_LLM_CACHE_SUMMARY model=ALL")


def test_a_failing_cache_stats_never_stops_the_existing_metric_handling():
    session = _FakeSession()
    events_log: list[dict] = []

    class Boom:
        def record_metrics(self, m):
            raise RuntimeError("boom")

    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log, cache_stats=Boom())
    session.emit("metrics_collected", metrics=_llm_metrics())
    assert events_log[0]["data"] == {"ttft": 0.4, "duration": 1.0, "tokens_per_second": 30.0}

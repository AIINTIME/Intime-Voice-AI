"""Consumption logging (app/livekit/call_usage_log.py), its wiring in attach_call_diagnostics, the CONSUMPTION_LOGGING_ENABLED
switch, and the Smallest STT usage meter (app/livekit/smallest_stt.py).
No network: LiveKit's own LLMMetrics / STTMetrics / TTSMetrics and usage objects feed the collector.
"""

import logging
import types
import uuid

from livekit.agents.metrics import AgentSessionUsage, LLMMetrics, STTMetrics, TTSMetrics
from livekit.agents.metrics.base import Metadata
from livekit.agents.metrics.usage import LLMModelUsage, STTModelUsage, TTSModelUsage

from app.config import Settings
from app.livekit import agent_session
from app.livekit.call_usage_log import CallUsageLog
from app.livekit.smallest_stt import SpeechStream, _AudioUsageMeter

CALL = "call-1"
NO_USAGE_TOTAL = "[call=call-1] CALL_USAGE_TOTAL service=none events=0 note=no_usage_reported_for_this_call"


def _llm(model="gpt-4o", provider="api.openai.com", prompt=1000, completion=50, cached=0, created=0, reasoning=0, cancelled=False):
    return LLMMetrics(
        label="x", request_id="req-llm", timestamp=0.0, duration=1.0, ttft=0.3, cancelled=cancelled,
        completion_tokens=completion, prompt_tokens=prompt, prompt_cached_tokens=cached, cache_creation_tokens=created,
        reasoning_tokens=reasoning, total_tokens=prompt + completion, tokens_per_second=30.0, speech_id="sp-1",
        metadata=Metadata(model_name=model, model_provider=provider),
    )


def _stt(seconds=5.0, model="nova-3", provider="Deepgram", input_tokens=0, output_tokens=0):
    return STTMetrics(
        label="x", request_id="req-stt", timestamp=0.0, duration=0.0, audio_duration=seconds, streamed=True,
        input_tokens=input_tokens, output_tokens=output_tokens, metadata=Metadata(model_name=model, model_provider=provider),
    )


def _tts(chars=27, seconds=1.9, model="eleven_flash_v2_5", provider="ElevenLabs", cancelled=False, input_tokens=0, output_tokens=0):
    return TTSMetrics(
        label="x", request_id="req-tts", timestamp=0.0, ttfb=0.2, duration=1.0, audio_duration=seconds, cancelled=cancelled,
        characters_count=chars, streamed=True, input_tokens=input_tokens, output_tokens=output_tokens, speech_id="sp-1",
        metadata=Metadata(model_name=model, model_provider=provider),
    )


def _usage(*items):
    return AgentSessionUsage(model_usage=list(items))


# ---------------------------------------------------------------------------------------------
# the switch
# ---------------------------------------------------------------------------------------------


def test_the_switch_is_off_by_default():
    assert Settings.model_fields["consumption_logging_enabled"].default is False


def test_the_env_variable_turns_it_on(monkeypatch):
    monkeypatch.setenv("CONSUMPTION_LOGGING_ENABLED", "true")
    assert Settings().consumption_logging_enabled is True
    monkeypatch.setenv("CONSUMPTION_LOGGING_ENABLED", "false")
    assert Settings().consumption_logging_enabled is False


# ---------------------------------------------------------------------------------------------
# one report -> one line
# ---------------------------------------------------------------------------------------------


def test_llm_line_carries_the_tokens_model_and_ids():
    line = CallUsageLog().record(CALL, _llm(prompt=2440, completion=30, cached=100, created=7, reasoning=4))
    assert line == (
        "[call=call-1] CALL_USAGE_EVENT service=llm provider=api.openai.com model=gpt-4o request_id=req-llm speech_id=sp-1 "
        "input_tokens=2440 output_tokens=30 cached_tokens=100 cache_creation_tokens=7 reasoning_tokens=4 cancelled=False"
    )


def test_stt_line_carries_the_audio_seconds():
    line = CallUsageLog().record(CALL, _stt(seconds=5.0))
    assert line == (
        "[call=call-1] CALL_USAGE_EVENT service=stt provider=Deepgram model=nova-3 request_id=req-stt audio_seconds=5.000 streamed=True"
    )


def test_stt_connection_timing_report_with_no_audio_is_not_logged_or_counted():
    log = CallUsageLog()
    assert log.record(CALL, _stt(seconds=0.0)) is None
    assert log.summary_lines(CALL) == [NO_USAGE_TOTAL]


def test_stt_tokens_are_shown_only_when_the_plugin_reported_them():
    line = CallUsageLog().record(CALL, _stt(seconds=3.0, input_tokens=120, output_tokens=40))
    assert "input_tokens=120 output_tokens=40" in line


def test_tts_line_says_na_for_tokens_the_plugin_does_not_report():
    line = CallUsageLog().record(CALL, _tts(chars=27, seconds=1.9))
    assert "characters=27 audio_seconds=1.900 input_tokens=na output_tokens=na cancelled=False" in line


def test_tts_tokens_are_shown_when_the_plugin_reports_them():
    line = CallUsageLog().record(CALL, _tts(model="gpt-4o-mini-tts", provider="api.openai.com", input_tokens=30, output_tokens=210))
    assert "input_tokens=30 output_tokens=210" in line


def test_spaces_in_a_provider_name_do_not_break_the_key_value_line():
    line = CallUsageLog().record(CALL, _stt(provider="Smallest AI"))
    assert "provider=Smallest_AI" in line


def test_a_metric_that_is_not_usage_gives_no_line():
    assert CallUsageLog().record(CALL, types.SimpleNamespace(type="eou_metrics")) is None
    assert CallUsageLog().record(CALL, object()) is None


def test_a_metric_missing_every_field_does_not_raise():
    log = CallUsageLog()
    for kind in ("llm_metrics", "tts_metrics"):
        line = log.record(CALL, types.SimpleNamespace(type=kind))
        assert "provider=unknown model=unknown request_id=na" in line


def test_a_cancelled_request_is_logged_counted_and_its_partial_tokens_are_kept():
    log = CallUsageLog()
    line = log.record(CALL, _llm(prompt=500, completion=0, cancelled=True))
    assert "cancelled=True" in line
    assert "requests=1 input_tokens=500 output_tokens=0 cached_tokens=0 cache_creation_tokens=0 reasoning_tokens=0 cancelled=1" in (
        log.summary_lines(CALL)[0]
    )


# ---------------------------------------------------------------------------------------------
# call end: summary, totals
# ---------------------------------------------------------------------------------------------


def test_summary_adds_up_per_model_and_total_per_service_without_mixing_units():
    log = CallUsageLog()
    log.record(CALL, _llm(model="gpt-4o", prompt=2000, completion=30))
    log.record(CALL, _llm(model="gpt-4o", prompt=2100, completion=40))
    log.record(CALL, _llm(model="gpt-4o-mini", prompt=900, completion=10))
    log.record(CALL, _stt(seconds=5.0))
    log.record(CALL, _stt(seconds=5.0))
    log.record(CALL, _tts(chars=27, seconds=1.9))
    log.record(CALL, _tts(chars=40, seconds=2.6))
    lines = log.summary_lines(CALL)
    assert any(
        "CALL_USAGE_SUMMARY service=llm provider=api.openai.com model=gpt-4o requests=2 input_tokens=4100 output_tokens=70" in x for x in lines
    )
    assert any("CALL_USAGE_SUMMARY service=llm provider=api.openai.com model=gpt-4o-mini requests=1 input_tokens=900" in x for x in lines)
    assert "[call=call-1] CALL_USAGE_TOTAL service=llm requests=3 input_tokens=5000 output_tokens=80" in " ".join(lines)
    assert "[call=call-1] CALL_USAGE_TOTAL service=stt reports=2 audio_seconds=10.000" in lines
    assert (
        "[call=call-1] CALL_USAGE_TOTAL service=tts syntheses=2 characters=67 audio_seconds=4.500 input_tokens=na output_tokens=na cancelled=0"
        in lines
    )


def test_a_call_with_no_usage_still_shows_its_end_so_a_cancelled_test_call_is_visible():
    # e.g. a browser test call cancelled before the first STT, LLM or TTS report: the end of the call must still print something.
    assert CallUsageLog().summary_lines(CALL) == [NO_USAGE_TOTAL]
    assert CallUsageLog().summary_lines(CALL, _usage()) == [NO_USAGE_TOTAL, "[call=call-1] CALL_USAGE_CROSSCHECK match=true"]


def test_the_final_block_is_wrapped_in_star_banners_that_grep_can_find():
    log = _log_with_one_of_each()
    lines = log.final_lines(CALL, _matching_usage())
    assert lines[0] == "[call=call-1] ******************** CALL_USAGE_FINAL_BEGIN ********************"
    assert lines[-1] == "[call=call-1] ******************** CALL_USAGE_FINAL_END ********************"
    assert lines[1:-1] == log.summary_lines(CALL, _matching_usage())  # the body is exactly the summary, totals and cross-check
    assert all("CALL_USAGE" in x for x in lines)


def test_a_call_with_no_usage_still_gets_the_banners():
    lines = CallUsageLog().final_lines(CALL, _usage())
    assert lines[0].endswith("CALL_USAGE_FINAL_BEGIN ********************")
    assert NO_USAGE_TOTAL in lines
    assert lines[-1].endswith("CALL_USAGE_FINAL_END ********************")


def test_the_start_line_names_the_call_and_the_configured_providers():
    agent = types.SimpleNamespace(
        name="Clinic desk", llm_primary="openai-gpt-4o-mini", llm_fallback=None, stt_primary="inworld-stt-1", stt_fallback=None,
        tts_primary_voice="elevenlabs-v3", tts_fallback_voice="",
    )
    assert CallUsageLog.start_line(CALL, "test", agent) == (
        "[call=call-1] CALL_USAGE_START direction=test agent=Clinic_desk llm=openai-gpt-4o-mini llm_fallback=na "
        "stt=inworld-stt-1 stt_fallback=na tts=elevenlabs-v3 tts_fallback=na"
    )


def test_the_start_line_never_raises_on_an_agent_missing_fields():
    assert "CALL_USAGE_START direction=inbound agent=na llm=na" in CallUsageLog.start_line(CALL, "inbound", object())


def test_two_calls_never_share_numbers():
    a, b = CallUsageLog(), CallUsageLog()
    a.record("a", _llm(prompt=100))
    b.record("b", _llm(prompt=7))
    assert "input_tokens=100" in a.summary_lines("a")[0]
    assert "input_tokens=7" in b.summary_lines("b")[0]


# ---------------------------------------------------------------------------------------------
# cross-check against LiveKit's own session usage
# ---------------------------------------------------------------------------------------------


def _matching_usage():
    return _usage(
        LLMModelUsage(provider="api.openai.com", model="gpt-4o", input_tokens=1000, output_tokens=50, input_cached_tokens=200),
        STTModelUsage(provider="Deepgram", model="nova-3", audio_duration=10.0),
        TTSModelUsage(provider="ElevenLabs", model="eleven_flash_v2_5", characters_count=27, audio_duration=1.9),
    )


def _log_with_one_of_each():
    log = CallUsageLog()
    log.record(CALL, _llm(prompt=1000, completion=50, cached=200))
    log.record(CALL, _stt(seconds=5.0))
    log.record(CALL, _stt(seconds=5.0))
    log.record(CALL, _tts(chars=27, seconds=1.9))
    return log


def test_crosscheck_matches_when_the_two_adders_agree():
    lines = _log_with_one_of_each().summary_lines(CALL, _matching_usage())
    assert lines[-1] == "[call=call-1] CALL_USAGE_CROSSCHECK match=true"


def test_crosscheck_prints_both_numbers_when_they_differ():
    usage = _matching_usage()
    usage.model_usage[0].input_tokens = 1100
    last = _log_with_one_of_each().summary_lines(CALL, usage)[-1]
    assert last.startswith("[call=call-1] CALL_USAGE_CROSSCHECK match=false")
    assert "llm.input_tokens(ours=1000,livekit=1100)" in last


def test_crosscheck_tolerates_float_noise_in_seconds():
    usage = _matching_usage()
    usage.model_usage[1].audio_duration = 10.004
    assert _log_with_one_of_each().summary_lines(CALL, usage)[-1].endswith("match=true")


def test_crosscheck_is_skipped_when_livekit_usage_is_not_available():
    assert not any("CROSSCHECK" in x for x in _log_with_one_of_each().summary_lines(CALL, None))


# ---------------------------------------------------------------------------------------------
# wiring in attach_call_diagnostics
# ---------------------------------------------------------------------------------------------


class _FakeSession:
    """Collects the handlers attach_call_diagnostics registers, so a test can fire a metrics event by hand."""

    def __init__(self):
        self.handlers = {}

    def on(self, event):
        def deco(fn):
            self.handlers[event] = fn
            return fn

        return deco


def _fire(session, metrics):
    session.handlers["metrics_collected"](types.SimpleNamespace(metrics=metrics))


def test_handler_logs_a_usage_line_for_each_report_when_logging_is_on(caplog):
    caplog.set_level(logging.INFO)
    session = _FakeSession()
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), usage_log=CallUsageLog())
    _fire(session, _llm())
    _fire(session, _stt())
    _fire(session, _tts())
    text = caplog.text
    assert text.count("CALL_USAGE_EVENT") == 3
    assert "LIVEKIT_METRIC llm" in text and "LIVEKIT_METRIC stt" in text and "LIVEKIT_METRIC tts" in text  # existing lines unchanged


def test_handler_writes_no_usage_line_when_logging_is_off(caplog):
    caplog.set_level(logging.INFO)
    session = _FakeSession()
    agent_session.attach_call_diagnostics(session, uuid.uuid4())
    _fire(session, _llm())
    _fire(session, _stt())
    _fire(session, _tts())
    assert "CALL_USAGE" not in caplog.text
    assert "LIVEKIT_METRIC llm" in caplog.text


def test_a_failure_in_the_collector_never_stops_the_existing_metric_handling(caplog):
    class _Broken(CallUsageLog):
        def record(self, call_id, m):
            raise RuntimeError("boom")

    caplog.set_level(logging.INFO)
    events_log: list[dict] = []
    session = _FakeSession()
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events_log, usage_log=_Broken())
    _fire(session, _llm())
    assert "CALL_USAGE_FAILED" in caplog.text
    assert "LIVEKIT_METRIC llm" in caplog.text
    assert len(events_log) == 1  # the timeline entry was still written


# ---------------------------------------------------------------------------------------------
# Smallest STT usage meter
# ---------------------------------------------------------------------------------------------


def test_meter_reports_in_chunks_and_never_loses_the_tail():
    reports: list[float] = []
    meter = _AudioUsageMeter(reports.append, interval_s=5.0)
    for _ in range(120):  # 6.0 s of 50 ms frames
        meter.push(0.05)
    assert len(reports) == 1 and abs(reports[0] - 5.0) < 0.06  # first chunk at 5 s
    meter.flush()  # the stream's last flush carries the tail
    assert len(reports) == 2 and abs(sum(reports) - 6.0) < 1e-6


def test_meter_ignores_empty_audio_and_an_empty_flush():
    reports: list[float] = []
    meter = _AudioUsageMeter(reports.append)
    meter.push(0.0)
    meter.push(-1.0)
    meter.flush()
    assert reports == []


def test_smallest_stream_sends_an_incremental_usage_event_to_livekit():
    sent = []

    class _Chan:
        def send_nowait(self, ev):
            sent.append(ev)

    stream = SpeechStream.__new__(SpeechStream)
    stream._request_id = "req-9"
    stream._event_ch = _Chan()
    stream._on_audio_usage(5.0)
    assert len(sent) == 1
    ev = sent[0]
    assert ev.type.value == "recognition_usage" and ev.request_id == "req-9"
    assert ev.recognition_usage.audio_duration == 5.0


def test_smallest_usage_report_on_a_closed_channel_does_not_raise():
    class _Closed:
        def send_nowait(self, ev):
            raise RuntimeError("closed")

    stream = SpeechStream.__new__(SpeechStream)
    stream._request_id = ""
    stream._event_ch = _Closed()
    stream._on_audio_usage(1.0)  # must not raise

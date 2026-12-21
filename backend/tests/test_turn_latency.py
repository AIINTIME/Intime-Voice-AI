"""Per turn delay and consumption debugging blocks (app/livekit/turn_latency.py, scripts/latency_report.py)."""

from __future__ import annotations

import sys
from pathlib import Path
from types import SimpleNamespace as NS

import pytest

from app.config import settings
from app.livekit.turn_latency import STAR, TurnLatency

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import latency_report  # noqa: E402


def eou(speech_id, wait=0.6, callback=0.9, transcript=0.2):
    return NS(type="eou_metrics", speech_id=speech_id, end_of_utterance_delay=wait, on_user_turn_completed_delay=callback, transcription_delay=transcript)


def llm(speech_id, ttft=0.7, model="gpt-4o", prompt=1800, cached=1500, completion=60, cancelled=False):
    return NS(type="llm_metrics", speech_id=speech_id, ttft=ttft, metadata=NS(model_name=model, model_provider="openai"), prompt_tokens=prompt,
              prompt_cached_tokens=cached, completion_tokens=completion, cancelled=cancelled)


def tts(speech_id, ttfb=0.3, chars=200, audio=12.5):
    return NS(type="tts_metrics", speech_id=speech_id, ttfb=ttfb, characters_count=chars, audio_duration=audio)


def stt(audio=3.0):
    return NS(type="stt_metrics", audio_duration=audio)


@pytest.fixture()
def out():
    return []


def make(out, call_id="abc12345"):
    return TurnLatency(call_id, emit=out.append)


def test_a_reply_prints_one_block_between_two_star_banners(out):
    t = make(out)
    t.note_kb(940.0, "redis")
    t.feed(eou("s1"))
    t.feed(llm("s1"))
    t.feed(tts("s1"))
    assert len(out) == 1
    block = out[0]
    lines = block.splitlines()
    assert lines[0] == f"[call=abc12345] {STAR} LATENCY_TURN_BEGIN turn=1 kind=reply {STAR}"
    assert lines[-1] == f"[call=abc12345] {STAR} LATENCY_TURN_END turn=1 {STAR}"
    assert all(line.startswith("[call=abc12345] ") for line in lines)
    assert "1. wait after caller stopped talking" in block and "600 ms" in block
    assert "2. agent work before the LLM" in block and "900 ms" in block
    assert "Knowledge Base search 940 ms, source=redis" in block
    assert "3. LLM first word" in block and "700 ms" in block
    assert "4. voice first sound" in block and "300 ms" in block
    assert "2,500 ms" in block  # 600 + 900 + 700 + 300
    assert "slowest step: 2. agent work before the LLM (36% of total)" in block
    assert "model=gpt-4o  input=1,800 tokens (cached 1,500)  output=60 tokens" in block
    assert "characters=200  audio=12.5 s" in block


def test_the_machine_line_matches_the_block(out):
    t = make(out)
    t.feed(eou("s1"))
    t.feed(llm("s1"))
    t.feed(tts("s1"))
    data = [l for l in out[0].splitlines() if "LATENCY_DATA" in l][0]
    assert "wait=600 callback=900 kb=0 llm=700 tts=300 total=2500 model=gpt-4o in=1800 cached=1500 out=60 chars=200" in data


def test_a_reply_waits_for_a_late_llm_metric_and_is_still_one_block(out):
    t = make(out)
    t.feed(eou("s1"))
    t.feed(tts("s1"))
    assert out == []  # the LLM numbers have not arrived yet
    t.feed(llm("s1"))
    assert len(out) == 1 and "model=gpt-4o" in out[0]


def test_a_turn_still_waiting_at_call_end_is_printed_partial(out):
    t = make(out)
    t.feed(eou("s1"))
    t.feed(tts("s1"))
    t.finish()
    assert "[partial: a step was not reported]" in out[0]
    assert "3. LLM first word" in out[0] and "n/a ms" in out[0]


def test_an_end_of_speech_report_without_an_id_joins_the_llm_and_voice_numbers(out):
    t = make(out)
    t.feed(eou(None))
    t.feed(llm("s9"))
    t.feed(tts("s9"))
    assert len(out) == 1 and "kind=reply" in out[0] and "2,500 ms" in out[0]


def test_the_opening_greeting_is_its_own_block_and_is_not_a_reply(out):
    t = make(out)
    t.feed(llm("g1", ttft=0.5))
    t.feed(tts("g1", ttfb=0.4))
    assert "kind=greeting" in out[0] and "opening greeting" in out[0]
    assert "wait after caller" not in out[0]
    t.feed(eou("s1"))
    t.feed(llm("s1"))
    t.feed(tts("s1"))
    assert "turn=2 kind=reply" in out[1]


def test_knowledge_base_searches_attach_to_the_turn_that_ended_after_them(out):
    t = make(out)
    t.note_kb(120.0, "pinecone")  # a speculative search made while the caller was still talking
    t.note_kb(80.0, "joined")
    t.feed(eou("s1"))
    t.note_kb(999.0, "pinecone")  # belongs to the next turn
    t.feed(llm("s1"))
    t.feed(tts("s1"))
    assert "Knowledge Base search 120 ms, source=pinecone, searches=2" in out[0]
    t.feed(eou("s2"))
    t.feed(llm("s2"))
    t.feed(tts("s2"))
    assert "Knowledge Base search 999 ms" in out[1]


def test_summary_has_percentiles_per_step_and_the_whole_call_consumption(out):
    t = make(out)
    t.feed(stt(3.0))
    t.feed(stt(2.0))
    for i, cb in enumerate((0.5, 0.9, 2.5), start=1):
        t.feed(eou(f"s{i}", callback=cb))
        t.feed(llm(f"s{i}"))
        t.feed(tts(f"s{i}"))
    n_before = len(out)
    t.finish()
    summary = out[n_before]
    assert summary.splitlines()[0].endswith(f"LATENCY_CALL_SUMMARY_BEGIN {STAR}")
    assert summary.splitlines()[-1].endswith(f"LATENCY_CALL_SUMMARY_END {STAR}")
    assert "replies measured: 3" in summary
    assert "p50=2,500" in summary  # totals 2100, 2500, 4100
    assert "biggest share of the waiting: 2. agent work before the LLM" in summary
    assert "LLM  requests=3  input=5,400 tokens (cached 4,500)  output=180 tokens" in summary
    assert "TTS  characters=600  audio=37.5 s" in summary
    assert "STT  audio=5.0 s" in summary


def test_a_reply_spoken_in_pieces_counts_every_piece_but_times_the_first(out):
    t = make(out)
    t.feed(eou("s1"))
    t.feed(llm("s1"))
    t.feed(tts("s1", ttfb=0.3, chars=100))
    t.feed(tts("s1", ttfb=9.9, chars=150))  # second piece: not the first sound
    assert len(out) == 1
    t.finish()
    assert "TTS  characters=250" in out[-1]
    assert "4. voice first sound" in out[0] and "300 ms" in out[0]


def test_an_interrupted_llm_request_is_marked(out):
    t = make(out)
    t.feed(eou("s1"))
    t.feed(llm("s1", ttft=-1, cancelled=True))
    t.feed(tts("s1"))
    assert "[interrupted]" in out[0]
    assert "n/a ms" in out[0]  # ttft -1 means "not measured"


def test_feeding_garbage_never_raises(out):
    t = make(out)
    t.feed(None)
    t.feed(NS(type="eou_metrics", speech_id="x", end_of_utterance_delay="bad", on_user_turn_completed_delay=None, transcription_delay=None))
    t.note_kb("not a number", "redis")
    t.finish()


def test_nothing_the_caller_said_can_reach_the_log(out):
    t = make(out)
    m = llm("s1")
    m.secret_text = "my card number is 4111"
    t.feed(eou("s1"))
    t.feed(m)
    t.feed(tts("s1"))
    t.finish()
    assert "4111" not in "\n".join(out)


def test_the_switch_is_off_by_default():
    from app.config import Settings

    # The class default, not the live value: the shared test fixture forces the switch off whatever a developer's .env says.
    assert Settings.model_fields["latency_logging_enabled"].default is False


def test_the_report_script_reads_what_the_worker_prints(out):
    t = make(out, call_id="3f2a9c11-0000")
    for i, cb in enumerate((0.5, 0.9, 2.5), start=1):
        t.feed(eou(f"s{i}", callback=cb))
        t.feed(llm(f"s{i}"))
        t.feed(tts(f"s{i}"))
    t.feed(eou("s4", callback=0.4))
    t.feed(llm("s4", model="gpt-4o-mini", ttft=0.2))
    t.feed(tts("s4"))
    log = "\n".join(out).splitlines()
    rows = latency_report.read(log, None)
    assert len(rows) == 4 and rows[0]["call"] == "3f2a9c11-0000"
    text = latency_report.report(rows)
    assert "replies measured: 4" in text
    assert "Biggest share of the waiting: 2. agent work before the LLM" in text
    assert "LLM first word by model:" in text and "gpt-4o-mini" in text
    assert "Slowest replies:" in text
    assert latency_report.read(log, "zzz") == []
    assert "No reply lines found" in latency_report.report([])


def test_the_knowledge_base_stats_report_each_search_to_the_listener():
    from app.kbcache import metrics

    seen = []
    stats = metrics.KbCacheStats()
    stats.on_search = lambda ms, source: seen.append((round(ms), source))
    stats.record(qhash="abcd1234", source="redis", ms=42.4, chunks=3, result="ok")
    assert seen == [(42, "redis")]
    stats.on_search = lambda ms, source: 1 / 0  # a broken listener never touches a search
    stats.record(qhash="abcd1234", source="pinecone", ms=900.0, chunks=3, result="ok")
    assert stats.sources["pinecone"] == 1


def test_the_metrics_handler_feeds_the_latency_debugger_and_works_without_it(out):
    pytest.importorskip("livekit.agents")
    from app.livekit import agent_session

    class FakeSession:
        def __init__(self):
            self.handlers = {}

        def on(self, name, cb=None):
            def reg(fn):
                self.handlers.setdefault(name, []).append(fn)
                return fn
            return reg(cb) if cb else reg

        def off(self, *a, **k):
            pass

    for with_debugger in (True, False):
        session = FakeSession()
        t = make(out) if with_debugger else None
        agent_session.attach_call_diagnostics(session, "c1", turn_latency=t)
        handler = session.handlers["metrics_collected"][0]
        for m in (eou("s1"), llm("s1"), tts("s1")):
            m.duration, m.tokens_per_second = 1.0, 10.0  # the existing LIVEKIT_METRIC log lines read these two as well
            handler(NS(metrics=m))
    assert len(out) == 1 and "LATENCY_TURN_BEGIN turn=1 kind=reply" in out[0]

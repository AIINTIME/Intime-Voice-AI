"""Lead temperature: parsing, rubric, manual lock, hot -> Qualified Lead, and the results maths. No database, no network."""

import uuid
from types import SimpleNamespace

import pytest

from app.services import lead_scoring as ls
from app.services.campaign_results import MIN_ANSWERED_FOR_RANKING, _funnel, pct


def _call(**kw):
    base = dict(disposition="completed", lead_temperature=None, lead_reason=None, lead_source=None, lead_scored_at=None, id="c1")
    base.update(kw)
    return SimpleNamespace(**base)


TALKED = [{"role": "assistant", "content": "Hi"}, {"role": "user", "content": "yes tell me the price"}]


def test_has_conversation():
    assert ls.has_conversation(TALKED)
    assert not ls.has_conversation([{"role": "assistant", "content": "Hi"}])
    assert not ls.has_conversation([{"role": "user", "content": "   "}])
    assert not ls.has_conversation(None)


@pytest.mark.parametrize(
    "raw,expected",
    [
        ('{"temperature": "hot", "reason": "asked the fee"}', ("hot", "asked the fee")),
        ('```json\n{"temperature": "Warm", "reason": "later"}\n```', ("warm", "later")),
        ('{"temperature": "COLD"}', ("cold", "")),
        ('{"temperature": "lukewarm", "reason": "x"}', None),
        ("not json at all", None),
        ("", None),
        ('["hot"]', None),
    ],
)
def test_parse_result(raw, expected):
    assert ls.parse_result(raw) == expected


def test_reason_is_trimmed():
    out = ls.parse_result('{"temperature": "hot", "reason": "%s"}' % ("x" * 1000))
    assert len(out[1]) == ls.MAX_REASON_CHARS


def test_rubric_default_and_custom():
    assert "HOT:" in ls.build_system_prompt(None)
    assert "HOT:" in ls.build_system_prompt("   ")
    custom = ls.build_system_prompt("Hot only if they book a demo")
    assert "book a demo" in custom and "HOT:" not in custom


def test_hot_becomes_qualified_lead_and_emits(monkeypatch):
    events = []
    monkeypatch.setattr(ls, "emit_call_event", lambda db, call, ev, **kw: events.append((ev, kw)))
    call = _call()
    assert ls.apply_score(None, call, "hot", "wants a visit", "ai")
    assert (call.lead_temperature, call.lead_source, call.disposition) == ("hot", "ai", "Qualified Lead")
    assert events and events[0][0] == "lead.qualified" and events[0][1]["previous_disposition"] == "completed"


def test_warm_and_cold_keep_disposition_and_emit_nothing(monkeypatch):
    events = []
    monkeypatch.setattr(ls, "emit_call_event", lambda *a, **k: events.append(1))
    for t in ("warm", "cold"):
        call = _call()
        ls.apply_score(None, call, t, "r", "ai")
        assert call.disposition == "completed" and call.lead_temperature == t
    assert events == []


def test_ai_never_overwrites_a_manual_score(monkeypatch):
    monkeypatch.setattr(ls, "emit_call_event", lambda *a, **k: None)
    call = _call(lead_temperature="cold", lead_source="manual", lead_reason="person said")
    assert ls.apply_score(None, call, "hot", "ai thinks hot", "ai") is False
    assert call.lead_temperature == "cold" and call.lead_reason == "person said"


def test_manual_downgrade_removes_qualified_lead(monkeypatch):
    monkeypatch.setattr(ls, "emit_call_event", lambda *a, **k: None)
    call = _call(disposition="Qualified Lead", lead_temperature="hot", lead_source="ai")
    ls.apply_score(None, call, "warm", "not ready", "manual")
    assert call.disposition == "completed" and call.lead_temperature == "warm" and call.lead_source == "manual"


def test_bad_temperature_rejected():
    with pytest.raises(ValueError):
        ls.apply_score(None, _call(), "boiling", "", "ai")


def test_score_transcript_falls_back_to_second_provider(monkeypatch):
    class Bad:
        def generate_reply(self, **kw):
            raise RuntimeError("down")

    class Good:
        def generate_reply(self, **kw):
            return '{"temperature": "warm", "reason": "wants info"}'

    providers = {"a": Bad(), "b": Good()}
    monkeypatch.setattr(ls, "get_llm_provider", lambda tenant_id, pid: providers[pid])
    agent = SimpleNamespace(tenant_id=uuid.uuid4(), llm_primary="a", llm_fallback="b")
    assert ls.score_transcript(agent, TALKED, None) == ("warm", "wants info")


def test_score_transcript_none_without_conversation_or_providers(monkeypatch):
    monkeypatch.setattr(ls, "get_llm_provider", lambda tenant_id, pid: (_ for _ in ()).throw(AssertionError("must not be called")))
    agent = SimpleNamespace(tenant_id=uuid.uuid4(), llm_primary="a", llm_fallback=None)
    assert ls.score_transcript(agent, [{"role": "assistant", "content": "Hi"}], None) is None
    assert ls.score_transcript(None, TALKED, None) is None


def test_pct_and_funnel_edges():
    assert pct(1, 3) == 33 and pct(0, 0) == 0 and pct(5, 0) == 0
    steps = _funnel(100, 80, 40, 30, 12, 5, 2)
    assert [s.count for s in steps] == [100, 80, 40, 30, 12, 5, 2]
    assert steps[0].pct_of_previous is None
    assert steps[2].pct_of_previous == 50 and steps[6].pct_of_previous == 40
    empty = _funnel(0, 0, 0, 0, 0, 0, 0)
    assert all(s.pct_of_previous is None for s in empty)
    assert MIN_ANSWERED_FOR_RANKING == 30

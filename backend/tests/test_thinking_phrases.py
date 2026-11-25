"""Thinking phrases: the per-language phrase bank, language resolution, and the KB-search hook that
speaks a filler only when the search is slow (and only when the agent turned the feature on)."""

import asyncio
import time
from types import SimpleNamespace
from unittest.mock import MagicMock, PropertyMock, patch

import pytest

from app.livekit import thinking_phrases as tp

UI_LANGUAGES = [
    "English", "Hindi", "Bengali", "Marathi", "Tamil", "Telugu", "Kannada", "Malayalam", "Gujarati",
    "Punjabi", "Odia", "Assamese", "Urdu", "Arabic", "Spanish", "French", "German",
]


# ---------- phrase bank ----------

@pytest.mark.parametrize("name", UI_LANGUAGES)
def test_every_ui_language_resolves_and_has_a_full_bank(name):
    key = tp.resolve_language(name, None, None)
    assert key in tp.BANK, name
    for formality in ("low", "medium", "high"):
        tiers = tp.BANK[key][formality]
        assert len(tiers) == 3
        for tier in tiers:
            assert len(tier) >= 1
            assert all(p.strip() for p in tier)


def test_odia_and_assamese_have_real_phrases():
    assert tp.pick_phrase("odia", "medium", "medium", None, 0)
    assert tp.pick_phrase("assamese", "medium", "medium", None, 0)


def test_short_tier_is_shorter_than_long_tier_for_full_banks():
    for lang in ("english", "hindi", "bengali", "odia", "assamese"):
        for formality in ("low", "medium", "high"):
            short, _mid, long_ = tp.BANK[lang][formality]
            assert max(len(p) for p in short) < min(len(p) for p in long_), (lang, formality)


def test_formality_and_verbosity_change_the_phrase():
    low = tp.pick_phrase("english", "low", "low", None, 0)
    high = tp.pick_phrase("english", "high", "high", None, 0)
    assert low != high
    assert len(tp.pick_phrase("english", "medium", "high", None, 0)) > len(tp.pick_phrase("english", "medium", "low", None, 0))


def test_phrases_rotate_so_the_caller_does_not_hear_the_same_words():
    first = tp.pick_phrase("hindi", "medium", "medium", None, 0)
    second = tp.pick_phrase("hindi", "medium", "medium", None, 1)
    assert first != second
    assert tp.pick_phrase("hindi", "medium", "medium", None, 2) == first


def test_custom_phrases_always_win_and_blank_lines_are_ignored():
    custom = ["Ji, ek minute…", "", "  ", "Hmm, ek second…"]
    assert tp.pick_phrase("odia", "high", "high", custom, 0) == "Ji, ek minute…"
    assert tp.pick_phrase("odia", "high", "high", custom, 1) == "Hmm, ek second…"


def test_unsupported_language_gets_no_phrase_rather_than_a_wrong_one():
    assert tp.resolve_language("Klingon", None, None) is None
    assert tp.pick_phrase(None, "medium", "medium", None, 0) is None
    assert tp.pick_phrase("klingon", "medium", "medium", None, 0) is None


# ---------- language resolution ----------

def test_resolve_language_order_and_defaults():
    assert tp.resolve_language("Hindi", ["Bengali"], "en") == "hindi"          # primary wins
    assert tp.resolve_language(None, ["Odia"], "hi") == "odia"                  # then first of languages
    assert tp.resolve_language(None, None, "bn") == "bengali"                   # then STT code
    assert tp.resolve_language(None, None, "en-IN") == "english"
    assert tp.resolve_language(None, None, None) == "english"                   # nothing set -> English
    assert tp.resolve_language(None, [], "unknown") == "english"                # STT 'unknown' = not set
    assert tp.resolve_language("as", None, None) == "assamese"
    assert tp.resolve_language("or", None, None) == "odia"


# ---------- the hook ----------

agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")


def _row(**overrides):
    base = dict(
        id="agent-1", primary_language="English", languages=[], stt_language=None,
        formality_level="medium", verbosity_level="medium",
        thinking_phrases_enabled=True, thinking_phrases_custom=[],
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _agent(row):
    return agent_session.OmniBoundAgent(instructions="x", agent_row=row, kb_collection_ids=[])


def _run_search(agent, search_seconds, delay=0.05):
    """Runs _search_kb with a fake KB search that takes `search_seconds`; returns (texts, say_mock,
    when say was called relative to search finishing)."""
    session = MagicMock()
    events: list[str] = []
    session.say.side_effect = lambda *a, **k: events.append("say")

    def fake_search(query, top_k, collection_ids, tenant_id=None):
        time.sleep(search_seconds)
        events.append("search_done")
        return ("kb text",)

    async def go():
        with patch.object(agent_session, "_cached_kb_search_texts", fake_search), \
             patch.object(agent_session.settings, "thinking_phrase_delay_s", delay), \
             patch.object(agent_session.settings, "kb_timeout_s", 5.0), \
             patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            return await agent._search_kb("what is the fee")

    texts = asyncio.run(go())
    return texts, session, events


def test_slow_search_speaks_one_phrase_before_the_answer_and_keeps_chat_clean():
    texts, session, events = _run_search(_agent(_row()), search_seconds=0.4)
    assert texts == ("kb text",)
    session.say.assert_called_once()
    args, kwargs = session.say.call_args
    assert args[0] in {p for tier in tp.BANK["english"]["medium"] for p in tier}
    assert kwargs["allow_interruptions"] is True      # only the caller can cut it off
    assert kwargs["add_to_chat_ctx"] is False         # the LLM must not see its own filler
    assert events == ["say", "search_done"]           # filler first; the answer waits behind it


def test_fast_search_plays_no_phrase():
    texts, session, events = _run_search(_agent(_row()), search_seconds=0.0, delay=0.3)
    assert texts == ("kb text",)
    session.say.assert_not_called()


def test_feature_off_never_speaks_even_when_slow():
    _texts, session, _ = _run_search(_agent(_row(thinking_phrases_enabled=False)), search_seconds=0.3)
    session.say.assert_not_called()


def test_unsupported_language_stays_silent():
    _texts, session, _ = _run_search(_agent(_row(primary_language="Klingon")), search_seconds=0.3)
    session.say.assert_not_called()


def test_hindi_agent_speaks_hindi_and_custom_phrases_override():
    _t, session, _ = _run_search(_agent(_row(primary_language="Hindi", formality_level="high")), search_seconds=0.3)
    assert session.say.call_args.args[0] in {p for tier in tp.BANK["hindi"]["high"] for p in tier}

    _t, session, _ = _run_search(_agent(_row(thinking_phrases_custom=["Ji, ek minute…"])), search_seconds=0.3)
    assert session.say.call_args.args[0] == "Ji, ek minute…"


def test_failing_say_does_not_break_the_turn():
    agent = _agent(_row())
    session = MagicMock()
    session.say.side_effect = RuntimeError("tts down")

    async def go():
        with patch.object(agent_session, "_cached_kb_search_texts", lambda q, k, c, t=None: (time.sleep(0.3) or ("ok",))), \
             patch.object(agent_session.settings, "thinking_phrase_delay_s", 0.05), \
             patch.object(agent_session.settings, "kb_timeout_s", 5.0), \
             patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            return await agent._search_kb("q")

    assert asyncio.run(go()) == ("ok",)


def test_consecutive_slow_turns_rotate_phrases():
    agent = _agent(_row())
    _run_search(agent, 0.3)
    first = agent._thinking_counter
    _run_search(agent, 0.3)
    assert agent._thinking_counter == first + 1

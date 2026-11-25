"""Speculative KB retrieval (PRD §3.46): start on the interim transcript, reuse only for identical
final text, never slower than a normal search, isolated per collection. Mock-based."""

import asyncio
import time
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock, PropertyMock, patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")

COLL = (uuid.uuid4(),)


def _agent(collections=COLL, thinking=False):
    row = SimpleNamespace(id="a1", primary_language="English", languages=[], stt_language=None,
                          formality_level="medium", verbosity_level="medium",
                          thinking_phrases_enabled=thinking, thinking_phrases_custom=[])
    return agent_session.OmniBoundAgent(instructions="x", agent_row=row, kb_collection_ids=list(collections))


def _ev(text, final=False):
    return SimpleNamespace(transcript=text, is_final=final)


class Env:
    """Patches the KB search with a fake that records calls and takes `seconds`."""

    def __init__(self, seconds=0.3, debounce_ms=20, min_words=3, enabled=True, timeout=5.0, result=("kb",)):
        self.calls: list[tuple[str, tuple]] = []
        self.seconds, self.result = seconds, result
        self.patches = [
            patch.object(agent_session, "_cached_kb_search_texts", self.fake),
            patch.object(agent_session.settings, "kb_speculative_debounce_ms", debounce_ms),
            patch.object(agent_session.settings, "kb_speculative_min_words", min_words),
            patch.object(agent_session.settings, "kb_speculative_enabled", enabled),
            patch.object(agent_session.settings, "kb_timeout_s", timeout),
            patch.object(agent_session.settings, "thinking_phrase_delay_s", 0.05),
        ]

    def fake(self, query, top_k, collection_ids, tenant_id=None):
        self.calls.append((query, collection_ids))
        time.sleep(self.seconds)
        return self.result

    def __enter__(self):
        for p in self.patches:
            p.start()
        return self

    def __exit__(self, *a):
        for p in self.patches:
            p.stop()


def test_matching_final_text_reuses_the_speculative_search_and_waits_less():
    async def go():
        agent = _agent()
        agent._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
        await asyncio.sleep(0.6)                  # search (1.0 s) has been running ~0.6 s already
        t0 = time.perf_counter()
        texts = await agent._search_kb("What is the fee for B.Tech?")   # final text differs only in case/punctuation
        return texts, time.perf_counter() - t0

    with Env(seconds=1.0) as env:
        texts, waited = asyncio.run(go())
    assert texts == ("kb",)
    assert len(env.calls) == 1                    # reused, not searched twice
    assert waited < 0.8                           # a fresh search would wait the full 1.0 s (generous margin: slow CI)


def test_changed_final_text_discards_the_speculation_and_searches_again():
    async def go():
        agent = _agent()
        agent._on_user_input_transcribed(_ev("what is the fee for"))
        await asyncio.sleep(0.12)
        return await agent._search_kb("what is the fee for hostel")

    with Env(seconds=0.1) as env:
        asyncio.run(go())
    assert [c[0] for c in env.calls] == ["what is the fee for", "what is the fee for hostel"]


def test_a_miss_is_no_slower_than_a_normal_search():
    async def go(speculate):
        agent = _agent()
        if speculate:
            agent._on_user_input_transcribed(_ev("what is the fee"))
            await asyncio.sleep(0.12)
        t0 = time.perf_counter()
        await agent._search_kb("something completely different")
        return time.perf_counter() - t0

    with Env(seconds=0.2):
        plain = asyncio.run(go(False))
        miss = asyncio.run(go(True))
    assert miss < plain + 0.1


def test_no_speculation_on_fillers_or_short_text():
    async def go():
        agent = _agent()
        for text in ("okay", "yes please", "haan ji", "what fee"):
            agent._on_user_input_transcribed(_ev(text))
        await asyncio.sleep(0.15)
        return agent

    with Env(seconds=0.05) as env:
        agent = asyncio.run(go())
    assert env.calls == [] and agent._spec_task is None


def test_filler_with_enough_words_is_still_skipped():
    async def go():
        agent = _agent()
        agent._on_user_input_transcribed(_ev("okay okay thanks"))   # 3 words, all fillers
        await asyncio.sleep(0.15)

    with Env(seconds=0.05, min_words=3) as env:
        asyncio.run(go())
    assert env.calls == []


def test_new_interim_text_cancels_the_stale_search_one_in_flight():
    async def go():
        agent = _agent()
        agent._on_user_input_transcribed(_ev("what is the fee for"))
        await asyncio.sleep(0.1)
        first = agent._spec_task
        agent._on_user_input_transcribed(_ev("what is the fee for hostel rooms"))
        await asyncio.sleep(0.1)
        return agent, first

    with Env(seconds=0.3) as env:
        agent, first = asyncio.run(go())
    assert first.cancelled() or first is not agent._spec_task
    assert agent._spec_norm == "what is the fee for hostel rooms"
    assert len(env.calls) == 2


def test_debounce_waits_for_stable_text():
    async def go():
        agent = _agent()
        for text in ("what is the", "what is the fee", "what is the fee for B.Tech"):
            agent._on_user_input_transcribed(_ev(text))
            await asyncio.sleep(0.005)       # text keeps changing faster than the debounce
        await asyncio.sleep(0.15)

    with Env(seconds=0.01, debounce_ms=60) as env:
        asyncio.run(go())
    assert [c[0] for c in env.calls] == ["what is the fee for B.Tech"]


def test_collection_ids_are_part_of_every_search():
    other = (uuid.uuid4(),)

    async def go():
        a1, a2 = _agent(COLL), _agent(other)
        for a in (a1, a2):
            a._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
        await asyncio.sleep(0.15)
        await asyncio.gather(a1._search_kb("what is the fee for B.Tech"), a2._search_kb("what is the fee for B.Tech"))

    with Env(seconds=0.02) as env:
        asyncio.run(go())
    assert sorted(c[1] for c in env.calls) == sorted([COLL, other])   # same text, different namespaces


def test_cache_key_still_includes_collection_ids():
    agent_session._cached_kb_search_texts.cache_clear()
    with patch.object(agent_session.kb_retrieval, "search_collection", side_effect=lambda db, c, q, k, tenant_id=None: [{"text": str(c), "score": 1}]):
        a = agent_session._cached_kb_search_texts("same", 5, COLL)
        b = agent_session._cached_kb_search_texts("same", 5, (uuid.uuid4(),))
    assert a != b


def test_disabled_flag_restores_todays_behaviour():
    async def go():
        agent = _agent()
        agent._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
        await asyncio.sleep(0.1)
        return agent, await agent._search_kb("what is the fee for B.Tech")

    with Env(seconds=0.02, enabled=False) as env:
        agent, texts = asyncio.run(go())
    assert agent._spec_task is None and len(env.calls) == 1 and texts == ("kb",)


def test_agent_without_a_knowledge_base_never_speculates():
    async def go():
        agent = _agent(collections=())
        agent._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
        await asyncio.sleep(0.1)

    with Env() as env:
        asyncio.run(go())
    assert env.calls == []


def test_timeout_is_still_enforced_for_reused_and_fresh_searches():
    async def go(speculate):
        agent = _agent()
        if speculate:
            agent._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
            await asyncio.sleep(0.1)
        t0 = time.perf_counter()
        with pytest.raises(asyncio.TimeoutError):
            await agent._search_kb("what is the fee for B.Tech")
        return time.perf_counter() - t0

    with Env(seconds=1.0, timeout=0.3):
        fresh = asyncio.run(go(False))
        reused = asyncio.run(go(True))
    assert 0.25 < fresh < 0.7 and 0.25 < reused < 0.7     # bound measured from end of turn in both cases


def test_failed_speculation_falls_back_to_a_fresh_search():
    async def go():
        agent = _agent()
        agent._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
        await asyncio.sleep(0.1)
        return await agent._search_kb("what is the fee for B.Tech")

    class Flaky(Env):
        n = 0

        def fake(self, query, top_k, collection_ids, tenant_id=None):
            Flaky.n += 1
            if Flaky.n == 1:
                raise RuntimeError("pinecone down")
            return super().fake(query, top_k, collection_ids)

    with Flaky(seconds=0.01) as env:
        texts = asyncio.run(go())
    assert texts == ("kb",)


def test_thinking_phrase_not_spoken_when_the_reused_search_is_already_done():
    async def go():
        agent = _agent(thinking=True)
        session = MagicMock()
        with patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            agent._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
            await asyncio.sleep(0.2)               # speculation (0.05 s) finished long ago
            await agent._search_kb("what is the fee for B.Tech")
        return session

    with Env(seconds=0.05):
        session = asyncio.run(go())
    session.say.assert_not_called()


def test_thinking_phrase_still_spoken_when_reused_search_is_still_running():
    async def go():
        agent = _agent(thinking=True)
        session = MagicMock()
        with patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            agent._on_user_input_transcribed(_ev("what is the fee for B.Tech"))
            await asyncio.sleep(0.05)
            await agent._search_kb("what is the fee for B.Tech")
        return session

    with Env(seconds=0.5):
        session = asyncio.run(go())
    session.say.assert_called_once()


def test_listener_attach_and_detach():
    async def go():
        agent = _agent()
        session = MagicMock()
        with patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            await agent.on_enter()
            session.on.assert_called_once_with("user_input_transcribed", agent._on_user_input_transcribed)
            await agent.on_exit()
            session.off.assert_called_once()

    asyncio.run(go())

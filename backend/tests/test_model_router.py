"""Blended model routing (app/livekit/model_router.py and provider_mapping.build_llm): the rules that pick a tier,
the wrapper that serves it, and the model table for each of the five families. No network: the models are fakes
built on LiveKit's real LLM and LLMStream classes, so a wrong call signature fails here.
"""

import inspect
from unittest.mock import MagicMock

import pytest
from livekit.agents import llm as lk_llm
from livekit.agents.llm import ChatChunk, ChoiceDelta

from app.config import settings
from app.livekit import model_router as mr
from app.livekit import provider_mapping as pm
from app.schemas.agent import AgentUpdate
from llm_helpers import OPENROUTER_URL, R

# ---------------------------------------------------------------------------------------------
# classify_turn
# ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text,reason",
    [
        ("Hello", "social_greeting_english"),
        ("good morning", "social_greeting_english"),
        ("Thank you so much!", "social_thanks_english"),
        ("Bye bye", "social_bye_english"),
        ("namaste", "social_greeting_hindi"),
        ("नमस्ते", "social_greeting_hindi"),
        ("धन्यवाद", "social_thanks_hindi"),
        ("shukriya", "social_thanks_hindi"),
        ("নমস্কার", "social_greeting_bengali"),
    ],
)
def test_social_phrases_are_tier_0(text, reason):
    decision = mr.classify_turn(text)
    assert decision.tier == mr.TIER_CANNED and decision.reason == reason and decision.canned


@pytest.mark.parametrize("text", ["yes", "no", "okay", "ok", "haan", "sure", "right"])
def test_yes_no_okay_are_never_canned(text):
    """They answer the agent's own question, so a canned reply would break the call."""
    assert mr.classify_turn(text).tier != mr.TIER_CANNED
    assert mr.classify_turn(text, last_agent_text="Shall I book it?").tier != mr.TIER_CANNED


def test_a_greeting_that_answers_an_agent_question_is_not_canned():
    assert mr.classify_turn("hello", last_agent_text="Can you hear me?").tier != mr.TIER_CANNED


def test_a_social_word_with_a_question_mark_is_not_canned():
    assert mr.classify_turn("thanks?").tier != mr.TIER_CANNED


def test_canned_replies_follow_the_callers_language_and_script():
    assert mr.classify_turn("thank you").canned.startswith("You're welcome")
    assert "आपका स्वागत है" in mr.classify_turn("धन्यवाद").canned
    assert mr.classify_turn("dhanyavad").canned.startswith("Aapka swagat hai")  # romanised stays romanised
    assert "স্বাগতম" in mr.classify_turn("ধন্যবাদ").canned


@pytest.mark.parametrize(
    "text",
    [
        "What are your office hours?",
        "How much does the course cost?",
        "Is the office open on Sunday",
        "where is your branch",
        "pricing",
    ],
)
def test_short_simple_questions_are_tier_1(text):
    decision = mr.classify_turn(text)
    assert decision.tier == mr.TIER_LIGHT and decision.reason == "simple_turn"


@pytest.mark.parametrize(
    "text,reason",
    [
        ("I paid twice and want one refund, but the second payment was a different card, what are my options?", "escalation_or_complaint"),
        ("Please compare the two plans for me", "complex_wording"),
        ("Why is it so expensive?", "complex_wording"),
        ("What is the price? And what are the timings?", "multi_question"),
        ("my number is 9876 5432 10", "numbers"),
        ("I want to speak to a manager", "escalation_or_complaint"),
        ("आपका दाम क्या है?", "non_latin_script"),
        ("mujhe price batao", "mixed_language"),
        ("tell me " + "something " * 25, "long_turn"),
        ("", "empty_turn"),
    ],
)
def test_hard_or_risky_turns_are_tier_2(text, reason):
    decision = mr.classify_turn(text)
    assert decision.tier == mr.TIER_STANDARD and decision.reason == reason


def test_unclear_statements_default_to_the_bigger_model():
    decision = mr.classify_turn("Hello, I want to know about the course")  # greeting plus more: not an exact social phrase
    assert decision.tier == mr.TIER_STANDARD and decision.reason == "unclear_intent"


def test_action_requests_go_to_tier_2_when_the_agent_has_tools():
    assert mr.classify_turn("Book it for Friday please", tools_offered=3).reason == "tool_intent"
    assert mr.classify_turn("Can you transfer me?", tools_offered=3).tier == mr.TIER_STANDARD


def test_a_short_confirmation_after_an_agent_question_goes_to_tier_2_only_when_tools_exist():
    ask = "Shall I book it for Friday?"
    assert mr.classify_turn("yes", last_agent_text=ask, tools_offered=3).reason == "confirmation_with_tools"
    assert mr.classify_turn("yes", last_agent_text=ask, tools_offered=0).tier == mr.TIER_LIGHT


def test_light_word_limit_is_configurable():
    text = "what is the fee for the weekend batch and the weekday batch at your city centre"
    assert mr.classify_turn(text, light_max_words=30).tier == mr.TIER_LIGHT
    assert mr.classify_turn(text, light_max_words=5).reason == "long_turn"


# ---------------------------------------------------------------------------------------------
# reading the turn out of the chat context
# ---------------------------------------------------------------------------------------------


def _ctx(*messages):
    ctx = lk_llm.ChatContext.empty()
    for role, text in messages:
        ctx.add_message(role=role, content=text)
    return ctx


def test_read_turn_finds_the_callers_sentence_and_the_agents_previous_message():
    ctx = _ctx(("assistant", "Welcome."), ("user", "hi"), ("assistant", "How can I help?"), ("user", "what is the fee"))
    assert mr.read_turn(ctx) == ("what is the fee", "How can I help?")


def test_read_turn_skips_system_messages_added_after_the_callers_sentence():
    """The knowledge base step appends a system message AFTER the caller's turn."""
    ctx = _ctx(("assistant", "Hi"), ("user", "what is the fee"), ("system", "Relevant knowledge base context: ..."))
    assert mr.read_turn(ctx) == ("what is the fee", "Hi")


def test_read_turn_is_not_a_caller_turn_after_an_assistant_message_or_a_tool_result():
    assert mr.read_turn(_ctx(("user", "hi"), ("assistant", "hello"))) == (None, None)
    assert mr.read_turn(_ctx()) == (None, None)
    ctx = _ctx(("user", "book it"))
    ctx.items.append(lk_llm.FunctionCall(call_id="c1", name="book", arguments="{}"))
    ctx.items.append(lk_llm.FunctionCallOutput(call_id="c1", name="book", output="done", is_error=False))
    assert mr.read_turn(ctx) == (None, None)  # a tool follow-up stays on the agent's own model


# ---------------------------------------------------------------------------------------------
# RoutingLLM
# ---------------------------------------------------------------------------------------------


class _FakeStream(lk_llm.LLMStream):
    def __init__(self, llm, *, text, chat_ctx, tools, conn_options):
        super().__init__(llm, chat_ctx=chat_ctx, tools=tools, conn_options=conn_options)
        self._text = text

    async def _run(self) -> None:
        self._event_ch.send_nowait(ChatChunk(id="x", delta=ChoiceDelta(role="assistant", content=self._text)))


class _FakeLLM(lk_llm.LLM):
    def __init__(self, name):
        super().__init__()
        self.name = name
        self.calls = []

    @property
    def model(self):
        return self.name

    @property
    def provider(self):
        return "fake"

    def chat(self, *, chat_ctx, tools=None, conn_options=None, **kwargs):
        self.calls.append({"tools": tools, **kwargs})
        return _FakeStream(self, text=f"from {self.name}", chat_ctx=chat_ctx, tools=tools or [], conn_options=_conn(conn_options))


def _conn(value):
    from livekit.agents.types import DEFAULT_API_CONNECT_OPTIONS

    return value or DEFAULT_API_CONNECT_OPTIONS


async def _read(stream) -> str:
    return "".join([c.delta.content async for c in stream if c.delta and c.delta.content])


def _router(mode="on", light=True):
    standard, light_llm = _FakeLLM("big"), (_FakeLLM("small") if light else None)
    return mr.RoutingLLM(standard=standard, light=light_llm, mode=mode, agent_id="a1"), standard, light_llm


SIMPLE = _ctx(("assistant", "Hi"), ("user", "What are your office hours?"))
HARD = _ctx(("assistant", "Hi"), ("user", "I want a refund and I am very upset about it"))
GREETING = _ctx(("assistant", "Hi"), ("user", "thank you"))


async def test_on_mode_sends_a_simple_turn_to_the_light_model_and_a_hard_one_to_the_big_model():
    router, big, small = _router("on")
    assert await _read(router.chat(chat_ctx=SIMPLE)) == "from small"
    assert await _read(router.chat(chat_ctx=HARD)) == "from big"
    assert len(small.calls) == 1 and len(big.calls) == 1
    assert [d["served"] for d in router.decisions] == ["light", "standard"]


async def test_on_mode_answers_a_thank_you_without_calling_any_model():
    router, big, small = _router("on")
    assert await _read(router.chat(chat_ctx=GREETING)) == "You're welcome! Is there anything else I can help you with?"
    assert not big.calls and not small.calls
    assert router.decisions[0]["served"] == "canned"


async def test_shadow_mode_logs_the_decision_but_the_big_model_serves_everything():
    router, big, small = _router("shadow")
    for ctx in (SIMPLE, HARD, GREETING):
        assert await _read(router.chat(chat_ctx=ctx)) == "from big"
    assert not small.calls and len(big.calls) == 3
    assert [d["tier"] for d in router.decisions] == ["light", "standard", "canned"]  # what it WOULD have done
    assert {d["served"] for d in router.decisions} == {"standard"}


async def test_a_family_with_no_light_model_is_classified_but_served_by_the_agents_own_model():
    router, big, _ = _router("on", light=False)
    assert await _read(router.chat(chat_ctx=SIMPLE)) == "from big"
    assert router.decisions[0]["tier"] == "light" and router.decisions[0]["served"] == "standard"


async def test_a_request_that_is_not_a_fresh_caller_turn_stays_on_the_big_model():
    router, big, small = _router("on")
    await _read(router.chat(chat_ctx=_ctx(("user", "hi"), ("assistant", "hello"))))
    assert router.decisions[0]["reason"] == "not_a_caller_turn" and len(big.calls) == 1 and not small.calls


async def test_tools_and_options_reach_the_chosen_model_unchanged():
    router, _, small = _router("on")
    tools = [MagicMock()]
    await _read(router.chat(chat_ctx=SIMPLE, tools=tools, tool_choice="auto"))
    assert small.calls[0]["tools"] is tools and small.calls[0]["tool_choice"] == "auto"


async def test_a_models_metrics_and_errors_reach_listeners_on_the_router():
    router, big, small = _router("on")
    seen = []
    router.on("metrics_collected", lambda m: seen.append(("metrics", m)))
    router.on("error", lambda e: seen.append(("error", e)))
    big.emit("metrics_collected", "m1")
    small.emit("error", "e1")
    assert seen == [("metrics", "m1"), ("error", "e1")]
    await router.aclose()
    big.emit("metrics_collected", "m2")
    assert len(seen) == 2  # detached on close


def test_model_reports_the_model_that_served_last():
    router, big, small = _router("on")
    assert router.model == "big"
    router._active = small
    assert router.model == "small" and router.provider == "fake"


def test_a_bad_mode_is_refused():
    with pytest.raises(ValueError):
        mr.RoutingLLM(standard=_FakeLLM("a"), light=None, mode="off")


def test_the_real_livekit_signature_accepts_exactly_the_call_the_router_makes():
    from livekit.agents.types import NOT_GIVEN

    inspect.signature(lk_llm.LLM.chat).bind(
        None, chat_ctx=SIMPLE, tools=[], conn_options=_conn(None), parallel_tool_calls=NOT_GIVEN, tool_choice="auto", extra_kwargs={}
    )


async def test_it_works_inside_livekits_fallback_adapter():
    router, big, small = _router("on")
    other = _FakeLLM("other")
    adapter = lk_llm.FallbackAdapter([router, other])
    chunks = [c async for c in adapter.chat(chat_ctx=SIMPLE)]
    assert "".join(c.delta.content for c in chunks if c.delta and c.delta.content) == "from small"
    assert not other.calls


# ---------------------------------------------------------------------------------------------
# build_llm: the model table for each family
# ---------------------------------------------------------------------------------------------


@pytest.fixture
def fake_leaves(monkeypatch):
    built = []

    def leaf(llm, *, temperature=None, max_tokens=None, prompt_cache=False):
        built.append(llm.model_code)
        return _FakeLLM(llm.model_code)

    monkeypatch.setattr(pm, "_build_llm_leaf", leaf)
    monkeypatch.setattr(settings, "llm_routing_enabled", True)
    return built


def test_off_mode_returns_the_plain_model_exactly_as_before(fake_leaves):
    llm = pm.build_llm(R("openai-gpt-4o"), None, routing_mode="off")
    assert isinstance(llm, _FakeLLM) and llm.model == "gpt-4o"


@pytest.mark.parametrize(
    "primary,light",
    [
        ("openai-gpt-4o", "gpt-4o-mini"),
        ("claude-sonnet-5", "claude-haiku-4-5-20251001"),
        ("claude-opus-5", "claude-sonnet-5"),
        ("groq-gpt-oss-120b", "openai/gpt-oss-20b"),
    ],
)
def test_each_family_routes_to_its_own_lighter_model(fake_leaves, primary, light):
    llm = pm.build_llm(R(primary), None, routing_mode="on")
    assert isinstance(llm, mr.RoutingLLM)
    assert llm._standard.model == R(primary).model_code
    assert isinstance(llm._light, lk_llm.FallbackAdapter)
    assert [m.model for m in llm._light._llm_instances] == [light, R(primary).model_code]  # light first, the agent's own model as its backup


@pytest.mark.parametrize("lightest", ["openai-gpt-4o-mini", "claude-haiku-4-5", "groq-gpt-oss-20b"])
def test_a_model_that_is_already_the_lightest_has_no_light_tier(fake_leaves, lightest):
    llm = pm.build_llm(R(lightest), None, routing_mode="on")
    assert isinstance(llm, mr.RoutingLLM) and llm._light is None


def test_the_light_model_runs_on_the_same_provider_endpoint_and_key_as_the_agents_own(monkeypatch):
    """Only the model name differs: the light leaf is the agent's own resolved model with another name."""
    seen = []

    def leaf(llm, *, temperature=None, max_tokens=None, prompt_cache=False):
        seen.append((llm.provider_code, llm.model_code, llm.base_url, llm.api_key))
        return _FakeLLM(llm.model_code)

    monkeypatch.setattr(pm, "_build_llm_leaf", leaf)
    monkeypatch.setattr(settings, "llm_routing_enabled", True)
    pm.build_llm(R("groq-gpt-oss-120b", key="k-1"), None, routing_mode="on")
    assert ("groq", "openai/gpt-oss-20b", R("groq-gpt-oss-120b").base_url, "k-1") in seen


def test_deepseek_openai_endpoint_builds_the_openai_plugin_at_the_stored_url(monkeypatch):
    created = []
    monkeypatch.setattr(pm.openai, "LLM", lambda **kw: created.append(kw) or _FakeLLM(kw["model"]))
    pm._build_llm_leaf(R("deepseek-chat", key="k-ds"), temperature=0.3, max_tokens=128)
    # DeepSeek ignores max_completion_tokens, so the limit goes in the body as max_tokens (see _deepseek_llm_kwargs).
    assert created == [{"model": "deepseek-chat", "api_key": "k-ds", "base_url": "https://api.deepseek.com", "temperature": 0.3,
                        "extra_body": {"max_tokens": 128}}]
    assert "max_completion_tokens" not in created[0]


def test_deepseek_sends_max_tokens_on_the_wire_and_groq_still_sends_max_completion_tokens():
    """What the request body really contains, through a local fake server: the field DeepSeek honours, and no change for Groq."""
    import asyncio
    import json
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer

    from app.services.llm_resolver import ResolvedLLM

    bodies = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            bodies.append(json.loads(self.rfile.read(int(self.headers.get("content-length", 0)))))
            chunk = {"id": "x", "object": "chat.completion.chunk", "created": 0, "model": "m",
                     "choices": [{"index": 0, "delta": {"role": "assistant", "content": "hi"}, "finish_reason": None}]}
            end = {**chunk, "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}
            out = f"data: {json.dumps(chunk)}\n\ndata: {json.dumps(end)}\n\ndata: [DONE]\n\n".encode()
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.send_header("content-length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    async def run(code):
        leaf = pm._build_llm_leaf(ResolvedLLM("id", code, "m", f"http://127.0.0.1:{server.server_port}", "k"), temperature=0.7, max_tokens=100)
        ctx = lk_llm.ChatContext()
        ctx.add_message(role="user", content="hello")
        async with leaf.chat(chat_ctx=ctx) as stream:
            async for _ in stream:
                pass
        return bodies[-1]

    try:
        deepseek = asyncio.run(run("deepseek"))
        groq = asyncio.run(run("groq"))
    finally:
        server.shutdown()
    assert deepseek["max_tokens"] == 100 and "max_completion_tokens" not in deepseek and deepseek["temperature"] == 0.7
    assert groq["max_completion_tokens"] == 100 and "max_tokens" not in groq


def test_deepseek_anthropic_endpoint_builds_the_anthropic_plugin_with_no_prompt_cache(monkeypatch):
    created = []
    monkeypatch.setattr(pm.anthropic, "LLM", lambda **kw: created.append(kw) or _FakeLLM(kw["model"]))
    pm._build_llm_leaf(R("deepseek-chat-anthropic", key="k-ds"), temperature=0.3, max_tokens=128, prompt_cache=True)
    assert created == [{"model": "deepseek-chat", "api_key": "k-ds", "base_url": "https://api.deepseek.com/anthropic",
                        "temperature": 0.3, "max_tokens": 128}]


def test_deepseek_without_a_stored_url_cannot_run_on_the_livekit_engine():
    with pytest.raises(pm.UnmappedProvider):
        pm._build_llm_leaf(R("deepseek-no-url"))


def test_gemini_light_model_is_built_with_the_agents_own_key(monkeypatch):
    monkeypatch.setattr(settings, "gemini_light_model", "gemini-lite-test")
    monkeypatch.setattr(settings, "llm_routing_enabled", True)
    created = []
    monkeypatch.setattr(pm.google, "LLM", lambda **kw: created.append(kw) or _FakeLLM(kw["model"]))
    llm = pm.build_llm(R("gemini-2.5-flash", key="k-gemini"), None, routing_mode="on", temperature=0.3, max_tokens=256)
    light_calls = [kw for kw in created if kw["model"] == "gemini-lite-test"]
    assert light_calls and light_calls[0]["max_output_tokens"] == 256 and light_calls[0]["api_key"] == "k-gemini"
    assert llm._light._llm_instances[0].model == "gemini-lite-test"


def test_gemini_without_a_light_model_setting_is_classified_only(fake_leaves, monkeypatch):
    monkeypatch.setattr(settings, "gemini_light_model", "")
    assert pm.build_llm(R("gemini-2.5-flash"), None, routing_mode="on")._light is None


def test_openrouter_without_a_slug_is_classified_only(fake_leaves, monkeypatch):
    monkeypatch.setattr(settings, "openrouter_light_model", "")
    assert pm.build_llm(R("openrouter"), None, routing_mode="on")._light is None


def test_openrouter_light_model_uses_the_stored_endpoint_and_the_agents_own_key(monkeypatch):
    monkeypatch.setattr(settings, "llm_routing_enabled", True)
    monkeypatch.setattr(settings, "openrouter_light_model", "vendor/small-model")
    created = []
    monkeypatch.setattr(pm.openai, "LLM", lambda **kw: created.append(kw) or _FakeLLM(kw["model"]))
    llm = pm.build_llm(R("openrouter", key="k-or"), None, routing_mode="shadow")
    light_calls = [kw for kw in created if kw["model"] == "vendor/small-model"]
    assert light_calls and light_calls[0]["base_url"] == OPENROUTER_URL and light_calls[0]["api_key"] == "k-or"
    assert llm._light is not None and llm._mode == "shadow"


def test_the_kill_switch_and_unknown_modes_mean_off(fake_leaves, monkeypatch):
    monkeypatch.setattr(settings, "llm_routing_enabled", False)
    assert isinstance(pm.build_llm(R("openai-gpt-4o"), None, routing_mode="on"), _FakeLLM)
    monkeypatch.setattr(settings, "llm_routing_enabled", True)
    assert isinstance(pm.build_llm(R("openai-gpt-4o"), None, routing_mode="bogus"), _FakeLLM)
    assert isinstance(pm.build_llm(R("openai-gpt-4o"), None, routing_mode=None), _FakeLLM)


def test_a_light_model_that_cannot_be_built_does_not_break_the_call(fake_leaves, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("bad key")

    monkeypatch.setattr(pm, "_build_light_leaf", boom)
    llm = pm.build_llm(R("openai-gpt-4o"), None, routing_mode="on")
    assert isinstance(llm, mr.RoutingLLM) and llm._light is None  # the agent still answers, on its own model


def test_the_primary_and_fallback_pair_still_wraps_the_router(fake_leaves):
    llm = pm.build_llm(R("openai-gpt-4o"), R("claude-sonnet-5"), routing_mode="on")
    assert isinstance(llm, lk_llm.FallbackAdapter)
    first, second = llm._llm_instances
    assert isinstance(first, mr.RoutingLLM) and second.model == "claude-sonnet-5"


def test_no_primary_is_still_an_error(fake_leaves):
    with pytest.raises(pm.UnmappedProvider):
        pm.build_llm(None, None, routing_mode="on")


# ---------------------------------------------------------------------------------------------
# the agent setting
# ---------------------------------------------------------------------------------------------


def test_the_agent_setting_is_part_of_the_versioned_fields_and_is_validated():
    assert "llm_routing_mode" in AgentUpdate.model_fields  # published snapshots copy every AgentUpdate field
    assert AgentUpdate(llm_routing_mode="shadow").llm_routing_mode == "shadow"
    with pytest.raises(Exception):
        AgentUpdate(llm_routing_mode="sometimes")


def test_new_agents_start_with_routing_off():
    from app.models.agent import Agent

    assert Agent.__table__.c.llm_routing_mode.server_default.arg == "off"
    assert Agent.__table__.c.llm_routing_mode.nullable is False


# ---------------------------------------------------------------------------------------------
# the per-call summary
# ---------------------------------------------------------------------------------------------


def test_the_session_llm_is_where_the_worker_looks_for_the_router():
    from livekit.agents import AgentSession

    assert isinstance(AgentSession.llm, property)  # worker.py reads session.llm at the end of the call


async def test_summary_counts_what_each_tier_would_get_and_what_was_served():
    router, _, _ = _router("shadow")
    for ctx in (SIMPLE, HARD, GREETING, SIMPLE):
        await _read(router.chat(chat_ctx=ctx))
    line = mr.summary_line("c1", router)
    assert "mode=shadow turns=4" in line
    assert "would_canned=1 would_light=2 would_standard=1" in line
    assert "served_canned=0 served_light=0 served_standard=4" in line  # shadow changes nothing


def test_summary_is_empty_before_any_turn_and_the_router_is_found_inside_a_fallback_adapter():
    router, _, _ = _router("on")
    assert mr.summary_line("c1", router) is None
    adapter = lk_llm.FallbackAdapter([router, _FakeLLM("other")])
    assert mr.find_router(adapter) is router
    assert mr.find_router(_FakeLLM("plain")) is None


# ---------------------------------------------------------------------------------------------
# struggle signals (app/livekit/escalation.py): Phase 2 only READS the state, it never changes who serves a turn
# ---------------------------------------------------------------------------------------------


def _router_with_state(mode="on", light=True):
    from app.livekit import escalation as esc

    state = esc.EscalationState()
    standard, light_llm = _FakeLLM("big"), (_FakeLLM("small") if light else None)
    router = mr.RoutingLLM(standard=standard, light=light_llm, mode=mode, agent_id="a1", escalation=state)
    return router, state, standard, light_llm


def test_the_router_tells_the_state_whether_a_lighter_model_exists():
    _, with_light, _, _ = _router_with_state(light=True)
    _, without_light, _, _ = _router_with_state(light=False)
    assert with_light.has_light_model is True and without_light.has_light_model is False


async def test_a_forced_standard_flag_is_recorded_but_does_not_change_which_model_serves_the_turn():
    router, state, big, small = _router_with_state("on")
    state.force_standard = True  # what a struggle would set
    assert await _read(router.chat(chat_ctx=SIMPLE)) == "from small"  # still the light model: Phase 2 is log-only
    assert router.decisions[0]["esc_force"] is True and not big.calls


async def test_a_router_without_a_state_behaves_as_before_and_decisions_carry_a_timestamp():
    router, _, _ = _router("on")
    await _read(router.chat(chat_ctx=SIMPLE))
    assert router.decisions[0]["esc_force"] is False and isinstance(router.decisions[0]["t"], float)


def test_routing_decisions_become_timeline_events_without_the_timestamp_field():
    import itertools

    router, _, _ = _router("shadow")
    router.decisions.append({"tier": "light", "reason": "simple_turn", "served": "standard", "mode": "shadow", "esc_force": False, "t": 105.0})
    ids = itertools.count()
    events = mr.audit_events(router, 100.0, lambda: f"e{next(ids)}")
    assert events == [
        {
            "id": "e0", "type": "routing_decision", "lane": "events", "start": 5.0,
            "data": {"tier": "light", "reason": "simple_turn", "served": "standard", "mode": "shadow", "esc_force": False},
        }
    ]

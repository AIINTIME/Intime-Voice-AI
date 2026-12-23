"""The Knowledge Base Tool description is added, word for word, to the agent's instructions at call start."""

from __future__ import annotations

import uuid
from types import SimpleNamespace

import pytest

agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")

C1, C2 = uuid.uuid4(), uuid.uuid4()
BASE = "You are Riya."


def _agent(kb_tools):
    return SimpleNamespace(id="a1", kb_tools=kb_tools)


def _apply(kb_tools, attached=(C1,)):
    return agent_session._apply_kb_instructions(BASE, _agent(kb_tools), list(attached))


def test_the_description_is_added_word_for_word():
    text = "This KB contains fees, hostel, eligibility. It does not contain visa details."
    out = _apply([{"collectionId": str(C1), "toolDescription": text, "enabled": True}])
    assert out.startswith(BASE) and out.endswith(text)
    assert "KNOWLEDGE BASE" in out and "Relevant knowledge base context" in out


def test_a_missing_enabled_key_counts_as_enabled():
    assert "fees" in _apply([{"collectionId": str(C1), "toolDescription": "fees"}])


@pytest.mark.parametrize(
    "entry",
    [
        {"collectionId": str(C1), "toolDescription": "fees", "enabled": False},  # switched off
        {"collectionId": str(C2), "toolDescription": "fees"},  # not attached to this call
        {"collectionId": str(C1), "toolDescription": "   "},  # empty
        {"collectionId": str(C1)},  # no description
        {"toolDescription": "fees"},  # no collection
        {"collectionId": str(C1), "toolDescription": 5},  # wrong type
        "not a dict",
    ],
)
def test_entries_that_do_not_qualify_leave_the_prompt_unchanged(entry):
    assert _apply([entry]) == BASE


@pytest.mark.parametrize("kb_tools", [None, [], {}, "x", 7])
def test_no_or_malformed_kb_tools_leave_the_prompt_unchanged(kb_tools):
    assert _apply(kb_tools) == BASE


def test_several_collections_are_added_in_order():
    out = _apply(
        [
            {"collectionId": str(C1), "toolDescription": "FIRST"},
            {"collectionId": str(C2), "toolDescription": "SECOND"},
        ],
        attached=(C1, C2),
    )
    assert out.index("FIRST") < out.index("SECOND")


def test_each_description_and_the_total_are_capped():
    each = agent_session.KB_INSTRUCTIONS_MAX_CHARS_EACH
    total = agent_session.KB_INSTRUCTIONS_MAX_CHARS_TOTAL
    one = _apply([{"collectionId": str(C1), "toolDescription": "Q" * (each + 500)}])
    assert one.count("Q") == each
    many = _apply([{"collectionId": str(C1), "toolDescription": "Z" * each}] * 5)
    assert many.count("Z") == total


def test_the_log_line_has_counts_and_never_the_text(caplog):
    import logging

    caplog.set_level(logging.INFO)
    _apply([{"collectionId": str(C1), "toolDescription": "private words"}])
    assert "LIVEKIT_KB_INSTRUCTIONS collections=1 chars=13" in caplog.text
    assert "private words" not in caplog.text


def test_a_failure_never_raises():
    class Boom:
        id = "a1"

        @property
        def kb_tools(self):
            raise RuntimeError("db detached")

    assert agent_session._apply_kb_instructions(BASE, Boom(), [C1]) == BASE

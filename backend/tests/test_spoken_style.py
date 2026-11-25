"""Spoken style (PRD §3.45): a fixed prompt block, appended after Delivery Style, only when on."""

from types import SimpleNamespace

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")


def _agent(**o):
    base = dict(formality_level="medium", assertiveness_level="medium", verbosity_level="medium",
                spoken_style_enabled=False, gender=None)
    base.update(o)
    return SimpleNamespace(**base)


def _full(prompt, agent):
    return agent_session._apply_spoken_style(agent_session._apply_delivery_style(prompt, agent), agent)


def test_absent_when_off_and_prompt_unchanged():
    assert agent_session._apply_spoken_style("Base.", _agent()) == "Base."


def test_present_when_on_with_every_rule():
    out = agent_session._apply_spoken_style("Base.", _agent(spoken_style_enabled=True))
    assert out.startswith("Base.")
    assert agent_session.SPOKEN_STYLE_BLOCK in out
    for rule in ("1-2 short sentences", "at most one question", "acknowledgement", "more than 2 items",
                 "Do not be more formal than the caller", "no markdown", "clarifying question"):
        assert rule.lower() in out.lower()


def test_comes_after_delivery_style_so_verbosity_still_wins():
    out = _full("Base.", _agent(spoken_style_enabled=True, verbosity_level="high", formality_level="high"))
    assert out.index("Delivery style") < out.index("Spoken style")
    assert out.index("Feel free to elaborate") < out.index("Speak like a phone counsellor")


def test_off_leaves_delivery_style_output_identical():
    a = _agent(verbosity_level="low")
    assert _full("Base.", a) == agent_session._apply_delivery_style("Base.", a)


def test_gender_line_only_when_the_agent_has_a_gender():
    assert "your own gender" not in agent_session._apply_spoken_style("B", _agent(spoken_style_enabled=True))
    out = agent_session._apply_spoken_style("B", _agent(spoken_style_enabled=True, gender="female"))
    assert "You are female" in out and "your own gender" in out


def test_migration_is_the_single_head_and_defaults_off():
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    cfg = Config("alembic.ini")
    heads = ScriptDirectory.from_config(cfg).get_heads()
    assert len(heads) == 1  # one linear chain, shared with the Super Admin backend (it pinned an old head id before)
    ancestors = {r.revision for r in ScriptDirectory.from_config(cfg).walk_revisions()}
    assert "e9b3d6f2a851" in ancestors


def test_model_and_schema_default_to_off():
    from app.models.agent import Agent
    from app.schemas.agent import AgentBase, AgentUpdate

    col = Agent.__table__.c.spoken_style_enabled
    assert col.server_default.arg == "false" and col.nullable is False
    assert AgentBase.model_fields["spoken_style_enabled"].default is False
    assert AgentUpdate.model_fields["spoken_style_enabled"].default is None

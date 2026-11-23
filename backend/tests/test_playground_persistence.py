"""Mock-based logic tests for Playground test-chat persistence (2026-10-12) — confirms the
previously stateless Test Agent text-chat (app/routers/agents.py::test_chat) now creates/updates a
real PlaygroundSession row instead of discarding the conversation, without hitting a real DB.
"""

import uuid
from unittest.mock import MagicMock, patch

import pytest

from app.routers import agents as agents_router
from app.schemas.agent_version import TestChatMessage, TestChatRequest

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


def _agent(**kw):
    defaults = dict(id=uuid.uuid4(), live_version=3)
    defaults.update(kw)
    agent = MagicMock()
    for k, v in defaults.items():
        setattr(agent, k, v)
    return agent


def _payload(messages, session_id=None):
    return TestChatRequest(
        messages=[TestChatMessage(role=m["role"], content=m["content"]) for m in messages],
        session_id=session_id,
    )


def test_test_chat_creates_a_new_session_when_no_session_id_given():
    agent_id = uuid.uuid4()
    agent = _agent(id=agent_id)
    db = MagicMock()
    db.get.return_value = agent
    # Real SQLAlchemy assigns `id` on flush/refresh (server_default=gen_random_uuid()) — a bare
    # MagicMock db never actually inserts anything, so this simulates that same effect.
    db.refresh.side_effect = lambda obj: setattr(obj, "id", obj.id or uuid.uuid4())

    with (
        patch.object(agents_router, "generate_test_reply", return_value=("hello back", "openai-gpt-4o")),
        patch.object(agents_router.agent_versions, "resolve_effective_agent"),
    ):
        response = agents_router.test_chat(
            agent_id, _payload([{"role": "user", "content": "hi"}]), db
        )

    assert db.add.called
    added_session = db.add.call_args[0][0]
    assert added_session.agent_id == agent_id
    assert added_session.messages == [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello back"}]
    assert response.reply == "hello back"
    assert response.session_id == added_session.id


def test_test_chat_overwrites_full_history_on_an_existing_session_not_appends():
    agent_id = uuid.uuid4()
    session_id = uuid.uuid4()
    agent = _agent(id=agent_id)
    existing_session = MagicMock(id=session_id, agent_id=agent_id, messages=[{"role": "user", "content": "hi"}])

    db = MagicMock()
    db.get.side_effect = lambda model, id_: agent if id_ == agent_id else existing_session

    with (
        patch.object(agents_router, "generate_test_reply", return_value=("second reply", "openai-gpt-4o")),
        patch.object(agents_router.agent_versions, "resolve_effective_agent"),
    ):
        response = agents_router.test_chat(
            agent_id,
            _payload(
                [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello back"}, {"role": "user", "content": "again"}],
                session_id=session_id,
            ),
            db,
        )

    assert not db.add.called  # reused the existing row, didn't create a new one
    assert existing_session.messages == [
        {"role": "user", "content": "hi"},
        {"role": "assistant", "content": "hello back"},
        {"role": "user", "content": "again"},
        {"role": "assistant", "content": "second reply"},
    ]
    assert response.session_id == session_id


def test_test_chat_404s_when_session_id_belongs_to_a_different_agent():
    from fastapi import HTTPException

    agent_id = uuid.uuid4()
    other_agent_id = uuid.uuid4()
    session_id = uuid.uuid4()
    agent = _agent(id=agent_id)
    foreign_session = MagicMock(id=session_id, agent_id=other_agent_id)

    db = MagicMock()
    db.get.side_effect = lambda model, id_: agent if id_ == agent_id else foreign_session

    with (
        patch.object(agents_router, "generate_test_reply", return_value=("reply", "openai-gpt-4o")),
        patch.object(agents_router.agent_versions, "resolve_effective_agent"),
    ):
        with pytest.raises(HTTPException) as exc_info:
            agents_router.test_chat(agent_id, _payload([{"role": "user", "content": "hi"}], session_id=session_id), db)

    assert exc_info.value.status_code == 404


def test_session_preview_returns_first_user_message_truncated():
    long_message = "x" * 200
    assert agents_router._session_preview([{"role": "user", "content": long_message}]) == "x" * 80


def test_session_preview_empty_when_no_user_message():
    assert agents_router._session_preview([{"role": "assistant", "content": "hi"}]) == ""

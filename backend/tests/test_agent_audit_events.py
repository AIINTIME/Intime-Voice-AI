"""Agent Studio audit events: creating, changing settings, publishing, reverting and changing the status of an agent.

Each is written by the route that does it, in the same transaction as the change (the generic `api.post` row is then skipped). The
settings event names the FIELDS that changed, never their values, and the builder's autosave (which sends every field on every save)
writes a field once per person per agent per 10 minutes. Runs the real routes on in-memory SQLite, no network, no phone."""

import json

from sqlalchemy import select

from app.models.app_audit_log import AppAuditLog

# The fixtures and helpers of the Recycle bin tests: a real app on SQLite, one Admin per company, and the limits table.
from test_agent_recycle_limits import A, _arrays_on_sqlite, _ids_on_sqlite, _limits, _new_agent, _publish, env  # noqa: F401  (fixtures are used by name)


def _rows(maker, action=None):
    with maker() as s:
        stmt = select(AppAuditLog).where(AppAuditLog.action.like("agent.%")).order_by(AppAuditLog.occurred_at)
        if action:
            stmt = stmt.where(AppAuditLog.action == action)
        return [(r.action, r.entity_id, r.details, r.actor_email) for r in s.scalars(stmt).all()]


def _patch(http, h, agent_id, **fields):  # `http`, not `client`: `client` is also an agent field
    r = http.patch(f"{A}/{agent_id}", json=fields, headers=h["admin"])
    assert r.status_code == 200, r.text
    return r


def test_create_publish_revert_and_status_each_write_one_named_event(env):
    client, h, maker = env
    aid = _new_agent(client, h, "Sales Bot")
    assert _publish(client, h, aid, "first").status_code == 201
    assert _publish(client, h, aid, "second").status_code == 201
    assert client.post(f"{A}/{aid}/versions/1/revert", headers=h["admin"]).status_code == 200
    assert client.patch(f"{A}/{aid}/status", json={"status": "paused"}, headers=h["admin"]).status_code == 200
    assert client.patch(f"{A}/{aid}/status", json={"status": "paused"}, headers=h["admin"]).status_code == 200  # no change: no event
    rows = _rows(maker)
    assert [r[0] for r in rows] == ["agent.created", "agent.published", "agent.published", "agent.reverted", "agent.status_changed"]
    assert all(r[1] == aid and r[3] == "admin@x.com" for r in rows)
    created, first, second, reverted, status = (r[2] for r in rows)
    assert created == {"name": "Sales Bot", "type": "inbound"}
    assert first["version"] == 1 and first["notes"] == "first" and first["statusBefore"] == "draft"
    assert second["version"] == 2 and second["statusBefore"] == "active"
    assert reverted == {"name": "Sales Bot", "version": 1}
    assert status == {"name": "Sales Bot", "from": "active", "to": "paused"}


def test_a_refused_publish_or_create_writes_no_event(env):
    client, h, maker = env
    _limits(maker, agents=1, versions=1)
    aid = _new_agent(client, h)
    assert _publish(client, h, aid).status_code == 201
    assert _publish(client, h, aid).status_code == 409
    assert client.post(A, json={"name": "second"}, headers=h["admin"]).status_code == 409
    assert [r[0] for r in _rows(maker)] == ["agent.created", "agent.published"]


def test_a_settings_change_names_the_field_and_never_the_value(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    _patch(client, h, aid, systemPrompt="SECRET business prompt text")
    updated = _rows(maker, "agent.updated")
    assert len(updated) == 1 and updated[0][2] == {"name": "Sales Bot", "fields": ["system_prompt"]}
    assert "SECRET" not in json.dumps(updated[0][2])


def test_an_autosave_that_sends_every_field_but_changes_one_names_only_that_one(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    full = client.get(f"{A}/{aid}", headers=h["admin"]).json()
    writable = {k: v for k, v in full.items() if k in ("name", "client", "industry", "type", "designation", "companyName", "languages", "tone", "temperature", "maxTokens", "welcomeMessage")}
    _patch(client, h, aid, **writable)  # nothing changed: nothing written
    assert _rows(maker, "agent.updated") == []
    _patch(client, h, aid, **{**writable, "temperature": 0.9})
    assert [r[2]["fields"] for r in _rows(maker, "agent.updated")] == [["temperature"]]


def test_a_field_is_named_once_in_ten_minutes_but_a_new_field_is_named_when_it_changes(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    _patch(client, h, aid, welcomeMessage="Hello")
    _patch(client, h, aid, welcomeMessage="Hello there")  # same field again, same person, same agent: not named again
    _patch(client, h, aid, welcomeMessage="Hello there, welcome", closingLine="Bye")  # only the new field is named
    assert [r[2]["fields"] for r in _rows(maker, "agent.updated")] == [["welcome_message"], ["closing_line"]]


def test_a_change_to_another_agent_is_its_own_event(env):
    client, h, maker = env
    first = _new_agent(client, h, "One")
    second = _new_agent(client, h, "Two")
    _patch(client, h, first, welcomeMessage="Hi")
    _patch(client, h, second, welcomeMessage="Hi")
    rows = _rows(maker, "agent.updated")
    assert [(r[1], r[2]["fields"]) for r in rows] == [(first, ["welcome_message"]), (second, ["welcome_message"])]

"""The two-step delete of a tool (app/routers/tools.py, app/models/tool.py).

A tool is never deleted from the database. Three states:
  Active            deleted_at NULL, removed_at NULL
  In Deleted tools  deleted_at set, removed_at NULL   (its company can restore it)
  Removed           removed_at set                    (hidden everywhere in this application; only the Super Admin application
                                                       gives it back, later)
These tests run the real routes on an in-memory SQLite database (the fixture of test_agent_tab_caps.py), so they prove:
  * Delete keeps the row, Restore and Remove need a tool in Deleted tools, and a removed tool cannot come back from here
  * the list shows Active tools by default and Deleted tools with ?state=deleted, never a removed tool
  * open, edit and test answer 404 for a tool that is not active
  * another company can never touch the tool (404, row untouched)
  * the delete_tool button of the Super Admin catalogue (View) locks all three routes
  * a tool that is not active is never offered to a call and cannot be put on an agent
"""

import importlib.util
import pathlib
import types
import uuid
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import DefaultClause, MetaData, select

from app.models import catalogue as cat
from app.models.tenant import DEFAULT_TENANT_ID, Tenant
from app.models.tool import Tool

# The fixture and helpers of the tab tests: a real app on in-memory SQLite, one company, one Admin, and a way to cap keys.
from test_agent_tab_caps import _secret, _status, env  # noqa: F401  (fixtures are used by name)

BACKEND = pathlib.Path(__file__).resolve().parents[1]
OTHER_TENANT = uuid.UUID("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")  # with letters: SQLite turns an all-digit uuid into a number
TOOLS_SUB = "agent_studio.tools"


@pytest.fixture(autouse=True)
def _tools_table(env):
    """The shared fixture creates only the tables of access and login: add the tools table to the same in-memory database."""
    from app.models.user import User

    md = MetaData()
    for parent in (Tenant.__table__, User.__table__):  # only so the foreign keys of tools resolve; they exist already
        parent.to_metadata(md)
    copy = Tool.__table__.to_metadata(md)
    for col in copy.columns:
        if col.server_default is not None and "gen_random_uuid" in str(col.server_default.arg):
            col.server_default = None
    md.create_all(env.maker.kw["bind"], tables=[copy])


def _add_tool(env, name="start_followup", tenant=DEFAULT_TENANT_ID, deleted=False, removed=False):
    now = datetime.now(timezone.utc)
    tool_id = uuid.uuid4()
    with env.maker() as s:
        if tenant != DEFAULT_TENANT_ID and s.get(Tenant, tenant) is None:
            s.add(Tenant(id=tenant, name="Other", slug="other", status="active"))
            s.flush()
        s.add(
            Tool(
                id=tool_id, name=name, description="d", url="https://hooks.example.com/x", tenant_id=tenant, headers=[], parameters=[],
                deleted_at=now if deleted or removed else None, removed_at=now if removed else None,
            )
        )
        s.commit()
    return tool_id


def _row(env, tool_id):
    with env.maker() as s:
        row = s.get(Tool, tool_id)
        s.expunge(row)
        return row


def _names(response):
    return [t["name"] for t in response.json()["tools"]]


def _delete(env, tool_id, headers=None):
    return _status(env, headers or env.admin, "DELETE", f"/api/tools/{tool_id}")


def _restore(env, tool_id, headers=None):
    return _status(env, headers or env.admin, "POST", f"/api/tools/{tool_id}/restore")


def _remove(env, tool_id, headers=None):
    return _status(env, headers or env.admin, "POST", f"/api/tools/{tool_id}/remove")


def _active(env, headers=None):
    return _status(env, headers or env.admin, "GET", "/api/tools")


def _deleted(env, headers=None):
    return _status(env, headers or env.admin, "GET", "/api/tools?state=deleted")


# ---------------------------------------------------------------- step one: Delete moves a tool to Deleted tools
def test_delete_keeps_the_row_and_moves_the_tool_to_deleted_tools(env):
    tool_id = _add_tool(env)
    assert _names(_active(env)) == ["start_followup"]
    assert _delete(env, tool_id).status_code == 204
    row = _row(env, tool_id)
    assert row is not None and row.deleted_at is not None and row.removed_at is None  # the row is still there
    assert _names(_active(env)) == []
    listed = _deleted(env).json()["tools"]
    assert [t["name"] for t in listed] == ["start_followup"]
    assert listed[0]["deletedAt"] is not None


def test_a_tool_that_is_deleted_cannot_be_deleted_again(env):
    tool_id = _add_tool(env, deleted=True)
    assert _delete(env, tool_id).status_code == 404


def test_the_active_list_is_the_default_and_never_shows_a_deleted_tool(env):
    _add_tool(env, "kept")
    _add_tool(env, "binned", deleted=True)
    assert _names(_active(env)) == ["kept"]
    assert _names(_deleted(env)) == ["binned"]


# ---------------------------------------------------------------- restore: Deleted tools back to Active
def test_restore_brings_a_deleted_tool_back_to_the_active_list(env):
    tool_id = _add_tool(env, deleted=True)
    response = _restore(env, tool_id)
    assert response.status_code == 200 and response.json()["name"] == "start_followup"
    assert _row(env, tool_id).deleted_at is None
    assert _names(_active(env)) == ["start_followup"] and _names(_deleted(env)) == []


def test_restore_of_an_active_tool_is_refused(env):
    tool_id = _add_tool(env)
    assert _restore(env, tool_id).status_code == 404


# ---------------------------------------------------------------- step two: Delete in Deleted tools removes it from the company
def test_remove_hides_the_tool_everywhere_but_keeps_the_row(env):
    tool_id = _add_tool(env, deleted=True)
    assert _remove(env, tool_id).status_code == 204
    row = _row(env, tool_id)
    assert row is not None and row.removed_at is not None  # not deleted from the database
    assert _names(_active(env)) == [] and _names(_deleted(env)) == []


def test_a_tool_must_be_in_deleted_tools_before_it_can_be_removed(env):
    tool_id = _add_tool(env)
    assert _remove(env, tool_id).status_code == 404
    assert _row(env, tool_id).removed_at is None


def test_a_removed_tool_cannot_come_back_from_this_application(env):
    tool_id = _add_tool(env, removed=True)
    assert _restore(env, tool_id).status_code == 404
    assert _remove(env, tool_id).status_code == 404
    assert _delete(env, tool_id).status_code == 404
    row = _row(env, tool_id)
    assert row.removed_at is not None and row.deleted_at is not None  # unchanged


def test_the_super_admin_gives_a_removed_tool_back_by_clearing_both_dates(env):
    """The contract for the later Super Admin work: clear removed_at and deleted_at and the tool is Active again."""
    tool_id = _add_tool(env, removed=True)
    with env.maker() as s:
        row = s.get(Tool, tool_id)
        row.removed_at = None
        row.deleted_at = None
        s.commit()
    assert _names(_active(env)) == ["start_followup"]


# ---------------------------------------------------------------- a tool that is not active cannot be opened, changed or tested
@pytest.mark.parametrize("state", ["deleted", "removed"])
@pytest.mark.parametrize(
    "method, suffix, kw",
    [("GET", "", {}), ("PATCH", "", {"json": {"description": "x"}}), ("POST", "/test", {"json": {"arguments": {}}})],
)
def test_a_tool_that_is_not_active_answers_404_to_open_edit_and_test(env, state, method, suffix, kw):
    tool_id = _add_tool(env, deleted=state == "deleted", removed=state == "removed")
    assert _status(env, env.admin, method, f"/api/tools/{tool_id}{suffix}", **kw).status_code == 404


def test_an_active_tool_still_opens_and_edits(env):
    tool_id = _add_tool(env)
    assert _status(env, env.admin, "GET", f"/api/tools/{tool_id}").status_code == 200
    assert _status(env, env.admin, "PATCH", f"/api/tools/{tool_id}", json={"description": "new"}).status_code == 200


# ---------------------------------------------------------------- another company
@pytest.mark.parametrize("state", ["active", "deleted", "removed"])
def test_another_company_can_never_move_restore_or_remove_the_tool(env, state):
    tool_id = _add_tool(env, tenant=OTHER_TENANT, deleted=state != "active", removed=state == "removed")
    before = _row(env, tool_id)
    for call in (_delete, _restore, _remove):
        assert call(env, tool_id).status_code == 404
    after = _row(env, tool_id)
    assert (after.deleted_at, after.removed_at) == (before.deleted_at, before.removed_at)
    assert _names(_active(env)) == [] and _names(_deleted(env)) == []


# ---------------------------------------------------------------- the delete_tool button of the Super Admin catalogue
def test_delete_tool_at_view_locks_delete_restore_and_remove(env):
    active, binned = _add_tool(env, "a"), _add_tool(env, "b", deleted=True)
    env.cap(cat.ACTION_DELETE_TOOL)
    for response in (_delete(env, active), _restore(env, binned), _remove(env, binned)):
        assert response.status_code == 403
        assert response.json()["code"] == "access_view_only"
    assert _row(env, active).deleted_at is None
    row = _row(env, binned)
    assert row.deleted_at is not None and row.removed_at is None
    assert _names(_deleted(env)) == ["b"]  # looking stays open


def test_other_tool_buttons_at_view_do_not_lock_the_bin(env):
    binned = _add_tool(env, deleted=True)
    env.cap(cat.ACTION_EDIT_TOOL, cat.ACTION_NEW_TOOL)
    assert _restore(env, binned).status_code == 200


def test_a_user_with_view_on_tools_can_look_at_deleted_tools_but_not_change_them(env):
    binned = _add_tool(env, deleted=True)
    viewer = env.person("vera", {TOOLS_SUB: "view"})
    assert _deleted(env, viewer).status_code == 200
    for response in (_restore(env, binned, viewer), _remove(env, binned, viewer), _delete(env, binned, viewer)):
        assert response.status_code == 403


# ---------------------------------------------------------------- calls and agents
def test_the_voice_worker_asks_for_active_tools_only():
    """The query of build_custom_tools. (SQLite cannot take the string ids it passes to Postgres, so the SQL text is checked.)"""
    from sqlalchemy.dialects import postgresql

    from app.livekit import agent_session

    seen = []
    db = types.SimpleNamespace(scalars=lambda stmt: seen.append(stmt) or types.SimpleNamespace(all=lambda: []))
    agent_row = types.SimpleNamespace(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, tool_configs=[{"toolId": str(uuid.uuid4()), "enabled": True}])
    assert agent_session.build_custom_tools(agent_row, db, session=None) == []
    sql = str(seen[0].compile(dialect=postgresql.dialect()))
    assert "tools.deleted_at IS NULL" in sql and "tools.removed_at IS NULL" in sql
    assert "tools.tenant_id" in sql  # the tenant rule is still there


def test_the_voice_worker_loads_the_tools_the_query_returns(monkeypatch):
    from app.livekit import agent_session

    rows = [types.SimpleNamespace(id=uuid.uuid4(), name="active_tool")]
    monkeypatch.setattr(agent_session, "_make_webhook_tool", lambda row, **kw: row.name)
    db = types.SimpleNamespace(scalars=lambda stmt: types.SimpleNamespace(all=lambda: rows))
    agent_row = types.SimpleNamespace(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, tool_configs=[{"toolId": str(rows[0].id), "enabled": True}])
    assert agent_session.build_custom_tools(agent_row, db, session=None) == ["active_tool"]


def _check_agent_references(env, tool_id):
    """What POST and PATCH /api/agents run on the tool ids an agent lists (the agents table is not in this fixture, so the check
    is called directly with a real context)."""
    from app.models.user import User
    from app.routers import agents as agents_router
    from app.services import tenancy

    with env.maker() as s:
        user = s.scalar(select(User).where(User.email == "admin@x.com"))
        ctx = tenancy.context_for_user(s, user)
        agents_router._check_references(s, ctx, {"tool_configs": [{"toolId": str(tool_id), "enabled": True}]})


@pytest.mark.parametrize("state", ["deleted", "removed"])
def test_a_tool_that_is_not_active_cannot_be_put_on_an_agent(env, state):
    active = _add_tool(env, "ok")
    off = _add_tool(env, "off", deleted=True, removed=state == "removed")
    _check_agent_references(env, active)  # an active tool is accepted
    with pytest.raises(HTTPException) as refused:
        _check_agent_references(env, off)
    assert refused.value.status_code == 404


# ---------------------------------------------------------------- the migration
def _migration():
    path = next((BACKEND / "alembic" / "versions").glob("a1b7d3f9c024_*.py"))
    spec = importlib.util.spec_from_file_location("a1b7d3f9c024", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_migration_sits_on_the_head_and_adds_the_two_nullable_columns(monkeypatch):
    module = _migration()
    # rebased onto the leads migration (e4c9a7b1d205) so the chain keeps one head after merging dev_swapnanil and dev-parna
    assert module.revision == "a1b7d3f9c024" and module.down_revision == "e4c9a7b1d205"
    ran = []
    monkeypatch.setattr(module.op, "execute", lambda sql: ran.append(str(sql)))
    module.upgrade()
    upgrade_sql, ran = list(ran), []
    module.downgrade()
    # idempotent on purpose: the columns may already have been added by hand where the alembic_version could not be stamped
    assert upgrade_sql == [
        "ALTER TABLE tools ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL",
        "ALTER TABLE tools ADD COLUMN IF NOT EXISTS removed_at timestamptz NULL",
    ]
    assert sorted(ran) == ["ALTER TABLE tools DROP COLUMN IF EXISTS deleted_at", "ALTER TABLE tools DROP COLUMN IF EXISTS removed_at"]
    # the model carries the same two columns
    columns = Tool.__table__.c
    assert columns.deleted_at.nullable and columns.removed_at.nullable
    assert columns.deleted_at.server_default is None and columns.removed_at.server_default is None


def test_a_row_made_before_the_migration_is_active(env):
    """Both columns are empty on every existing row, so every existing tool stays Active."""
    tool_id = _add_tool(env)
    with env.maker() as s:
        row = s.scalar(select(Tool).where(Tool.id == tool_id))
        assert row.is_active and row.deleted_at is None and row.removed_at is None

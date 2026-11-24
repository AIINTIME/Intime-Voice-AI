"""The session-level tenant safety net (app/tenant_guard.py): reads, writes and creates stay inside the tenant even
when a route forgets to scope a query. SQLite, `tools` and `users` as sample tables."""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, delete, func, select, text, update  # noqa: E402
from sqlalchemy.orm import aliased, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app import tenant_guard  # noqa: E402
from app.models.tenant import Tenant  # noqa: E402
from app.models.tool import Tool  # noqa: E402
from app.models.user import User  # noqa: E402

A, B = uuid.uuid4(), uuid.uuid4()


@pytest.fixture()
def Session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Tool.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    maker = sessionmaker(bind=engine)
    with maker() as s:  # seed with an unbound session: two tenants, three tools each side
        s.add_all([Tenant(id=A, name="A", slug="a"), Tenant(id=B, name="B", slug="b")])
        s.flush()
        for tenant, names in ((A, ("a1", "a2", "a3")), (B, ("b1", "b2"))):
            for n in names:
                s.add(Tool(id=uuid.uuid4(), name=n, description="d", url="https://x.test", tenant_id=tenant))
        s.commit()
    return maker


def _names(s):
    return sorted(s.scalars(select(Tool.name)))


def test_an_unbound_session_sees_everything_as_before(Session):
    with Session() as s:
        assert _names(s) == ["a1", "a2", "a3", "b1", "b2"]


def test_a_bound_session_sees_only_its_tenant(Session):
    with Session() as s:
        tenant_guard.bind_session(s, A)
        assert _names(s) == ["a1", "a2", "a3"]
    with Session() as s:
        tenant_guard.bind_session(s, B)
        assert _names(s) == ["b1", "b2"]


def test_a_lookup_by_id_cannot_reach_another_tenant(Session):
    with Session() as s:
        b_id = s.scalar(select(Tool.id).where(Tool.name == "b1"))
        a_id = s.scalar(select(Tool.id).where(Tool.name == "a1"))
    with Session() as s:
        tenant_guard.bind_session(s, A)
        assert s.get(Tool, b_id) is None  # a forgotten db.get() still cannot cross
        assert s.get(Tool, a_id).name == "a1"
        assert s.query(Tool).filter(Tool.id == b_id).first() is None


def test_counts_joins_subqueries_and_aliases_are_all_limited(Session):
    with Session() as s:
        tenant_guard.bind_session(s, A)
        assert s.scalar(select(func.count()).select_from(Tool)) == 3
        assert s.scalar(select(func.count(Tool.id))) == 3
        assert s.query(Tool).count() == 3
        sub = select(Tool.id).subquery()
        assert s.scalar(select(func.count()).select_from(sub)) == 3
        assert s.scalar(select(func.count(Tool.id)).where(Tool.id.in_(select(Tool.id)))) == 3
        other = aliased(Tool)
        assert s.scalar(select(func.count()).select_from(Tool).join(other, other.id == Tool.id)) == 3
        assert s.scalar(select(func.count(func.distinct(Tool.name)))) == 3


def test_bulk_update_and_delete_stay_inside_the_tenant(Session):
    with Session() as s:
        tenant_guard.bind_session(s, A)
        s.execute(update(Tool).values(description="changed"))
        s.execute(delete(Tool).where(Tool.name == "a3"))
        s.execute(delete(Tool).where(Tool.name == "b1"))  # another tenant's: matches nothing
        s.commit()
    with Session() as s:
        rows = {t.name: t.description for t in s.scalars(select(Tool))}
        assert rows == {"a1": "changed", "a2": "changed", "b1": "d", "b2": "d"}


def test_a_new_record_gets_the_callers_tenant_and_creator(Session):
    actor = uuid.uuid4()
    with Session() as s:
        tenant_guard.bind_session(s, A, actor)
        tool = Tool(id=uuid.uuid4(), name="fresh", description="d", url="https://x.test")  # no tenant given
        s.add(tool)
        s.commit()
        assert tool.tenant_id == A and tool.created_by_user_id == actor


def test_creating_a_record_in_another_tenant_is_refused(Session):
    with Session() as s:
        tenant_guard.bind_session(s, A)
        s.add(Tool(id=uuid.uuid4(), name="sneaky", description="d", url="https://x.test", tenant_id=B))
        with pytest.raises(PermissionError):
            s.flush()


def test_an_explicit_creator_is_kept(Session):
    mine, actor = uuid.uuid4(), uuid.uuid4()
    with Session() as s:
        tenant_guard.bind_session(s, A, actor)
        tool = Tool(id=uuid.uuid4(), name="x", description="d", url="https://x.test", created_by_user_id=mine)
        s.add(tool)
        s.commit()
        assert tool.created_by_user_id == mine


def test_tables_without_a_tenant_column_are_untouched(Session):
    with Session() as s:
        tenant_guard.bind_session(s, A)
        assert sorted(s.scalars(select(Tenant.slug))) == ["a", "b"]  # tenants themselves are not scoped


def test_raw_sql_is_not_filtered_and_that_is_the_documented_limit(Session):
    with Session() as s:
        tenant_guard.bind_session(s, A)
        assert s.execute(text("select count(*) from tools")).scalar() == 5  # why routes must never use raw SQL on tenant tables


def test_the_platform_wide_opt_out_sees_every_tenant_for_counts(Session):
    with Session() as s:
        tenant_guard.bind_session(s, A)
        assert s.query(Tool).count() == 3
        assert s.query(Tool).execution_options(**tenant_guard.PLATFORM_WIDE).count() == 5  # e.g. the platform call cap


def test_every_class_with_a_tenant_column_is_covered():
    covered = {c.__tablename__ for c in tenant_guard._classes_with_tenant()}
    assert {"users", "agents", "calls", "contacts", "tools", "user_page_access", "resource_assignments", "support_tickets"} <= covered
    assert "tenants" not in covered

"""Multi-tenancy schema guard: which tables carry `tenant_id`, how, and that the migration and the models agree.

Pure metadata checks, no database. If someone adds a table, this fails until they decide whether it needs a tenant."""

import importlib.util
import os
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from alembic.config import Config  # noqa: E402
from alembic.script import ScriptDirectory  # noqa: E402

from app import models  # noqa: E402,F401  (registers every table on Base.metadata)
from app.database import Base  # noqa: E402
from app.models import tenant as tenant_model  # noqa: E402

BACKEND = Path(__file__).resolve().parents[1]
MIGRATION = BACKEND / "alembic" / "versions" / "6641fc7290ca_tenants_and_tenant_id.py"
MIGRATION_2 = BACKEND / "alembic" / "versions" / "99b038a9c6c3_page_access_assignments_owner.py"
MIGRATION_3 = BACKEND / "alembic" / "versions" / "e87b3bca6200_remove_super_admin_role.py"

# Tables that deliberately have no tenant_id, and why.
NO_TENANT = {
    "tenants",  # is the tenant
    "auth_identities",  # follow user_id
    "refresh_tokens",  # follow user_id
    "user_consents",  # follow user_id
    "developer_settings",  # platform key/value, unused
}


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def migration():
    return _load("tenants_migration", MIGRATION)


@pytest.fixture(scope="module")
def migration2():
    return _load("access_migration", MIGRATION_2)


def _tables_with_tenant_id():
    return {name for name, t in Base.metadata.tables.items() if "tenant_id" in t.c}


def test_every_table_decides_about_tenant_id():
    unclassified = set(Base.metadata.tables) - _tables_with_tenant_id() - NO_TENANT
    assert not unclassified, f"new table(s) with no tenant decision: {sorted(unclassified)}"


def test_models_and_migrations_cover_the_same_tables(migration):
    # Tables added after the first tenant migration carry tenant_id from the start (their own migration creates it).
    later = {"tenant_storage_settings", "tenant_storage_consents", "do_not_call_numbers", "leads", "lead_activities"}
    assert _tables_with_tenant_id() == set(migration.TENANT_TABLES) | {"users", "user_page_access", "resource_assignments"} | later


def test_tenant_id_is_a_required_restricted_indexed_foreign_key(migration):
    for name in migration.TENANT_TABLES:
        col = Base.metadata.tables[name].c.tenant_id
        assert col.nullable is False, name
        assert col.index is True, name
        (fk,) = col.foreign_keys
        assert fk.target_fullname == "tenants.id", name
        assert fk.ondelete == "RESTRICT", name
        assert tenant_model.DEFAULT_TENANT_SQL in str(col.server_default.arg), name


def test_users_tenant_is_required_and_there_is_no_super_admin_role():
    users = Base.metadata.tables["users"]
    col = users.c.tenant_id
    assert col.nullable is False and col.index is True
    (fk,) = col.foreign_keys
    assert fk.target_fullname == "tenants.id" and fk.ondelete == "RESTRICT"
    checks = {c.name: str(c.sqltext) for c in users.constraints if c.__class__.__name__ == "CheckConstraint"}
    assert "super_admin" not in checks["ck_users_role"] and "admin" in checks["ck_users_role"]
    assert "ck_users_tenant_required" not in checks
    assert "uq_users_single_super_admin" not in {i.name for i in users.indexes}


def test_migration_constants_match_the_models(migration):
    assert migration.DEFAULT_TENANT_ID == str(tenant_model.DEFAULT_TENANT_ID)
    assert migration.DEFAULT_TENANT_NAME == tenant_model.DEFAULT_TENANT_NAME
    assert migration.DEFAULT_TENANT_SLUG == tenant_model.DEFAULT_TENANT_SLUG
    assert migration.DEFAULT_SQL == tenant_model.DEFAULT_TENANT_SQL


def test_external_hh_tables_are_not_modelled_here(migration):
    assert not [t for t in Base.metadata.tables if t.startswith("hh_")]
    assert set(migration.EXTERNAL_TABLES) == {"hh_events", "hh_leads", "hh_settings"}


def test_migration_chain_has_a_single_head_after_the_previous_one(migration, migration2):
    migration3 = _load("remove_super_admin_migration", MIGRATION_3)
    scripts = ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini")))
    # migration3 doesn't have to be THE repo-wide head — a different, unrelated feature branch
    # (e.g. agents.llm_routing_mode) can fork off the same ancestor and later get joined back in by
    # its own merge-heads migration (same pattern as 0040e4f0bf9a above). It only needs to still be
    # a real, connected ancestor of wherever the current head(s) end up.
    ancestors = {r.revision for r in scripts.walk_revisions()}
    assert migration3.revision in ancestors
    assert migration3.down_revision == migration2.revision
    assert migration2.down_revision == migration.revision
    assert migration.down_revision == "f3d7b1a9c582"


# ---------- page access, assignments, creator, one super admin ----------

def test_created_by_is_on_exactly_the_assignable_root_tables(migration2):
    with_col = {name for name, t in Base.metadata.tables.items() if "created_by_user_id" in t.c}
    assert with_col == set(migration2.OWNED_TABLES)
    for name in migration2.OWNED_TABLES:
        col = Base.metadata.tables[name].c.created_by_user_id
        assert col.nullable is True and col.index is True, name
        (fk,) = col.foreign_keys
        assert fk.target_fullname == "users.id" and fk.ondelete == "SET NULL", name


def test_page_keys_and_resource_types_are_consistent(migration2):
    from app.models.access import PAGE_KEYS, RESOURCE_TYPES

    assert len(PAGE_KEYS) == 15 and len(set(PAGE_KEYS)) == 15
    assert len(RESOURCE_TYPES) == len(set(RESOURCE_TYPES)) == len(migration2.OWNED_TABLES)


def test_new_access_tables_are_strict():
    for name, user_ondelete in (("user_page_access", "CASCADE"), ("resource_assignments", "CASCADE")):
        t = Base.metadata.tables[name]
        tenant = t.c.tenant_id
        assert tenant.nullable is False and tenant.server_default is None  # no silent default for new tables
        assert next(iter(tenant.foreign_keys)).ondelete == "RESTRICT"
        assert t.c.user_id.nullable is False and next(iter(t.c.user_id.foreign_keys)).ondelete == user_ondelete
    uniques = {tuple(c.name for c in u.columns) for u in Base.metadata.tables["user_page_access"].constraints if u.__class__.__name__ == "UniqueConstraint"}
    assert ("user_id", "page_key") in uniques
    uniques = {tuple(c.name for c in u.columns) for u in Base.metadata.tables["resource_assignments"].constraints if u.__class__.__name__ == "UniqueConstraint"}
    assert ("user_id", "resource_type", "resource_id") in uniques

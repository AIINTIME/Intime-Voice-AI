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
    "password_reset_tokens",  # follow user_id
    "developer_settings",  # platform key/value, unused
    "pages",  # the platform-wide list of pages, shared by every tenant; only a migration changes it
    "sub_pages",  # the platform-wide list of tabs and sub-pages, same
    "sa_access_items",  # the platform-wide list of tabs and buttons under a sub-page (the Super Admin's table), same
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
    later = {"tenant_storage_settings", "tenant_storage_consents", "sa_tenant_page_access", "sa_kb_details", "do_not_call_numbers", "dynamics_lexicon", "call_usage", "call_usage_items", "sa_tenant_access_caps", "leads", "lead_activities", "consents", "app_audit_log", "recycle_bin_settings"}  # sa_tenant_page_access and sa_tenant_access_caps are the Super Admin's tables, read only here
    later.add("kb_structured_records")
    assert _tables_with_tenant_id() == set(migration.TENANT_TABLES) | {"users", "user_page_access", "resource_assignments"} | later


def test_tenant_id_is_a_required_restricted_indexed_foreign_key(migration):
    for name in migration.TENANT_TABLES:
        col = Base.metadata.tables[name].c.tenant_id
        assert col.nullable is False, name
        assert col.index is True, name
        (fk,) = col.foreign_keys
        assert fk.target_fullname == "tenants.id", name
        assert fk.ondelete == "RESTRICT", name
        assert col.server_default is None, f"{name}.tenant_id must have no default tenant"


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
    assert migration.DEFAULT_SQL == f"'{tenant_model.DEFAULT_TENANT_ID}'::uuid"
    assert not hasattr(tenant_model, "DEFAULT_TENANT_SQL")  # nothing in the code can put a default back by accident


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


def test_super_admin_migrations_sit_on_our_head_in_one_chain_and_their_tables_are_not_modelled():
    """The Super Admin backend shares this database and the same alembic_version table, so its two migrations live here
    unchanged and the chain stays linear: d4b8e1f6a307 -> b5e2a8c1d647 -> b6f3a9d2e758. Their sa_* tables have no model."""
    scripts = ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini")))
    sessions, tickets = scripts.get_revision("b5e2a8c1d647"), scripts.get_revision("b6f3a9d2e758")
    assert sessions.down_revision == "d4b8e1f6a307"
    assert tickets.down_revision == "b5e2a8c1d647"
    assert len(scripts.get_heads()) == 1
    # Their tables have no model here, with FOUR exceptions this application only READS: sa_tenant_page_access (which pages the
    # platform switched on for a company, app/models/access.py::TenantPageAccess), sa_access_items (the tabs and buttons under a
    # sub-page, ::AccessItem), sa_tenant_access_caps (which sub-pages, tabs and buttons it lowered to View, ::TenantAccessCap) and
    # sa_kb_details (the Knowledge Base permission and limits of a company, app/models/kb_limits.py::KbDetails).
    assert sorted(t for t in Base.metadata.tables if t.startswith("sa_")) == ["sa_access_items", "sa_kb_details", "sa_tenant_access_caps", "sa_tenant_page_access"]
    env_source = (BACKEND / "alembic" / "env.py").read_text(encoding="utf-8")
    assert '("hh_", "sa_")' in env_source  # autogenerate leaves both external families alone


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


def test_the_drop_defaults_migration_covers_every_table_that_had_the_default():
    drop = _load("drop_tenant_defaults_migration", BACKEND / "alembic" / "versions" / "d4b8e1f6a307_drop_tenant_id_defaults.py")
    first = _load("tenants_migration_again", MIGRATION)
    assert set(drop.TABLES) == set(first.TENANT_TABLES) | {"users"}
    assert drop.KEEP_DEFAULT == set(first.EXTERNAL_TABLES)  # written by a separate service that sets no tenant
    assert drop.DEFAULT_SQL == first.DEFAULT_SQL
    assert drop.down_revision == "c5f1a7d93e28"


def test_no_model_gives_tenant_id_a_default():
    with_default = [name for name, t in Base.metadata.tables.items() if "tenant_id" in t.c and t.c.tenant_id.server_default is not None]
    assert not with_default, f"tenant_id must have no default on: {with_default}"

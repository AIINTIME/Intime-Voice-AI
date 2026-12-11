"""app_audit_log: the application audit record, append-only and tamper-evident, one chain per company

Revision ID: d4e0a6c3f257
Revises: c3d9f5b2e146
Create Date: 2026-12-09 16:00:00.000000

What happened in this application and who did it, recorded the way ISO/IEC 27002:2022 control 8.15 (Logging) asks: who, what, when,
from where, whether it worked, and what changed. It is built the same way as the Super Admin's sa_audit_log (revision p8b3d5f7a621).

  1. Table app_audit_log. No foreign keys, so the log outlives any company, user or record it describes.
  2. A BEFORE INSERT trigger gives every new row its seq, its time (the database clock, never the application's) and its place in the
     chain: row_hash = sha256 of the row and the previous row's hash. The chain is PER COMPANY (tenant_id; rows with no company, such as a
     failed sign-in by an unknown person, are one chain of their own), so companies never wait for each other. An advisory lock per chain
     stops two writers from forking it.
  3. Triggers refuse UPDATE, DELETE and TRUNCATE. The table is append-only. A table owner can still switch triggers off or drop the
     table, which is why the chain exists: app_audit_verify() names the first row of a company's chain that no longer fits.
  4. app_audit_verify(tenant, from, to) walks one chain and reports the first missing, re-linked or changed row.

Never stored: request bodies, passwords, tokens, API keys, provider keys. `details` holds field names and non-secret before and after values.

Rollback: `alembic downgrade -1` drops the triggers, the functions and the table. The audit rows written meanwhile are lost with it.

Dev note: to clear test rows in development the table owner can run ALTER TABLE app_audit_log DISABLE TRIGGER USER, delete,
then ENABLE TRIGGER USER.
"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d4e0a6c3f257"
down_revision: Union[str, None] = "c3d9f5b2e146"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Advisory lock namespace for the per-company chains (the Super Admin's single chain uses 727010).
CHAIN_LOCK_NAMESPACE = 727011

# The nil uuid stands in for "no company" so that chain is unique and indexable like any other.
NO_TENANT = "'00000000-0000-0000-0000-000000000000'::uuid"

TABLE = """
CREATE TABLE IF NOT EXISTS app_audit_log (
    id            uuid        NOT NULL DEFAULT gen_random_uuid(),
    tenant_id     uuid        NULL,
    seq           bigint      NOT NULL,
    occurred_at   timestamptz NOT NULL,
    actor_user_id uuid        NULL,
    actor_email   varchar(320) NULL,
    actor_role    varchar(32) NULL,
    actor_type    varchar(10) NOT NULL DEFAULT 'user',
    actor_label   varchar(120) NULL,
    action        varchar(64) NOT NULL,
    category      varchar(24) NOT NULL,
    outcome       varchar(10) NOT NULL DEFAULT 'success',
    reason        varchar(200) NULL,
    entity_type   varchar(48) NULL,
    entity_id     varchar(64) NULL,
    details       jsonb       NULL,
    source_ip     inet        NULL,
    user_agent    varchar(256) NULL,
    request_id    uuid        NULL,
    route         varchar(200) NULL,
    app_version   varchar(32) NULL,
    prev_hash     varchar(64) NULL,
    row_hash      varchar(64) NOT NULL,
    CONSTRAINT pk_app_audit_log PRIMARY KEY (id),
    CONSTRAINT ck_app_audit_log_outcome CHECK (outcome IN ('success','refused','failure')),
    CONSTRAINT ck_app_audit_log_actor_type CHECK (actor_type IN ('user','api_key','mcp','system')),
    CONSTRAINT ck_app_audit_log_action CHECK (action ~ '^[a-z][a-z0-9_]*(\\.[a-z0-9_]+)+$'),
    CONSTRAINT ck_app_audit_log_category CHECK (category ~ '^[a-z][a-z0-9_]*$')
)
"""

INDEXES = (
    f"CREATE UNIQUE INDEX IF NOT EXISTS uq_app_audit_log_chain_seq ON app_audit_log ((COALESCE(tenant_id, {NO_TENANT})), seq)",
    "CREATE INDEX IF NOT EXISTS idx_app_audit_log_tenant_time ON app_audit_log (tenant_id, occurred_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_app_audit_log_actor ON app_audit_log (actor_user_id)",
    "CREATE INDEX IF NOT EXISTS idx_app_audit_log_entity ON app_audit_log (entity_type, entity_id)",
    "CREATE INDEX IF NOT EXISTS idx_app_audit_log_request_id ON app_audit_log (request_id)",
    "CREATE INDEX IF NOT EXISTS idx_app_audit_log_category ON app_audit_log (category)",
)

# The text that is hashed. Every column that says what happened is in it, as a JSON array, so no two rows can hash to the same text by
# accident. The time is written in UTC, so the result does not depend on the session time zone.
HASH_FUNCTION = r"""
CREATE OR REPLACE FUNCTION app_audit_hash(r app_audit_log, prev text) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT encode(sha256(convert_to(jsonb_build_array(
        prev, r.id::text, r.tenant_id::text, r.seq, to_char(r.occurred_at AT TIME ZONE 'UTC', 'YYYYMMDD"T"HH24MISS.US'),
        r.actor_user_id::text, r.actor_email, r.actor_role, r.actor_type, r.actor_label,
        r.action, r.category, r.outcome, r.reason, r.entity_type, r.entity_id, r.details,
        r.source_ip::text, r.user_agent, r.request_id::text, r.route, r.app_version
    )::text, 'UTF8')), 'hex')
$$
"""

INSERT_TRIGGER_FUNCTION = f"""
CREATE OR REPLACE FUNCTION app_audit_log_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    last_seq bigint;
    last_hash text;
BEGIN
    PERFORM pg_advisory_xact_lock({CHAIN_LOCK_NAMESPACE}, hashtext(COALESCE(NEW.tenant_id::text, '')));
    SELECT a.seq, a.row_hash INTO last_seq, last_hash FROM app_audit_log a
     WHERE COALESCE(a.tenant_id, {NO_TENANT}) = COALESCE(NEW.tenant_id, {NO_TENANT})
     ORDER BY a.seq DESC LIMIT 1;
    NEW.seq := COALESCE(last_seq, 0) + 1;
    NEW.occurred_at := clock_timestamp();
    NEW.category := COALESCE(NEW.category, split_part(NEW.action, '.', 1));
    NEW.prev_hash := last_hash;
    NEW.row_hash := app_audit_hash(NEW, last_hash);
    RETURN NEW;
END
$$
"""

NO_CHANGE_FUNCTION = r"""
CREATE OR REPLACE FUNCTION app_audit_log_no_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'app_audit_log is append-only: % is not allowed', TG_OP USING ERRCODE = 'insufficient_privilege';
END
$$
"""

VERIFY_FUNCTION = f"""
CREATE OR REPLACE FUNCTION app_audit_verify(p_tenant uuid, p_from bigint DEFAULT 1, p_to bigint DEFAULT NULL)
RETURNS TABLE (ok boolean, checked bigint, head_seq bigint, head_hash text, first_bad_seq bigint, reason text)
LANGUAGE plpgsql STABLE AS $$
DECLARE
    r app_audit_log;
    prev text := NULL;
    expect bigint := 1;
    n bigint := 0;
    last_seq bigint := NULL;
    last_hash text := NULL;
BEGIN
    IF p_from > 1 THEN
        SELECT a.row_hash INTO prev FROM app_audit_log a
         WHERE COALESCE(a.tenant_id, {NO_TENANT}) = COALESCE(p_tenant, {NO_TENANT}) AND a.seq = p_from - 1;
        expect := p_from;
    END IF;
    FOR r IN SELECT * FROM app_audit_log a
              WHERE COALESCE(a.tenant_id, {NO_TENANT}) = COALESCE(p_tenant, {NO_TENANT})
                AND a.seq >= p_from AND (p_to IS NULL OR a.seq <= p_to)
              ORDER BY a.seq LOOP
        IF r.seq <> expect THEN
            RETURN QUERY SELECT false, n, last_seq, last_hash, expect, 'a row is missing at this place'::text;
            RETURN;
        END IF;
        IF r.prev_hash IS DISTINCT FROM prev THEN
            RETURN QUERY SELECT false, n, last_seq, last_hash, r.seq, 'the link to the previous row is broken'::text;
            RETURN;
        END IF;
        IF r.row_hash IS DISTINCT FROM app_audit_hash(r, prev) THEN
            RETURN QUERY SELECT false, n, last_seq, last_hash, r.seq, 'the row was changed after it was written'::text;
            RETURN;
        END IF;
        prev := r.row_hash;
        last_seq := r.seq;
        last_hash := r.row_hash;
        expect := r.seq + 1;
        n := n + 1;
    END LOOP;
    RETURN QUERY SELECT true, n, last_seq, last_hash, NULL::bigint, NULL::text;
END
$$
"""


def upgrade() -> None:
    op.execute(TABLE)
    for statement in INDEXES:
        op.execute(statement)
    op.execute(HASH_FUNCTION)
    op.execute(INSERT_TRIGGER_FUNCTION)
    op.execute(NO_CHANGE_FUNCTION)
    op.execute(VERIFY_FUNCTION)
    op.execute("DROP TRIGGER IF EXISTS app_audit_log_chain ON app_audit_log")
    op.execute("CREATE TRIGGER app_audit_log_chain BEFORE INSERT ON app_audit_log FOR EACH ROW EXECUTE FUNCTION app_audit_log_before_insert()")
    op.execute("DROP TRIGGER IF EXISTS app_audit_log_no_update_delete ON app_audit_log")
    op.execute(
        "CREATE TRIGGER app_audit_log_no_update_delete BEFORE UPDATE OR DELETE ON app_audit_log "
        "FOR EACH ROW EXECUTE FUNCTION app_audit_log_no_change()"
    )
    op.execute("DROP TRIGGER IF EXISTS app_audit_log_no_truncate ON app_audit_log")
    op.execute(
        "CREATE TRIGGER app_audit_log_no_truncate BEFORE TRUNCATE ON app_audit_log "
        "FOR EACH STATEMENT EXECUTE FUNCTION app_audit_log_no_change()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS app_audit_log_no_truncate ON app_audit_log")
    op.execute("DROP TRIGGER IF EXISTS app_audit_log_no_update_delete ON app_audit_log")
    op.execute("DROP TRIGGER IF EXISTS app_audit_log_chain ON app_audit_log")
    op.execute("DROP FUNCTION IF EXISTS app_audit_verify(uuid, bigint, bigint)")
    op.execute("DROP FUNCTION IF EXISTS app_audit_hash(app_audit_log, text)")  # takes the table's row type, so it goes before the table
    op.execute("DROP TABLE IF EXISTS app_audit_log")
    op.execute("DROP FUNCTION IF EXISTS app_audit_log_no_change()")
    op.execute("DROP FUNCTION IF EXISTS app_audit_log_before_insert()")

"""sa_audit_log: ISO/IEC 27001 style audit record, append-only and tamper-evident

Revision ID: p8b3d5f7a621
Revises: o7f1a9c3e408
Create Date: 2026-11-30

What the Super Admin did, recorded the way ISO/IEC 27002:2022 control 8.15 (Logging) asks: who, what, when, from where, whether it worked,
and what changed. Everything is ADDITIVE. The old columns, the old rows and the action list stay.

  1. New columns: seq (gap-free order), occurred_at (UTC, set by the database clock), category, outcome (success, refused, failure), reason,
     actor_id, actor_role, actor_type, source_ip, user_agent, request_id, details (full before and after as JSON), app_version,
     prev_hash and row_hash (the chain), is_legacy (a row written before this revision).
  2. Existing rows get a time (from created_at), a category and a place in the chain, and are marked is_legacy.
  3. A BEFORE INSERT trigger gives every new row its seq, its time, its category (when the writer left it empty) and its place in the chain:
     row_hash = sha256 of the row and the previous row's hash. It takes an advisory lock so two writers cannot fork the chain.
  4. Triggers refuse UPDATE, DELETE and TRUNCATE. The table is append-only. A table owner can still switch triggers off or drop the table,
     which is why the chain exists: sa_audit_verify() names the first row that no longer fits.
  5. sa_audit_log.action keeps its fixed list (VARCHAR(32)). Two actions are added: change_refused, audit_exported.

Rollback: `alembic downgrade -1` drops the triggers and functions first (so the rows can be changed again), deletes the rows with the two new
actions, restores the old action check and drops the new columns. The chain and the new details are lost. The old columns and rows stay.

Dev note: to clear test rows in development the table owner can run ALTER TABLE sa_audit_log DISABLE TRIGGER USER, delete, then ENABLE TRIGGER USER.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "p8b3d5f7a621"
down_revision: Union[str, None] = "o7f1a9c3e408"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies. A migration must not import app code that can change later. PRIOR_ACTIONS is what the check allowed before this revision.
PRIOR_ACTIONS = (
    "password_generated", "password_regenerated", "status_changed", "page_enabled", "page_disabled",
    "password_emailed", "password_email_failed",
    "llm_provider_created", "llm_provider_updated", "llm_provider_enabled", "llm_provider_disabled",
    "llm_key_set", "llm_key_replaced", "llm_key_removed", "llm_key_validated", "llm_key_rejected", "llm_credit_status",
    "llm_provider_deleted", "llm_model_deleted", "llm_alloc_deleted",
    "llm_model_created", "llm_model_updated", "llm_model_enabled", "llm_model_disabled",
    "llm_model_deprecated", "llm_model_undeprecated",
    "llm_alloc_created", "llm_alloc_updated", "llm_alloc_enabled", "llm_alloc_disabled",
    "stt_provider_created", "stt_provider_updated", "stt_provider_enabled", "stt_provider_disabled", "stt_provider_deleted",
    "stt_cred_set", "stt_cred_replaced", "stt_cred_removed", "stt_cred_checked", "stt_credit_checked",
    "stt_model_created", "stt_model_updated", "stt_model_enabled", "stt_model_disabled",
    "stt_model_deprecated", "stt_model_undeprecated", "stt_model_deleted", "stt_model_checked", "stt_model_accepted",
    "stt_alloc_created", "stt_alloc_enabled", "stt_alloc_disabled", "stt_alloc_deleted", "stt_alloc_bulk",
    "stt_access_denied",
    "stt_version_created", "stt_version_updated", "stt_version_deleted",
    "tts_provider_created", "tts_provider_updated", "tts_provider_enabled", "tts_provider_disabled", "tts_provider_deleted",
    "tts_cred_set", "tts_cred_replaced", "tts_cred_removed", "tts_cred_checked", "tts_credit_checked",
    "tts_model_created", "tts_model_updated", "tts_model_enabled", "tts_model_disabled",
    "tts_model_deprecated", "tts_model_undeprecated", "tts_model_deleted", "tts_model_checked", "tts_model_accepted",
    "tts_alloc_created", "tts_alloc_enabled", "tts_alloc_disabled", "tts_alloc_deleted", "tts_alloc_bulk",
    "tts_access_denied",
    "tts_version_created", "tts_version_updated", "tts_version_deleted",
    "stt_balance_updated", "tts_balance_updated",
    "llm_palloc_enabled", "llm_palloc_disabled", "llm_palloc_limit",
) + tuple(f"{kind}_palloc_{what}" for kind in ("stt", "tts") for what in ("enabled", "disabled", "limit", "unit"))
AUDIT_ACTIONS = ("change_refused", "audit_exported")

# One advisory lock key for the whole chain.
CHAIN_LOCK = 727010


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


CATEGORY_FUNCTION = r"""
CREATE FUNCTION sa_audit_category(a text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN a IN ('password_generated', 'password_regenerated', 'status_changed', 'password_emailed', 'password_email_failed') THEN 'tenant'
        WHEN a IN ('page_enabled', 'page_disabled') OR a LIKE '%\_access\_denied' THEN 'access'
        WHEN a LIKE '%\_palloc\_limit' OR a LIKE '%\_palloc\_unit' OR a LIKE '%\_balance\_updated' THEN 'tokens'
        WHEN a LIKE '%\_palloc\_%' OR a LIKE '%\_alloc\_%' THEN 'allocation'
        WHEN a LIKE '%\_key\_%' OR a LIKE '%\_cred\_%' OR a LIKE '%\_credit\_%' THEN 'key'
        WHEN a LIKE '%\_model\_%' THEN 'model'
        WHEN a LIKE '%\_provider\_%' OR a LIKE '%\_version\_%' THEN 'provider'
        WHEN a IN ('change_refused', 'audit_exported') THEN 'audit'
        ELSE 'other'
    END
$$
"""

# The text that is hashed. Every column that says what happened is in it, as a JSON array, so no two rows can hash to the same text by accident.
# The time is written in UTC without a colon, so the result does not depend on the session time zone.
HASH_FUNCTION = r"""
CREATE FUNCTION sa_audit_hash(r sa_audit_log, prev text) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT encode(sha256(convert_to(jsonb_build_array(
        prev, r.seq, to_char(r.occurred_at AT TIME ZONE 'UTC', 'YYYYMMDD"T"HH24MISS.US'),
        r.actor_email, r.actor_id, r.actor_role, r.actor_type, r.action, r.category, r.outcome, r.reason,
        r.tenant_id, r.entity_type, r.entity_id, r.old_value, r.new_value, r.details, r.snapshot,
        r.source_ip::text, r.request_id::text, r.user_agent, r.app_version, r.is_legacy
    )::text, 'UTF8')), 'hex')
$$
"""

INSERT_TRIGGER_FUNCTION = f"""
CREATE FUNCTION sa_audit_log_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    last_seq bigint;
    last_hash text;
BEGIN
    PERFORM pg_advisory_xact_lock({CHAIN_LOCK});
    SELECT seq, row_hash INTO last_seq, last_hash FROM sa_audit_log ORDER BY seq DESC LIMIT 1;
    NEW.seq := COALESCE(last_seq, 0) + 1;
    NEW.occurred_at := clock_timestamp();
    NEW.created_at := floor(extract(epoch FROM NEW.occurred_at))::bigint;
    NEW.category := COALESCE(NEW.category, sa_audit_category(NEW.action));
    NEW.prev_hash := last_hash;
    NEW.row_hash := sa_audit_hash(NEW, last_hash);
    RETURN NEW;
END
$$
"""

NO_CHANGE_FUNCTION = r"""
CREATE FUNCTION sa_audit_log_no_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'sa_audit_log is append-only: % is not allowed', TG_OP USING ERRCODE = 'insufficient_privilege';
END
$$
"""

VERIFY_FUNCTION = r"""
CREATE FUNCTION sa_audit_verify(p_from bigint DEFAULT 1, p_to bigint DEFAULT NULL)
RETURNS TABLE (ok boolean, checked bigint, head_seq bigint, head_hash text, first_bad_seq bigint, reason text)
LANGUAGE plpgsql STABLE AS $$
DECLARE
    r sa_audit_log;
    prev text := NULL;
    expect bigint := 1;
    n bigint := 0;
    last_seq bigint := NULL;
    last_hash text := NULL;
BEGIN
    IF p_from > 1 THEN
        SELECT a.row_hash INTO prev FROM sa_audit_log a WHERE a.seq = p_from - 1;
        expect := p_from;
    END IF;
    FOR r IN SELECT * FROM sa_audit_log a WHERE a.seq >= p_from AND (p_to IS NULL OR a.seq <= p_to) ORDER BY a.seq LOOP
        IF r.seq <> expect THEN
            RETURN QUERY SELECT false, n, last_seq, last_hash, expect, 'a row is missing at this place'::text;
            RETURN;
        END IF;
        IF r.prev_hash IS DISTINCT FROM prev THEN
            RETURN QUERY SELECT false, n, last_seq, last_hash, r.seq, 'the link to the previous row is broken'::text;
            RETURN;
        END IF;
        IF r.row_hash IS DISTINCT FROM sa_audit_hash(r, prev) THEN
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

BACKFILL_CHAIN = """
DO $$
DECLARE
    r sa_audit_log;
    prev text := NULL;
    h text;
BEGIN
    FOR r IN SELECT * FROM sa_audit_log ORDER BY seq LOOP
        h := sa_audit_hash(r, prev);
        UPDATE sa_audit_log SET prev_hash = prev, row_hash = h WHERE id = r.id;
        prev := h;
    END LOOP;
END
$$
"""


def upgrade() -> None:
    table = "sa_audit_log"
    op.add_column(table, sa.Column("seq", sa.BigInteger(), nullable=True))
    op.add_column(table, sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(table, sa.Column("category", sa.String(length=24), nullable=True))
    op.add_column(table, sa.Column("outcome", sa.String(length=10), server_default="success", nullable=False))
    op.add_column(table, sa.Column("reason", sa.String(length=200), nullable=True))
    op.add_column(table, sa.Column("actor_id", sa.String(length=64), nullable=True))
    op.add_column(table, sa.Column("actor_role", sa.String(length=32), nullable=True))
    op.add_column(table, sa.Column("actor_type", sa.String(length=10), server_default="user", nullable=False))
    op.add_column(table, sa.Column("source_ip", postgresql.INET(), nullable=True))
    op.add_column(table, sa.Column("user_agent", sa.String(length=256), nullable=True))
    op.add_column(table, sa.Column("request_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column(table, sa.Column("details", postgresql.JSONB(), nullable=True))
    op.add_column(table, sa.Column("app_version", sa.String(length=32), nullable=True))
    op.add_column(table, sa.Column("prev_hash", sa.String(length=64), nullable=True))
    op.add_column(table, sa.Column("row_hash", sa.String(length=64), nullable=True))
    op.add_column(table, sa.Column("is_legacy", sa.Boolean(), server_default=sa.text("false"), nullable=False))

    op.execute(sa.text(CATEGORY_FUNCTION))

    # Rows that exist now: a time from created_at, a category, a place in time order, marked as written before this revision.
    op.execute(sa.text("UPDATE sa_audit_log SET occurred_at = to_timestamp(created_at), category = sa_audit_category(action), is_legacy = true"))
    op.execute(
        sa.text(
            "UPDATE sa_audit_log a SET seq = n.n FROM "
            "(SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM sa_audit_log) n WHERE a.id = n.id"
        )
    )
    op.alter_column(table, "seq", existing_type=sa.BigInteger(), nullable=False)
    op.alter_column(table, "occurred_at", existing_type=sa.DateTime(timezone=True), nullable=False)
    op.create_index("uq_sa_audit_log_seq", table, ["seq"], unique=True)
    op.create_index("idx_sa_audit_log_entity", table, ["entity_type", "entity_id"])
    op.create_index("idx_sa_audit_log_request_id", table, ["request_id"])
    op.create_index("idx_sa_audit_log_category", table, ["category"])
    op.create_check_constraint("ck_sa_audit_log_outcome", table, "outcome IN ('success','refused','failure')")
    op.create_check_constraint("ck_sa_audit_log_actor_type", table, "actor_type IN ('user','system')")

    op.execute(sa.text(HASH_FUNCTION))
    op.execute(sa.text(BACKFILL_CHAIN))  # before the triggers exist, because it updates the rows once

    op.execute(sa.text(INSERT_TRIGGER_FUNCTION))
    op.execute(sa.text(NO_CHANGE_FUNCTION))
    op.execute(sa.text(VERIFY_FUNCTION))
    op.execute(sa.text("CREATE TRIGGER sa_audit_log_chain BEFORE INSERT ON sa_audit_log FOR EACH ROW EXECUTE FUNCTION sa_audit_log_before_insert()"))
    op.execute(
        sa.text("CREATE TRIGGER sa_audit_log_no_update_delete BEFORE UPDATE OR DELETE ON sa_audit_log FOR EACH ROW EXECUTE FUNCTION sa_audit_log_no_change()")
    )
    op.execute(sa.text("CREATE TRIGGER sa_audit_log_no_truncate BEFORE TRUNCATE ON sa_audit_log FOR EACH STATEMENT EXECUTE FUNCTION sa_audit_log_no_change()"))

    op.drop_constraint("ck_sa_audit_log_action", table, type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", table, _in(PRIOR_ACTIONS + AUDIT_ACTIONS))


def downgrade() -> None:
    table = "sa_audit_log"
    # The triggers first: they refuse the deletes below.
    op.execute(sa.text("DROP TRIGGER IF EXISTS sa_audit_log_no_truncate ON sa_audit_log"))
    op.execute(sa.text("DROP TRIGGER IF EXISTS sa_audit_log_no_update_delete ON sa_audit_log"))
    op.execute(sa.text("DROP TRIGGER IF EXISTS sa_audit_log_chain ON sa_audit_log"))
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_audit_verify(bigint, bigint)"))
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_audit_log_no_change()"))
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_audit_log_before_insert()"))
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_audit_hash(sa_audit_log, text)"))
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_audit_category(text)"))

    # The old check rejects the two new actions, so those rows go.
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE " + _in(AUDIT_ACTIONS)))
    op.drop_constraint("ck_sa_audit_log_action", table, type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", table, _in(PRIOR_ACTIONS))

    op.drop_constraint("ck_sa_audit_log_actor_type", table, type_="check")
    op.drop_constraint("ck_sa_audit_log_outcome", table, type_="check")
    op.drop_index("idx_sa_audit_log_category", table_name=table)
    op.drop_index("idx_sa_audit_log_request_id", table_name=table)
    op.drop_index("idx_sa_audit_log_entity", table_name=table)
    op.drop_index("uq_sa_audit_log_seq", table_name=table)
    for column in (
        "is_legacy", "row_hash", "prev_hash", "app_version", "details", "request_id", "user_agent", "source_ip",
        "actor_type", "actor_role", "actor_id", "reason", "outcome", "category", "occurred_at", "seq",
    ):
        op.drop_column(table, column)

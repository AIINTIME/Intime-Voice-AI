"""sa_support_tickets rebuilt for tickets raised by tenant admins

Revision ID: s2e8b4d6f071
Revises: s3f9b5d7c041
Create Date: 2026-12-02

The old table (subject, problem, admin_id, category and so on) was never used by any API. It is dropped and made again with these columns:

  ticket_id           primary key, 'HH-' + at least 4 digits (HH-0001), made by the database from sequence sa_support_ticket_seq
  tenant_id           foreign key to tenants.id (ON DELETE RESTRICT)
  title, description  text of the ticket
  status              'open' (default), 'in-progress' or 'resolved'
  priority            'high', 'medium' (default) or 'low'
  date_created        timestamptz, default now()
  live_chat           JSONB array of messages. Only the text of each message is encrypted (AES-256-GCM, app.modules.support.store)
  attachment_details  JSONB: the S3 folder name and, per file, the encrypted S3 object key
  remarks             text, one block per remark

The upgrade stops with an error when the old table holds rows, so nothing is lost by accident. The new tenant ticket flow has no
data to carry over, so there is no copy step.

The same revision lets sa_audit_log accept four new actions: ticket_status_changed, ticket_priority_changed, ticket_chat_sent,
ticket_remark_added. None contains "_alloc_", "_model_" or the like, so sa_audit_category() files them under "other". The function is not
changed. The existing allowed actions are read from the database and kept, so a revision that ran earlier or later does not lose its own.

No SaaS table is changed.

Rollback: `alembic downgrade -1`. It drops the new table and its sequence (the tickets are lost), makes the old empty table again, and puts
the old action check back as NOT VALID. NOT VALID is deliberate: sa_audit_log is append-only, so audit rows already written with the
ticket_* actions stay, and the old rule applies to new rows only.
"""
import re
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "s2e8b4d6f071"
down_revision: Union[str, None] = "s3f9b5d7c041"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NEW_ACTIONS = ("ticket_status_changed", "ticket_priority_changed", "ticket_chat_sent", "ticket_remark_added")


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.execute(sa.text("SELECT to_regclass('public.sa_support_tickets')")).scalar() is not None:
        rows = bind.execute(sa.text("SELECT count(*) FROM sa_support_tickets")).scalar_one()
        if rows:
            raise RuntimeError(f"sa_support_tickets holds {rows} rows. Move or delete them first, then run this migration again.")
    op.execute(sa.text("DROP TABLE IF EXISTS sa_support_tickets"))

    op.execute(sa.text("CREATE SEQUENCE sa_support_ticket_seq START 1"))
    op.create_table(
        "sa_support_tickets",
        sa.Column("ticket_id", sa.String(length=20), server_default=sa.text("'HH-' || lpad(nextval('sa_support_ticket_seq')::text, 4, '0')"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), server_default=sa.text("'open'"), nullable=False),
        sa.Column("priority", sa.String(length=16), server_default=sa.text("'medium'"), nullable=False),
        sa.Column("date_created", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("live_chat", postgresql.JSONB(), nullable=True),
        sa.Column("attachment_details", postgresql.JSONB(), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("ticket_id", name="pk_sa_support_tickets"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_support_tickets_tenant_id", ondelete="RESTRICT"),
        sa.CheckConstraint("status IN ('open','in-progress','resolved')", name="ck_sa_support_tickets_status"),
        sa.CheckConstraint("priority IN ('high','medium','low')", name="ck_sa_support_tickets_priority"),
        sa.CheckConstraint("ticket_id ~ '^HH-[0-9]{4,}$'", name="ck_sa_support_tickets_ticket_id"),
    )
    # The sequence belongs to the column: dropping the table drops it too.
    op.execute(sa.text("ALTER SEQUENCE sa_support_ticket_seq OWNED BY sa_support_tickets.ticket_id"))
    op.create_index("idx_sa_support_tickets_tenant_id", "sa_support_tickets", ["tenant_id"])
    op.create_index("idx_sa_support_tickets_status", "sa_support_tickets", ["status"])
    op.create_index("idx_sa_support_tickets_date_created", "sa_support_tickets", ["date_created"])

    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))


def downgrade() -> None:
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    # NOT VALID: the audit log cannot be edited, so old ticket_* rows stay. Only new rows are checked.
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(allowed)}) NOT VALID"))

    op.drop_table("sa_support_tickets")  # also drops sa_support_ticket_seq (owned by the column)

    # The old table, as revision b6f3a9d2e758 made it (empty).
    op.create_table(
        "sa_support_tickets",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("number", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("subject", sa.String(length=200), nullable=False),
        sa.Column("problem", sa.Text(), nullable=False),
        sa.Column("admin_id", sa.String(length=64), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("priority", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
        sa.Column("updated_at", sa.BigInteger(), nullable=False),
        sa.Column("resolved_at", sa.BigInteger(), nullable=True),
        sa.UniqueConstraint("number", name="uq_sa_support_tickets_number"),
        sa.CheckConstraint(
            "category IN ('bug','billing','feature-request','agent-quality','general')",
            name="ck_sa_support_tickets_category",
        ),
        sa.CheckConstraint("priority IN ('low','medium','high','urgent')", name="ck_sa_support_tickets_priority"),
        sa.CheckConstraint(
            "status IN ('open','in-progress','waiting-on-client','resolved','closed')",
            name="ck_sa_support_tickets_status",
        ),
    )
    op.create_index("idx_sa_support_tickets_status", "sa_support_tickets", ["status"])
    op.create_index("idx_sa_support_tickets_admin_id", "sa_support_tickets", ["admin_id"])
    op.create_index("idx_sa_support_tickets_created_at", "sa_support_tickets", ["created_at"])

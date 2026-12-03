"""sa_support_tickets becomes the Super Admin overlay on an admin ticket

Revision ID: u4b0d2f6c853
Revises: t3a9c1e5b742
Create Date: 2026-12-03 10:10:00.000000

The ticket itself (subject, description, status, priority, chat, files, events) lives in the admin tables support_tickets,
support_ticket_comments, support_ticket_attachments and support_ticket_events. sa_support_tickets is kept and now holds only what the
tenant must never see, one row per admin ticket:

  support_ticket_id   primary key, the admin ticket (support_tickets.id). With tenant_id it is a foreign key, so the tenant must match.
  tenant_id           kept.
  remarks             kept. Internal notes of the Super Admin.
  sa_assigned_to      the Super Admin person who handles it.
  first_response_at   when support first answered.
  created_at, updated_at

Dropped columns: ticket_id (and its sequence), title, description, status, priority, date_created, live_chat, attachment_details.
No table is dropped. A row of the old shape cannot be mapped to an admin ticket, so the migration stops when the table holds rows.
This is the one revision that loses data on downgrade: take a backup first.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "u4b0d2f6c853"
down_revision: Union[str, None] = "t3a9c1e5b742"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _refuse_if_rows(what: str) -> None:
    rows = op.get_bind().execute(sa.text("SELECT count(*) FROM sa_support_tickets")).scalar_one()
    if rows:
        raise RuntimeError(f"sa_support_tickets holds {rows} rows. {what} Move or delete them first, then run this migration again.")


def upgrade() -> None:
    _refuse_if_rows("They are in the old shape and cannot be mapped to an admin ticket.")

    op.drop_index("idx_sa_support_tickets_status", table_name="sa_support_tickets")
    op.drop_index("idx_sa_support_tickets_date_created", table_name="sa_support_tickets")
    for name in ("ck_sa_support_tickets_status", "ck_sa_support_tickets_priority", "ck_sa_support_tickets_ticket_id"):
        op.drop_constraint(name, "sa_support_tickets", type_="check")
    op.drop_constraint("pk_sa_support_tickets", "sa_support_tickets", type_="primary")
    # ticket_id owns sa_support_ticket_seq, so dropping the column drops the sequence.
    for column in ("ticket_id", "title", "description", "status", "priority", "date_created", "live_chat", "attachment_details"):
        op.drop_column("sa_support_tickets", column)

    op.add_column("sa_support_tickets", sa.Column("support_ticket_id", postgresql.UUID(as_uuid=True), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("sa_assigned_to", sa.String(length=320), nullable=True))
    op.add_column("sa_support_tickets", sa.Column("first_response_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("sa_support_tickets", sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False))
    op.create_primary_key("pk_sa_support_tickets", "sa_support_tickets", ["support_ticket_id"])
    op.create_foreign_key(
        "fk_sa_support_tickets_ticket_tenant", "sa_support_tickets", "support_tickets",
        ["support_ticket_id", "tenant_id"], ["id", "tenant_id"], ondelete="RESTRICT",
    )


def downgrade() -> None:
    _refuse_if_rows("The old shape has no place for them.")

    op.drop_constraint("fk_sa_support_tickets_ticket_tenant", "sa_support_tickets", type_="foreignkey")
    op.drop_constraint("pk_sa_support_tickets", "sa_support_tickets", type_="primary")
    for column in ("updated_at", "created_at", "first_response_at", "sa_assigned_to", "support_ticket_id"):
        op.drop_column("sa_support_tickets", column)

    op.execute(sa.text("CREATE SEQUENCE sa_support_ticket_seq START 1"))
    op.add_column("sa_support_tickets", sa.Column(
        "ticket_id", sa.String(length=20), server_default=sa.text("'HH-' || lpad(nextval('sa_support_ticket_seq')::text, 4, '0')"), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("title", sa.String(length=200), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("description", sa.Text(), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("status", sa.String(length=32), server_default=sa.text("'open'"), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("priority", sa.String(length=16), server_default=sa.text("'medium'"), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("date_created", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False))
    op.add_column("sa_support_tickets", sa.Column("live_chat", postgresql.JSONB(), nullable=True))
    op.add_column("sa_support_tickets", sa.Column("attachment_details", postgresql.JSONB(), nullable=True))
    op.execute(sa.text("ALTER SEQUENCE sa_support_ticket_seq OWNED BY sa_support_tickets.ticket_id"))
    op.create_primary_key("pk_sa_support_tickets", "sa_support_tickets", ["ticket_id"])
    op.create_check_constraint("ck_sa_support_tickets_status", "sa_support_tickets", "status IN ('open','in-progress','resolved')")
    op.create_check_constraint("ck_sa_support_tickets_priority", "sa_support_tickets", "priority IN ('high','medium','low')")
    op.create_check_constraint("ck_sa_support_tickets_ticket_id", "sa_support_tickets", "ticket_id ~ '^HH-[0-9]{4,}$'")
    op.create_index("idx_sa_support_tickets_status", "sa_support_tickets", ["status"])
    op.create_index("idx_sa_support_tickets_date_created", "sa_support_tickets", ["date_created"])

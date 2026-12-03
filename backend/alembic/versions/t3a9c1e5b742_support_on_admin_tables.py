"""Support tickets: the Super Admin works on the admin ticket tables (additive changes only)

Revision ID: t3a9c1e5b742
Revises: s2e8b4d6f071
Create Date: 2026-12-03 10:00:00.000000

The tenant admin app raises tickets in support_tickets, support_ticket_comments, support_ticket_attachments and support_ticket_events.
The Super Admin now reads and answers those same rows. This revision only adds. Nothing is dropped and no value is checked that the admin
app might not write today, so the running admin app keeps working.

support_tickets
  deleted_at        soft delete. Nobody hard deletes a ticket (see docs/db-grants.sql).
  last_message_at   when the last message that is not an internal note was added.
  unique (id, tenant_id)   lets the child tables prove that their tenant is the ticket's tenant.
  trigger           updated_at is set on every update, also when the app forgets.

support_ticket_comments
  sender_type       'tenant' (default, so the admin app needs no change) or 'support' (the Super Admin).
  author_user_id    the tenant user who wrote it. Null for the Super Admin.
  foreign key (ticket_id, tenant_id) to the ticket.
  trigger           a new comment that is not an internal note sets support_tickets.last_message_at (and so updated_at).

support_ticket_attachments / support_ticket_events
  foreign key (ticket_id, tenant_id) to the ticket. Events also get actor_type ('tenant' default or 'support').

Not done on purpose, until the admin app team confirms the values it writes: CHECK constraints on status, priority, category,
created_by_type and on the storage_key prefix. The Super Admin API validates them in code meanwhile.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "t3a9c1e5b742"
down_revision: Union[str, None] = "s2e8b4d6f071"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TOUCH_FN = """
CREATE OR REPLACE FUNCTION sa_support_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
        NEW.updated_at = now();
    END IF;
    RETURN NEW;
END
$$
"""

_BUMP_FN = """
CREATE OR REPLACE FUNCTION sa_support_comment_bump() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT NEW.is_internal_note THEN
        UPDATE support_tickets SET last_message_at = NEW.created_at WHERE id = NEW.ticket_id;
    END IF;
    RETURN NEW;
END
$$
"""


def upgrade() -> None:
    # ---- support_tickets
    op.add_column("support_tickets", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("support_tickets", sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint("uq_support_tickets_id_tenant", "support_tickets", ["id", "tenant_id"])
    op.execute(sa.text(_TOUCH_FN))
    op.execute(sa.text(
        "CREATE TRIGGER trg_support_tickets_touch BEFORE UPDATE ON support_tickets "
        "FOR EACH ROW EXECUTE FUNCTION sa_support_touch_updated_at()"
    ))

    # ---- support_ticket_comments
    op.add_column("support_ticket_comments", sa.Column("sender_type", sa.String(length=16), server_default=sa.text("'tenant'"), nullable=False))
    op.add_column("support_ticket_comments", sa.Column("author_user_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_check_constraint("ck_support_ticket_comments_sender_type", "support_ticket_comments", "sender_type IN ('tenant','support')")
    op.create_foreign_key("fk_support_ticket_comments_author_user", "support_ticket_comments", "users", ["author_user_id"], ["id"], ondelete="SET NULL")
    op.create_foreign_key(
        "fk_support_ticket_comments_ticket_tenant", "support_ticket_comments", "support_tickets",
        ["ticket_id", "tenant_id"], ["id", "tenant_id"], ondelete="CASCADE",
    )
    op.execute(sa.text(_BUMP_FN))
    op.execute(sa.text(
        "CREATE TRIGGER trg_support_ticket_comments_bump AFTER INSERT ON support_ticket_comments "
        "FOR EACH ROW EXECUTE FUNCTION sa_support_comment_bump()"
    ))

    # ---- support_ticket_attachments
    op.create_foreign_key(
        "fk_support_ticket_attachments_ticket_tenant", "support_ticket_attachments", "support_tickets",
        ["ticket_id", "tenant_id"], ["id", "tenant_id"], ondelete="CASCADE",
    )

    # ---- support_ticket_events
    op.add_column("support_ticket_events", sa.Column("actor_type", sa.String(length=16), server_default=sa.text("'tenant'"), nullable=False))
    op.create_check_constraint("ck_support_ticket_events_actor_type", "support_ticket_events", "actor_type IN ('tenant','support')")
    op.create_foreign_key(
        "fk_support_ticket_events_ticket_tenant", "support_ticket_events", "support_tickets",
        ["ticket_id", "tenant_id"], ["id", "tenant_id"], ondelete="CASCADE",
    )


def downgrade() -> None:
    op.drop_constraint("fk_support_ticket_events_ticket_tenant", "support_ticket_events", type_="foreignkey")
    op.drop_constraint("ck_support_ticket_events_actor_type", "support_ticket_events", type_="check")
    op.drop_column("support_ticket_events", "actor_type")

    op.drop_constraint("fk_support_ticket_attachments_ticket_tenant", "support_ticket_attachments", type_="foreignkey")

    op.execute(sa.text("DROP TRIGGER IF EXISTS trg_support_ticket_comments_bump ON support_ticket_comments"))
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_support_comment_bump()"))
    op.drop_constraint("fk_support_ticket_comments_ticket_tenant", "support_ticket_comments", type_="foreignkey")
    op.drop_constraint("fk_support_ticket_comments_author_user", "support_ticket_comments", type_="foreignkey")
    op.drop_constraint("ck_support_ticket_comments_sender_type", "support_ticket_comments", type_="check")
    op.drop_column("support_ticket_comments", "author_user_id")
    op.drop_column("support_ticket_comments", "sender_type")

    op.execute(sa.text("DROP TRIGGER IF EXISTS trg_support_tickets_touch ON support_tickets"))
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_support_touch_updated_at()"))
    op.drop_constraint("uq_support_tickets_id_tenant", "support_tickets", type_="unique")
    op.drop_column("support_tickets", "last_message_at")
    op.drop_column("support_tickets", "deleted_at")

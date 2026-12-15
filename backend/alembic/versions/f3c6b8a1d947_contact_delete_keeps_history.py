"""contacts: deleting a contact for good (the Contacts recycle bin's "Delete permanently") keeps its calls and
scheduled calls, and keeps its own audit trail

Revision ID: f3c6b8a1d947
Revises: e2a7c4f9b315
Create Date: 2026-12-15 10:00:00.000000

Contacts today can only be soft-deleted (`contacts.deleted_at`) — there is no route that actually removes the row.
This migration is the prerequisite for adding one (app/routers/contacts.py, a new permanent-delete route): today a
real DELETE on `contacts` would hit a Postgres FK violation the moment any of the three tables below has a row for
that contact, which every real contact with calling history does.

  calls.contact_id              NO ACTION -> ON DELETE SET NULL (already nullable). History stays, the link goes
                                 empty; rows with no contact already fall back to ad_hoc_caller_name/_phone (see
                                 app/routers/calls.py), and once this ships the empty-link case renders "Deleted
                                 contact" the same way an empty agent_id renders "Deleted agent" (migration
                                 f6a2c8d0b479).
  scheduled_calls.contact_id    NO ACTION -> ON DELETE SET NULL (already nullable), same reasoning.
  contact_audit_logs.contact_id NOT NULL, NO ACTION -> nullable, ON DELETE SET NULL. This table IS the compliance
                                 trail for a contact (erasure_requested/restored/purged rows) — it must survive the
                                 contact it talks about being gone, not disappear with it or block the delete.

(`call_usage.contact_id` and `campaign_contacts.contact_id` already have ON DELETE SET NULL — confirmed against the
live schema, no change needed there.)

The application sets nothing to NULL itself for this one (unlike f6a2c8d0b479's agent columns): a contact has no
child rows of its own to null out first the way an agent's versions/routing rules do, so the foreign keys here are
the only mechanism, not just the safety net.

Existing data: nothing changes. The foreign key names are read from the live database, not assumed.

Rollback: `alembic downgrade -1` puts the foreign keys back without ON DELETE (NO ACTION) and makes
contact_audit_logs.contact_id NOT NULL again. It FAILS if a contact has already been deleted for good while a call,
scheduled call or audit log row was left with an empty link — that data would otherwise violate the restored NOT NULL
constraint or point at a contact FK with no ON DELETE rule covering it. Fix those rows first.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f3c6b8a1d947"
down_revision: Union[str, None] = "e2a7c4f9b315"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (table, make column nullable)
TABLES = (
    ("calls", False),
    ("scheduled_calls", False),
    ("contact_audit_logs", True),
)


def _contact_fk_names(table: str) -> list[str]:
    inspector = sa.inspect(op.get_bind())
    return [
        fk["name"]
        for fk in inspector.get_foreign_keys(table)
        if fk["referred_table"] == "contacts" and fk["constrained_columns"] == ["contact_id"] and fk.get("name")
    ]


def _replace_fk(table: str, ondelete: str | None) -> None:
    for name in _contact_fk_names(table):
        op.drop_constraint(name, table, type_="foreignkey")
    op.create_foreign_key(f"{table}_contact_id_fkey", table, "contacts", ["contact_id"], ["id"], ondelete=ondelete)


def upgrade() -> None:
    for table, make_nullable in TABLES:
        if make_nullable:
            op.alter_column(table, "contact_id", existing_type=sa.Uuid(), nullable=True)
        _replace_fk(table, "SET NULL")


def downgrade() -> None:
    for table, make_nullable in TABLES:
        _replace_fk(table, None)
        if make_nullable:
            op.alter_column(table, "contact_id", existing_type=sa.Uuid(), nullable=False)

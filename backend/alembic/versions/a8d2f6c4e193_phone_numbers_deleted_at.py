"""phone_numbers: adds a Telephony recycle bin (deleted_at), where deleting a number today is instant and irreversible

Revision ID: a8d2f6c4e193
Revises: f3c6b8a1d947
Create Date: 2026-12-15 11:00:00.000000

One nullable timestamp, same shape as agents.deleted_at / tools.deleted_at / knowledge_bases.deleted_at. Unlike those
three, no second "removed_at"/"purged_at" column is needed: there is no Super Admin retention concept for phone
numbers, so delete -> recycle bin -> permanent delete is a plain two-step soft/hard, not three states.

Existing numbers: nothing changes, every row starts with deleted_at NULL (not in the recycle bin).

Rollback: `alembic downgrade -1` drops the column. Any number currently in the recycle bin (deleted_at set) becomes an
ordinary active number again on downgrade — same as agents.deleted_at's own migration behaved before the
delete-keeps-history migration was added on top of it.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a8d2f6c4e193"
down_revision: Union[str, None] = "f3c6b8a1d947"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("phone_numbers", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("phone_numbers", "deleted_at")

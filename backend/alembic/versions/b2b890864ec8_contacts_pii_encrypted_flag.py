"""contacts pii_encrypted flag

Revision ID: b2b890864ec8
Revises: b30c2efd9711
Create Date: 2026-11-25 11:15:04.510514

Adds Contact.pii_encrypted (default false) — purely additive, no existing row is touched or
rewritten. From here on, name/phone/email are either ciphertext (new field-level encryption,
app/services/pii_crypto.py, a per-tenant key derived from PII_ENCRYPTION_MASTER_KEY) with this
flag true, or plain text with it false, exactly as every row already is today.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b2b890864ec8'
down_revision: Union[str, None] = 'b30c2efd9711'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "contacts",
        sa.Column("pii_encrypted", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("contacts", "pii_encrypted")

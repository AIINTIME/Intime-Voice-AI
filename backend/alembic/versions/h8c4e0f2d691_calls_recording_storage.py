"""calls.recording_storage: which bucket holds a call's recording file

Revision ID: h8c4e0f2d691
Revises: a8d2f6c4e193
Create Date: 2026-12-15

A company on "Use Your Own Services" (Settings > Database Setup) now has its call recordings saved in its OWN S3 bucket. A company
on Managed Services, or with no choice saved, keeps them in the platform bucket. `calls.recording_url` holds only the object key, so
this column says which bucket that key is in:

  'platform'  the platform bucket (every call recorded before this change, and every Managed call)
  'custom'    the company's own bucket (read with the company's saved AWS keys)

Every existing row becomes 'platform', which is true: all recordings so far are in the platform bucket. A fixed default on a
NOT NULL column does not rewrite the table on Postgres 11 and later. No data is changed.

Rollback: `alembic downgrade -1` drops the column. It loses only the record of which calls were saved in a company's own bucket;
no recording file is touched.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "h8c4e0f2d691"
down_revision: Union[str, None] = "a8d2f6c4e193"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CHECK = "ck_calls_recording_storage"


def upgrade() -> None:
    op.add_column("calls", sa.Column("recording_storage", sa.String(), nullable=False, server_default="platform"))
    op.create_check_constraint(CHECK, "calls", "recording_storage IN ('platform', 'custom')")


def downgrade() -> None:
    op.drop_constraint(CHECK, "calls", type_="check")
    op.drop_column("calls", "recording_storage")

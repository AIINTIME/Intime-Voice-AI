"""sa_profile: the Super Admin's own profile details

Revision ID: q9c4e6a8b732
Revises: r1d7f3a9c850
Create Date: 2026-12-01

One new table, sa_profile, with only these columns: email (key), full_name, phone_number, role, org_name, org_id, account_created_on.
It also adds one row for the Super Admin who signs in with SUPERADMIN_EMAIL (from backend/.env):
  full name Super Admin, role Super Admin, org InTime, org id INT, account created on the day this migration runs.
[TO CONFIRM] The phone number is the sample number from the Profile screen. Replace it with the real one.

Rollback: `alembic downgrade -1` drops the table and its row.
"""
import os
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "q9c4e6a8b732"
down_revision: Union[str, None] = "r1d7f3a9c850"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sa_profile",
        sa.Column("email", sa.String(320), primary_key=True),
        sa.Column("full_name", sa.String(100), nullable=False),
        sa.Column("phone_number", sa.String(30), nullable=False),
        sa.Column("role", sa.String(50), nullable=False),
        sa.Column("org_name", sa.String(100), nullable=False),
        sa.Column("org_id", sa.String(30), nullable=False),
        sa.Column("account_created_on", sa.Date(), nullable=False),
    )
    email = os.getenv("SUPERADMIN_EMAIL", "").strip().lower().replace("'", "")
    if email:
        op.execute(
            "INSERT INTO sa_profile (email, full_name, phone_number, role, org_name, org_id, account_created_on) "
            f"VALUES ('{email}', 'Super Admin', '+91 98765 43210', 'Super Admin', 'InTime', 'INT', CURRENT_DATE)"
        )


def downgrade() -> None:
    op.drop_table("sa_profile")

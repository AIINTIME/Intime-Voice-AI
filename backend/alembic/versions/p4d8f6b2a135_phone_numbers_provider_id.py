"""phone_numbers.provider_id: the Super Admin's carrier row a number belongs to

Revision ID: p4d8f6b2a135
Revises: o3c7e5a9f024
Create Date: 2026-12-17

`phone_numbers.provider` is the carrier's key as text ("vobiz"). This adds `provider_id`, a real link to the carrier row in
`sa_telephony_providers` (the Super Admin's table, same database):

  phone_numbers.provider_id   uuid, NULL, FOREIGN KEY to sa_telephony_providers(id) ON DELETE SET NULL, indexed

ON DELETE SET NULL: if the Super Admin deletes a carrier row, the number stays (nothing is lost) and only the link is cleared;
`provider` keeps the key as text, which is what routing reads.

Data. No row is deleted and no other column changes, except that `provider` is set to the row's provider_key where the two
already agree after trimming and lower-casing (a no-op for clean data). Existing numbers are linked by matching `provider` to
`sa_telephony_providers.provider_key`. A number with no provider (added by hand) or with a provider that has no row stays NULL.

Additive only. Rollback: `alembic downgrade -1` drops the index, the foreign key and the column (the links are lost; the
`provider` text is untouched).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "p4d8f6b2a135"
down_revision: Union[str, None] = "o3c7e5a9f024"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

FK = "fk_phone_numbers_provider_id"
IX = "ix_phone_numbers_provider_id"


def upgrade() -> None:
    op.add_column("phone_numbers", sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(FK, "phone_numbers", "sa_telephony_providers", ["provider_id"], ["id"], ondelete="SET NULL")
    op.create_index(IX, "phone_numbers", ["provider_id"])
    # Link existing numbers to their carrier row, and write the row's key into `provider`. Updates only; nothing is deleted.
    op.execute(
        """
        UPDATE phone_numbers AS p
           SET provider_id = s.id,
               provider = s.provider_key
          FROM sa_telephony_providers AS s
         WHERE p.provider IS NOT NULL
           AND lower(btrim(p.provider)) = s.provider_key
        """
    )


def downgrade() -> None:
    op.drop_index(IX, table_name="phone_numbers")
    op.drop_constraint(FK, "phone_numbers", type_="foreignkey")
    op.drop_column("phone_numbers", "provider_id")

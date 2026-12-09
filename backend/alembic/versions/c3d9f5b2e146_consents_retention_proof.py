"""consents: the proof of who gave or withdrew the Retention consent, one column per box.

Adds `tools_consent_proof` and `kb_consent_proof` (json, nullable, NULL on every row) to `consents`, beside the four retention columns
added by b2c8e4a1d935. Each holds the latest proof for its box: who agreed (email, organisation, designation), which wording
(version), from where (IP, browser) and when; or, after an uncheck, who withdrew, when and how many items were deleted.
Written by UPDATE together with the flag, never as a new row, so the agreement logic is untouched. The full history will come from
the application audit log.

Rollback: `alembic downgrade -1` drops both columns. The proof saved meanwhile is lost with them.

Revision ID: c3d9f5b2e146
Revises: b2c8e4a1d935
Create Date: 2026-12-09 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c3d9f5b2e146"
down_revision: Union[str, None] = "b2c8e4a1d935"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS tools_consent_proof json NULL")
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS kb_consent_proof json NULL")


def downgrade() -> None:
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS kb_consent_proof")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS tools_consent_proof")

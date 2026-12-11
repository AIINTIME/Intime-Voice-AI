"""consents: the company's storage choice (Settings > Database Setup), NULL until an Admin chooses

Revision ID: e5f1b7d4a368
Revises: d4e0a6c3f257
Create Date: 2026-12-10 12:00:00.000000

Where a company's Knowledge Base files (AWS S3) and search data (Pinecone) live: Hi & Hello's own accounts ("managed") or the
company's own ("custom"). The choice is held on the `consents` table, the same way the Retention choice is (revision b2c8e4a1d935):
nullable columns, written by UPDATE onto the newest agreement row of every Admin of the company, read as the newest non-NULL value.

  storage_consent             NULL = the company has not chosen yet (a Knowledge Base upload is refused until it does),
                              'managed' or 'custom'
  storage_consent_updated_at  when the choice last changed
  storage_consent_proof       JSON, latest only: who chose, when, from where, the consent version (managed), the non-secret
                              location (custom). NEVER a secret: the company's own AWS and Pinecone keys stay encrypted in
                              tenant_storage_settings.secrets_enc, one row per company.

All three are NULL on every existing row, so nothing changes for anyone until an Admin chooses. The agreement rows and the
agreement logic are untouched. The Super Admin application does not read `consents` (confirmed 2026-12-09) and the columns are nullable.

The older table tenant_storage_consents is no longer written or read by this application. It is NOT dropped here.

Rollback: `alembic downgrade -1` drops the three columns and the check. A choice saved meanwhile is lost with them.
"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e5f1b7d4a368"
down_revision: Union[str, None] = "d4e0a6c3f257"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS storage_consent varchar NULL")
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS storage_consent_updated_at timestamptz NULL")
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS storage_consent_proof json NULL")
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_consents_storage_consent') THEN
                ALTER TABLE consents ADD CONSTRAINT ck_consents_storage_consent
                    CHECK (storage_consent IS NULL OR storage_consent IN ('managed', 'custom'));
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE consents DROP CONSTRAINT IF EXISTS ck_consents_storage_consent")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS storage_consent_proof")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS storage_consent_updated_at")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS storage_consent")

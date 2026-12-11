"""consents: rename user_consents to consents, add tenant_id and the company's retention choice.

1. `user_consents` becomes `consents` (its primary key, foreign key, index and check constraint are renamed to match).
2. `tenant_id` is added, filled from each row's user (users.tenant_id), then made required with a foreign key to tenants
   (RESTRICT, like every tenant table) and an index.
3. Four nullable columns for the Settings > Personalization "retention" card: tools_consent, kb_consent and the date each one
   last changed (tools_consent_updated_at, kb_consent_updated_at). NULL on every existing row. NULL means never set, which counts
   as off. The agreement rows and the agreement logic are untouched.

The Super Admin team confirmed their application does not read user_consents (2026-12-09).

Rollback: `alembic downgrade -1` drops the four columns and tenant_id and gives the old names back. Any retention choice saved
meanwhile is lost with the columns: note the values first if they matter.

Revision ID: b2c8e4a1d935
Revises: a1b7d3f9c024
Create Date: 2026-12-09 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b2c8e4a1d935"
down_revision: Union[str, None] = "a1b7d3f9c024"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. rename (only when the old name is still there, so a database that already has `consents` does not fail)
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.user_consents') IS NOT NULL AND to_regclass('public.consents') IS NULL THEN
                ALTER TABLE user_consents RENAME TO consents;
            END IF;
            IF to_regclass('public.user_consents_pkey') IS NOT NULL THEN
                ALTER INDEX user_consents_pkey RENAME TO consents_pkey;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_consents_user_id_fkey') THEN
                ALTER TABLE consents RENAME CONSTRAINT user_consents_user_id_fkey TO consents_user_id_fkey;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_user_consents_action') THEN
                ALTER TABLE consents RENAME CONSTRAINT ck_user_consents_action TO ck_consents_action;
            END IF;
            IF to_regclass('public.ix_user_consents_user_created') IS NOT NULL THEN
                ALTER INDEX ix_user_consents_user_created RENAME TO ix_consents_user_created;
            END IF;
        END $$;
        """
    )
    # 2. tenant_id: add, fill from the row's user, then require it
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS tenant_id uuid NULL")
    op.execute("UPDATE consents SET tenant_id = users.tenant_id FROM users WHERE users.id = consents.user_id AND consents.tenant_id IS NULL")
    op.execute("ALTER TABLE consents ALTER COLUMN tenant_id SET NOT NULL")
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consents_tenant_id_fkey') THEN
                ALTER TABLE consents ADD CONSTRAINT consents_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE RESTRICT;
            END IF;
        END $$;
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_consents_tenant_id ON consents (tenant_id)")
    # 3. retention: all NULL until an Admin saves the Personalization card
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS tools_consent boolean NULL")
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS kb_consent boolean NULL")
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS tools_consent_updated_at timestamptz NULL")
    op.execute("ALTER TABLE consents ADD COLUMN IF NOT EXISTS kb_consent_updated_at timestamptz NULL")


def downgrade() -> None:
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS kb_consent_updated_at")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS tools_consent_updated_at")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS kb_consent")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS tools_consent")
    op.execute("DROP INDEX IF EXISTS ix_consents_tenant_id")
    op.execute("ALTER TABLE consents DROP CONSTRAINT IF EXISTS consents_tenant_id_fkey")
    op.execute("ALTER TABLE consents DROP COLUMN IF EXISTS tenant_id")
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.ix_consents_user_created') IS NOT NULL THEN
                ALTER INDEX ix_consents_user_created RENAME TO ix_user_consents_user_created;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_consents_action') THEN
                ALTER TABLE consents RENAME CONSTRAINT ck_consents_action TO ck_user_consents_action;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consents_user_id_fkey') THEN
                ALTER TABLE consents RENAME CONSTRAINT consents_user_id_fkey TO user_consents_user_id_fkey;
            END IF;
            IF to_regclass('public.consents_pkey') IS NOT NULL THEN
                ALTER INDEX consents_pkey RENAME TO user_consents_pkey;
            END IF;
            IF to_regclass('public.consents') IS NOT NULL AND to_regclass('public.user_consents') IS NULL THEN
                ALTER TABLE consents RENAME TO user_consents;
            END IF;
        END $$;
        """
    )

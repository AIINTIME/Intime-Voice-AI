"""integration connectors: kind + non-secret config + encrypted credentials

An Integration is no longer only a webhook URL: `kind` selects a native connector (salesforce,
microsoft365, google_drive, mysql, sqlserver) that consumes the same event queue. `config` holds the
non-secret settings; `secrets_enc` holds the credentials as a Fernet token (see
app/services/secret_box.py) — never plaintext. Every existing row stays a webhook.

Revision ID: f6c2e8a4b139
Revises: e5b1d7f3a928
Create Date: 2026-11-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f6c2e8a4b139'
down_revision: Union[str, None] = 'e5b1d7f3a928'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('integrations', sa.Column('kind', sa.String(), server_default='webhook', nullable=False))
    op.add_column('integrations', sa.Column('config', sa.JSON(), server_default='{}', nullable=False))
    op.add_column('integrations', sa.Column('secrets_enc', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('integrations', 'secrets_enc')
    op.drop_column('integrations', 'config')
    op.drop_column('integrations', 'kind')

"""merge: the tenant agent config revision (t5b1d7f9a263) and the support tickets overlay revision (u4b0d2f6c853) into one head

Revision ID: v6c2e8a0d374
Revises: t5b1d7f9a263, u4b0d2f6c853
Create Date: 2026-12-03

Both revisions were made from s2e8b4d6f071 on separate branches of the same database: t5b1d7f9a263 (Agent Config limits, already applied
to voice_ai_db_develop) and t3a9c1e5b742 -> u4b0d2f6c853 (support tickets shared between the admin app and the Super Admin app).

This merge changes no table, column, constraint or row. Downgrade does nothing.

Both repositories (Intime-Voice-AI and Voice-AI-Super-Admin) must hold this file, unchanged, because the shared database records it.
"""
from typing import Sequence, Union

# revision identifiers, used by Alembic.
revision: str = "v6c2e8a0d374"
down_revision: Union[str, Sequence[str], None] = ("t5b1d7f9a263", "u4b0d2f6c853")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

"""merge: the Agent Config revision (t5b1d7f9a263) and the support overlay line (u4b0d2f6c853) into one head

Revision ID: v5d2f4b8e176
Revises: t5b1d7f9a263, u4b0d2f6c853
Create Date: 2026-12-03

Two lines were made on separate branches of the same database, both starting at s2e8b4d6f071:

  - t5b1d7f9a263 (sa_tenant_agent_config: Agent Config limits per tenant)
  - t3a9c1e5b742, then u4b0d2f6c853 (support tickets on the admin ticket tables, then the Super Admin overlay)

Alembic cannot run `upgrade head` while the chain has two heads ("Multiple head revisions are present"), and the backend container starts with
`alembic upgrade head && uvicorn ...`, so the backend did not start. This merge puts the two lines back into one chain.

It changes no table, no row and no constraint. Upgrade and downgrade do nothing. On a database that already ran both lines (the shared one) it only
moves the version marker to this revision.

NOTE: made in the tenant application's repository, because that application could not start. If the Super Admin team has made its own merge of the
same two revisions, use theirs and delete this file: two different merge revisions of the same parents would split the shared chain again.
"""
from typing import Sequence, Union

# revision identifiers, used by Alembic.
revision: str = "v5d2f4b8e176"
down_revision: Union[str, Sequence[str], None] = ("t5b1d7f9a263", "u4b0d2f6c853")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

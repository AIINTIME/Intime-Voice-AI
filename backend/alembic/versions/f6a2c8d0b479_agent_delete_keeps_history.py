"""agents: deleting an agent for good keeps its calls, campaigns and test chats (the agent link becomes empty)

Revision ID: f6a2c8d0b479
Revises: e5f1b7d4a368
Create Date: 2026-12-14 12:00:00.000000

The Agents page gets a Recycle bin. An agent moved there is soft deleted (agents.deleted_at, as before). "Delete permanently" removes the
agent row. History must survive that, so the link from the history rows to the agent may become empty:

  campaigns.agent_id            NOT NULL -> NULL allowed, foreign key ON DELETE SET NULL
  playground_sessions.agent_id  NOT NULL -> NULL allowed, foreign key CASCADE -> ON DELETE SET NULL (the Test Agent chats stay)
  calls.agent_id                foreign key ON DELETE SET NULL (column was already nullable)
  scheduled_calls.agent_id      foreign key ON DELETE SET NULL (already nullable)
  phone_numbers.agent_id        foreign key ON DELETE SET NULL (already nullable; retired column)

The application sets these to NULL itself before it deletes the row, so the foreign keys are the safety net, not the mechanism.
Rows that show an empty agent are labelled "Deleted agent". call_usage.agent_id and support_tickets.related_agent_id already were
ON DELETE SET NULL.

Existing data: nothing changes. Every row keeps its agent_id. The foreign key names are read from the live database, not assumed.
The Super Admin application does not read these columns (confirmed [TO CONFIRM] by a search of this repository only).

Rollback: `alembic downgrade -1` puts the foreign keys back without ON DELETE (calls, scheduled_calls, phone_numbers: NO ACTION;
playground_sessions: CASCADE) and makes the two columns NOT NULL again. It FAILS if a campaign or a chat already has an empty agent
(an agent was deleted for good). That is deliberate: such rows would be lost or invalid. Fix them first.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f6a2c8d0b479"
down_revision: Union[str, None] = "e5f1b7d4a368"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (table, make column nullable, ondelete before this revision or None)
TABLES = (
    ("campaigns", True, None),
    ("playground_sessions", True, "CASCADE"),
    ("calls", False, None),
    ("scheduled_calls", False, None),
    ("phone_numbers", False, None),
)


def _agent_fk_names(table: str) -> list[str]:
    inspector = sa.inspect(op.get_bind())
    return [
        fk["name"]
        for fk in inspector.get_foreign_keys(table)
        if fk["referred_table"] == "agents" and fk["constrained_columns"] == ["agent_id"] and fk.get("name")
    ]


def _replace_fk(table: str, ondelete: str | None) -> None:
    for name in _agent_fk_names(table):
        op.drop_constraint(name, table, type_="foreignkey")
    op.create_foreign_key(f"{table}_agent_id_fkey", table, "agents", ["agent_id"], ["id"], ondelete=ondelete)


def upgrade() -> None:
    for table, nullable, _before in TABLES:
        if nullable:
            op.alter_column(table, "agent_id", existing_type=sa.Uuid(), nullable=True)
        _replace_fk(table, "SET NULL")


def downgrade() -> None:
    for table, nullable, before in TABLES:
        _replace_fk(table, before)
        if nullable:
            op.alter_column(table, "agent_id", existing_type=sa.Uuid(), nullable=False)

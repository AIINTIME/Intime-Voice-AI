"""add agent_routing_rules (replaces phone_numbers.agent_id/call_type as the live model)

Revision ID: f19c8a3d7e42
Revises: e4b7f2c9a105
Create Date: 2026-09-29 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f19c8a3d7e42'
down_revision: Union[str, None] = 'e4b7f2c9a105'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'agent_routing_rules',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('agent_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('phone_number_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('direction', sa.String(), nullable=False),
        sa.Column('enabled', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('livekit_inbound_trunk_id', sa.String(), nullable=True),
        sa.Column('livekit_dispatch_rule_id', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['agent_id'], ['agents.id']),
        sa.ForeignKeyConstraint(['phone_number_id'], ['phone_numbers.id']),
        sa.UniqueConstraint('agent_id', 'phone_number_id', 'direction', name='uq_agent_routing_rule'),
    )

    # One-time backfill: carry forward any phone_numbers row that already has a real agent_id/
    # call_type into the new table, so an already-working real mapping (e.g. a live inbound
    # number) doesn't silently stop working the moment this migration runs. phone_numbers'
    # agent_id/call_type/livekit_inbound_trunk_id/livekit_dispatch_rule_id columns are left in
    # place afterward (unused from here on), not dropped — matches this schema's established
    # pattern for retired fields.
    conn = op.get_bind()
    rows = conn.execute(
        sa.text(
            "SELECT id, agent_id, call_type, livekit_inbound_trunk_id, livekit_dispatch_rule_id "
            "FROM phone_numbers WHERE agent_id IS NOT NULL"
        )
    ).fetchall()
    for phone_id, agent_id, call_type, trunk_id, rule_id in rows:
        if call_type in ("inbound", "both"):
            conn.execute(
                sa.text(
                    "INSERT INTO agent_routing_rules "
                    "(agent_id, phone_number_id, direction, enabled, livekit_inbound_trunk_id, livekit_dispatch_rule_id) "
                    "VALUES (:agent_id, :phone_id, 'inbound', true, :trunk_id, :rule_id)"
                ),
                {"agent_id": agent_id, "phone_id": phone_id, "trunk_id": trunk_id, "rule_id": rule_id},
            )
        if call_type in ("outbound", "both"):
            conn.execute(
                sa.text(
                    "INSERT INTO agent_routing_rules (agent_id, phone_number_id, direction, enabled) "
                    "VALUES (:agent_id, :phone_id, 'outbound', true)"
                ),
                {"agent_id": agent_id, "phone_id": phone_id},
            )


def downgrade() -> None:
    op.drop_table('agent_routing_rules')

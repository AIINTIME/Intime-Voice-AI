"""call_usage and call_usage_items: stored per-call LLM, STT and TTS consumption, plus who placed a call

Revision ID: w7d3f9b1c485
Revises: v6c2e8a0d374
Create Date: 2026-12-04 10:00:00.000000

Two new tables (db_change.md section 22):

  call_usage        one row per call, real or test: tenant, the person who started it, the call, the contact, the agent, when, and the
                    providers the agent was set to use. id is the id the logs print as call=... (equals calls.id for a real call).
  call_usage_items  one row per call, service, provider and model: requests and the tokens, characters and seconds used.

Two new nullable columns on existing tables, so the voice worker can say who placed a call:

  calls.placed_by_user_id             the logged-in person who placed an outbound call
  scheduled_calls.scheduled_by_user_id  the logged-in person who scheduled it (copied to the call when the scheduler places it)

Additive only. No existing row changes. The tables are filled for every call, whatever CONSUMPTION_LOGGING_ENABLED says (that switch controls the log lines only). Downgrade drops the two tables
and the two columns (the stored usage is lost: take a backup first if it matters).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "w7d3f9b1c485"
down_revision: Union[str, None] = "v6c2e8a0d374"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("calls", sa.Column("placed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key("fk_calls_placed_by_user", "calls", "users", ["placed_by_user_id"], ["id"], ondelete="SET NULL")
    op.add_column("scheduled_calls", sa.Column("scheduled_by_user_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key("fk_scheduled_calls_scheduled_by_user", "scheduled_calls", "users", ["scheduled_by_user_id"], ["id"], ondelete="SET NULL")

    op.create_table(
        "call_usage",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("started_by", sa.String(), nullable=False),
        sa.Column("call_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("contact_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("agent_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("is_test", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("direction", sa.String(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_sec", sa.Integer(), nullable=True),
        sa.Column("llm_primary", sa.String(), nullable=True),
        sa.Column("llm_fallback", sa.String(), nullable=True),
        sa.Column("stt_primary", sa.String(), nullable=True),
        sa.Column("stt_fallback", sa.String(), nullable=True),
        sa.Column("tts_primary", sa.String(), nullable=True),
        sa.Column("tts_fallback", sa.String(), nullable=True),
        sa.Column("crosscheck_match", sa.Boolean(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_call_usage"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_call_usage_tenant", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_call_usage_user", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["call_id"], ["calls.id"], name="fk_call_usage_call", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["contact_id"], ["contacts.id"], name="fk_call_usage_contact", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["agent_id"], ["agents.id"], name="fk_call_usage_agent", ondelete="SET NULL"),
        sa.CheckConstraint("started_by in ('user', 'external_user', 'system')", name="ck_call_usage_started_by"),
        sa.CheckConstraint("direction in ('inbound', 'outbound', 'test')", name="ck_call_usage_direction"),
    )
    op.create_index("ix_call_usage_tenant_id", "call_usage", ["tenant_id"])
    op.create_index("ix_call_usage_user_id", "call_usage", ["user_id"])
    op.create_index("ix_call_usage_call_id", "call_usage", ["call_id"])
    op.create_index("ix_call_usage_agent_id", "call_usage", ["agent_id"])
    op.create_index("ix_call_usage_tenant_started", "call_usage", ["tenant_id", "started_at"])

    op.create_table(
        "call_usage_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("call_usage_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("service", sa.String(), nullable=False),
        sa.Column("provider", sa.String(), nullable=False),
        sa.Column("model", sa.String(), nullable=False),
        sa.Column("role", sa.String(), server_default=sa.text("'other'"), nullable=False),
        sa.Column("requests", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("cancelled", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("cached_tokens", sa.Integer(), nullable=True),
        sa.Column("cache_creation_tokens", sa.Integer(), nullable=True),
        sa.Column("reasoning_tokens", sa.Integer(), nullable=True),
        sa.Column("audio_seconds", sa.Float(), nullable=True),
        sa.Column("characters", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_call_usage_items"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_call_usage_items_tenant", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["call_usage_id"], ["call_usage.id"], name="fk_call_usage_items_call_usage", ondelete="CASCADE"),
        sa.UniqueConstraint("call_usage_id", "service", "provider", "model", name="uq_call_usage_items_call_service_provider_model"),
        sa.CheckConstraint("service in ('llm', 'stt', 'tts')", name="ck_call_usage_items_service"),
        sa.CheckConstraint("role in ('primary', 'fallback', 'other')", name="ck_call_usage_items_role"),
    )
    op.create_index("ix_call_usage_items_tenant_id", "call_usage_items", ["tenant_id"])
    op.create_index("ix_call_usage_items_call_usage_id", "call_usage_items", ["call_usage_id"])
    op.create_index("ix_call_usage_items_tenant_created", "call_usage_items", ["tenant_id", "created_at"])


def downgrade() -> None:
    op.drop_table("call_usage_items")
    op.drop_table("call_usage")
    op.drop_constraint("fk_scheduled_calls_scheduled_by_user", "scheduled_calls", type_="foreignkey")
    op.drop_column("scheduled_calls", "scheduled_by_user_id")
    op.drop_constraint("fk_calls_placed_by_user", "calls", type_="foreignkey")
    op.drop_column("calls", "placed_by_user_id")

"""leads (CRM cards), lead activities, and automatic follow-up settings on campaigns

Adds two tables and three campaign columns, and copies every call that was already scored hot, warm or cold into one
lead per person so the Leads page is not empty on day one (idempotent: ON CONFLICT DO NOTHING). Nothing existing is
changed or removed. Automatic follow-up is OFF for every campaign (auto_follow_up defaults to false), so applying this
migration changes no call behaviour by itself.

Rollback: `alembic downgrade -1` drops the two tables and the three columns.

Revision ID: e4c9a7b1d205
Revises: k3f8a2c9d716
Create Date: 2026-12-07 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "e4c9a7b1d205"
down_revision: Union[str, None] = "k3f8a2c9d716"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_TENANT_SQL = "'5b27a0e0-f2bb-4843-b2a1-a66364e9f153'::uuid"


def upgrade() -> None:
    op.create_table(
        "leads",
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False, server_default=sa.text(DEFAULT_TENANT_SQL)),
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("phone_digits", sa.String(), nullable=False),
        sa.Column("phone", sa.String(), nullable=False),
        sa.Column("name", sa.String(), server_default="", nullable=False),
        sa.Column("email", sa.String(), nullable=True),
        sa.Column("contact_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("temperature", sa.String(), nullable=True),
        sa.Column("temperature_source", sa.String(), nullable=True),
        sa.Column("temperature_reason", sa.String(), nullable=True),
        sa.Column("stage", sa.String(), server_default="new", nullable=False),
        sa.Column("lost_reason", sa.String(), nullable=True),
        sa.Column("owner_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("next_follow_up_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("follow_up_attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("last_call_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("last_campaign_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("last_contacted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("converted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["contact_id"], ["contacts.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["owner_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["last_campaign_id"], ["campaigns.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "phone_digits", name="uq_leads_tenant_phone"),
    )
    op.create_index("ix_leads_tenant_id", "leads", ["tenant_id"])
    op.create_index("ix_leads_owner_user_id", "leads", ["owner_user_id"])
    op.create_index("ix_leads_tenant_temperature", "leads", ["tenant_id", "temperature"])
    op.create_index("ix_leads_tenant_stage", "leads", ["tenant_id", "stage"])
    op.create_index("ix_leads_tenant_follow_up", "leads", ["tenant_id", "next_follow_up_at"])

    op.create_table(
        "lead_activities",
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False, server_default=sa.text(DEFAULT_TENANT_SQL)),
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("lead_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("detail", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["lead_id"], ["leads.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_lead_activities_tenant_id", "lead_activities", ["tenant_id"])
    op.create_index("ix_lead_activities_lead_id", "lead_activities", ["lead_id"])

    op.add_column("campaigns", sa.Column("auto_follow_up", sa.Boolean(), server_default="false", nullable=False))
    op.add_column("campaigns", sa.Column("follow_up_delay_hours", sa.Integer(), server_default="24", nullable=False))
    op.add_column("campaigns", sa.Column("max_follow_ups", sa.Integer(), server_default="2", nullable=False))

    # One lead per person (tenant + phone digits) from the latest scored call. A call with no readable number is skipped.
    op.execute(
        sa.text(
            r"""
            INSERT INTO leads (id, tenant_id, phone_digits, phone, name, email, contact_id, temperature, temperature_source,
                               temperature_reason, stage, last_call_id, last_campaign_id, last_contacted_at, converted_at)
            SELECT DISTINCT ON (s.tenant_id, s.d)
                   gen_random_uuid(), s.tenant_id, s.d, '+' || s.d, coalesce(s.person_name, ''), s.person_email, s.contact_id,
                   s.lead_temperature, coalesce(s.lead_source, 'ai'), s.lead_reason,
                   CASE WHEN s.lead_converted_at IS NOT NULL THEN 'won'
                        WHEN s.lead_temperature = 'cold' THEN 'contacted'
                        ELSE 'interested' END,
                   s.id, s.campaign_id, s.started_at, s.lead_converted_at
            FROM (
                SELECT c.id, c.tenant_id, c.contact_id, c.campaign_id, c.started_at, c.lead_temperature, c.lead_source,
                       c.lead_reason, c.lead_converted_at,
                       regexp_replace(coalesce(ct.phone, c.ad_hoc_caller_phone, ''), '\D', '', 'g') AS d,
                       coalesce(ct.name, c.ad_hoc_caller_name) AS person_name,
                       ct.email AS person_email
                FROM calls c
                LEFT JOIN contacts ct ON ct.id = c.contact_id
                WHERE c.lead_temperature IS NOT NULL
            ) AS s
            WHERE length(s.d) >= 7
            ORDER BY s.tenant_id, s.d, s.started_at DESC
            ON CONFLICT (tenant_id, phone_digits) DO NOTHING
            """
        )
    )


def downgrade() -> None:
    op.drop_column("campaigns", "max_follow_ups")
    op.drop_column("campaigns", "follow_up_delay_hours")
    op.drop_column("campaigns", "auto_follow_up")
    op.drop_index("ix_lead_activities_lead_id", table_name="lead_activities")
    op.drop_index("ix_lead_activities_tenant_id", table_name="lead_activities")
    op.drop_table("lead_activities")
    op.drop_index("ix_leads_tenant_follow_up", table_name="leads")
    op.drop_index("ix_leads_tenant_stage", table_name="leads")
    op.drop_index("ix_leads_tenant_temperature", table_name="leads")
    op.drop_index("ix_leads_owner_user_id", table_name="leads")
    op.drop_index("ix_leads_tenant_id", table_name="leads")
    op.drop_table("leads")

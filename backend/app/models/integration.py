import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Integration(Base):
    """An account-level external data connection (CRM, lead source, etc.) — e.g. a webhook URL
    on an automation tool like n8n/Zapier/Make that this project's own data flows through.
    Deliberately a SEPARATE entity from Tool (app/models/tool.py): a Tool is something one agent
    calls mid-conversation; an Integration is a business-data pipe, not tied to a live call, and
    optionally scoped to one or more agents via `agent_ids` (empty list = applies account-wide,
    to every agent) rather than the single-agent `Agent.tool_configs` attachment Tools use."""

    __tablename__ = "integrations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    url: Mapped[str] = mapped_column(String, nullable=False)
    headers: Mapped[list] = mapped_column(JSON, nullable=False, server_default="[]")  # [{key, value}]
    agent_ids: Mapped[list] = mapped_column(JSON, nullable=False, server_default="[]")  # list of agent id strings
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

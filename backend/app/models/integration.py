import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, String, Text, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class Integration(TenantMixin, CreatedByMixin, Base):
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

    # Outbound event delivery (app/services/integration_events.py). Call events are POSTed to `url`
    # as signed JSON for every event type in `events`, via the integration_deliveries outbox.
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    events: Mapped[list] = mapped_column(JSON, nullable=False)  # subset of integration_events.EVENT_TYPES
    # Transcripts and recordings are personal data — off unless the owner opts in per integration.
    include_transcript: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    include_recording: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    # Key for the X-Omnibound-Signature HMAC; generated on create (lazily for any older row).
    signing_secret: Mapped[str | None] = mapped_column(String, nullable=True)

    # What this integration delivers to: "webhook" (url + headers above) or a native connector
    # key from app/services/connectors (salesforce | microsoft365 | google_drive | mysql | sqlserver).
    kind: Mapped[str] = mapped_column(String, nullable=False, server_default="webhook")
    # Connector settings that aren't secret (instance URL, folder id, table name, ...).
    config: Mapped[dict] = mapped_column(JSON, nullable=False, server_default="{}")
    # Connector credentials as a Fernet token (app/services/secret_box.py) — never stored in plaintext
    # and never returned by the API (only which fields are set is).
    secrets_enc: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Integer, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class Tool(TenantMixin, CreatedByMixin, Base):
    """A reusable webhook tool an agent can call mid-conversation (Agent Studio's "Tools" tab).
    Calling it is a plain HTTP request to `url` — see app/livekit/agent_session.py::build_custom_tools
    for how a Tool row becomes a real LiveKit function tool at call time. Which agents have this
    tool enabled, and any per-agent override, lives on Agent.tool_configs, not here — this row is
    just the reusable definition, shared across agents like KnowledgeBase collections are."""

    __tablename__ = "tools"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    description: Mapped[str] = mapped_column(String, nullable=False)
    http_method: Mapped[str] = mapped_column(String, server_default="POST", nullable=False)
    url: Mapped[str] = mapped_column(String, nullable=False)
    # [{ key, value }] — sent as request headers on every call.
    headers: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # [{ name, type, description, required }] — type is one of string|number|boolean. Turned into
    # a JSON Schema for the LLM (see agent_session.py::_tool_parameters_to_json_schema) and into
    # the actual HTTP request body/query params at call time.
    parameters: Mapped[list | None] = mapped_column(JSON, nullable=True)
    timeout_ms: Mapped[int] = mapped_column(Integer, server_default="10000", nullable=False)
    # H19 tool guard (app/guard/tools.py): true = this tool changes something in the real world (books, updates, cancels, sends),
    # so the agent may run it only after the caller clearly says yes to that exact action. false = a lookup, runs without asking.
    # Only read for agents whose guard_mode is "shadow" or "on". The migration sets GET tools to false.
    requires_confirmation: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Three states:
    #   Active            deleted_at NULL, removed_at NULL   listed, editable, offered to calls
    #   In Deleted tools  deleted_at set, removed_at NULL    only in the Deleted tools view; its company can restore it
    #   Removed           removed_at set                     hidden everywhere in this application. The row stays only while
    #                                                        the company's Tools retention is on (consents.tools_consent); the
    #                                                        Super Admin application can then give it back (clears removed_at
    #                                                        and deleted_at). With retention off the row is deleted instead.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def is_active(self) -> bool:
        return self.deleted_at is None and self.removed_at is None

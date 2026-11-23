import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin


class AgentVersion(TenantMixin, Base):
    """An immutable snapshot of an Agent's writable config, taken at Publish time.

    `Agent.live_version` points at whichever version_number is currently published — see
    app/services/agent_versions.py for how a call (or the Test Agent chat) resolves the
    actual config to use, and how "revert to a previous version" restores one of these
    snapshots back onto the live agent row.
    """

    __tablename__ = "agent_versions"
    __table_args__ = (UniqueConstraint("agent_id", "version_number", name="uq_agent_versions_agent_version"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    agent_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id"), nullable=False, index=True)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    notes: Mapped[str | None] = mapped_column(String, nullable=True)
    # Every AgentUpdate-schema field, snake_case, as it was at publish time — see
    # app/services/agent_versions.py::_snapshot_from_agent.
    snapshot: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

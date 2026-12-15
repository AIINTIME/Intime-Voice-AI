import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

# Not the same thing as the `consents` table's tools_consent/kb_consent (app/services/retention.py): those decide,
# at the moment a company empties ITS OWN recycle bin for tools/knowledge bases, whether the platform's Super Admin
# keeps a hidden copy for a possible restore. The columns below decide something upstream of that: whether deleting
# one of these five kinds goes to the company's own recycle bin at all, or is done for good right away. See
# app/services/recycle_bin.py.


class RecycleBinSettings(Base):
    """One row per tenant. NULL and true both mean "on" (so every tenant that predates this table starts on, with no
    backfill needed); only an explicit false turns a kind's recycle bin off. Written and read only by this
    application — unlike sa_kb_details, there is no Super Admin side to this."""

    __tablename__ = "recycle_bin_settings"

    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), primary_key=True)
    agent_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    telephony_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    tools_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    kb_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    contact_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    agent_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    telephony_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    tools_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    kb_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    contact_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

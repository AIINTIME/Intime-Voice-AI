import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class KbDetails(Base):
    """One row = the Knowledge Base permission and upload limits the platform (the Super Admin application) gave one company.

      status               'enabled': the company may set up a Knowledge Base (new collections, uploads) within the two limits below.
                           'disabled', or no row at all: it may not.
      max_file_size_mb     the largest file the company may upload, whole MB (the platform keeps it between 5 and 25).
      max_number_of_files  the most documents the company may keep in total, across all its collections (between 5 and 15).

    The table belongs to the Super Admin backend (migration a4f1c8e2b937, an `sa_` table). This application only READS it: it never
    inserts, updates or deletes a row. The service that applies it is app/services/kb_limits.py."""

    __tablename__ = "sa_kb_details"

    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="RESTRICT"), primary_key=True)
    max_file_size_mb: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("20"))
    max_number_of_files: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("10"))
    status: Mapped[str] = mapped_column(String, nullable=False, server_default=text("'disabled'"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))

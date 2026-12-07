import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class Evaluator(TenantMixin, CreatedByMixin, Base):
    """A reusable quality rubric — a named list of pass/fail criteria an agent's real calls get
    graded against. `criteria` is a JSON array of {id, name, description}, same "JSON array on
    one row" convention as every other structured-list field in this schema
    (Agent.extraction_schema, Agent.call_transfers, etc.) rather than a child table. Each
    criterion's own `id` (a short random string, not a DB row id) is what a graded Call's
    `evaluation_result.criteria[].criterionId` refers back to, so results stay meaningful even if
    a criterion is later renamed."""

    __tablename__ = "evaluators"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    criteria: Mapped[list] = mapped_column(JSON, nullable=False, server_default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

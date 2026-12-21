"""The application audit log: what happened in this application, who did it, and whether it worked.

Append-only and tamper-evident, one hash chain per company (migration d4e0a6c3f257, read its docstring). Rows are written with
`app/services/audit.py`; nothing else inserts here and nothing updates or deletes (the database refuses).

The columns `seq`, `occurred_at`, `category` (when left empty), `prev_hash` and `row_hash` are set by a database trigger, so the
application cannot choose them. The Python-side values below exist only so a database without that trigger (the SQLite used by unit
tests) accepts the insert; on PostgreSQL the trigger overwrites them.

There are no foreign keys on purpose: the log must outlive the company, user or record it describes."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, BigInteger, DateTime, String, text
from sqlalchemy.dialects.postgresql import INET, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

JSON_ANY = JSON().with_variant(JSONB(), "postgresql")
IP_ANY = String(45).with_variant(INET(), "postgresql")


def _now() -> datetime:
    return datetime.now(timezone.utc)


class AppAuditLog(Base):
    __tablename__ = "app_audit_log"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()"))
    # The company. NULL for an event that has none (a failed sign-in by an unknown person); that is a chain of its own.
    tenant_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    seq: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)  # set by the trigger
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_now)  # set by the trigger

    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    actor_email: Mapped[str | None] = mapped_column(String(320), nullable=True)  # a snapshot: the account may change or go
    actor_role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    actor_type: Mapped[str] = mapped_column(String(10), nullable=False, default="user")  # user | api_key | mcp | system
    actor_label: Mapped[str | None] = mapped_column(String(120), nullable=True)

    action: Mapped[str] = mapped_column(String(64), nullable=False)  # dotted, for example retention.changed
    category: Mapped[str] = mapped_column(String(24), nullable=False)
    outcome: Mapped[str] = mapped_column(String(10), nullable=False, default="success")  # success | refused | failure
    reason: Mapped[str | None] = mapped_column(String(200), nullable=True)
    entity_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    details: Mapped[dict | None] = mapped_column(JSON_ANY, nullable=True)  # field names and non-secret before / after values

    source_ip: Mapped[str | None] = mapped_column(IP_ANY, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(256), nullable=True)
    request_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    route: Mapped[str | None] = mapped_column(String(200), nullable=True)  # "PUT /api/settings/retention": the template, never the real path
    app_version: Mapped[str | None] = mapped_column(String(32), nullable=True)

    prev_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    row_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="")  # set by the trigger

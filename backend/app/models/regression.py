import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class RegressionScenario(TenantMixin, CreatedByMixin, Base):
    """A real, reusable test case for one agent — usually built from a real past Call's
    transcript (one caller question + what a correct answer should look like), so future agent
    edits can be checked against real conversations instead of invented ones. `last_*` columns
    cache the most recent Build+Judge result directly on the row so the Suite View list doesn't
    need to join a separate results table just to show a status pill."""

    __tablename__ = "regression_scenarios"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    agent_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    caller_input: Mapped[str] = mapped_column(Text, nullable=False)
    expected_outcome: Mapped[str] = mapped_column(Text, nullable=False)
    # The real Call this scenario was built from, if any — purely for traceability ("where did
    # this test case come from"); SET NULL on delete so removing an old call never blocks it.
    source_call_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("calls.id", ondelete="SET NULL"), nullable=True
    )
    last_result: Mapped[str | None] = mapped_column(String, nullable=True)  # "pass" | "fail" | None (never run)
    last_actual_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class RegressionRun(TenantMixin, Base):
    """One "Run All" action — testing every one of an agent's scenarios together in one go, so
    you can compare pass/fail counts across agent versions over time."""

    __tablename__ = "regression_runs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    agent_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # Plain int, not a FK — mirrors Agent.live_version/TestChatResponse.used_version elsewhere in
    # this codebase. Null means the agent has never been published (tested its draft).
    version_tested: Mapped[int | None] = mapped_column(Integer, nullable=True)
    triggered_by: Mapped[str] = mapped_column(String, server_default="Manual", nullable=False)
    pass_count: Mapped[int] = mapped_column(Integer, nullable=False)
    fail_count: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RegressionRunResult(TenantMixin, Base):
    """One scenario's Build+Judge outcome within a single Run — kept even if the scenario itself
    is later edited or deleted, via a name snapshot, so old run history stays meaningful (same
    "(Deleted)" idea already used for deleted agents on the Calls page)."""

    __tablename__ = "regression_run_results"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("regression_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    scenario_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("regression_scenarios.id", ondelete="SET NULL"), nullable=True
    )
    scenario_name_snapshot: Mapped[str] = mapped_column(String, nullable=False)
    result: Mapped[str] = mapped_column(String, nullable=False)  # "pass" | "fail"
    actual_reply: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)

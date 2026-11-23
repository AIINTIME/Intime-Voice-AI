"""Real agent publish/version-history/rollback logic.

The `agents` table row is the DRAFT — every builder tab autosaves straight to it, same as
before. An `AgentVersion` row is an immutable snapshot of that row's writable fields, taken at
Publish time. `Agent.live_version` points at whichever version_number is currently published.

Live calls (app/routers/telephony.py) and the Test Agent chat (app/routers/agents.py) both
resolve their config through `resolve_effective_agent()` below, which applies the *published*
snapshot on top of the draft row — so builder edits sit inert until Publish is clicked, matching
the client-confirmed design decision. An agent that has never been published (no matching
AgentVersion row exists yet) falls back to using the raw draft row directly, so existing agents
built before this system keep working unchanged.
"""

import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.agent_version import AgentVersion
from app.schemas.agent import AgentUpdate


def _snapshot_from_agent(agent: Agent) -> dict:
    """Every writable field, snake_case, exactly as AgentUpdate declares them — stays in sync
    automatically if the schema gains/loses fields, no separate field list to maintain."""
    return AgentUpdate.model_validate(agent, from_attributes=True).model_dump(exclude_none=False)


def _apply_snapshot(agent: Agent, snapshot: dict) -> None:
    for field, value in snapshot.items():
        if hasattr(agent, field):
            setattr(agent, field, value)


def list_versions(db: Session, agent_id: uuid.UUID) -> list[AgentVersion]:
    return list(
        db.scalars(
            select(AgentVersion).where(AgentVersion.agent_id == agent_id).order_by(AgentVersion.version_number.desc())
        )
    )


def get_version(db: Session, agent_id: uuid.UUID, version_number: int) -> AgentVersion | None:
    return db.scalar(
        select(AgentVersion).where(AgentVersion.agent_id == agent_id, AgentVersion.version_number == version_number)
    )


def publish_version(db: Session, agent: Agent, notes: str | None) -> AgentVersion:
    """Snapshots the agent's current draft state as a new version and makes it live. Does not
    commit — caller commits alongside whatever else is in the same request."""
    latest = db.scalar(
        select(AgentVersion.version_number)
        .where(AgentVersion.agent_id == agent.id)
        .order_by(AgentVersion.version_number.desc())
        .limit(1)
    )
    next_version = (latest or 0) + 1

    version = AgentVersion(
        agent_id=agent.id,
        version_number=next_version,
        notes=notes,
        snapshot=_snapshot_from_agent(agent),
    )
    db.add(version)
    db.flush()

    agent.live_version = next_version

    agent.published_at = datetime.now(timezone.utc)
    return version


def revert_to_version(db: Session, agent: Agent, version_number: int) -> AgentVersion | None:
    """Restores a past version's snapshot onto the live draft row AND makes that version number
    the currently-published one again — "revert" means both the builder and real calls go back
    to exactly that state. Does not commit."""
    version = get_version(db, agent.id, version_number)
    if not version:
        return None

    _apply_snapshot(agent, version.snapshot)

    agent.live_version = version_number
    agent.published_at = datetime.now(timezone.utc)
    return version


def resolve_effective_agent(db: Session, agent: Agent) -> Agent:
    """Returns `agent` with the currently-published version's config applied on top, if one
    exists — this is what a live call or the Test Agent chat should actually use, not the raw
    draft row (which may have unpublished edits). Mutates and returns the same object; caller
    is expected to treat it as read-only afterward (matches the existing pattern in
    telephony.py::_load_call_and_agent, which expunges the row from the session right after)."""
    if not agent.live_version:
        return agent
    version = get_version(db, agent.id, agent.live_version)
    if version:
        _apply_snapshot(agent, version.snapshot)
    return agent

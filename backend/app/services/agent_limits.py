"""The agent limits the platform gave a company (table `sa_tenant_agent_config`, written by the Super Admin application).

  * `max_agents`: the most agents the company can have, all its users together. Agents in the Recycle bin do not count (they can be
    restored, and a restore is refused while the company is at its limit).
  * `max_versions_per_agent`: the most published versions one agent can keep. At the limit the next Publish is refused until a
    version is deleted (the live one cannot be).
  * No row: the defaults (10 agents, 5 versions), as the Super Admin's migration says. The table not in the database (an older
    database): nothing is enforced and everything works as before, with a warning in the log.

A company already above a limit keeps what it has. It can only not add more."""

import logging
import uuid
from dataclasses import dataclass

from sqlalchemy import func, inspect, select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.agent_version import AgentVersion
from app.models.sa_registry import sa_tenant_agent_config as config

logger = logging.getLogger("agent_limits")

DEFAULT_MAX_AGENTS = 10
DEFAULT_MAX_VERSIONS = 5

_TABLE_SEEN: set = set()
_TABLE_WARNED: set = set()


@dataclass(frozen=True)
class AgentLimits:
    enforced: bool  # False only when the table is not in this database
    max_agents: int | None  # None: no cap (not enforced)
    max_versions_per_agent: int | None


def _table_exists(db: Session) -> bool:
    bind = db.get_bind()
    if bind in _TABLE_SEEN:
        return True
    if inspect(db.connection()).has_table(config.name):
        _TABLE_SEEN.add(bind)
        return True
    if bind not in _TABLE_WARNED:  # once per database, not once per request
        _TABLE_WARNED.add(bind)
        logger.warning("AGENT_LIMITS_TABLE_MISSING sa_tenant_agent_config is not in the database: agent limits are not enforced")
    return False


def get_limits(db: Session, tenant_id: uuid.UUID) -> AgentLimits:
    if not _table_exists(db):
        return AgentLimits(enforced=False, max_agents=None, max_versions_per_agent=None)
    row = db.execute(select(config).where(config.c.tenant_id == tenant_id)).first()
    if row is None:
        return AgentLimits(enforced=True, max_agents=DEFAULT_MAX_AGENTS, max_versions_per_agent=DEFAULT_MAX_VERSIONS)
    return AgentLimits(enforced=True, max_agents=row.max_agents, max_versions_per_agent=row.max_versions_per_agent)


def count_agents(db: Session, tenant_id: uuid.UUID) -> int:
    """The company's agents that are not in the Recycle bin."""
    return int(
        db.scalar(select(func.count()).select_from(Agent).where(Agent.tenant_id == tenant_id, Agent.deleted_at.is_(None))) or 0
    )


def count_versions(db: Session, agent_id: uuid.UUID) -> int:
    return int(db.scalar(select(func.count()).select_from(AgentVersion).where(AgentVersion.agent_id == agent_id)) or 0)


def agent_limit_reached(limits: AgentLimits) -> dict:
    return {
        "code": "agent_limit_reached",
        "message": (
            f"Your organisation can have at most {limits.max_agents} agents. "
            "Delete an agent (agents in the Recycle bin do not count), or ask Hi & Hello to raise the limit."
        ),
    }


def version_limit_reached(limits: AgentLimits) -> dict:
    return {
        "code": "version_limit_reached",
        "message": (
            f"This agent already has {limits.max_versions_per_agent} versions, the most your organisation can keep. "
            "Delete an old version (not the live one) to publish a new one, or ask Hi & Hello to raise the limit."
        ),
    }


def version_list_changed() -> dict:
    return {
        "code": "version_list_changed",
        "message": "The version list changed since you confirmed, so nothing was deleted or published. Press Publish again.",
    }


def lock_company(db: Session, tenant_id: uuid.UUID) -> None:
    """Two requests at the same moment must not both pass the count: one waits for the other's commit. PostgreSQL only (the lock lasts
    to the end of the transaction); the SQLite of the unit tests has one writer at a time anyway."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(select(func.pg_advisory_xact_lock(func.hashtext(f"agents:{tenant_id}"))))

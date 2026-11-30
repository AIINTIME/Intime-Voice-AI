"""Loads a tenant's lexicon from the dynamics_lexicon table (H17 S6). Blocking: call it from a worker thread (build_agent already runs
in one), never from the event loop. Fails open to an empty lexicon (LexiconStore keeps the last good one).

A tenant with no row has no lexicon: nothing changes for that tenant.
"""

from __future__ import annotations

from sqlalchemy import select

from app.dynamics.lexicon import Lexicon, LexiconStore


def fetch_lexicon(tenant_id):
    """(version, entries) of the newest active lexicon for the tenant, or ("", {}) when there is none."""
    from app.database import SessionLocal
    from app.models.dynamics_lexicon import DynamicsLexicon

    db = SessionLocal()
    try:
        row = db.execute(
            select(DynamicsLexicon)
            .where(DynamicsLexicon.tenant_id == tenant_id, DynamicsLexicon.active.is_(True))
            .order_by(DynamicsLexicon.created_at.desc())
            .limit(1)
        ).scalar_one_or_none()
        if row is None:
            return "", {}
        return row.version, dict(row.entries or {})
    finally:
        db.close()


_store = LexiconStore(fetch_lexicon, ttl_s=30.0)


def lexicon_for_tenant(tenant_id) -> Lexicon:
    """The tenant's lexicon, cached for a short time so a change reaches the next call without a deploy. Blocking."""
    return _store.get(tenant_id)


def lexicon_version_for(agent_row) -> str:
    """The version string for the audio cache voice fingerprint. "" when the tenant has no lexicon. Blocking."""
    return lexicon_for_tenant(getattr(agent_row, "tenant_id", None)).version

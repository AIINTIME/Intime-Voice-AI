"""Saves one call's consumption to the database (call_usage and call_usage_items, db_change.md section 22).

Called by the voice worker at the end of every call, whatever CONSUMPTION_LOGGING_ENABLED says (that switch controls the log lines only). The numbers come from CallUsageLog
(app/livekit/call_usage_log.py), the same ones the CALL_USAGE log lines show. Raw units only: no price, no credit.

Rules:
- Never raises. A failed save is logged and the call carries on (the call is already over when this runs).
- Works in the call's own tenant: the session is bound to it, and the user and the call row are only used when they belong to that tenant.
- Stores ids, provider and model names and numbers. Never a name, a phone, a transcript, a prompt or a key.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select

from app.database import SessionLocal
from app.models.call import Call
from app.models.call_usage import (
    STARTED_BY_EXTERNAL_USER,
    STARTED_BY_SYSTEM,
    STARTED_BY_USER,
    CallUsage,
    CallUsageItem,
)
from app.models.user import User
from app.tenant_guard import bind_session

logger = logging.getLogger(__name__)

# The agent fields stored on the usage row: what the agent was set to use. Read once at call start (usage_snapshot) so the end-of-call
# save never touches the agent row again.
_AGENT_FIELDS = (
    ("llm_primary", "llm_primary"),
    ("llm_fallback", "llm_fallback"),
    ("stt_primary", "stt_primary"),
    ("stt_fallback", "stt_fallback"),
    ("tts_primary", "tts_primary_voice"),
    ("tts_fallback", "tts_fallback_voice"),
)


def usage_snapshot(agent: Any) -> dict[str, Any]:
    """The agent's id and configured providers, copied into a plain dict. Never raises (an unreadable field is left out)."""
    snap: dict[str, Any] = {}
    try:
        snap["agent_id"] = getattr(agent, "id", None)
        snap["tenant_id"] = getattr(agent, "tenant_id", None)
        for key, attr in _AGENT_FIELDS:
            value = getattr(agent, attr, None)
            snap[key] = str(value) if value else None
    except Exception:
        logger.exception("CALL_USAGE_SNAPSHOT_FAILED")
    return snap


def resolve_started_by(*, is_test: bool, direction: str, user_id: uuid.UUID | None) -> str:
    """Who started the call, as the three words call_usage.started_by allows.

    - a test call started by a logged-in person: user. The public landing-page demo has no person: external_user.
    - an inbound call: external_user (the caller rang in; nobody logged in).
    - an outbound call: user when the person who placed it is known, otherwise system (an API key, or a row from before the
      creator was saved)."""
    if is_test:
        return STARTED_BY_USER if user_id is not None else STARTED_BY_EXTERNAL_USER
    if direction == "inbound":
        return STARTED_BY_EXTERNAL_USER
    return STARTED_BY_USER if user_id is not None else STARTED_BY_SYSTEM


def save_call_usage(
    *,
    usage_id: uuid.UUID,
    tenant_id: uuid.UUID,
    is_test: bool,
    direction: str,
    call_id: uuid.UUID | None,
    test_user_id: uuid.UUID | None,
    started_at: datetime,
    ended_at: datetime | None,
    agent_snapshot: dict[str, Any],
    items: list[dict[str, Any]],
    crosscheck_match: bool | None,
) -> bool:
    """Writes one call_usage row and its call_usage_items in one transaction. Blocking: the worker runs it in a thread.
    Returns True when saved, False when it failed (already logged). `call_id` is the Calls row for a real call and None for a test
    call; `test_user_id` is the person who started a test call (a real call's person is read from the call row)."""
    ended_at = ended_at or datetime.now(timezone.utc)
    db = SessionLocal()
    try:
        bind_session(db, tenant_id)
        contact_id = None
        user_id = None
        real_call_id = None
        if call_id is not None and not is_test:
            row = db.execute(select(Call.contact_id, Call.placed_by_user_id).where(Call.id == call_id)).first()
            if row is not None:  # the tenant filter on the session means another tenant's call is simply not found
                real_call_id = call_id
                contact_id, user_id = row[0], row[1]
        elif is_test:
            user_id = test_user_id
        if user_id is not None:
            owner_tenant = db.execute(select(User.tenant_id).where(User.id == user_id)).scalar()
            if owner_tenant != tenant_id:  # a deleted user, or one from another company: store no person rather than a wrong one
                user_id = None

        usage = CallUsage(
            id=usage_id,
            tenant_id=tenant_id,
            user_id=user_id,
            started_by=resolve_started_by(is_test=is_test, direction=direction, user_id=user_id),
            call_id=real_call_id,
            contact_id=contact_id,
            agent_id=agent_snapshot.get("agent_id"),
            is_test=is_test,
            direction=direction,
            started_at=started_at,
            ended_at=ended_at,
            duration_sec=max(0, int((ended_at - started_at).total_seconds())),
            llm_primary=agent_snapshot.get("llm_primary"),
            llm_fallback=agent_snapshot.get("llm_fallback"),
            stt_primary=agent_snapshot.get("stt_primary"),
            stt_fallback=agent_snapshot.get("stt_fallback"),
            tts_primary=agent_snapshot.get("tts_primary"),
            tts_fallback=agent_snapshot.get("tts_fallback"),
            crosscheck_match=crosscheck_match,
        )
        for item in items:
            usage.items.append(CallUsageItem(tenant_id=tenant_id, **item))
        db.add(usage)
        db.commit()
        logger.info("[call=%s] CALL_USAGE_SAVED started_by=%s items=%d", usage_id, usage.started_by, len(items))
        return True
    except Exception:
        logger.exception("[call=%s] CALL_USAGE_SAVE_FAILED", usage_id)
        try:
            db.rollback()
        except Exception:
            pass
        return False
    finally:
        db.close()

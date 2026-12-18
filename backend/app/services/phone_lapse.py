"""Detects a Vobiz-side lapse: a phone number this company still shows as active that Vobiz itself now reports
inactive or blocked (non-renewal, non-payment, a carrier-side block — anything that happened on Vobiz's own side, not
through this app). Never purges anything: the number is moved to its tenant's Telephony recycle bin (same as a
manual delete, including unregistering it from the carrier's LiveKit outbound trunk), with its own audit action
(`phone_number.vobiz_lapsed`, separate from `phone_number.deleted`) so a reviewer can always tell "the company
deleted this" apart from "Vobiz pulled this out from under us". A human still decides whether to restore it or
delete it for good — this never calls a Vobiz "release the number" endpoint, and never will: that stays Vobiz's and
the company's own billing decision.

Deliberately excludes STATE_VERIFICATION_REQUIRED (a brand-new number can show this for days while Vobiz's own KYC
review is pending — soft-deleting it on that signal alone would be a false positive, not a lapse): only
STATE_INACTIVE and STATE_BLOCKED count here (app/services/number_providers/base.py says what each state means).

Vobiz is one shared platform account, not per-tenant (see app/routers/phone_numbers.py::_number_taken's own comment),
so this runs the carrier's inventory check once and matches every tenant's rows against it locally — not once per
tenant."""

import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.phone_number import PhoneNumber
from app.services import audit
from app.services.livekit_inbound import unregister_outbound_number
from app.services.number_providers import NumberProviderError, get_provider
from app.services.number_providers.base import STATE_BLOCKED, STATE_INACTIVE

logger = logging.getLogger("phone_lapse")

LAPSED_STATES = (STATE_INACTIVE, STATE_BLOCKED)


def check_vobiz_lapses(db: Session) -> int:
    """Runs one Vobiz inventory check against every tenant's active Vobiz-provider numbers. Returns how many were
    soft-deleted. Synchronous — the Celery task body (app/tasks.py) calls this directly; it runs the one async Vobiz
    call (and the LiveKit unregister calls) itself, the same way app/services/number_status.py's own sync wrapper
    does for a plain route."""
    try:
        provider = get_provider("vobiz", db)
    except NumberProviderError:
        return 0  # not configured on this server: nothing to check

    try:
        statuses = asyncio.run(provider.number_statuses())
    except Exception:
        logger.exception("PHONE_LAPSE_CHECK_FAILED")
        return 0

    numbers = db.scalars(select(PhoneNumber).where(PhoneNumber.provider == "vobiz", PhoneNumber.deleted_at.is_(None))).all()
    lapsed = 0
    for phone in numbers:
        status = statuses.get(phone.number)
        if status is None or status.state not in LAPSED_STATES:
            continue
        phone.deleted_at = datetime.now(timezone.utc)
        audit.record(
            db,
            "phone_number.vobiz_lapsed",
            tenant_id=phone.tenant_id,
            actor_type="system",
            actor_label="Vobiz lapse check",
            entity_type="phone_number",
            entity_id=phone.id,
            details={"number": phone.number, "vobizState": status.state, "vobizMessage": status.message},
        )
        db.commit()
        try:
            asyncio.run(unregister_outbound_number(phone.provider, phone.number))
        except Exception:
            logger.exception("PHONE_LAPSE_UNREGISTER_FAILED number=%s", phone.number)  # already soft-deleted either way
        lapsed += 1
    return lapsed

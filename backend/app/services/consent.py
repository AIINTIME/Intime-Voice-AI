"""The business-user agreement ("Corporate / Business User Consent & Declaration").

Every signed-in person has to accept it before using the app, and can withdraw it from their profile; after a
withdrawal it is asked for again at the next sign-in. History lives in `user_consents` (append-only, see the model):
the newest row is the current state. Accepting an older text of the agreement (see CONSENT_VERSION) no longer counts
once the version is bumped.

The agreement is signed "on behalf of the organisation" by its authorised representative, which is the Admin. A User of
that organisation is therefore covered by the Admin's acceptance and is not shown the form: no row is written for them
(nothing is recorded in their name), and the cover lasts only while an active Admin of the same tenant has the current
version accepted. A User's own record always wins: if they withdraw, the form is asked for again at their next sign-in,
and when they accept it themselves their own acceptance counts."""

import logging
from dataclasses import dataclass
from datetime import datetime

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

from app.models.user import CONSENT_ACCEPTED, CONSENT_VERSION, CONSENT_WITHDRAWN, ROLE_ADMIN, ROLE_USER, User, UserConsent
from app.services.auth import utcnow

log = logging.getLogger("consent")


class ConsentStorageMissing(Exception):
    """The `user_consents` table isn't there yet (migration not applied)."""


@dataclass
class ConsentState:
    # False only while the table doesn't exist (migration not applied yet). Nothing is enforced then, so an
    # un-migrated database can't lock everyone out behind a screen that has nowhere to save.
    enabled: bool
    accepted: bool
    version: str  # the version that has to be accepted right now
    accepted_at: datetime | None = None
    withdrawn_at: datetime | None = None
    # From the person's last acceptance (kept after a withdrawal, to pre-fill the form when they accept again).
    organisation_name: str | None = None
    designation: str | None = None
    # True when this person has not signed it themselves and is covered by their organisation's Admin having accepted it.
    covered_by_organisation: bool = False


def _newest(db: Session, user_id, action: str | None = None) -> UserConsent | None:
    stmt = select(UserConsent).where(UserConsent.user_id == user_id)
    if action:
        stmt = stmt.where(UserConsent.action == action)
    return db.execute(stmt.order_by(UserConsent.created_at.desc()).limit(1)).scalar_one_or_none()


def _organisation_cover(db: Session, user: User | None) -> UserConsent | None:
    """The newest acceptance of the current version by an active Admin of this User's tenant, or None. Only a User (role
    `user`) can be covered: an Admin signs it for the organisation."""
    if user is None or user.role != ROLE_USER:
        return None
    admins = db.execute(select(User.id, User.is_active).where(User.tenant_id == user.tenant_id, User.role == ROLE_ADMIN)).all()
    best: UserConsent | None = None
    for admin_id, active in admins:
        if not active:  # filtered here, not in SQL: the same on PostgreSQL and on the SQLite the tests use
            continue
        latest = _newest(db, admin_id)
        if latest is not None and latest.action == CONSENT_ACCEPTED and latest.version == CONSENT_VERSION:
            if best is None or latest.created_at > best.created_at:
                best = latest
    return best


def current_state(db: Session, user_id, user: User | None = None) -> ConsentState:
    cover: UserConsent | None = None
    try:
        latest = _newest(db, user_id)
        last_accepted = latest if latest is not None and latest.action == CONSENT_ACCEPTED else _newest(db, user_id, CONSENT_ACCEPTED)
        own_accepted = latest is not None and latest.action == CONSENT_ACCEPTED and latest.version == CONSENT_VERSION
        withdrew = latest is not None and latest.action == CONSENT_WITHDRAWN
        if not own_accepted and not withdrew:  # never signed, or signed an older text: the organisation's acceptance can cover them
            cover = _organisation_cover(db, user if user is not None else db.get(User, user_id))
    except (ProgrammingError, OperationalError):
        db.rollback()  # the failed statement aborted the transaction
        log.warning("user_consents table is missing - run `alembic upgrade head`. Consent is not being enforced.")
        return ConsentState(enabled=False, accepted=False, version=CONSENT_VERSION)
    if cover is not None:
        return ConsentState(
            enabled=True,
            accepted=True,
            version=CONSENT_VERSION,
            accepted_at=cover.created_at,
            organisation_name=cover.organisation_name,
            covered_by_organisation=True,
        )
    accepted = latest is not None and latest.action == CONSENT_ACCEPTED and latest.version == CONSENT_VERSION
    return ConsentState(
        enabled=True,
        accepted=accepted,
        version=CONSENT_VERSION,
        accepted_at=latest.created_at if accepted else None,
        withdrawn_at=latest.created_at if latest is not None and latest.action == CONSENT_WITHDRAWN else None,
        organisation_name=last_accepted.organisation_name if last_accepted is not None else None,
        designation=last_accepted.designation if last_accepted is not None else None,
    )


def _record(db: Session, user: User, action: str, request: Request | None, organisation_name=None, designation=None) -> None:
    db.add(
        UserConsent(
            user_id=user.id,
            version=CONSENT_VERSION,
            action=action,
            organisation_name=organisation_name,
            designation=designation,
            email=user.email,
            ip=request.client.host if request and request.client else None,
            user_agent=((request.headers.get("user-agent") or "")[:300] or None) if request else None,
            created_at=utcnow(),  # set here (microseconds) rather than by the database, so "newest row" is unambiguous
        )
    )
    try:
        db.flush()
    except (ProgrammingError, OperationalError) as e:
        db.rollback()
        raise ConsentStorageMissing() from e


def accept(db: Session, user: User, organisation_name: str, designation: str, request: Request | None = None) -> None:
    """Records that this person accepts the current agreement on behalf of the organisation. Caller commits."""
    _record(db, user, CONSENT_ACCEPTED, request, organisation_name=organisation_name, designation=designation)


def withdraw(db: Session, user: User, request: Request | None = None) -> bool:
    """Withdraws consent. Returns False (and records nothing) if there was nothing to withdraw. Caller commits."""
    state = current_state(db, user.id, user)
    if not state.enabled:
        raise ConsentStorageMissing()
    if not state.accepted:
        return False
    _record(db, user, CONSENT_WITHDRAWN, request)
    return True

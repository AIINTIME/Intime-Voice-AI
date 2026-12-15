"""The business-user agreement ("Corporate / Business User Consent & Declaration").

The agreement is signed "on behalf of the organisation", so ONLY an Admin signs it and only an Admin can withdraw it.
Every Admin has to accept it before using the app; after a withdrawal it is asked for again at the next sign-in. History
lives in `consents` (append-only, see the model): an Admin's newest row is their current state. Accepting an older
text of the agreement (see CONSENT_VERSION) no longer counts once the version is bumped.

A User of the organisation never signs and never withdraws. A User is COVERED while an active Admin of the same tenant has
the current version accepted: no form, and nothing is recorded in their name. When that cover is missing (the Admin
withdrew, switched off, never accepted, or the version changed and has not been accepted again) the company's Users are
not allowed in at all: not to log in, not to refresh a session, and not to make any request, until an Admin accepts again.
A User's own old consent rows (from before this rule) stay as history and are ignored."""

import logging
from dataclasses import dataclass
from datetime import datetime

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

from app.models.user import CONSENT_ACCEPTED, CONSENT_VERSION, CONSENT_WITHDRAWN, ROLE_ADMIN, ROLE_USER, Consent, User
from app.services.auth import utcnow

log = logging.getLogger("consent")

# What a User is told when the company's Admin has not accepted the agreement (login, refresh and every request).
CONSENT_REQUIRED_MESSAGE = "Your organization's Admin has not accepted the agreement. Ask your Admin to accept it, then try again."


class ConsentStorageMissing(Exception):
    """The `consents` table isn't there yet (migration not applied)."""


class ConsentNotAllowed(Exception):
    """A User tried to accept or withdraw the agreement. Only an Admin can, for the organisation."""


@dataclass
class ConsentState:
    # False only while the table doesn't exist (migration not applied yet). Nothing is enforced then, so an
    # un-migrated database can't lock everyone out behind a screen that has nowhere to save.
    enabled: bool
    accepted: bool
    version: str  # the version that has to be accepted right now
    accepted_at: datetime | None = None
    withdrawn_at: datetime | None = None
    # From the Admin's last acceptance (kept after a withdrawal, to pre-fill the form when they accept again).
    organisation_name: str | None = None
    designation: str | None = None
    # A User who is covered by their organisation's Admin having accepted it.
    covered_by_organisation: bool = False
    # A User who is NOT covered: the company's Admin has to accept the agreement before this person can use the app.
    waiting_for_admin: bool = False


def _newest(db: Session, user_id, action: str | None = None) -> Consent | None:
    stmt = select(Consent).where(Consent.user_id == user_id)
    if action:
        stmt = stmt.where(Consent.action == action)
    return db.execute(stmt.order_by(Consent.created_at.desc()).limit(1)).scalar_one_or_none()


def _organisation_cover(db: Session, user: User | None) -> Consent | None:
    """The newest acceptance of the current version by an active Admin of this User's tenant, or None. Only a User (role
    `user`) can be covered: an Admin signs it for the organisation."""
    if user is None or user.role != ROLE_USER:
        return None
    admins = db.execute(select(User.id, User.is_active).where(User.tenant_id == user.tenant_id, User.role == ROLE_ADMIN)).all()
    best: Consent | None = None
    for admin_id, active in admins:
        if not active:  # filtered here, not in SQL: the same on PostgreSQL and on the SQLite the tests use
            continue
        latest = _newest(db, admin_id)
        if latest is not None and latest.action == CONSENT_ACCEPTED and latest.version == CONSENT_VERSION:
            if best is None or latest.created_at > best.created_at:
                best = latest
    return best


def _consent_table_exists(db: Session) -> bool:
    """False only while the `consents` table is missing (migration not applied). Looked at only when no cover was found,
    so the normal case costs nothing extra."""
    try:
        db.execute(select(Consent.id).limit(1)).first()
        return True
    except (ProgrammingError, OperationalError):
        db.rollback()  # the failed statement aborted the transaction
        return False


def organisation_consent_ok(db: Session, user: User) -> bool:
    """The light per-request check: may this person use the app as far as the agreement goes? True for an Admin (they are
    asked to sign it themselves, never refused here), for a User whose company's Admin has the current version accepted,
    and while consent is not set up at all (no table). False only for a User with no such Admin acceptance."""
    if user.role != ROLE_USER:
        return True
    try:
        if _organisation_cover(db, user) is not None:
            return True
    except (ProgrammingError, OperationalError):
        db.rollback()  # the failed statement aborted the transaction; consent is not set up, so nothing is enforced
        return True
    return not _consent_table_exists(db)  # no cover: refused, unless consent is not set up at all


def current_state(db: Session, user_id, user: User | None = None) -> ConsentState:
    if user is None:
        user = db.get(User, user_id)
    if user is not None and user.role == ROLE_USER:
        try:
            cover = _organisation_cover(db, user)
        except (ProgrammingError, OperationalError):
            db.rollback()
            log.warning("consents table is missing - run `alembic upgrade head`. Consent is not being enforced.")
            return ConsentState(enabled=False, accepted=False, version=CONSENT_VERSION)
        if cover is None:
            if not _consent_table_exists(db):
                log.warning("consents table is missing - run `alembic upgrade head`. Consent is not being enforced.")
                return ConsentState(enabled=False, accepted=False, version=CONSENT_VERSION)
            return ConsentState(enabled=True, accepted=False, version=CONSENT_VERSION, waiting_for_admin=True)
        return ConsentState(
            enabled=True,
            accepted=True,
            version=CONSENT_VERSION,
            accepted_at=cover.created_at,
            organisation_name=cover.organisation_name,
            covered_by_organisation=True,
        )

    # An Admin: their own newest record decides.
    try:
        latest = _newest(db, user_id)
        last_accepted = latest if latest is not None and latest.action == CONSENT_ACCEPTED else _newest(db, user_id, CONSENT_ACCEPTED)
    except (ProgrammingError, OperationalError):
        db.rollback()  # the failed statement aborted the transaction
        log.warning("consents table is missing - run `alembic upgrade head`. Consent is not being enforced.")
        return ConsentState(enabled=False, accepted=False, version=CONSENT_VERSION)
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
        Consent(
            user_id=user.id,
            tenant_id=user.tenant_id,  # the row says which company it belongs to (no database default, like every tenant table)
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
    """Records that this Admin accepts the current agreement on behalf of the organisation. Caller commits. A User cannot."""
    if user.role == ROLE_USER:
        raise ConsentNotAllowed()
    _record(db, user, CONSENT_ACCEPTED, request, organisation_name=organisation_name, designation=designation)


def withdraw(db: Session, user: User, request: Request | None = None) -> bool:
    """Withdraws consent. Returns False (and records nothing) if there was nothing to withdraw. Caller commits. A User
    cannot: only the Admin who accepted it for the organisation can take it back."""
    if user.role == ROLE_USER:
        raise ConsentNotAllowed()
    state = current_state(db, user.id, user)
    if not state.enabled:
        raise ConsentStorageMissing()
    if not state.accepted:
        return False
    _record(db, user, CONSENT_WITHDRAWN, request)
    return True

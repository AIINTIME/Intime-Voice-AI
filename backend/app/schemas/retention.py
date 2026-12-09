from datetime import datetime

from app.schemas.base import CamelModel


class RetentionOut(CamelModel):
    """The company's retention choice (Settings > Personalization). `available` is false while the database migration is not applied
    (the card then says so and cannot save). `can_change` is true only for an Admin with Edit on Personalization."""

    available: bool = True
    tools_consent: bool = False
    kb_consent: bool = False
    tools_consent_updated_at: datetime | None = None
    kb_consent_updated_at: datetime | None = None
    can_change: bool = False
    # Who gave each box's consent and on which wording. Only returned to an Admin who can change the setting. The IP and browser are
    # stored with the proof but never returned.
    tools_consent_by: str | None = None
    tools_consent_version: str | None = None
    kb_consent_by: str | None = None
    kb_consent_version: str | None = None


class RetentionConsentIn(CamelModel):
    """The consent form: shown when a box is turned on. `version` is the wording the person saw (RETENTION_CONSENT_VERSION)."""

    organisation_name: str = ""
    designation: str = ""
    agree: bool = False
    version: str = ""


class RetentionIn(CamelModel):
    tools_consent: bool
    kb_consent: bool
    # Must be true when unchecking a box would delete purged items for good (the server answers 409 with the numbers first).
    confirm_delete: bool = False
    # Required when a box goes from off (or never set) to on. Ignored otherwise.
    consent: RetentionConsentIn | None = None

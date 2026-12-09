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


class RetentionIn(CamelModel):
    tools_consent: bool
    kb_consent: bool
    # Must be true when unchecking a box would delete purged items for good (the server answers 409 with the numbers first).
    confirm_delete: bool = False

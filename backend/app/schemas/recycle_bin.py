from datetime import datetime

from app.schemas.base import CamelModel


class RecycleBinKindOut(CamelModel):
    enabled: bool = True
    updated_at: datetime | None = None


class RecycleBinSettingsOut(CamelModel):
    """Settings > Recycle Bin. `available` is false while the database migration is not applied (every kind then
    reads as on and cannot be changed). `can_change` is true only for an Admin with Edit on Data Compliance."""

    available: bool = True
    can_change: bool = False
    agent: RecycleBinKindOut = RecycleBinKindOut()
    telephony: RecycleBinKindOut = RecycleBinKindOut()
    tools: RecycleBinKindOut = RecycleBinKindOut()
    kb: RecycleBinKindOut = RecycleBinKindOut()
    contact: RecycleBinKindOut = RecycleBinKindOut()


class RecycleBinSettingsIn(CamelModel):
    """Every field is required: the screen always shows and saves all five kinds together.

    Turning a kind off purges everything currently in that kind's recycle bin, for good. If there is anything to
    lose, the save is refused with a 409 (code "recycle_bin_confirm_required", one count per kind) unless `confirm`
    is true — the screen shows the counts first."""

    agent: bool
    telephony: bool
    tools: bool
    kb: bool
    contact: bool
    confirm: bool = False

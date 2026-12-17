"""Carrier adapters behind the Telephony page's "Buy Phone Numbers" pop-up.

Which carriers are enabled, and their credentials, come from the Super Admin's `sa_telephony_providers` table
(app/services/telephony_resolver.py) - a carrier is enabled only while its row there is switched on. There is no env var or
"all"/comma-list setting any more: adding a carrier means adding an adapter module, one line in PROVIDERS below, and a row for
it on the Super Admin's Telephony Providers screen - nothing in the router or the UI changes.
"""

from sqlalchemy.orm import Session

from app.services import telephony_resolver
from app.services.number_providers.avoxi import AvoxiProvider
from app.services.number_providers.base import NumberProvider, NumberProviderError
from app.services.number_providers.telnyx import TelnyxProvider
from app.services.number_providers.twilio import TwilioProvider
from app.services.number_providers.vobiz import VobizProvider

PROVIDERS: dict[str, type[NumberProvider]] = {
    VobizProvider.key: VobizProvider,
    TwilioProvider.key: TwilioProvider,
    AvoxiProvider.key: AvoxiProvider,
    TelnyxProvider.key: TelnyxProvider,
}


def _instantiate(key: str, db: Session | None) -> NumberProvider:
    creds = telephony_resolver.provider_credentials(db, key) if db is not None else telephony_resolver.provider_credentials_standalone(key)
    return PROVIDERS[key](creds)


def enabled_provider_keys(db: Session | None = None) -> list[str]:
    """Carrier keys switched on in the Super Admin's Telephony Providers screen, in their saved sort order."""
    keys = telephony_resolver.active_provider_keys(db) if db is not None else telephony_resolver.active_provider_keys_standalone()
    return [k for k in keys if k in PROVIDERS]


def get_enabled_providers(db: Session | None = None) -> list[NumberProvider]:
    return [_instantiate(key, db) for key in enabled_provider_keys(db)]


def get_provider(key: str, db: Session | None = None) -> NumberProvider:
    """One enabled carrier by key (used to buy from the carrier the user picked)."""
    k = (key or "").strip().lower()
    if k not in PROVIDERS:
        raise NumberProviderError(f"'{key}' isn't a supported number provider. Supported: {', '.join(sorted(PROVIDERS))}.")
    if k not in enabled_provider_keys(db):
        raise NumberProviderError(f"'{key}' isn't an enabled number provider.")
    return _instantiate(k, db)


def get_active_provider(db: Session | None = None) -> NumberProvider:
    """First enabled carrier — kept for callers that still expect a single one."""
    providers = get_enabled_providers(db)
    if not providers:
        raise NumberProviderError("No number provider is enabled. Switch one on in the Super Admin's Telephony Providers screen.")
    return providers[0]

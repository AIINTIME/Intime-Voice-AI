"""Carrier adapters behind the Telephony page's "Buy Phone Numbers" pop-up.

`get_enabled_providers()` decides which carriers the pop-up talks to, from the NUMBER_PROVIDER setting
(later from whatever the Admin page stores): "all" (the default, also an empty value), a comma list
such as "vobiz,twilio", or a single key. Adding a carrier means adding an adapter module and one line
in PROVIDERS.
"""

from app.config import settings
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


def enabled_provider_keys(value: str | None = None) -> list[str]:
    """Carrier keys named by NUMBER_PROVIDER, in the order given ("all"/empty = every carrier)."""
    raw = settings.number_provider if value is None else value
    parts = [p.strip().lower() for p in (raw or "").split(",") if p.strip()]
    if not parts or "all" in parts:
        return list(PROVIDERS)
    unknown = [p for p in parts if p not in PROVIDERS]
    if unknown:
        raise NumberProviderError(
            f"Unknown number provider '{', '.join(unknown)}'. Supported: all, {', '.join(sorted(PROVIDERS))}."
        )
    return list(dict.fromkeys(parts))


def get_enabled_providers() -> list[NumberProvider]:
    return [PROVIDERS[key]() for key in enabled_provider_keys()]


def get_provider(key: str) -> NumberProvider:
    """One enabled carrier by key (used to buy from the carrier the user picked)."""
    k = (key or "").strip().lower()
    if k not in enabled_provider_keys():
        raise NumberProviderError(f"'{key}' isn't an enabled number provider.")
    return PROVIDERS[k]()


def get_active_provider() -> NumberProvider:
    """First enabled carrier — kept for callers that still expect a single one."""
    return get_enabled_providers()[0]

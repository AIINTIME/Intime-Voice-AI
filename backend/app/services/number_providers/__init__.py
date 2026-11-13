"""Carrier adapters behind the Telephony page's "Buy Phone Numbers" pop-up.

`get_active_provider()` is the single place that decides which carrier the pop-up talks to — today
from the NUMBER_PROVIDER setting, later from whatever the Admin page stores. Adding a carrier means
adding an adapter module and one line in PROVIDERS.
"""

from app.config import settings
from app.services.number_providers.avoxi import AvoxiProvider
from app.services.number_providers.base import NumberProvider, NumberProviderError
from app.services.number_providers.twilio import TwilioProvider
from app.services.number_providers.vobiz import VobizProvider

PROVIDERS: dict[str, type[NumberProvider]] = {
    VobizProvider.key: VobizProvider,
    TwilioProvider.key: TwilioProvider,
    AvoxiProvider.key: AvoxiProvider,
}


def get_active_provider() -> NumberProvider:
    key = (settings.number_provider or "").strip().lower()
    provider_cls = PROVIDERS.get(key)
    if provider_cls is None:
        raise NumberProviderError(
            f"Unknown number provider '{settings.number_provider}'. Supported: {', '.join(sorted(PROVIDERS))}."
        )
    return provider_cls()

"""Whether a number this account owns can actually make calls, as the carrier itself says it (see NumberProvider.number_statuses).

Carrier-neutral: it asks every configured carrier and reads only the shared states. A number is reported only when its
carrier says it is NOT ready (verification pending, blocked, inactive). Everything else, including a carrier that has no
mapping yet, an unreachable carrier and an unknown number, is "fine" here: this must never stop a call that could work.
The carrier answers are cached for a minute so the Telephony page and campaign starts do not hit the carrier each time.
"""

import asyncio
import logging
import time

from app.services.number_providers import get_enabled_providers
from app.services.number_providers.base import BLOCKING_STATES, NumberStatus

logger = logging.getLogger("number_status")

CACHE_SECONDS = 60.0
_cache: dict[str, tuple[float, dict[str, NumberStatus]]] = {}  # carrier key -> (expires at, statuses)


def clear_cache() -> None:
    _cache.clear()


async def _carrier_statuses(provider) -> dict[str, NumberStatus]:
    hit = _cache.get(provider.key)
    now = time.monotonic()
    if hit and hit[0] > now:
        return hit[1]
    statuses = await provider.number_statuses()
    _cache[provider.key] = (now + CACHE_SECONDS, statuses)
    return statuses


async def blocking_statuses(numbers: list[str], *, fresh: bool = False) -> dict[str, NumberStatus]:
    """Only the numbers (from `numbers`) that their carrier says cannot make calls, keyed by number. Never raises."""
    wanted = set(numbers)
    if not wanted:
        return {}
    if fresh:
        clear_cache()
    try:
        providers = [p for p in get_enabled_providers() if not p.missing_config()]
    except Exception:
        logger.exception("NUMBER_STATUS_PROVIDERS_FAILED")
        return {}
    results = await asyncio.gather(*(_carrier_statuses(p) for p in providers), return_exceptions=True)
    out: dict[str, NumberStatus] = {}
    for provider, res in zip(providers, results):
        if isinstance(res, BaseException):
            logger.warning("NUMBER_STATUS_FAILED provider=%s error=%r", provider.key, res)
            continue
        for number, status in res.items():
            if number in wanted and status.state in BLOCKING_STATES:
                out[number] = status
    return out


def blocking_status_sync(number: str) -> NumberStatus | None:
    """For plain (sync) routes, which run in a worker thread. None when the number is fine or nothing is known."""
    try:
        return asyncio.run(blocking_statuses([number])).get(number)
    except Exception:
        logger.exception("NUMBER_STATUS_CHECK_FAILED")
        return None

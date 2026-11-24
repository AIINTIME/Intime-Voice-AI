"""How often one address may start a company sign-up. Public sign-up creates a company (and an Admin account), so it is
limited per client address to keep one source from filling the table with junk.

In memory and per process: with several workers each keeps its own count, so the real limit is the number below times the
number of workers. That is enough to stop casual abuse; a shared store (Redis) would make it exact."""

import threading
import time

_LIMITS = [(5, 60 * 60), (15, 24 * 60 * 60)]  # at most 5 sign-ups an hour and 15 a day from one address
_hits: dict[str, list[float]] = {}
_lock = threading.Lock()


def check_and_record(ip: str, now: float | None = None) -> str | None:
    """A message to show if this address has used up its allowance (nothing is recorded then), else records the attempt
    and returns None."""
    now = time.time() if now is None else now
    with _lock:
        hits = _hits.get(ip, [])
        if any(sum(1 for t in hits if now - t < window) >= maximum for maximum, window in _LIMITS):
            return "Too many sign-up attempts from this address. Please try again later."
        longest = max(window for _, window in _LIMITS)
        _hits[ip] = [t for t in hits if now - t < longest] + [now]
    return None


def reset() -> None:
    """For tests."""
    with _lock:
        _hits.clear()

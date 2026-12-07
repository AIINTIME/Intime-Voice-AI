"""How many wrong passwords one account may absorb before login is paused for it — brute-force /
credential-stuffing protection for POST /api/auth/login, which (unlike sign-up, see
signup_limits.py) had no limit of any kind.

Keyed mainly on the normalized email, not the client address: the realistic attack here is a
scripted run of password guesses against one known account, and an address-only limit is trivially
dodged by rotating IPs. A looser per-address cap is layered on top mainly to blunt one source
hammering many different accounts.

In memory and per process, same known limitation as signup_limits.py: enough to stop casual/
scripted abuse, not a distributed attack; a shared store (Redis) would make it exact across
workers."""

import threading
import time

EMAIL_LIMIT = (8, 15 * 60)  # 8 failed attempts / 15 min pauses login for that account
IP_LIMIT = (30, 15 * 60)  # 30 failed attempts / 15 min from one address, across any accounts it tried
# Forgot-password is a different abuse shape: the email may not even exist, so there's no account to
# key on — an unthrottled version would let one address queue reset emails to arbitrary people's inboxes.
FORGOT_PASSWORD_IP_LIMIT = (5, 60 * 60)  # 5 requests / hour from one address, regardless of which email(s)

_email_hits: dict[str, list[float]] = {}
_ip_hits: dict[str, list[float]] = {}
_forgot_password_hits: dict[str, list[float]] = {}
_lock = threading.Lock()


def _blocked(hits: list[float], now: float, limit: tuple[int, int]) -> bool:
    maximum, window = limit
    return sum(1 for t in hits if now - t < window) >= maximum


def check_allowed(email: str, ip: str, now: float | None = None) -> str | None:
    """A message to show if this email or this address has used up its allowance, else None. Records
    nothing itself — call record_failure() once the password actually turns out wrong, so a correct
    login on the first try never costs this account anything."""
    now = time.time() if now is None else now
    with _lock:
        if _blocked(_email_hits.get(email, []), now, EMAIL_LIMIT):
            return "Too many failed attempts for this account. Please try again later."
        if _blocked(_ip_hits.get(ip, []), now, IP_LIMIT):
            return "Too many failed attempts from this address. Please try again later."
    return None


def record_failure(email: str, ip: str, now: float | None = None) -> None:
    now = time.time() if now is None else now
    with _lock:
        for store, key, limit in ((_email_hits, email, EMAIL_LIMIT), (_ip_hits, ip, IP_LIMIT)):
            hits = store.get(key, [])
            store[key] = [t for t in hits if now - t < limit[1]] + [now]


def record_success(email: str) -> None:
    """A correct login clears that email's own counter — not the IP's; a shared office address
    shouldn't get wiped by one person's successful login."""
    with _lock:
        _email_hits.pop(email, None)


def check_forgot_password_allowed(ip: str, now: float | None = None) -> str | None:
    now = time.time() if now is None else now
    with _lock:
        if _blocked(_forgot_password_hits.get(ip, []), now, FORGOT_PASSWORD_IP_LIMIT):
            return "Too many requests from this address. Please try again later."
    return None


def record_forgot_password_attempt(ip: str, now: float | None = None) -> None:
    now = time.time() if now is None else now
    with _lock:
        hits = _forgot_password_hits.get(ip, [])
        _forgot_password_hits[ip] = [t for t in hits if now - t < FORGOT_PASSWORD_IP_LIMIT[1]] + [now]


def reset() -> None:
    """For tests."""
    with _lock:
        _email_hits.clear()
        _ip_hits.clear()
        _forgot_password_hits.clear()

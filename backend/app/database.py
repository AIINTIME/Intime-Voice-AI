import json
import logging
import socket
import urllib.request

from sqlalchemy import create_engine
from sqlalchemy.engine.url import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings

logger = logging.getLogger("database")


def _connect_args_forcing_ipv4(database_url: str) -> dict:
    """The database host resolves to both an IPv4 and an IPv6 address, and this deployment's
    Docker network has no real outbound IPv6 route, so an IPv6 connection attempt fails.

    Two earlier fixes, both confirmed NOT to work in production (2026-09-27), for real, concrete
    reasons — not superseded speculatively:
      1. `sysctls: net.ipv6.conf.all.disable_ipv6=1` in docker-compose.yml stops the OS from having
         a local IPv6 address to connect *from*, but does nothing about which address gets tried
         to connect *to* — it only changed the error from "Network is unreachable" to "Cannot
         assign requested address" (no local address to bind), never causing a fallback to IPv4.
      2. Monkey-patching `socket.getaddrinfo` to force AF_INET had zero effect, because psycopg
         (v3) connects via libpq, the C PostgreSQL client library — libpq performs its own DNS
         resolution internally and never calls back into Python's `socket` module, so a
         Python-level patch can't influence it at all. Confirmed by the identical IPv6 address and
         error persisting unchanged after that patch was deployed.

    The fix that actually works: resolve the hostname to its real IPv4 address ourselves (using
    Python's socket module, which — unlike libpq — DOES respect a plain AF_INET request), and pass
    it as libpq's own `hostaddr` connection parameter. `hostaddr` tells libpq to skip its own DNS
    resolution and connect to that literal IP; `host` is left as the original hostname (untouched
    in the URL) so libpq still uses it for TLS certificate/SNI verification — this dual
    host+hostaddr pattern is libpq's own documented mechanism for exactly this situation (skip
    resolution, keep hostname-based TLS verification), not a workaround bolted on top of it.

    Resolved once at process startup, not per-connection — acceptable here since Neon's pooler
    endpoint is stable for the lifetime of one deployed container, and every real entry point that
    talks to the database (the FastAPI app, the LiveKit worker, alembic) is a fresh process."""
    url = make_url(database_url)
    if not url.host:
        return {}
    try:
        ipv4 = socket.getaddrinfo(url.host, url.port or 5432, socket.AF_INET)[0][4][0]
    except OSError:
        ipv4 = _resolve_ipv4_over_https(url.host)
        if not ipv4:
            logger.exception("DATABASE_IPV4_RESOLUTION_FAILED host=%s — connecting without a forced hostaddr", url.host)
            return {}
        logger.warning("DATABASE_SYSTEM_DNS_FAILED host=%s — resolved via DNS-over-HTTPS instead", url.host)
    logger.info("DATABASE_FORCING_IPV4 host=%s -> hostaddr=%s", url.host, ipv4)
    return {"hostaddr": ipv4}


def _resolve_ipv4_over_https(host: str) -> str | None:
    """Fallback for when the machine's own DNS server refuses to answer for the database host.
    Some home/ISP routers (seen 2026-10-27 on a Jio router) return REFUSED for *.neon.tech while
    resolving everything else, which makes every request fail with "nodename nor servname
    provided". Asking Cloudflare's public resolver over HTTPS gets the real address; libpq still
    verifies TLS against the original hostname because only `hostaddr` is overridden."""
    req = urllib.request.Request(
        f"https://1.1.1.1/dns-query?name={host}&type=A",
        headers={"accept": "application/dns-json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            answers = json.load(resp).get("Answer", [])
    except (OSError, ValueError):
        return None
    return next((a["data"] for a in answers if a.get("type") == 1), None)


engine = create_engine(settings.database_url, pool_pre_ping=True, connect_args=_connect_args_forcing_ipv4(settings.database_url))
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

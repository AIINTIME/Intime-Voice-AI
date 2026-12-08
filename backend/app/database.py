import json
import logging
import socket
import threading
import urllib.request

from sqlalchemy import create_engine, text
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


def _keepalive_connect_args() -> dict:
    """libpq TCP keepalive parameters: a firewall or NAT between the worker and the database can silently drop a connection
    that sits idle (a warmed pool waiting for a call is exactly that). Probing every 30 s keeps it alive, and a dead peer
    is noticed in about 60 s instead of hanging. Off with DB_TCP_KEEPALIVES_ENABLED=false."""
    if not settings.db_tcp_keepalives_enabled:
        return {}
    return {"keepalives": 1, "keepalives_idle": 30, "keepalives_interval": 10, "keepalives_count": 3}


def _engine_options(database_url: str) -> dict:
    """create_engine keyword arguments from settings. Pool sizing and recycling only apply to PostgreSQL (the only real
    backend); any other URL keeps SQLAlchemy's own defaults so a different pool class never rejects these arguments."""
    options: dict = {"pool_pre_ping": True}
    url = make_url(database_url)
    if not url.get_backend_name().startswith("postgresql"):
        return options
    options["connect_args"] = {**_connect_args_forcing_ipv4(database_url), **_keepalive_connect_args()}
    options["pool_size"] = settings.db_pool_size
    options["max_overflow"] = settings.db_pool_max_overflow
    options["pool_timeout"] = settings.db_pool_timeout_s
    if settings.db_pool_recycle_s > 0:
        options["pool_recycle"] = settings.db_pool_recycle_s
    return options


engine = create_engine(settings.database_url, **_engine_options(settings.database_url))
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def warm_connections(count: int | None = None) -> int:
    """Opens `count` connections at once and returns them to the pool, so the first real call finds them ready instead of
    paying a new TLS + login round trip (measured 0.83 s to RDS Mumbai). All of them are held together on purpose: opening
    one after another would just reuse the same connection. Each one runs SELECT 1, and pool_pre_ping replaces a dead one.
    Never raises: returns how many were warmed (0 on any failure) so a database outage at start-up cannot stop a worker."""
    wanted = settings.db_warmup_connections if count is None else count
    held = []
    try:
        for _ in range(max(0, wanted)):
            conn = engine.connect()
            held.append(conn)
            conn.execute(text("SELECT 1"))
        return len(held)
    except Exception:
        logger.exception("DATABASE_WARMUP_FAILED warmed=%d wanted=%d — the first call will open its own connection", len(held), wanted)
        return 0
    finally:
        for conn in held:
            try:
                conn.close()  # back to the pool, still open
            except Exception:
                pass


_keepwarm_thread: threading.Thread | None = None
_keepwarm_stop = threading.Event()


def start_keepwarm_thread(interval_s: float | None = None, count: int | None = None) -> bool:
    """Starts one daemon thread that re-warms the pool every `interval_s` seconds while the process sits idle, so an idle
    worker's connections do not go stale between calls. Safe to call twice (a second call does nothing). A daemon thread
    needs no event loop and ends with the process. Returns True when a thread was started."""
    global _keepwarm_thread
    interval = settings.db_keepwarm_interval_s if interval_s is None else interval_s
    if interval <= 0 or (_keepwarm_thread is not None and _keepwarm_thread.is_alive()):
        return False
    _keepwarm_stop.clear()

    def _loop() -> None:
        while not _keepwarm_stop.wait(interval):
            warm_connections(count)

    _keepwarm_thread = threading.Thread(target=_loop, name="db-keepwarm", daemon=True)
    _keepwarm_thread.start()
    return True


def stop_keepwarm_thread() -> None:
    _keepwarm_stop.set()


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

"""MCP tool groups and connection tokens — shared by the MCP server and the Developers → MCP page's API."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.mcp_connection import McpConnection

# key -> (label, description). Each connection is granted a subset of these; the default is none
# (secure by default — MCP hands personal data to AI clients).
GROUPS: dict[str, tuple[str, str]] = {
    "calls": ("Calls Data", "Query call records and dispositions; read one call's transcript."),
    "contacts": ("Contacts Data", "Query contact records, consent status and DND state."),
    "campaigns": ("Scheduled Calls", "Read scheduled outbound calls. (Starting calls isn't available yet.)"),
    "agents": ("Agent / Regression Data", "Query agents and their status, and regression test results."),
    "compliance": ("Compliance Reports", "List calls that carry QA breach tags."),
}

TOKEN_PREFIX = "vops_mcp_"
VISIBLE_CHARS = 4
LAST_USED_THROTTLE = timedelta(seconds=60)


def generate_token() -> str:
    return TOKEN_PREFIX + secrets.token_urlsafe(32)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def visible_prefix(raw: str) -> str:
    return raw[: len(TOKEN_PREFIX) + VISIBLE_CHARS]


def valid_groups(values) -> list[str]:
    """Only known group keys, de-duplicated, in catalog order."""
    wanted = set(values or [])
    return [k for k in GROUPS if k in wanted]


def find_active_connection(db: Session, raw: str) -> McpConnection | None:
    """The non-revoked connection whose token is `raw`, or None. Looked up by hash (unique index)."""
    return db.scalar(
        select(McpConnection).where(McpConnection.token_hash == hash_token(raw), McpConnection.revoked_at.is_(None))
    )


def find_connection(db: Session, raw: str) -> McpConnection | None:
    """The connection whose token is `raw` in ANY state (revoked or not), or None. Used only to know whose refused call this
    was, so the refusal is recorded under the right company."""
    return db.scalar(select(McpConnection).where(McpConnection.token_hash == hash_token(raw)))


def touch_last_used(conn: McpConnection) -> None:
    """Stamp last_used_at, at most once a minute per connection (caller commits)."""
    now = datetime.now(timezone.utc)
    if conn.last_used_at is None or now - conn.last_used_at > LAST_USED_THROTTLE:
        conn.last_used_at = now

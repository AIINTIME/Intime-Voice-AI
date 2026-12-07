"""The VoiceOps MCP server — lets AI assistants (Claude Code, Antigravity, ...) read platform data through
the Model Context Protocol, over streamable HTTP at `/mcp`.

Safety model:
  * Every request must carry `Authorization: Bearer <token>` of a named connection (created in Developers →
    MCP; only the token's hash is stored). No connection = nobody gets in; revoked = out immediately.
  * Tools are READ-ONLY and grouped; each connection is allowed only the groups an administrator ticked, and
    the check happens here on the server on every call (hiding a switch in the UI would not be enough).
    A new connection starts with NO groups.
  * Results are capped, and transcripts are only included when a tool is asked for them explicitly.
  * Each tool call is written to the audit log with the connecting client's name.
"""

import asyncio
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.mcp_server.groups import find_active_connection, find_connection, touch_last_used, valid_groups
from app.services import public_data
from app.services.api_keys import write_audit
from app.tenant_guard import bind_session

logger = logging.getLogger("mcp_server")

MAX_RESULTS = 50

mcp = FastMCP(
    "voiceops",
    instructions=(
        "Read-only access to a VoiceOps voice-AI platform: calls, contacts, agents, regression runs, QA breach-tagged "
        "calls and scheduled outbound calls. Each tool group can be switched off by the administrator; if a tool "
        "says its group is disabled, tell the user to enable it in Developers → MCP."
    ),
    # We authenticate every request with a bearer token ourselves (see McpTokenAuth), so the SDK's
    # Host-header allow-list for localhost isn't needed — and would reject the real public hostname.
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
)


def _uuid(value: str, what: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except ValueError as e:
        raise ValueError(f"'{value}' isn't a valid {what} id") from e


def _client_label(ctx: Context | None) -> str:
    """Who is calling: the MCP client's own name/version from the initialize handshake when available."""
    try:
        info = ctx.session.client_params.clientInfo  # type: ignore[union-attr]
        if info and info.name:
            return f"{info.name} {info.version}".strip() if getattr(info, "version", None) else info.name
    except Exception:
        pass
    try:
        agent = ctx.request_context.request.headers.get("user-agent")  # type: ignore[union-attr]
        if agent:
            return agent[:80]
    except Exception:
        pass
    return "Unknown MCP client"


def _bearer_token(ctx: Context | None) -> str:
    """The bearer token of the HTTP request carrying this tool call ('' if it can't be found)."""
    try:
        header = ctx.request_context.request.headers.get("authorization", "")  # type: ignore[union-attr]
    except Exception:
        return ""
    scheme, _, token = header.partition(" ")
    return token.strip() if scheme.lower() == "bearer" else ""


async def _run(group: str, tool: str, ctx: Context | None, fn: Callable[[Session], dict]) -> dict[str, Any]:
    """Runs one tool: re-checks the caller's connection on EVERY call (so a revoke or a group change in the UI
    applies at once, even to an already-open session), refuses if its group isn't allowed for that connection,
    runs `fn` off the event loop, and audits the outcome under "<connection> · <client>"."""
    client = _client_label(ctx)
    token = _bearer_token(ctx)

    def work() -> dict[str, Any]:
        db = SessionLocal()
        try:
            conn = find_active_connection(db, token) if token else None
            if conn is None:
                # A refused call is recorded under the company the token belonged to (a revoked connection). A token nobody
                # ever issued belongs to no company, so there is no company to file a row under: it is only logged.
                owner = find_connection(db, token) if token else None
                if owner is not None:
                    bind_session(db, owner.tenant_id)
                    write_audit(db, actor_type="mcp", actor_id=str(owner.id), label=f"{owner.name} · {client}", action=tool, status="denied", detail="connection revoked")
                    db.commit()
                else:
                    logger.warning("MCP_UNKNOWN_TOKEN client=%s tool=%s", client, tool)
                raise ValueError("This MCP connection is no longer valid. Create a new one in Developers → MCP.")
            bind_session(db, conn.tenant_id)  # the tool reads only this connection's tenant (app/tenant_guard.py)
            label = f"{conn.name} · {client}"
            actor_id = str(conn.id)
            touch_last_used(conn)
            if group not in valid_groups(conn.groups):
                write_audit(db, actor_type="mcp", actor_id=actor_id, label=label, action=tool, status="denied", detail=f"group '{group}' is not allowed for this connection")
                db.commit()
                raise ValueError(f"The '{group}' tool group isn't enabled for the '{conn.name}' connection. Ask an administrator to enable it in Developers → MCP.")
            try:
                result = fn(db)
            except Exception as e:
                db.rollback()
                write_audit(db, actor_type="mcp", actor_id=actor_id, label=label, action=tool, status="error", detail=str(e)[:200])
                db.commit()
                raise
            write_audit(db, actor_type="mcp", actor_id=actor_id, label=label, action=tool)
            db.commit()
            return result
        finally:
            db.close()

    return await asyncio.to_thread(work)


# ------------------------------------------------------------------------------------------ calls


@mcp.tool()
async def list_calls(
    ctx: Context,
    limit: int = 20,
    direction: str | None = None,
    disposition: str | None = None,
    since_days: int | None = None,
) -> dict[str, Any]:
    """List recent calls, newest first. `direction` is 'inbound' or 'outbound'; `disposition` e.g. 'completed',
    'failed', 'Qualified Lead'; `since_days` limits to the last N days. Transcripts are not included — use get_call."""
    since = datetime.now(timezone.utc) - timedelta(days=since_days) if since_days else None

    def fn(db: Session) -> dict[str, Any]:
        rows, total = public_data.list_calls(db, limit=min(limit, MAX_RESULTS), direction=direction, disposition=disposition, since=since)
        return {"calls": rows, "total": total}

    return await _run("calls", "list_calls", ctx, fn)


@mcp.tool()
async def get_call(ctx: Context, call_id: str, include_transcript: bool = False) -> dict[str, Any]:
    """Get one call by id. Set include_transcript=true to also return what was said (personal data — only when needed)."""
    def fn(db: Session) -> dict[str, Any]:
        # Parsed inside fn so a malformed id is still an audited (error) tool call, not a silent one.
        cid = _uuid(call_id, "call")
        call = public_data.get_call(db, cid, include_transcript=include_transcript, include_recording=False)
        if call is None:
            raise ValueError("Call not found")
        return call

    return await _run("calls", "get_call", ctx, fn)


# ---------------------------------------------------------------------------------------- contacts


@mcp.tool()
async def search_contacts(ctx: Context, query: str = "", limit: int = 20) -> dict[str, Any]:
    """Search contacts by name, phone or email (empty query lists the newest)."""

    def fn(db: Session) -> dict[str, Any]:
        rows, total = public_data.list_contacts(db, limit=min(limit, MAX_RESULTS), search=query)
        return {"contacts": rows, "total": total}

    return await _run("contacts", "search_contacts", ctx, fn)


@mcp.tool()
async def get_contact(ctx: Context, contact_id: str) -> dict[str, Any]:
    """Get one contact by id, including consent and Do-Not-Disturb status."""
    def fn(db: Session) -> dict[str, Any]:
        cid = _uuid(contact_id, "contact")
        contact = public_data.get_contact(db, cid)
        if contact is None:
            raise ValueError("Contact not found")
        return contact

    return await _run("contacts", "get_contact", ctx, fn)


# ------------------------------------------------------------------------------------------ agents


@mcp.tool()
async def list_agents(ctx: Context, status: str | None = None) -> dict[str, Any]:
    """List agents (name, type, status, languages). `status` is 'draft', 'active' or 'paused'. Prompts and
    provider settings are never returned."""

    def fn(db: Session) -> dict[str, Any]:
        rows, total = public_data.list_agents(db, status=status, limit=MAX_RESULTS)
        return {"agents": rows, "total": total}

    return await _run("agents", "list_agents", ctx, fn)


@mcp.tool()
async def get_agent(ctx: Context, agent_id: str) -> dict[str, Any]:
    """Get one agent by id."""
    def fn(db: Session) -> dict[str, Any]:
        aid = _uuid(agent_id, "agent")
        agent = public_data.get_agent(db, aid)
        if agent is None:
            raise ValueError("Agent not found")
        return agent

    return await _run("agents", "get_agent", ctx, fn)


@mcp.tool()
async def list_regression_runs(ctx: Context, agent_id: str | None = None, limit: int = 10) -> dict[str, Any]:
    """Recent regression-test runs (pass/fail counts), optionally for one agent."""
    def fn(db: Session) -> dict[str, Any]:
        aid = _uuid(agent_id, "agent") if agent_id else None
        return {"runs": public_data.list_regression_runs(db, agent_id=aid, limit=min(limit, MAX_RESULTS))}

    return await _run("agents", "list_regression_runs", ctx, fn)


# -------------------------------------------------------------------------------------- compliance


@mcp.tool()
async def list_breaches(ctx: Context, tag: str | None = None, limit: int = 20) -> dict[str, Any]:
    """Calls carrying QA breach tags, newest first. Optionally filter by one tag."""

    def fn(db: Session) -> dict[str, Any]:
        rows, total = public_data.list_calls(db, limit=min(limit, MAX_RESULTS), breached_only=True, tag=tag)
        return {"calls": rows, "total": total}

    return await _run("compliance", "list_breaches", ctx, fn)


# ------------------------------------------------------------------------------------ scheduled


@mcp.tool()
async def list_scheduled_calls(ctx: Context, status: str | None = None, limit: int = 20) -> dict[str, Any]:
    """Scheduled outbound calls (status 'pending', 'placed' or 'failed'). Read-only: this can't start calls."""

    def fn(db: Session) -> dict[str, Any]:
        return {"scheduledCalls": public_data.list_scheduled_calls(db, status=status, limit=min(limit, MAX_RESULTS))}

    return await _run("campaigns", "list_scheduled_calls", ctx, fn)


# ------------------------------------------------------------------------------- token enforcement


def _token_valid(token: str) -> bool:
    db = SessionLocal()
    try:
        return find_active_connection(db, token) is not None
    finally:
        db.close()


class McpTokenAuth:
    """ASGI wrapper: any request under /mcp must present the MCP bearer token; everything else is passed
    straight through (to the SDK app, which simply 404s paths it doesn't own)."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and (scope["path"] == "/mcp" or scope["path"].startswith("/mcp/")):
            header = dict(scope.get("headers") or []).get(b"authorization", b"").decode()
            scheme, _, token = header.partition(" ")
            if not (scheme.lower() == "bearer" and token.strip() and await asyncio.to_thread(_token_valid, token.strip())):
                body = json.dumps({"error": "unauthorized", "detail": "Missing or invalid MCP token. Generate one in Developers → MCP."}).encode()
                await send(
                    {
                        "type": "http.response.start",
                        "status": 401,
                        "headers": [(b"content-type", b"application/json"), (b"www-authenticate", b"Bearer"), (b"content-length", str(len(body)).encode())],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)


mcp_app = McpTokenAuth(mcp.streamable_http_app())

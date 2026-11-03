"""The contract every native connector fulfils. A connector turns one integration event (the same
signed-webhook envelope n8n receives) into an action in an external system — a Salesforce Task, a
file in OneDrive or Google Drive, a row in a SQL table — and is driven by the same retry queue as
webhooks. To add a connector: a module with a Connector subclass + one line in connectors/__init__.py;
the delivery loop, the API and the Integrations form (which renders from `fields`) need no changes.
"""

import json
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timezone

import httpx

TIMEOUT = httpx.Timeout(20.0)


class ConnectorError(Exception):
    """A connector action failed. `retryable` tells the queue whether trying again can help
    (network trouble, 5xx, rate limits) or not (bad credentials, missing table, validation)."""

    def __init__(self, message: str, *, retryable: bool = False):
        super().__init__(message)
        self.message = message
        self.retryable = retryable


@dataclass(frozen=True)
class FieldSpec:
    """One input on the connector's form. `secret` fields are stored encrypted, never returned by
    the API, and shown as "saved" when editing; everything else is plain config."""

    name: str
    label: str
    type: str = "text"  # text | password | textarea | select | number
    required: bool = False
    secret: bool = False
    placeholder: str = ""
    hint: str = ""
    options: tuple[tuple[str, str], ...] = ()  # (value, label) for select
    default: str = ""


class Connector(ABC):
    kind: str
    label: str
    description: str
    fields: tuple[FieldSpec, ...]

    def validate(self, config: dict, secrets: dict) -> None:
        """Raises ValueError (message safe to show) if the settings can't work. Subclasses extend
        this with format checks; the base only enforces `required`."""
        for f in self.fields:
            source = secrets if f.secret else config
            if f.required and not str(source.get(f.name, "")).strip():
                raise ValueError(f"{f.label} is required")

    @abstractmethod
    def display_url(self, config: dict) -> str:
        """A short human description of the target, shown in the table's URL column."""

    @abstractmethod
    async def test(self, config: dict, secrets: dict) -> str:
        """Checks the credentials/target for real without side effects on customer data beyond
        what's stated. Returns a short success message; raises ConnectorError."""

    @abstractmethod
    async def handle(self, config: dict, secrets: dict, envelope: dict) -> str:
        """Performs the action for one event. Returns a short detail string; raises ConnectorError."""


def new_client(**kwargs) -> httpx.AsyncClient:
    """The one place connectors create an HTTP client (tests swap this for a mock transport).
    Redirects aren't followed."""
    return httpx.AsyncClient(timeout=TIMEOUT, **kwargs)


async def request(client: httpx.AsyncClient, method: str, url: str, what: str, **kwargs) -> httpx.Response:
    """One HTTP call with uniform failure handling: network errors and 5xx/408/429 are retryable,
    any other non-2xx is a final error carrying the service's own message."""
    try:
        resp = await client.request(method, url, **kwargs)
    except httpx.HTTPError as e:
        raise ConnectorError(f"{what}: couldn't reach the service ({type(e).__name__})", retryable=True) from e
    if 200 <= resp.status_code < 300:
        return resp
    retryable = resp.status_code >= 500 or resp.status_code in (408, 429)
    raise ConnectorError(f"{what}: HTTP {resp.status_code} {_error_text(resp)}".strip(), retryable=retryable)


def _error_text(resp: httpx.Response) -> str:
    try:
        body = resp.json()
    except ValueError:
        return resp.text[:200]
    # Salesforce: [{"message","errorCode"}]  Microsoft: {"error":{"message"}}  Google: {"error":{"message"}}
    # OAuth: {"error_description"|"error"}
    if isinstance(body, list) and body and isinstance(body[0], dict):
        body = body[0]
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict) and err.get("message"):
            return str(err["message"])[:300]
        for key in ("message", "error_description", "error"):
            if isinstance(body.get(key), str):
                return body[key][:300]
    return resp.text[:200]


def parse_dt(value: str | None) -> datetime | None:
    """ISO-8601 -> naive UTC datetime (what both SQL drivers take for DATETIME columns)."""
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    return (dt.astimezone(timezone.utc) if dt.tzinfo else dt).replace(tzinfo=None)


def event_title(envelope: dict) -> str:
    data = envelope.get("data", {})
    call = data.get("call", {})
    kind = envelope.get("type")
    if kind == "lead.qualified":
        title = "AI call: lead qualified"
    elif kind == "call.disposition_changed":
        title = f"AI call: disposition {data.get('previousDisposition') or '?'} -> {call.get('disposition')}"
    else:
        title = f"AI call ({call.get('direction') or 'call'}): {call.get('disposition')}"
    return ("[TEST] " if envelope.get("livemode") is False else "") + title


def summary_text(envelope: dict) -> str:
    """Plain-text account of one call event — used as the Salesforce Task description, the email
    body and the human-readable part of files. Includes the transcript only if it's in the envelope
    (i.e. the integration opted in)."""
    data = envelope.get("data", {})
    call = data.get("call", {})
    agent = data.get("agent") or {}
    lines = [
        event_title(envelope),
        "",
        f"Event: {envelope.get('type')}",
        f"Call ID: {call.get('id')}",
        f"Direction: {call.get('direction')}",
        f"Disposition: {call.get('disposition')}",
    ]
    if data.get("previousDisposition"):
        lines.append(f"Previous disposition: {data['previousDisposition']}")
    lines += [
        f"Agent: {agent.get('name') or '-'}",
        f"Caller: {call.get('callerName') or '-'} ({call.get('callerPhone') or '-'})",
        f"Started: {call.get('startedAt') or '-'}",
        f"Ended: {call.get('endedAt') or '-'}",
        f"Duration: {call.get('durationSec') if call.get('durationSec') is not None else '-'} sec",
    ]
    extracted = data.get("extractedData")
    if extracted:
        lines += ["", "Extracted data:", json.dumps(extracted, indent=2, ensure_ascii=False)]
    evaluation = data.get("evaluation")
    if isinstance(evaluation, dict):
        lines += ["", f"Evaluation: {'PASS' if evaluation.get('overallPass') else 'FAIL'} ({evaluation.get('evaluatorName')})"]
    if data.get("recordingUrl"):
        lines += ["", f"Recording (temporary link): {data['recordingUrl']}"]
    transcript = data.get("transcript")
    if transcript:
        lines += ["", "Transcript:"]
        lines += [f"{t.get('role', '?')}: {t.get('content', '')}" for t in transcript if isinstance(t, dict)]
    return "\n".join(lines)


def file_name(envelope: dict, extension: str = "json") -> str:
    call_id = str(envelope.get("data", {}).get("call", {}).get("id") or "call")[:8]
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    return f"call-{call_id}-{str(envelope.get('type')).replace('.', '_')}-{stamp}.{extension}"

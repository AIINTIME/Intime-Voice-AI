"""Vobiz REST API client — the real, documented integration path (see vobiz.ai/docs).

Supersedes the earlier raw-SIP approach (backend/scripts/sip_*.py), which turned out not to
be how Vobiz expects applications to place calls (that path is for connecting a PBX, not for
an app like ours). This is a small wrapper around their Twilio-shaped REST API.
"""

import httpx

from app.config import settings

VOBIZ_API_BASE = "https://api.vobiz.ai/api/v1"


class VobizNotConfigured(Exception):
    def __init__(self):
        super().__init__("VOBIZ_AUTH_ID / VOBIZ_AUTH_TOKEN are not set in .env")


def _auth_headers() -> dict[str, str]:
    if not settings.vobiz_auth_id or not settings.vobiz_auth_token:
        raise VobizNotConfigured()
    return {
        "X-Auth-ID": settings.vobiz_auth_id,
        "X-Auth-Token": settings.vobiz_auth_token,
        "Content-Type": "application/json",
    }


def place_call(to: str, from_: str, answer_url: str, time_limit: int | None = None) -> dict:
    """POST /Account/{auth_id}/Call/ — initiates a real outbound call. Vobiz will POST
    `answer_url` once the call connects, expecting a Voice XML response back (see
    app/routers/telephony.py)."""
    body: dict = {"from": from_, "to": to, "answer_url": answer_url, "answer_method": "POST"}
    if time_limit is not None:
        body["time_limit"] = time_limit

    response = httpx.post(
        f"{VOBIZ_API_BASE}/Account/{settings.vobiz_auth_id}/Call/",
        headers=_auth_headers(),
        json=body,
        timeout=15.0,
    )
    response.raise_for_status()
    return response.json()

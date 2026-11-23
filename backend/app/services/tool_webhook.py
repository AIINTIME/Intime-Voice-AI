import time
from typing import Any

import httpx


async def call_tool_webhook(
    *, url: str, http_method: str, headers: dict[str, str], timeout_ms: int, arguments: dict[str, Any]
) -> dict[str, Any]:
    """The one real HTTP call a webhook Tool makes — shared by the live-call path
    (app/livekit/agent_session.py::_make_webhook_tool, where the LLM's own arguments are passed)
    and the Agent Studio "Test" button (app/routers/tools.py), so a passing test in the builder
    means the exact same request a real call would make, not a separately-maintained approximation.
    GET/DELETE send arguments as query params (they have no meaningful body); everything else
    sends them as a JSON body — confirmed as the only sane split, there's no per-tool override for
    this in the current schema."""
    started = time.monotonic()
    timeout_s = (timeout_ms or 10000) / 1000
    async with httpx.AsyncClient(timeout=timeout_s) as client:
        if http_method in ("GET", "DELETE"):
            resp = await client.request(http_method, url, params=arguments, headers=headers)
        else:
            resp = await client.request(http_method, url, json=arguments, headers=headers)
    latency_ms = round((time.monotonic() - started) * 1000)
    return {"status": resp.status_code, "latency_ms": latency_ms, "body": resp.text[:4000], "response": resp}

"""Post-deploy smoke test — the "place one test WebRTC call" half of doables.md's rollback +
smoke-test item. /health and /ready and the container-status checks are plain curl/docker ps in
the calling SSH session (.github/workflows/rollback.yml, ci-cd.yml) — this script covers the one
check that genuinely needs Python: does the real LiveKit dispatch pipeline actually work end to
end, right now, on this deploy?

Deliberately NOT a real PSTN call (see scripts/sip_outbound_call_spike.py's own docstring: "Costs
a real minute and rings a real phone. Run explicitly and only with authorization." — wrong for an
unattended, automatic check). Uses the exact same mechanism as the in-app Voice Test Agent
(app/routers/agents.py::build_test_call_token) instead: a LiveKit room with the production worker
dispatched into it via WebRTC, no phone number or SIP leg involved anywhere. Reuses that real
function rather than reimplementing room creation, so this tests the actual production code path.

Run via: docker compose run --rm --entrypoint python backend scripts/smoke_test.py
Exit 0: dispatch confirmed (or no agent exists yet to test with — not a deploy failure).
Exit 1: a configured agent exists but the worker never joined the room in time.
"""

import asyncio
import sys
import time

from livekit import api
from sqlalchemy import select

from app.database import SessionLocal
from app.models.agent import Agent
from app.services import livekit_dispatch

JOIN_TIMEOUT_SECONDS = 20
POLL_INTERVAL_SECONDS = 2


async def main() -> int:
    try:
        livekit_dispatch._require_configured()
    except Exception as e:
        print(f"SMOKE_TEST_SKIPPED: LiveKit isn't configured ({e}) — nothing to test")
        return 0

    with SessionLocal() as db:
        agent = db.scalar(select(Agent).where(Agent.deleted_at.is_(None)).limit(1))
    if not agent:
        print("SMOKE_TEST_SKIPPED: no agent exists in the database yet — nothing to dispatch to")
        return 0

    # Reuses the exact production function (app/routers/agents.py) that the in-app Voice Test
    # Agent feature and the public landing-page demo both already call — same room-create +
    # agent-dispatch mechanism, not a reimplementation of it.
    from app.routers.agents import build_test_call_token

    print(f"Creating a test room, dispatching agent {agent.id} ({agent.name!r})...")
    token_response = await build_test_call_token(agent.id, empty_timeout=60, ttl_seconds=60)
    room_name = token_response.room_name

    lk_api = livekit_dispatch.build_lk_api()
    try:
        joined = False
        deadline = time.monotonic() + JOIN_TIMEOUT_SECONDS
        while time.monotonic() < deadline:
            participants = await lk_api.room.list_participants(api.ListParticipantsRequest(room=room_name))
            if participants.participants:
                joined = True
                break
            await asyncio.sleep(POLL_INTERVAL_SECONDS)

        if joined:
            print(f"SMOKE_TEST_PASSED: worker joined room {room_name!r} within {JOIN_TIMEOUT_SECONDS}s")
            return 0
        print(f"SMOKE_TEST_FAILED: no worker joined room {room_name!r} within {JOIN_TIMEOUT_SECONDS}s")
        return 1
    finally:
        # Always clean up the room, pass or fail — an orphaned room otherwise leaves a dispatched
        # agent job running (and, if it somehow did join late, burning LiveKit minutes) forever.
        try:
            await lk_api.room.delete_room(api.DeleteRoomRequest(room=room_name))
        except Exception as e:
            print(f"(non-fatal: failed to clean up test room {room_name!r}: {e})")
        await lk_api.aclose()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))

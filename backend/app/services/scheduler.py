"""Background poller that fires scheduled_calls once their scheduled_at time arrives.

No Celery/Redis in this stack yet, and the volume here doesn't need one — a plain asyncio
loop polling Postgres every POLL_INTERVAL_SECONDS is enough for Phase 1.
"""

import asyncio
import logging
from datetime import datetime, timezone

from app.config import settings
from app.database import SessionLocal
from app.models.call import Call
from app.models.scheduled_call import ScheduledCall
from app.services import vobiz

logger = logging.getLogger("scheduler")

POLL_INTERVAL_SECONDS = 30


def _place_due_calls() -> None:
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        due = db.query(ScheduledCall).filter(ScheduledCall.status == "pending", ScheduledCall.scheduled_at <= now).all()

        for sc in due:
            if not settings.public_base_url or not settings.vobiz_caller_id:
                sc.status = "failed"
                sc.error = "PUBLIC_BASE_URL or VOBIZ_CALLER_ID not configured"
                continue

            # Create the Call row before placing the call so its id can be embedded in
            # answer_url — that's how the WebSocket stream handler later resolves which Agent
            # (prompt/voice/LLM/STT config) is attached to this specific call.
            call = Call(
                contact_id=sc.contact_id,
                agent_id=sc.agent_id,
                direction="outbound",
                started_at=now,
                disposition="in_progress",
            )
            db.add(call)
            db.flush()

            answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer/{call.id}"
            try:
                result = vobiz.place_call(to=sc.phone, from_=settings.vobiz_caller_id, answer_url=answer_url)
            except Exception as e:
                sc.status = "failed"
                sc.error = str(e)
                call.disposition = "failed"
                logger.exception("Failed to place scheduled call %s", sc.id)
                continue

            sc.call_id = call.id
            sc.status = "placed"
            logger.info("Placed scheduled call %s -> Vobiz request_uuid=%s", sc.id, result.get("request_uuid"))

        db.commit()
    finally:
        db.close()


async def run_scheduler_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_place_due_calls)
        except Exception:
            logger.exception("Scheduler loop iteration failed")
        await asyncio.sleep(POLL_INTERVAL_SECONDS)

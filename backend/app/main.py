import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import (
    agent_routing_rules,
    agents,
    background_audio,
    bulk_calls,
    calls,
    contacts,
    dashboard,
    evaluators,
    integrations,
    knowledge,
    llm,
    outbound,
    phone_numbers,
    providers,
    regression,
    scheduled_calls,
    stt,
    tools,
    tts,
)
from app.services.scheduler import run_scheduler_loop

# Without this, every module's logging.getLogger("telephony")/("conversation_turn")/etc. call has
# no handler attached — Python's default root logger sits at WARNING with no output configured,
# so the vast majority of this app's diagnostic logging (every provider fallback, every barge-in,
# every turn's latency, every crash) was silently never reaching the container's stdout/stderr at
# all. Only uvicorn's own built-in access/connection logs were ever visible in `docker logs`,
# making live-call incidents undiagnosable from production logs alone. Confirmed missing, not
# assumed, while debugging a real "no response after greeting" incident.
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler_task = asyncio.create_task(run_scheduler_loop())
    yield
    scheduler_task.cancel()


app = FastAPI(title="voiceops-backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten before Phase 1 goes live
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(agents.router)
app.include_router(contacts.router)
app.include_router(calls.router)
app.include_router(dashboard.router)
app.include_router(knowledge.router)
app.include_router(providers.router)
app.include_router(llm.router)
app.include_router(stt.router)
app.include_router(tts.router)
app.include_router(outbound.router)
app.include_router(scheduled_calls.router)
app.include_router(tools.router)
app.include_router(background_audio.router)
app.include_router(phone_numbers.router)
app.include_router(agent_routing_rules.router)
app.include_router(bulk_calls.router)
app.include_router(regression.router)
app.include_router(evaluators.router)
app.include_router(integrations.router)


@app.get("/health")
def health():
    return {"ok": True}

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import (
    agent_routing_rules,
    agents,
    auth,
    background_audio,
    bulk_calls,
    calls,
    campaigns,
    contacts,
    dashboard,
    developer_api_keys,
    developer_mcp,
    evaluators,
    integrations,
    knowledge,
    llm,
    outbound,
    phone_numbers,
    providers,
    public_demo,
    public_v1,
    regression,
    scheduled_calls,
    stt,
    support_tickets,
    tools,
    tts,
)
from app.mcp_server.server import mcp, mcp_app
from app.services.campaign_runner import run_campaign_loop
from app.services.integration_events import run_integration_delivery_loop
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
    integration_task = asyncio.create_task(run_integration_delivery_loop())
    campaign_task = asyncio.create_task(run_campaign_loop())
    # The MCP server (mounted at /mcp below) needs its session manager running for as long as the app is.
    async with mcp.session_manager.run():
        yield
    scheduler_task.cancel()
    integration_task.cancel()
    campaign_task.cancel()


app = FastAPI(title="voiceops-backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten before Phase 1 goes live
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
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
app.include_router(developer_api_keys.router)
app.include_router(developer_mcp.router)
app.include_router(public_v1.router)
app.include_router(public_demo.router)
app.include_router(support_tickets.router)
app.include_router(campaigns.router)


@app.get("/health")
def health():
    return {"ok": True}


# Must stay LAST: a mount at "/" would otherwise swallow routes registered after it. It only answers /mcp
# (bearer-token protected, see mcp_server/server.py); any other path falls through to a plain 404.
app.mount("/", mcp_app)

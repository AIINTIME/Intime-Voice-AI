import logging
import warnings
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic.warnings import UnsupportedFieldAttributeWarning
from sqlalchemy import text

from app.config import settings
from app.database import SessionLocal
from app.routers import (
    agent_routing_rules,
    agents,
    ai_preferences,
    assignments,
    auth,
    background_audio,
    bulk_calls,
    calls,
    campaigns,
    contacts,
    dashboard,
    developer_api_keys,
    developer_mcp,
    do_not_call,
    evaluators,
    integrations,
    knowledge,
    leads,
    llm,
    organization_storage,
    outbound,
    phone_numbers,
    providers,
    public_demo,
    public_v1,
    recycle_bin,
    regression,
    retention,
    audit_logs,
    scheduled_calls,
    stt,
    support_tickets,
    tools,
    tts,
    users,
)
from app.mcp_server.server import mcp, mcp_app
from app.services.audit import AuditMiddleware
from app.services.tenancy import AccessError

# Without this, every module's logging.getLogger("telephony")/("conversation_turn")/etc. call has
# no handler attached — Python's default root logger sits at WARNING with no output configured,
# so the vast majority of this app's diagnostic logging (every provider fallback, every barge-in,
# every turn's latency, every crash) was silently never reaching the container's stdout/stderr at
# all. Only uvicorn's own built-in access/connection logs were ever visible in `docker logs`,
# making live-call incidents undiagnosable from production logs alone. Confirmed missing, not
# assumed, while debugging a real "no response after greeting" incident.
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

# FastAPI 0.115.6 with pydantic 2.12 warns on every request body about aliases (camelCase fields) that still work. Only these three
# messages are hidden; every other warning stays visible. Remove this with the FastAPI upgrade.
warnings.filterwarnings(
    "ignore", message=r"The '(alias|validation_alias|serialization_alias)' attribute", category=UnsupportedFieldAttributeWarning
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # The scheduler/campaign/integration-delivery ticks used to run in-process here as
    # asyncio.create_task background loops. They now run as Celery Beat periodic tasks instead
    # (see app/celery_app.py, app/tasks.py) — a Celery worker must be running alongside this API
    # for scheduled calls, campaigns and webhook deliveries to actually fire.
    # The MCP server (mounted at /mcp below) needs its session manager running for as long as the app is.
    async with mcp.session_manager.run():
        yield


app = FastAPI(title="voiceops-backend", lifespan=lifespan)

@app.exception_handler(AccessError)
async def access_error_handler(request: Request, exc: AccessError) -> JSONResponse:
    """A refusal caused by the access levels: the same 403 and `detail` as before, plus a stable `code` (access_view_only,
    access_module_off or access_not_granted) so the screen and API clients do not depend on the wording. Nothing internal is returned."""
    return JSONResponse(status_code=403, content={"detail": exc.detail, "code": exc.code}, headers=getattr(exc, "headers", None))


app.add_middleware(AuditMiddleware)  # added before CORS, so CORS stays the outermost layer (app/services/audit.py)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allow_origins,  # "*" by default (local dev); real origins in production — see app/config.py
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
app.include_router(users.router)
app.include_router(users.organization_router)
app.include_router(organization_storage.router)
app.include_router(retention.router)
app.include_router(recycle_bin.router)
app.include_router(audit_logs.router)
app.include_router(ai_preferences.router)
app.include_router(do_not_call.router)
app.include_router(leads.router)
app.include_router(assignments.router)


@app.get("/health")
def health():
    """Liveness only — the process is up and answering HTTP. No dependency checks, so it stays
    green even when the database is unreachable; use /ready for that."""
    return {"ok": True}


@app.get("/ready")
def ready(response: Response):
    """Readiness — confirms the database is actually reachable, not just that the process started.
    A deploy's 'containers are Up' status doesn't mean traffic will succeed (confirmed for real:
    the celery-worker container showed Up/Restarting correctly, but backend's own Up status alone
    never would have revealed a broker-connectivity problem like that one). `SELECT 1` is enough to
    prove the connection and credentials both work, no app tables involved."""
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception:
        logging.getLogger("health").exception("READINESS_DB_CHECK_FAILED")
        response.status_code = 503
        return {"ok": False, "database": "unreachable"}
    return {"ok": True, "database": "reachable"}


# Must stay LAST: a mount at "/" would otherwise swallow routes registered after it. It only answers /mcp
# (bearer-token protected, see mcp_server/server.py); any other path falls through to a plain 404.
app.mount("/", mcp_app)

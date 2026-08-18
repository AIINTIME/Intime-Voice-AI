import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import agents, calls, contacts, dashboard, knowledge, llm, providers, scheduled_calls, stt, telephony, tts
from app.services.scheduler import run_scheduler_loop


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
app.include_router(telephony.router)
app.include_router(scheduled_calls.router)


@app.get("/health")
def health():
    return {"ok": True}

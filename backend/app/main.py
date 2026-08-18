from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import agents, calls, contacts, dashboard, knowledge, llm, providers, stt, telephony, tts

app = FastAPI(title="voiceops-backend")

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


@app.get("/health")
def health():
    return {"ok": True}

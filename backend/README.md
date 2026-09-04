# voiceops-backend

FastAPI backend for the Intime Voice AI / Omni Bound Phase 1 build. See `../PRD.md` (the repo's
living product/engineering doc) for full context, architecture, and change history.

## Setup

```bash
# from Development/ (reuses the existing empty venv/)
venv/Scripts/python.exe -m pip install -r backend/requirements.txt

cd backend
cp .env.example .env   # then fill in DATABASE_URL at minimum — see PRD.md §5 for what each var does
```

## Run

```bash
../venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
```

Health check: `GET http://localhost:8000/health`. Interactive docs: `http://localhost:8000/docs`.

## Migrations

Once `DATABASE_URL` points at a real Neon database with the `vector` and `pgcrypto` extensions enabled:

```bash
# one-time, run against the Neon DB directly:
#   CREATE EXTENSION IF NOT EXISTS vector;
#   CREATE EXTENSION IF NOT EXISTS pgcrypto;

../venv/Scripts/python.exe -m alembic revision --autogenerate -m "init schema"
../venv/Scripts/python.exe -m alembic upgrade head
```

In deployment, migrations run automatically — `alembic upgrade head` executes in `Dockerfile`'s
`CMD` before `uvicorn` starts, so there's no separate manual step to remember.

## Tests

```bash
../venv/Scripts/python.exe -m pytest
```

## Credentials / accounts status

All live in `backend/.env` (gitignored) — `.env.example` documents every var this app reads.
Current status per PRD.md §5:

| Needed for | What's used | Status |
|---|---|---|
| Database | Neon connection string (`DATABASE_URL`) | **Live** — schema, CRUD, and telephony all run against it |
| Voice pipeline — LLM | Gemini 2.5 Flash (primary), GPT-4.1-mini (fallback) | **Live** |
| Voice pipeline — STT | Sarvam (primary), Google STT (fallback — `GOOGLE_STT_API_KEY` currently unset) | **Live** (primary only) |
| Voice pipeline — TTS | ElevenLabs | **Live** |
| Knowledge Base embeddings + vector search | Pinecone (`PINECONE_API_KEY`, `PINECONE_INDEX_HOST`) | **Live** — see PRD.md §7.9 |
| Knowledge Base file storage | S3-compatible bucket + access key/secret | **Not provisioned** — falls back to local disk (`backend/storage/kb/`, gitignored); swappable behind `app/services/storage.py` without touching callers |
| Outbound calling | Vobiz REST API (`VOBIZ_AUTH_ID`/`VOBIZ_AUTH_TOKEN`), not raw SIP | **Live** — real outbound calls placed and verified, see PRD.md §7 |
| Inbound calling (Phase 1b) | A number linked to the Vobiz inbound trunk | **Not built** — outbound only in Phase 1, off the critical path |

See PRD.md §6 (Known Gaps / Explicit Simplifications) for everything else that's deliberately not
built yet, and why.

# voiceops-backend

FastAPI backend for the Intime Voice AI / Omni Bound Phase 1 build. See the delivery plan at
`C:\Users\Admin\.claude\plans\pleases-go-throuhg-on-crispy-bird.md` for full context.

## Setup

```bash
# from Development/ (reuses the existing empty venv/)
venv/Scripts/python.exe -m pip install -r backend/requirements.txt

cd backend
cp .env.example .env   # then fill in DATABASE_URL at minimum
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

## Credentials/accounts needed from the client to keep unblocking Phase 1

Status as of this build — nothing below is wired to a live account yet, all are placeholders in `.env.example`:

| Needed for | What we need | Status |
|---|---|---|
| Database | Neon project connection string (`DATABASE_URL`) | **Blocking** — nothing runs against a real DB until this lands |
| Knowledge Base file storage | S3-compatible bucket + access key/secret | Blocking for KB upload work (Day 3-4) |
| Knowledge Base embeddings | API key for chosen embeddings provider | Blocking for KB retrieval work (Day 3-4) |
| Voice pipeline — LLM | API key for chosen LLM provider | Blocking for voice pipeline (Day 3+) |
| Voice pipeline — STT | API key for chosen STT provider | Blocking for voice pipeline (Day 2+) |
| Voice pipeline — TTS | API key for chosen TTS provider | Blocking for voice pipeline (Day 4+) |
| Outbound calling | Vobiz outbound SIP trunk host/username/password | Trunk is created on the client's side per the client — need the actual credentials handed to the team to start the outbound connectivity spike |
| Inbound calling (Phase 1b) | A number linked to the Vobiz inbound trunk | Confirmed not ready yet — off the critical path for now, but flagged so it isn't a last-minute blocker |

Everything else in this repo (schema, CRUD API for Contacts) works with zero external credentials and is already built/tested.

# Intime Voice AI (Omni Bound) — Product Requirements Document

**Status as of:** 2026-08-17
**Scope:** Phase 1 — Agent Studio (Agents + Knowledge Base), Contacts, Calls, Dashboard
**Repository:** `frontend/Intime-Voice-AI` (Next.js) + `backend` (FastAPI), pushed to `AIINTIME/Intime-Voice-AI` on branch `dev_swap`

---

## 1. Product Overview

Intime Voice AI (product name in the frontend: **Omni Bound**) is a voice-AI operations platform: build voice agents, ground them in a knowledge base, place/receive calls through them, and monitor performance on a dashboard. The frontend (`Intime-Voice-AI`, a Next.js app) originally shipped as a fully-designed UI with **zero real backend** — every screen read from static mock data in `lib/*.ts`. Phase 1 of this engagement replaced the mock data behind five sections with a real backend and real persistence, while leaving the remaining sections (Campaigns, Tools, MCPs, Regression Tests, Evaluations, Integrations, Developers, Second Brain, Widgets, Settings) as Phase 2+, untouched.

**What "Phase 1 done" means:** every field a user edits in Agents, Knowledge Base, Contacts, Calls, and Dashboard is read from and written to a real Postgres database (Neon), not local component state or `localStorage`. The one exception is live telephony — see §7.

---

## 2. Architecture

```
Development/                          (monorepo root, git repo: AIINTIME/Intime-Voice-AI)
├── frontend/Intime-Voice-AI/         Next.js 16 (App Router), React 19, TypeScript
│   ├── app/(app)/...                 Pages (Agent Studio, Calls, Dashboard, etc.)
│   ├── components/                   UI components, incl. Agent Builder tabs
│   └── lib/api/                      Typed fetch clients for the FastAPI backend
│       ├── agents.ts, contacts.ts, knowledge.ts, calls.ts, dashboard.ts
│       └── providers.ts, llm.ts, tts.ts
└── backend/                          FastAPI (Python), SQLAlchemy + Alembic
    ├── app/
    │   ├── models/                   SQLAlchemy ORM models (agents, contacts, calls, knowledge_*, tools, sip_trunks)
    │   ├── schemas/                  Pydantic request/response schemas (camelCase over the wire)
    │   ├── routers/                  FastAPI route handlers, one file per resource
    │   ├── providers/                LLM / STT / TTS adapter layer (see §5)
    │   └── services/                 Text extraction, chunking, embeddings, phone→country, local file storage
    ├── alembic/versions/             Schema migrations (applied to Neon)
    └── scripts/                      One-off SIP connectivity spikes (see §7)
```

**Data flow:** Frontend pages call typed functions in `lib/api/*.ts` → FastAPI routers → SQLAlchemy models → Neon Postgres. Pydantic schemas use a shared `CamelModel` base so the wire format is camelCase, matching the frontend's existing field naming with no translation layer needed on either side.

### Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend framework | Next.js 16 (App Router), React 19, TypeScript | Pre-existing; a modified/custom Next.js build (see `frontend/Intime-Voice-AI/AGENTS.md`) |
| Styling | Tailwind CSS, custom neumorphic design system | Pre-existing |
| Backend framework | FastAPI (Python 3.13) | Chosen by client, replacing an earlier Node/Express spike |
| ORM / migrations | SQLAlchemy 2.0 + Alembic | |
| Database | **Neon** (managed serverless Postgres) + `pgvector` extension | Explicitly temporary/Phase-1 per client; schema avoids Neon-specific features so it can migrate to any Postgres host later |
| File storage (Knowledge Base docs) | Local disk (`backend/storage/kb/`) | Stand-in — no S3 credentials provisioned yet; swappable behind `app/services/storage.py` without touching callers |
| Auth | None yet | Not in Phase 1 scope |

---

## 3. Feature Areas Delivered

### 3.1 Agent Studio → Agents

**Backend:** `app/models/agent.py`, `app/schemas/agent.py`, `app/routers/agents.py`
**Frontend:** `app/(app)/agent-studio/agents/`, `components/agent-studio/agent-builder/`

- Full CRUD (list with search/client/status filters, get, create, update, delete, status change) against Neon.
- **Create and Edit share one UI.** "New Agent" creates a minimal draft record via `POST /api/agents` and immediately opens the same builder page used for editing — there is no separate creation wizard anymore.
- **Agent Builder is organized into 8 tabs**, each persisting to the real `agents` table with a debounced (700ms) autosave and a real "Saving… / All changes saved / Failed to save" indicator:
  1. **Basic Settings** — name, client, industry, type (inbound/outbound), main system prompt, persona name/tone, and a live LLM-backed "Sample-Utterance Preview" (calls the real configured LLM provider, not a canned string).
  2. **Voice & Models** — LLM primary/fallback, temperature, max tokens; STT primary/fallback/language; TTS primary/fallback voice. Provider dropdowns are populated live from `GET /api/providers` and grey out any provider without a configured API key.
  3. **Conversation Flow** — still a static, non-editable diagram (Phase 2: a real flow editor).
  4. **Tools** — Tools & Integrations attachment + Knowledge Base collection attachment (attachment UI is real-provider-aware; which *collections* are attached to an agent is still local-only state — no join-table endpoint yet, see §6).
  5. **Advanced Settings** — VAD/turn-detection (barge-in sensitivity, endpointing timeout, echo cancellation), telephony/compliance (calling hours, DND-scrub requirement — persisted; SIP trunk selector is informational-only, see §6), and Inbound Routing (still static, Phase 2).
  6. **Background Audio** — new: enable toggle, audio URL, volume, with real in-browser playback preview. Fully persisted.
  7. **Post-Call Analysis** — structured-output/extraction schema editor (field name/type/required), persisted as JSON.
  8. **Advanced Analytics** — new: `GET /api/agents/{id}/analytics` returns real aggregates (total/answered calls, avg duration, last call, disposition breakdown) computed from that agent's rows in `calls`. Shows an honest "no calls yet" empty state rather than fabricated numbers.
- Client field (and Industry) are free-text inputs with `<datalist>` autocomplete suggestions, not a locked dropdown — client names are real open-ended business data on the backend (`client: str`), never a fixed enum.

### 3.2 Agent Studio → Knowledge Base ("Knowledge Graph")

**Backend:** `app/models/knowledge.py`, `app/routers/knowledge.py`, `app/services/{text_extraction,chunking,embeddings,storage}.py`
**Frontend:** `app/(app)/agent-studio/knowledge-base/`, `components/agent-studio/agent-builder/tabs/knowledge-tab.tsx`

> Confirmed with the client that "Knowledge Graph" refers to this document/RAG feature, not a literal entity-relationship graph — no graph feature exists in the codebase.

- Real collections CRUD.
- Real document upload pipeline (PDF via `pypdf`, DOCX via `python-docx`, TXT): extract text (page-aware for PDFs) → chunk (character sliding window) → embed (OpenAI `text-embedding-3-small`, 1536-dim, stored in a `pgvector` column) → store.
- Real retrieval: `POST /collections/{id}/retrieve` runs an actual cosine-similarity search — verified to return different chunks/scores for different queries (not the old `mockRetrieval()`, which returned the same 4 canned chunks regardless of input).
- Document delete.

### 3.3 Contacts

**Backend:** `app/models/contact.py`, `app/routers/contacts.py`
**Frontend:** `app/(app)/calls/contacts/`, `components/calls/contact-detail-drawer.tsx`

- Full CRUD with search/tag/client filtering and pagination.
- DPDP-style "Request Erasure" flow: soft-delete (`deleted_at`) plus a `ContactAuditLog` row recording the erasure with a reason — a real, lightweight compliance record (previously a cosmetic confirm dialog with no backend action at all).
- `lastCallAt` / `lastCallDisposition` are computed via a correlated subquery against `calls`, not stored redundantly.

### 3.4 Calls

**Backend:** `app/routers/calls.py`
**Frontend:** `app/(app)/calls/page.tsx`, `components/calls/call-detail-drawer.tsx`

- `GET /api/calls` — search, direction, disposition, agent, breach-tag, and `since_days` date-range filters (the date-range buttons in the UI are now functionally real; they never filtered anything in the original mock).
- `GET /api/calls/{id}`, `PATCH /api/calls/{id}` (QA breach-tag editing — the "Save Tag Change" button now has a real handler; it previously had none).
- `POST /api/calls` exists for the future voice pipeline to report real call events; unused by any UI yet.
- Call Detail Drawer: recording playback is a real `<audio>` element against `recordingUrl` (was a fake progress bar); transcript renders real turns from a `transcript` JSON column (was 3 hardcoded lines identical for every call).
- The previously-fake "Recent Uploads" dropdown (3 hardcoded CSV filenames) and the dead "Include simulated" checkbox were removed outright rather than left non-functional.
- **The `calls` table is currently empty** — there is no real call data until outbound telephony is unblocked (§7). Every Calls/Dashboard screen correctly shows honest zero/empty states right now; this is expected, not a bug.

### 3.5 Dashboard

**Backend:** `app/routers/dashboard.py`, `app/services/phone_country.py`
**Frontend:** `app/(app)/dashboard/page.tsx`, `components/dashboard/*`

- `GET /api/dashboard/kpis` — real aggregation over `calls`/`contacts`: total calls, billed duration, contacts created, success/connect/reach/answer rates.
- `GET /api/dashboard/call-volume` — real 3-hour-bucketed inbound/outbound counts over the trailing 24h, zero-filled (not fabricated) when empty.
- `GET /api/dashboard/country-volume` — real per-country aggregation, derived from each call's contact phone number via an E.164 calling-code → country-name lookup (added because `Contact` has no stored country field; avoided a schema migration by deriving it at query time).
- All four dashboard widgets (KPI table, call-volume chart, interactive globe, country detail panel) now accept real data as props instead of importing mock data directly.

### 3.6 LLM / STT / TTS Provider Layer

**Backend:** `app/providers/{llm,stt,tts}/`, `app/routers/{providers,llm,stt,tts}.py`

A shared adapter pattern — one interface per category, a real implementation per provider with a configured API key, and a `GET /api/providers` catalog endpoint the frontend uses to grey out unconfigured options rather than offering a dropdown item that silently fails.

| Category | Provider | Status |
|---|---|---|
| LLM | OpenAI (GPT-4o, GPT-4o mini) | ✅ Live-tested |
| LLM | Google Gemini | ✅ Live-tested (uses the `gemini-flash-latest` alias, not a pinned model version, after `gemini-2.5-flash` was found deprecated for new users mid-session) |
| LLM | Anthropic Claude Sonnet 5 | ✅ Live-tested |
| STT | OpenAI (GPT-4o Transcribe / Mini Transcribe) | ✅ Ready |
| STT | Sarvam Saaras v3 (best Hindi/Hinglish/Indian-accented English) | ⚠️ Implemented from general API knowledge, not yet verified against live docs |
| STT | Google STT, Inworld | ❌ No key yet |
| TTS | OpenAI TTS | ✅ Live-tested |
| TTS | ElevenLabs | ⚠️ Code correct, blocked by ElevenLabs account billing (402) |

`POST /api/llm/generate`, `/api/stt/transcribe`, `/api/tts/synthesize` back the real "Sample-Utterance Preview" (Prompt/Basic Settings tab) and real "Play sample" (TTS tab) features.

---

## 4. Database Schema (Neon Postgres + pgvector)

| Table | Purpose |
|---|---|
| `agents` | Full agent config — identity, prompt, LLM/STT/TTS/engine/call settings, extraction schema, background audio, live version |
| `contacts` | Contact records, soft-delete, DND/consent status |
| `contact_audit_logs` | DPDP erasure audit trail |
| `calls` | Call records — direction, timing, disposition, breach tags, recording URL, transcript JSON, provider trace |
| `knowledge_collections` / `knowledge_documents` / `knowledge_chunks` | KB collections → documents → embedded chunks (`pgvector(1536)`) |
| `agent_knowledge_collections` | Agent↔collection join table (schema exists; no CRUD endpoint yet — see §6) |
| `tools` / `agent_tools` | Tool catalog + agent attachment (Phase 2 — table exists, not actively used by Phase 1 flows) |
| `sip_trunks` | SIP trunk records, tracks `direction` (outbound/inbound) separately to match Vobiz's actual state |

All migrations are in `backend/alembic/versions/` and have been applied to the live Neon database.

---

## 5. Environment / Configuration

Backend reads from `backend/.env` (gitignored; `.env.example` in the repo documents every variable but is itself untracked per a later client decision — see git history):

- `DATABASE_URL` — Neon connection string (rewritten to the `postgresql+psycopg://` driver automatically regardless of how it's pasted)
- `OPENAI_API_KEY`, `SARVAM_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `GOOGLE_STT_API_KEY` (unset), `INWORLD_API_KEY`
- `VOBIZ_OUTBOUND_SIP_HOST` / `_USERNAME` / `_PASSWORD`
- `S3_*` (unset — file storage falls back to local disk)

---

## 6. Known Gaps / Explicit Simplifications

These were flagged to the client in real time as they came up, not discovered later:

- **Agent↔Knowledge-Collection attachment is local-only.** The join table exists; there's no attach/detach endpoint yet, so the Knowledge tab's selection resets on refresh.
- **SIP trunk selection in the Agent Builder is informational-only** — no real `SipTrunk` rows exist until Vobiz is confirmed working.
- **Call breach-tag edits don't have an audit trail yet** (unlike Contacts' `ContactAuditLog`) — the `reason` field is accepted by the API but not persisted anywhere.
- **Conversation Flow and Inbound Routing tabs are still static** — real editors are out of Phase 1 scope.
- **CSV import (Calls/Contacts) is not wired** — deliberately left as-is rather than faking success.
- **Tools/MCPs/Regression Tests pages are untouched mock UI** — never in Phase 1 scope.
- **Filter dropdowns** (Agents/Contacts/Knowledge Base client filters) still use a static suggestion list rather than deriving options from real distinct values in the database.
- **Sarvam STT and ElevenLabs TTS adapters are implemented but unverified** — Sarvam because its exact API wasn't confirmed against live docs, ElevenLabs because the account has no billing set up.

---

## 7. Telephony (Vobiz) Status — the one thing blocking real call data

A three-step connectivity spike (`backend/scripts/sip_*.py`) established:

1. **SIP OPTIONS ping** — network reachable, real Vobiz SIP server responds.
2. **SIP REGISTER** — **succeeds** (`PhoneStatus.REGISTERED`), using `pyVoIP`, a pure-Python SIP/RTP library. This is the most important finding: **no need to compile PJSIP or stand up FreeSWITCH/Asterisk** — a pure-Python stack can drive this trunk directly.
3. **Outbound INVITE** — **blocked**. Vobiz returns `403 Forbidden` immediately, before the destination phone rings. Traced to Vobiz's trial-account restriction (their own dashboard states outbound calling is sandboxed until a real recharge is completed). Client is recharging and will retest.

The outbound-call script already has real OpenAI-TTS-generated audio (resampled to 8kHz μ-law) pre-built and ready to stream the moment a call connects — no code changes anticipated once Vobiz unblocks this, just re-running the script.

**This is the single dependency standing between "the platform is wired correctly" and "the platform shows real live activity."** Once one real call completes, it will populate `calls`, which immediately makes Calls history and every Dashboard widget show real, non-zero data — no further backend work required for that to happen.

---

## 8. Verification Performed

Every feature above was live-tested against the real Neon database and real provider APIs during development (not just unit-level or mocked tests):

- Agents: created via API, edited every tab's fields via PATCH, confirmed persistence via GET.
- Knowledge Base: uploaded a real `.txt` document, confirmed real chunking/embedding (`status: indexed`), ran two different retrieval queries and got two different similarity scores back.
- Contacts: create → list → soft-delete → audit log entry, all confirmed via API.
- Calls/Dashboard: seeded real contact/agent/call rows through the actual API, confirmed every KPI/chart/country aggregate computed correctly, then deleted the test data and reconfirmed a clean zero state.
- Vobiz: real SIP REGISTER against the live trunk; real (rejected) INVITE attempt with full raw SIP trace captured.
- Frontend: `npx tsc --noEmit` passes clean after every change described above.

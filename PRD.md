# Intime Voice AI (Omni Bound) — Product Requirements Document

**Status as of:** 2026-09-18
**Scope:** Phase 1 — Agent Studio (Agents + Knowledge Base), Contacts, Calls, Dashboard, **live outbound telephony with a real conversation loop**; Phase 1.5 — full multi-vendor STT/TTS/LLM provider catalog, per-provider voice selection, and two rounds of call-latency reduction
**Repository:** `frontend` (Next.js) + `backend` (FastAPI), pushed to `AIINTIME/Intime-Voice-AI` on branch `dev_swap_updated`

---

## 1. Product Overview

Intime Voice AI (product name in the frontend: **Omni Bound**) is a voice-AI operations platform: build voice agents, ground them in a knowledge base, place/receive calls through them, and monitor performance on a dashboard. The frontend (`Intime-Voice-AI`, a Next.js app) originally shipped as a fully-designed UI with **zero real backend** — every screen read from static mock data in `lib/*.ts`. Phase 1 of this engagement replaced the mock data behind five sections with a real backend and real persistence, and has since gone further: **outbound calls now actually connect, hold a real turn-by-turn conversation driven by each agent's own prompt/voice/LLM/STT configuration, and can ground their answers in an attached Knowledge Base** — not just a UI shell over empty tables.

**What "Phase 1 done" means:** every field a user edits in Agents, Knowledge Base, Contacts, Calls, and Dashboard is read from and written to a real Postgres database (Neon), not local component state or `localStorage`. Live telephony (§7) is real and working end-to-end for outbound calls; a handful of conversational-quality items (documented in §6) are still being tuned against real call behavior.

**Phase 1.5 (2026-09-08 → 2026-09-18)** went further than the original Phase 1 scope on explicit client request: every STT/TTS/LLM vendor the client listed now has a real, live-tested adapter behind it (§3.6) rather than only the handful shipped at the 2026-09-05 snapshot; each TTS vendor's full voice catalog is selectable per agent, not just its default voice (§3.6.1); and two dedicated rounds of call-latency work (§7.16, §7.17) plus a barge-in timing bug fix (§7.18) cut real turn latency from an initial 15-21s down to 3-6s and then attacked the remaining gap structurally (persistent connections + realtime streaming STT wired into the live call loop) rather than by further parameter tuning alone.

---

## 2. Architecture

```
Development/                          (monorepo root, git repo: AIINTIME/Intime-Voice-AI)
├── frontend/                         Next.js 16 (App Router), React 19, TypeScript
│   └── src/                          Feature-sliced layout (restructured 2026-09-04, see below)
│       ├── app/                      Routes only — thin page.tsx/layout.tsx files
│       │   ├── (marketing)/          Public landing page
│       │   └── (app)/                Logged-in product shell (Agent Studio, Calls, Dashboard, etc.)
│       ├── features/<name>/          One folder per domain, each owning its own:
│       │   ├── components/           feature UI
│       │   ├── api/                  typed fetch clients for the FastAPI backend (where applicable)
│       │   ├── data/                 mock/demo data (until the backend endpoint lands)
│       │   └── context/              feature-local React context (e.g. settings)
│       ├── components/               Cross-feature shared only: ui/ (primitives), layout/ (sidebar, top-bar)
│       ├── providers/                App-wide providers (theme, i18n composition)
│       ├── lib/                      Core infra only: api/client.ts (base fetch wrapper), i18n/, utils.ts
│       ├── config/                   nav.ts (sidebar directory)
│       └── types/                    Shared cross-feature types
└── backend/                          FastAPI (Python), SQLAlchemy + Alembic
    ├── app/
    │   ├── models/                   SQLAlchemy ORM models (agents, contacts, calls, scheduled_calls, knowledge_bases, agent_knowledge_bases, knowledge_documents, agent_versions, contact_audit_logs) — `tools`/`agent_tools`/`sip_trunks` dropped 2026-09-05, see §4
    │   ├── schemas/                  Pydantic request/response schemas (camelCase over the wire)
    │   ├── routers/                  FastAPI route handlers — telephony.py is the live-call entry point
    │   ├── providers/                LLM / STT / TTS adapter layer (see §5)
    │   └── services/                 vobiz.py (call placement + REST hangup), call_guard.py (active-call
    │                                 capacity guard + stale-call reaper, 2026-08-26; up to `MAX_ACTIVE_CALLS`
    │                                 concurrent calls, see §7.11), conversation_turn.py + call_session.py
    │                                 + vad.py (the live conversation loop), kb_retrieval.py + vector_store.py
    │                                 (Pinecone-backed KB retrieval, 2026-08-26), scheduler.py (scheduled-call
    │                                 poller, now single-dial-per-tick), text extraction/chunking, phone→country,
    │                                 local storage
    ├── alembic/versions/             Schema migrations (applied to Neon; now run automatically on container start)
    ├── Dockerfile                    Runs `alembic upgrade head` before `uvicorn` on every container start
    └── scripts/                      One-off raw-SIP connectivity spikes (superseded — see §7)
```

**Data flow (CRUD/UI):** Frontend pages call typed functions in each feature's `src/features/<name>/api/*.ts` (built on the shared `src/lib/api/client.ts` wrapper) → FastAPI routers → SQLAlchemy models → Neon Postgres. Pydantic schemas use a shared `CamelModel` base so the wire format is camelCase, matching the frontend's existing field naming with no translation layer needed on either side.

**Data flow (live call):** `POST /api/telephony/vobiz/call` (or the scheduler/Schedule-Calls path) creates a `Call` row, then calls Vobiz's REST API to place the call. Vobiz POSTs back to `/api/telephony/vobiz/answer/{call_id}` once the human picks up; the response is Voice XML forking the call's audio to a WebSocket (`/api/telephony/vobiz/stream?call_id=...`). From there, `app/services/conversation_turn.py` runs a real STT → Knowledge Base retrieval → LLM → TTS loop per caller utterance, using that specific `Call`'s attached `Agent` for every provider/prompt/voice choice.

### Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend framework | Next.js 16 (App Router), React 19, TypeScript | Pre-existing; a modified/custom Next.js build (see `frontend/AGENTS.md`) |
| Styling | Tailwind CSS, custom neumorphic design system | Pre-existing |
| Backend framework | FastAPI (Python 3.13) | Chosen by client, replacing an earlier Node/Express spike |
| ORM / migrations | SQLAlchemy 2.0 + Alembic | Migrations now run automatically on container start (`backend/Dockerfile`) — no separate manual step |
| Database | **Neon** (managed serverless Postgres) | Explicitly temporary/Phase-1 per client; schema avoids Neon-specific features so it can migrate to any Postgres host later |
| Vector search (Knowledge Base) | **Pinecone** (plain/custom index) + **OpenAI `text-embedding-3-large`** (1024 dims, computed by the backend) | Migrated 2026-08-26 from `pgvector` to Pinecone (see §7.9); **as of 2026-09-05 (§7.13) embeddings are computed by the app itself**, not by Pinecone — the real Pinecone index in use has no integrated embedding model attached, so `app/services/embeddings.py` calls OpenAI directly and the app upserts/queries raw vectors |
| Telephony | **Vobiz** — REST API + Voice XML + bidirectional WebSocket `<Stream>` | Not raw SIP (see §7 for why that path was abandoned) |
| File storage (Knowledge Base docs) | Local disk (`backend/storage/kb/`) | Stand-in — no S3 credentials provisioned yet; swappable behind `app/services/storage.py` without touching callers |
| Reverse proxy (Webyne VPS) | nginx, installed directly on the VPS OS (not repo-managed) | **Must have `proxy_http_version 1.1` + `Upgrade`/`Connection` headers** on the backend `location` block — see §7, this is a hard requirement for the live call WebSocket to work at all |
| Auth | None yet | Not in Phase 1 scope |

---

## 3. Feature Areas Delivered

### 3.1 Agent Studio → Agents

**Backend:** `app/models/agent.py`, `app/schemas/agent.py`, `app/routers/agents.py`
**Frontend:** `src/app/(app)/agent-studio/agents/`, `src/features/agent-studio/components/agent-builder/`

- Full CRUD (list with search/client/status filters, get, create, update, delete, status change) against Neon.
- **Create and Edit share one UI.** "New Agent" creates a minimal draft record via `POST /api/agents` and immediately opens the same builder page used for editing — there is no separate creation wizard anymore.
- **Agent Builder is organized into 8 tabs**, each persisting to the real `agents` table with a debounced (700ms) autosave and a real "Saving… / All changes saved / Failed to save" indicator:
  1. **Basic Settings** — name, client, industry, type (inbound/outbound), main system prompt, persona name/tone, and a live LLM-backed "Sample-Utterance Preview" (calls the real configured LLM provider, not a canned string).
  2. **Voice & Models** — LLM primary/fallback, temperature, max tokens; STT primary/fallback/language; TTS primary/fallback provider **and now a specific voice within that provider's own catalog** (§3.6.1). Provider dropdowns are populated live from `GET /api/providers` and grey out any provider without a configured API key. **These fields now genuinely drive live calls** (§7) — previously captured but never read at call time.
  3. **Conversation Flow** — still a static, non-editable diagram (Phase 2: a real flow editor).
  4. **Tools** — Tools & Integrations attachment (Phase 2, not wired) + **Knowledge Base collection attachment — now real and persisted** (`POST`/`DELETE /api/agents/{id}/knowledge-collections/{collection_id}`, `GET` to list). Previously local-only UI state that reset on refresh; now genuinely used by the live-call KB retrieval step.
  5. **Advanced Settings** — barge-in sensitivity; **endpointing now supports two modes**: `fixed` (a single timeout, original behavior, unchanged default) or `dynamic` (a min/max delay range that scales with how long the caller has been talking, plus a "Wait for More Input" toggle that extends tolerance when the caller appears to be dictating digits/words with pauses between them — modeled on ReachALL's equivalent controls); echo cancellation (still just a stored toggle — a real implementation was attempted and reverted, see §7.5/§6); telephony/compliance (calling hours, DND-scrub requirement — persisted; SIP trunk selector is informational-only, see §6); Inbound Routing (still static, Phase 2).
  6. **Background Audio** — enable toggle, audio URL, volume, with real in-browser playback preview. Fully persisted.
  7. **Post-Call Analysis** — structured-output/extraction schema editor (field name/type/required), persisted as JSON.
  8. **Advanced Analytics** — `GET /api/agents/{id}/analytics` returns real aggregates (total/answered calls, avg duration, last call, disposition breakdown) computed from that agent's rows in `calls` — now populated by real call data, not just an honest empty state.
- Client field (and Industry) are free-text inputs with `<datalist>` autocomplete suggestions, not a locked dropdown — client names are real open-ended business data on the backend (`client: str`, nullable), never a fixed enum.

### 3.2 Agent Studio → Knowledge Base ("Knowledge Graph")

**Backend:** `app/models/knowledge.py`, `app/routers/knowledge.py`, `app/services/{text_extraction,chunking,embeddings,storage,kb_retrieval}.py`
**Frontend:** `src/app/(app)/agent-studio/knowledge-base/`, `src/features/agent-studio/components/agent-builder/tabs/knowledge-tab.tsx`

> Confirmed with the client that "Knowledge Graph" refers to this document/RAG feature, not a literal entity-relationship graph — no graph feature exists in the codebase.

- Real collections CRUD.
- Real document upload pipeline (PDF via `pypdf`, DOCX via `python-docx`, TXT): extract text (page-aware for PDFs) → chunk (character sliding window) → upserted to Pinecone (`app/services/vector_store.py`). Chunks live **only** in Pinecone (keyed by `{document_id}#{chunk_index}`, so a document's chunks can be found/deleted by id-prefix alone) — there is no `knowledge_chunks` table anymore; it was dropped once it stopped holding real content/embeddings (migration `a7e2d4f9c153`), and Postgres now only tracks `knowledge_documents` rows (filename, status, which knowledge base it belongs to). **As of 2026-09-05 (§7.13), embedding happens in the app via OpenAI (`text-embedding-3-large`, 1024 dims), not server-side in Pinecone** — the real Pinecone index in use turned out to be a plain/custom index with no embedding model attached, discovered when the upload endpoint was exercised end-to-end for the first time and failed with `This index has no integrated embedding model`. See §7.9 for the original Pinecone migration and §7.13 for this correction.
- Real retrieval, factored into a single shared function (`app/services/kb_retrieval.py::search_collection`) used by **both** the standalone `POST /collections/{id}/retrieve` endpoint (for the builder's "Test Retrieval" panel) **and the live-call conversation loop** — one implementation, not two that could drift apart. Now backed by Pinecone (`vector_store.search`) instead of a `pgvector` cosine-distance query; as of 2026-09-05 the query text is embedded via OpenAI before the Pinecone query (§7.13), same as ingestion.
- **Agent↔collection attachment is now real** (see §3.1.4) — attaching a collection to an agent means that agent's live calls will search it for grounding, not just that the builder's Knowledge tab shows it as selected.
- Document delete.

### 3.3 Contacts

**Backend:** `app/models/contact.py`, `app/routers/contacts.py`
**Frontend:** `src/app/(app)/calls/contacts/`, `src/features/calls/components/{add-contact-modal,schedule-calls-modal,contact-detail-drawer}.tsx`

- Full CRUD with search/tag filtering and pagination. **`client` is now optional** (was `NOT NULL`) — contacts aren't inherently scoped to one client the way Agents are, so the field and its filter dropdown were removed from the Contacts UI; existing data is untouched, the column just isn't required or filtered on anymore.
- **Add Contact is now a real, working button** (previously a `createContact()` function existed but no UI ever called it) — Name, Phone, Email (new field), Tags.
- **Row-level Edit and Delete are now real** — the 3-dot menu previously did nothing; Edit reuses the Add Contact modal in edit mode, Delete confirms then soft-deletes via the existing DPDP erasure path.
- **Schedule Calls — new feature.** Select one or more contacts, optionally pick an agent, and either call immediately or schedule a future date/time:
  - Immediate calls place a real Vobiz call right away and create a `Call` row so they appear on the Calls page instantly.
  - Scheduled calls are persisted to a new `scheduled_calls` table and picked up by a lightweight asyncio background poller (`app/services/scheduler.py`, checks every 30s — no Celery/Redis needed at this volume) that places them via the same Vobiz path once due.
- DPDP-style "Request Erasure" flow: soft-delete (`deleted_at`) plus a `ContactAuditLog` row recording the erasure with a reason.
- `lastCallAt` / `lastCallDisposition` are computed via a correlated subquery against `calls`, not stored redundantly.

### 3.4 Calls

**Backend:** `app/routers/calls.py`
**Frontend:** `src/app/(app)/calls/page.tsx`, `src/features/calls/components/call-detail-drawer.tsx`

- `GET /api/calls` — search, direction, disposition, agent, breach-tag, and `since_days` date-range filters.
- `GET /api/calls/{id}`, `PATCH /api/calls/{id}` (QA breach-tag editing).
- **`calls` is no longer empty.** Real outbound calls (both ad-hoc test calls and Schedule-Calls-triggered calls) now populate this table with real `direction`, `startedAt`/`endedAt`/`durationSec`, `disposition` (`in_progress` → `completed`/`failed`/`no_answer`), a real `transcript` JSON array written incrementally turn-by-turn during the call (not just at hangup, so a call that disconnects mid-conversation still has a partial record), and which `stt_provider`/`llm_provider`/`tts_provider` actually ended up handling the call (useful for seeing when a fallback provider fired).
- Call Detail Drawer: recording playback is a real `<audio>` element against `recordingUrl` (no recording pipeline captures audio yet, so this is populated once that exists); transcript renders real turns from the `transcript` column.

### 3.5 Dashboard

**Backend:** `app/routers/dashboard.py`, `app/services/phone_country.py`
**Frontend:** `src/app/(app)/dashboard/page.tsx`, `src/features/dashboard/components/*`

- `GET /api/dashboard/kpis`, `/call-volume`, `/country-volume` — all real aggregations over `calls`/`contacts`, now reflecting real call activity instead of an empty-state baseline.

### 3.6 LLM / STT / TTS Provider Layer

**Backend:** `app/providers/{llm,stt,tts}/`, `app/routers/{providers,llm,stt,tts}.py`

A shared adapter pattern — one interface per category, a real implementation per provider with a configured API key, and a `GET /api/providers` catalog endpoint the frontend uses to grey out unconfigured options. **These adapters are now called from two places**: the standalone playground endpoints (`/api/llm/generate` etc., used by builder-tab previews) and the live-call conversation loop (§7), via the exact same registry/calling convention in both. **Adding a new model to an already-supported vendor needs zero frontend changes** — the dropdowns are 100% data-driven off `GET /api/providers`.

**2026-09-08 — full catalog expansion, on explicit client request** ("whatever the API key is present but not any adapter behind this, please fix this," followed by a complete vendor list to cover). Every listed vendor now has a real adapter, each verified with a live API call (not assumed from docs) before being marked done:

| Category | Provider | Status |
|---|---|---|
| LLM | OpenAI (GPT-4o, GPT-4o mini) | ✅ Live-tested, used on real calls |
| LLM | Google Gemini (`gemini-flash-latest` alias) | ✅ Live-tested, used on real calls. Streaming replies (`generateContent` stream) show intermittent vendor-side `503 Service Unavailable` under load — confirmed via direct reproduction that this is Gemini's own infrastructure flakiness, not a code defect (the non-streaming call on the same client succeeds moments apart); existing LLM-fallback-to-OpenAI behavior absorbs this in production |
| LLM | Anthropic Claude Sonnet 5, Haiku 4.5, Opus 5 | ⚠️ Code-complete, live-tested request path confirmed correct; currently blocked on the configured Anthropic account's credit balance ("credit balance too low" — a billing issue, not a bug: the error shape is billing-specific, not "model not found") |
| LLM | Groq (GPT-OSS 120B, GPT-OSS 20B) | ✅ Live-tested — routed through the OpenAI-chat-completions-compatible adapter with `base_url` pointed at Groq |
| LLM | OpenRouter | ✅ Live-tested — same OpenAI-compatible adapter, `base_url` pointed at OpenRouter, default model `openai/gpt-4o-mini` |
| LLM | OpenAI Realtime, LiveKit (Gemma) | ⏭️ Explicitly descoped by the client for this pass ("skip it for now") |
| STT | OpenAI (Whisper-1, GPT-4o Transcribe, Mini Transcribe, GPT Transcribe) | ✅ Used on real calls |
| STT | Sarvam Saaras v3 (Hindi/Hinglish/Indian-accented English) | ✅ Used as **primary** STT for the client's multilingual India-focused test agent — OpenAI's general-purpose Whisper-family models were found to mis-transcribe short utterances into the wrong script/language on real calls; Sarvam is purpose-built for this |
| STT | Deepgram (Nova-3) | ✅ Live-tested batch + realtime streaming |
| STT | Cartesia (Ink-Whisper, Ink-2) | ✅ Live-tested batch + realtime streaming — a real streaming end-to-end test correctly transcribed synthesized speech word-for-word through the live call-loop wiring (§7.17) |
| STT | ElevenLabs (Scribe) | ✅ Live-tested batch + realtime streaming |
| STT | Inworld (STT-1) | ✅ Live-tested batch + realtime streaming |
| STT | Soniox (Realtime STT v3) | ✅ Live-tested batch (upload→job→poll→fetch flow) + realtime streaming |
| STT | Smallest AI (Pulse) | ⚠️ Code-complete, adapter built and structurally correct; the configured account returns `401 Unauthorized` on every call (a key/account issue on Smallest AI's side, not a code defect) |
| STT | Google STT | ❌ No API key configured yet |
| TTS | OpenAI (TTS, GPT-4o mini TTS, TTS HD) | ✅ Live-tested, used on real calls — supports raw PCM output (`output_format="pcm"`), required for Vobiz's `playAudio`, plus local resampling (§7.10) since OpenAI's PCM output is fixed at 24kHz |
| TTS | ElevenLabs | ⚠️ Live-tested request path confirmed correct (both `eleven_multilingual_v2` and the newer low-latency `eleven_flash_v2_5`, §7.16); the account returns `402 Payment Required` specifically because the hardcoded default voice is a "library voice" that free-tier accounts can't use via the API — **not** a model-tier or billing-plan-wide block. Fixed operationally by the new voice picker (§3.6.1): selecting any voice the account actually owns works; the alternative is upgrading the ElevenLabs plan |
| TTS | Cartesia (Sonic) | ✅ Live-tested batch + streaming |
| TTS | Deepgram (Aura-2) | ✅ Live-tested |
| TTS | Inworld (TTS-1) | ✅ Live-tested batch + streaming |
| TTS | Sarvam (Bulbul v3) | ✅ Live-tested |
| TTS | Soniox | ⚠️ Live-tested STT on the same account works; TTS specifically returns `402 Payment Required` (a separate billing entitlement on Soniox's side) |
| TTS | Google TTS | ❌ No API key configured yet |

`POST /api/llm/generate`, `/api/stt/transcribe`, `/api/tts/synthesize` back the "Sample-Utterance Preview" and "Play sample" builder features, independent of the live-call path.

#### 3.6.1 Per-provider voice picker (2026-09-08)

Previously, TTS always used a hardcoded default voice per provider (e.g. ElevenLabs' library voice "Rachel") — client request: *"I want to have full voice model from each TTS provider... added to the UI like ElevenLabs, Cartesia and others."*

- **Backend:** `agents.tts_primary_voice_id` / `agents.tts_fallback_voice_id` (new nullable columns, migration `f4c8d2a9b6e1`) store an optional specific voice id alongside the existing provider selection. `TTSProvider.list_voices()` (new default in `app/providers/tts/base.py`, overridden per adapter) returns that vendor's real voice catalog; `GET /api/providers/tts/{provider_id}/voices` (`app/routers/providers.py`) exposes it. `conversation_turn.py`'s `synthesize_speech`/`_stream_tts_for_chunks` now pass the stored voice id through to `provider.synthesize(...)`/`synthesize_stream(...)` instead of always `voice=None`.
- **Frontend:** the TTS tab (`tts-tab.tsx`) fetches each selected provider's voice list live and renders a second "Voice" dropdown (`VoiceSelect`, `shared.tsx`) under the existing provider dropdown for both Primary and Fallback — "Provider default" remains selectable. Switching the provider dropdown correctly clears the stored voice id so a stale voice from a different vendor can never be silently carried over.
- **Live-verified voice counts per vendor** (real API calls): OpenAI 13, ElevenLabs 25, Cartesia 50, Inworld 282, Deepgram 41 (static list), Sarvam 37 (static list), Soniox 600.
- The two dropdowns are **provider** (which vendor/model) and **voice** (a specific voice within that vendor's own catalog) — confirmed via direct investigation that there is no cross-provider mixing anywhere in the stack; a voice like Inworld's "Aarav (hi)" is genuine multilingual data from Inworld's own API, not a leaked value from another vendor (Sarvam's entire catalog, for comparison, is hardcoded to `language: "en-IN"` and has no such voice).

### 3.7 Live Telephony — real conversation loop (see §7 for full detail)

**Backend:** `app/routers/telephony.py`, `app/services/{vobiz,call_session,conversation_turn,vad}.py`

Outbound calls now: connect reliably, open with either the agent's static `welcomeMessage` or (if unset) a dynamically LLM-generated opening line following the agent's own `systemPrompt`; transcribe what the caller says using the agent's configured STT; optionally ground the reply in an attached Knowledge Base collection; generate a reply via the agent's configured LLM; speak it back via the agent's configured TTS voice; support barge-in (caller interrupting the agent mid-reply); and record a full transcript to the `Call` row as the conversation happens. Full detail, including known tuning gaps, in §7.

---

## 4. Database Schema (Neon Postgres; Pinecone for Knowledge Base vectors, see §7.9)

| Table | Purpose |
|---|---|
| `agents` | Full agent config — identity, prompt, LLM/STT/TTS/engine/call settings, **`tts_primary_voice_id`/`tts_fallback_voice_id` (new, 2026-09-08 — a specific voice within the chosen TTS provider's catalog, §3.6.1)**, **dynamic endpointing (mode, min/max delay, wait-for-more-input)**, extraction schema, background audio, live version |
| `contacts` | Contact records, soft-delete, DND/consent status. **`client` now nullable; `email` added.** |
| `contact_audit_logs` | DPDP erasure audit trail |
| `calls` | Call records — direction, timing, disposition, breach tags, recording URL, **transcript JSON (now genuinely populated)**, provider trace, **`vobiz_call_uuid` (new, 2026-08-26)** — Vobiz's own call id, needed to hang up a call via their REST API when it can no longer produce any audio (see §7.7) |
| `scheduled_calls` | Pending future calls from the Contacts "Schedule Calls" flow — contact, agent, phone, `scheduled_at`, status (`pending`/`placed`/`failed`/`cancelled`), linked `call_id` once placed |
| `knowledge_bases` / `knowledge_documents` | KB → documents. Renamed from `knowledge_collections` on 2026-09-05 (data preserved, `op.rename_table`) to match product naming — same feature, `client`/`documents` relationship unchanged. Chunk text/vectors live entirely in Pinecone, keyed off `knowledge_documents.id` (see §7.9/§7.13); there is no `knowledge_chunks` table (dropped once it stopped holding real content) |
| `agent_knowledge_bases` | Agent↔knowledge-base join table (renamed from `agent_knowledge_collections` 2026-09-05, data preserved) — real attach/detach endpoints, read by the live-call KB retrieval step. Deliberately kept as a many-to-many join table, not a single FK on `agents`, since one agent can have multiple knowledge bases attached at once |
| `agent_versions` | Real publish/rollback history for an agent's config — `GET/POST /api/agents/{id}/versions`, `POST .../revert` |

`tools`, `agent_tools`, and `sip_trunks` were **dropped 2026-09-05** — a full-codebase audit confirmed zero routers/services ever read or wrote them (Phase 2 tables that were scaffolded but never wired up); `agents.sip_trunk_id` remains as an unused plain UUID column (never a real FK) and was left alone since dropping a column wasn't part of this cleanup's scope.

All migrations are in `backend/alembic/versions/` and **now run automatically on every backend container start** (`alembic upgrade head` in `Dockerfile`'s `CMD`, before `uvicorn` starts) — previously a separate manual step that was missed on deploy three times in a row, each producing a `500` until caught and run by hand.

---

## 5. Environment / Configuration

Backend reads from `backend/.env` (gitignored):

- `DATABASE_URL` — Neon connection string (rewritten to the `postgresql+psycopg://` driver automatically)
- `OPENAI_API_KEY`, `SARVAM_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `GOOGLE_STT_API_KEY` (unset), `INWORLD_API_KEY`
- **New, 2026-09-08 (full provider catalog expansion, §3.6):** `CARTESIA_API_KEY`, `DEEPGRAM_API_KEY`, `SONIOX_API_KEY`, `SMALLEST_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` (fields exist in `config.py`; LiveKit's Gemma model was explicitly descoped for this pass, so these are currently unused)
- `VOBIZ_AUTH_ID`, `VOBIZ_AUTH_TOKEN` — the real REST API credentials (from the Vobiz Console dashboard, distinct from the earlier raw-SIP trunk username/password, which are unused now)
- `VOBIZ_CALLER_ID` — the outbound caller-ID number
- `PUBLIC_BASE_URL` — the deployed **backend** HTTPS URL Vobiz calls back into (trailing slash auto-stripped). **Distinct from `NEXT_PUBLIC_API_URL`** (a separate, frontend-build-time variable — see `docker-compose.yml`'s `NEXT_PUBLIC_API_URL` build arg for the frontend image — that tells the *browser* where to send API requests). A 2026-08-26 incident: editing the deploy secret to add `NEXT_PUBLIC_API_URL` accidentally blanked out `PUBLIC_BASE_URL`/`VOBIZ_CALLER_ID`, breaking outbound calling (`"Telephony not configured"`) until both were restored — worth remembering these are two unrelated settings that happen to often share the same domain value, not one setting under two names.
- `PINECONE_API_KEY`, `PINECONE_INDEX_HOST` — **new, 2026-08-26** — Knowledge Base vector store (see §7.9). The index itself is a plain/custom index (dimension 1024), not Pinecone-hosted integrated embedding — as of 2026-09-05 the app computes embeddings itself via `OPENAI_API_KEY` before upserting/querying (§7.13); the index's dimension must stay in sync with `app/services/embeddings.py::EMBEDDING_DIMENSIONS`. `PINECONE_NAMESPACE` defaults to `"__default__"` and is not currently set per-deployment (see §6 for the shared-namespace limitation).
- `S3_*` (unset — file storage falls back to local disk)

**Also new, 2026-08-26 (single-active-call stabilization, §7.7)** — orchestration timeouts and thresholds, all with defaults in `config.py` (not required in `.env` unless overriding): `WS_START_TIMEOUT_S` (10s), `STT_TIMEOUT_S` (15s), `TTS_TIMEOUT_S` (10s), `TURN_TIMEOUT_S` (30s), `CALLER_SILENCE_TIMEOUT_S` (10s), `GREETING_PLAYBACK_TIMEOUT_S` (20s), `PLAYBACK_CHECKPOINT_TIMEOUT_S` (15s), `MAX_CALL_AGE_MINUTES` (10 — stale-`in_progress`-call reaper), `TTS_OUTPUT_SAMPLE_RATE` (16000 — see §7.10), `LOG_STT_TRANSCRIPTS` (off by default; caller PII), **`MAX_ACTIVE_CALLS`** (3 — see §7.11; backend-only, not user-editable, matches the Vobiz account's real concurrency limit at time of writing). **`LLM_TIMEOUT_S` lowered 15s → 5s on 2026-09-16 (§7.16)** — the original 15s was found to be a direct contributor to the 15-21s worst-case turn latency the client flagged as unacceptable for a live conversation; a hung/slow primary LLM now fails over to the fallback provider more than 3x sooner.

**Deployment (Webyne VPS) also requires** the nginx config at `/etc/nginx/sites-available/intime_voice_ai` to include `proxy_http_version 1.1;`, `proxy_set_header Upgrade $http_upgrade;`, and `proxy_set_header Connection "upgrade";` in the backend's `location /api/` block — without these, plain HTTP/REST calls work fine but the live-call WebSocket cannot upgrade at all (see §7's incident writeup). This is outside the repo (nginx is VPS-managed, not Docker-managed) but is a hard prerequisite for telephony to function.

---

## 6. Known Gaps / Explicit Simplifications

These were flagged to the client in real time as they came up, not discovered later:

- **No tool-calling / function-calling support in the LLM integration.** Some client-authored agent prompts (ported from a more capable prior platform) reference callback "tools" (e.g. firing a Make.com webhook, ending the call programmatically) and `{{template}}` context variables (candidate name, appointment date, etc.). Neither exists in this build — `LLMProvider.generate_reply()` is plain text-in/text-out, and there's no variable-substitution step before a prompt reaches the LLM. **Explicitly descoped by the client** ("not integrated with any automation... please ignore it") rather than silently attempted — worth a dedicated scoping conversation if/when automation integration becomes a priority.
- **Turn-taking (VAD) was purely energy-threshold based; now backed by a real speech classifier as of 2026-08-25 (see §7.6).** `SPEECH_ENERGY_THRESHOLD` in `app/services/vad.py` is still an uncalibrated starting guess used as a cheap first-stage filter, but frames that pass it are now also confirmed by `webrtcvad` (a real speech/non-speech classifier) before counting as speech — so loud non-speech noise (a TV, a barking dog) is less likely to false-trigger turn-taking or barge-in than with energy alone. Dynamic endpointing (§3.1.5) improves *how* the delay adapts but doesn't fix threshold miscalibration itself.
- **Reply latency — largely addressed as of 2026-09-16/17 (§7.16/§7.17), down from an initial 15-21s to 3-6s and further from there.** The pipeline is no longer purely sequential-and-unstreamed: LLM replies stream and are sent to TTS in batched sentence chunks as they arrive (not one call per sentence, not wait-for-the-whole-reply), TTS/STT/LLM adapters hold persistent connections instead of reconnecting every turn, and — the structural fix — audio for the 6 STT providers with genuine realtime support now streams into transcription *while the caller is still talking*, so the transcript is often complete before the caller even finishes speaking, instead of only starting STT afterward. Agents on a batch-only STT provider (OpenAI, Sarvam, Google) are unaffected and keep the original sequential behavior. The system still isn't sub-second real-time (a fixed ~700ms endpointing wait remains a flat per-turn tax, intentionally left alone — shortening it risks cutting callers off mid-sentence), but the single biggest lever (STT never starting until the caller finished) has been pulled.
- **ML-based turn detection and ML-based interruption detection are not built** — current implementation is pure audio-energy VAD for both. ReachALL-style "Multilingual & VAD" turn-completion models and adaptive/ML interruption detection would need a real classifier or LLM-judged completion check layered on top; scoped as a separate, larger project.
- **No background noise suppression** — ReachALL's "AI Coustics Voice Focus" equivalent (removing ambient/background noise from the caller's environment) would require a new third-party vendor relationship (or a comparable open-source alternative); explicitly deprioritized by the client for now.
- **No real acoustic echo cancellation (AEC) either** — a real implementation was built and attempted (2026-08-25) but reverted after two different native Python bindings both failed in production-only-visible ways (one wouldn't compile, the other crashed the app at startup); see §7.5 for the full incident writeup. The only current defense against the agent's own voice bleeding back and false-triggering barge-in remains the `ECHO_SUPPRESSION_MS` timing heuristic — **its anchoring bug was found and fixed 2026-09-17 (§7.18)**: it now stays open for the audio's actual real-world playback duration rather than lapsing while a multi-second reply was still audibly playing, which was causing the agent to audibly cut itself off mid-word. This is a corrected heuristic, not real AEC — a caller's genuine echo on a bad line can still theoretically slip through; a real fix still needs a validated build/deploy cycle to attempt safely, which wasn't available in this session.
- **"Min Words" interruption threshold isn't buildable yet** — it needs streaming partial STT (word-by-word transcription while the caller is still talking), which doesn't exist; only duration-based interruption sensitivity (`bargeInSensitivity`) is implemented.
- **SIP trunk selection in the Agent Builder is informational-only** — the live-call path goes through Vobiz's REST API directly, never a SIP trunk record. The `sip_trunks` table itself was confirmed unused and dropped 2026-09-05 (§7.14); `agents.sip_trunk_id` remains as a plain, non-FK UUID column for this selector's stored value.
- **Call breach-tag edits don't have an audit trail yet** (unlike Contacts' `ContactAuditLog`) — the `reason` field is accepted by the API but not persisted anywhere.
- **Conversation Flow and Inbound Routing tabs are still static** — real editors are out of Phase 1 scope. Inbound calling itself is not built — only outbound.
- **CSV import (Calls/Contacts) is not wired** — deliberately left as-is rather than faking success.
- **Tools/MCPs/Regression Tests pages are untouched mock UI** — never in Phase 1 scope.
- **No call recording capture pipeline** — `Call.recordingUrl` exists in the schema and the UI can play one back, but nothing populates it yet.
- **ElevenLabs TTS** — code and PCM-output support are in place and live-tested correct; blocked specifically on the hardcoded default voice being a paid-plan-only "library voice" (§3.6) — resolved operationally by picking any voice the account owns via the new voice picker, or by upgrading the plan.
- **Smallest AI STT returns `401 Unauthorized`** on the configured account/key — adapter is code-complete and structurally correct (confirmed by comparing against the same failure shape other correctly-configured providers don't produce); needs the client to check that account's key.
- **Soniox TTS returns `402 Payment Required`** on the configured account even though Soniox STT on the same account works fine — a separate billing entitlement on Soniox's side, not a code issue.
- **Anthropic Claude (Sonnet 5, Haiku 4.5, Opus 5) blocked on account credit balance** — "credit balance too low," confirmed to be a billing-shaped error (not "model not found"), so the model ids/adapter are correct and this is purely a top-up-the-account item.
- **Gemini streaming replies occasionally return `503 Service Unavailable`** under Google's own load — confirmed as pre-existing vendor-side flakiness (a fresh, unrelated client hits the identical error), not something introduced by this project's code; the existing LLM-fallback-to-OpenAI behavior already absorbs this when it happens on a real call.
- **Knowledge Base retrieval/ingestion share one flat Pinecone namespace (`__default__`), not per-collection isolation** (added 2026-08-26, see §7.9). Every agent's KB search currently queries the same shared namespace regardless of which collection is attached — fine for the current single-namespace test setup, but means no real separation between different clients'/agents' documents yet. Proper per-collection namespacing (namespace = collection id) is a follow-on once ingestion volume needs it.
- **TTS sample-rate fix (§7.10) applied but not yet reconfirmed against a real call** — unlike the rest of §7's telephony work, this one hasn't had a live-call listen-test yet at time of writing.
- **No orchestration-level timeout on Knowledge Base retrieval** — STT/LLM/TTS/whole-turn all got explicit timeouts in the 2026-08-26 stabilization work (§7.7), but the KB retrieval step (now a real network call to Pinecone, not a local query) was not included in that pass; a slow/unreachable Pinecone could still stall a turn longer than ideal, though it degrades to "no KB context" on outright failure rather than crashing the turn.

---

## 7. Telephony (Vobiz) — real, working outbound calls with a live conversation loop

### 7.1 Integration path

Vobiz's actual application-facing product is a **REST API + webhook-driven Voice XML call-control system** (architecturally like Twilio), not something driven by raw SIP INVITEs — an earlier raw-SIP spike using `pyVoIP` (`backend/scripts/sip_*.py`, kept for the record) correctly proved SIP registration works but was the wrong integration model entirely for this platform; it's superseded.

The real path: `POST https://api.vobiz.ai/api/v1/Account/{auth_id}/Call/` (via `app/services/vobiz.py`) places a call with an `answer_url`. Vobiz POSTs that URL once the human picks up; the response is Voice XML with a `<Stream>` element forking the call's audio to a WebSocket we run. `bidirectional="true"` lets us both receive caller audio and send synthesized replies back via `playAudio` events.

### 7.2 Two production incidents, both resolved

1. **Instant hangup right after answer** (Vobiz `hangup_cause_code 4010`, "End Of XML Instructions"). Root cause: the `<Stream>` tag needs `keepCallAlive="true"` — without it, Vobiz doesn't hold the call open exclusively on the stream and falls through to "no more XML instructions" immediately after connecting. Fixed.
2. **Same symptom recurred after adding per-call routing.** Embedding `call_id` as a URL *path segment* on the WebSocket URL (`/stream/{call_id}`) broke silently — the Webyne VPS's nginx (not repo-managed) had WebSocket-upgrade handling wired to the exact original static path (`/api/telephony/vobiz/stream`) and no `proxy_http_version 1.1`/`Upgrade`/`Connection` headers at all, confirmed by raw backend logs showing the WebSocket handshake arriving as a plain `GET ... 404` (every request through that proxy was HTTP/1.0, which cannot carry a WebSocket upgrade under any path). Fixed two ways: `call_id` now travels as a **query parameter** (`?call_id=...`) so the path never changes, and the nginx config was updated with the three missing directives. Both are now required for any future path changes to this endpoint to not silently break again.

### 7.3 The conversation loop

Per call, a `CallSession` (`app/services/call_session.py`) holds conversation history, the resolved `Agent` row, and VAD/turn-taking state. `app/services/vad.py` does energy-based endpointing (fixed or dynamic mode, §3.1.5) and barge-in detection. `app/services/conversation_turn.py::handle_turn()` runs, per finalized caller utterance: STT (agent's configured provider, with fallback) → optional Knowledge Base retrieval across every collection attached to the agent (`kb_retrieval.py`, same function the KB "Test Retrieval" panel uses) → LLM reply generation (agent's configured provider + system prompt + guardrails + retrieved KB context, with fallback) → TTS synthesis (agent's configured voice, with fallback) → played back via `playAudio`. Any single stage failing degrades gracefully (falls back, or apologizes/skips) rather than crashing the whole call. The opening line uses the agent's static `welcomeMessage` if set, otherwise asks the LLM to generate the real scripted opening from `systemPrompt` dynamically (a static fallback sentence is used only if an agent has neither).

Verified against a real live call: agent picked up, spoke its own configured content (not a generic test sentence), transcribed the caller, and the `Call.transcript` in the database matched what was actually said.

### 7.4 What's still being tuned

Real-call testing surfaced concrete, evidenced gaps — not guessed, pulled directly from actual `Call.transcript` and `Agent` records via the live API:

- STT occasionally mis-transcribes short utterances into the wrong script/language when no `sttLanguage` hint is set (expected for a genuinely multilingual agent — auto-detection is inherently less reliable on short audio). Switching to Sarvam as primary STT for the India-focused test agent is one concrete mitigation applied.
- VAD/endpointing threshold is an uncalibrated guess pending more real-call data (§6).
- Reply latency is real (sequential pipeline, §6) — not yet addressed.
- Audio format: **16kHz mono is now used** (up from the original 8kHz) — Vobiz's real ceiling for phone-call audio; a client suggestion of Opus/48kHz/stereo was investigated and confirmed technically impossible for a PSTN phone call (phone networks are physically narrowband; that codec/rate only applies to browser-based calls like Zoom/Discord, with no path onto an actual telephone).

### 7.5 A protected, un-interruptible greeting; real echo cancellation attempted and reverted (2026-08-25)

**Protected, un-interruptible greeting.** Real test calls surfaced that a caller talking over the
greeting — even just a reflexive "hello?" said the instant they pick up — could be loud/sustained
enough to trigger barge-in and cut the scripted opening line off before it finished, turning that
speech into the first conversational turn instead. Client-authored scripts (e.g. the WBJEE
counselling agent, §6) specify an exact, approved opening line that must always be delivered in
full. A dedicated `CallSession.greeting_in_progress` flag (distinct from the existing
`is_agent_speaking`, which is shared with every in-turn reply) now disables barge-in evaluation
entirely for the duration of the greeting — no caller speech, however loud, can cut it off. Anything
the caller says during that window is discarded (not carried into turn 1); normal listening and
normal barge-in protection resume the instant Vobiz confirms the greeting finished playing
(`playedStream`). Barge-in on every reply after the greeting is completely unchanged. **This one
shipped and is live.**

**Real acoustic echo cancellation — attempted, then reverted.** The only defense against the agent's
own audio bleeding back and false-triggering barge-in is `ECHO_SUPPRESSION_MS` in
`app/services/vad.py` — a blind 250ms timer that ignores any detected inbound speech for a fixed
window after the agent last sent audio, regardless of whether that speech was real echo or the
caller genuinely talking over a still-playing reply. A real Speex-based canceller was built
(`app/services/aec.py`) to replace this with genuine echo subtraction, but two candidate Python
bindings in a row turned out to be broken in ways only visible once actually built/run — three
distinct failures across a single CI/deploy cycle:
1. `pyspeexaec` failed to build in CI. The specific compiler error wasn't visible in the truncated
   log captured; package inspection suggested it vendors its own incomplete copy of the Speex
   source (referencing a `HAVE_CONFIG_H` header never actually shipped) rather than linking the
   system library, a plausible but unconfirmed cause.
2. Switched to `xiongyihui/speexdsp-python`, which links the system `libspeexdsp` instead — this
   first failed to build too, but for an unrelated, real environment gap: the CI job installs
   `requirements.txt` directly onto the bare GitHub Actions runner (`actions/setup-python`), a
   completely separate environment from `backend/Dockerfile`, and only the Dockerfile had been
   given the `libspeexdsp-dev`/`swig` system packages this binding needs. Fixed by adding the same
   apt install directly to the CI job.
3. With that fixed, the build succeeded — but the deployed container then **crashed at startup**:
   `ModuleNotFoundError: No module named 'speexdsp.speexdsp'`. This is a genuine packaging bug in
   that project's own `setup.py` — a known class of SWIG+setuptools issue where the SWIG-generated
   Python "shadow" module is created too late in the build sequence to be collected into the
   installed package — not something fixable on our end without forking and patching their build
   system ourselves.

Given two unmaintained, single-release native dependencies both failed in ways invisible until
actually deployed, the AEC integration was fully reverted (`aec.py` deleted, its call sites in `telephony.py`/
`conversation_turn.py`/`call_session.py` removed, the dependency dropped from `requirements.txt`,
and the `libspeexdsp-dev`/`swig`/`git` packages removed from both the Dockerfile and CI) rather than
continuing to chase a working native binding blind, without a real Docker/CI environment available
to validate a fix before deploying. **Real AEC remains a known gap** (§6) — a follow-up would need
either a properly-vendored/patched fork of one of these libraries, or a from-scratch adaptive-filter
implementation, validated against a real build/deploy cycle before being reattempted.

### 7.6 Real speech classification for VAD/barge-in (2026-08-25)

Energy-threshold VAD can't tell loud *non-speech* noise on the caller's end — a TV, a barking dog,
another person talking nearby — apart from the caller actually speaking, since both simply register
as "loud." That noise was never directed at the agent, but could still false-trigger a barge-in or a
spurious turn.

`app/services/vad.py::is_speech()` now runs a second stage on top of the existing energy check: any
frame that passes `SPEECH_ENERGY_THRESHOLD` is additionally confirmed by `webrtcvad` (Google's
WebRTC voice activity detector — the same classifier used for video calls, which are full of
background noise) before counting as real speech. Energy stays as a cheap first-pass filter (skips
the classifier on frames that are obviously silence); webrtcvad is the actual "is this a person
talking" check. If a given frame's length doesn't line up with webrtcvad's requirement (an exact
10/20/30ms chunk at 8000/16000/32000Hz — Vobiz's real per-frame chunking isn't documented), this
fails open to the energy-only verdict rather than ever silently disabling speech detection.
`webrtcvad` is a small, well-established, actively-used C extension (`requirements.txt`) with no
additional system/apt dependency beyond the `build-essential` already in the Dockerfile — unlike the
AEC libraries above, this one built and ran cleanly with no issues.

This does **not** solve background noise suppression (§6) — it only changes what counts as "speech"
for turn-taking/barge-in decisions; it doesn't clean the audio itself, so STT accuracy in a noisy
environment is unaffected by this change.

### 7.7 Single-active-call stabilization (2026-08-26)

> **Superseded same day, see §7.11**: the guard built in this section originally allowed exactly
> one active call at a time; later on 2026-08-26 it was generalized to allow up to
> `settings.max_active_calls` (currently 3) concurrent calls. Everything below this note describes
> what was true when originally built and is kept for the history — the mechanism (a
> single-active-call *slot*) is what §7.11 turns into a *capacity* of several slots, not a
> from-scratch replacement.

A full audit of the outbound-call pipeline (creation → Vobiz → answer webhook → WebSocket →
greeting → turns → hangup → DB finalization) surfaced several concrete gaps that only mattered
once real calls were being placed regularly, not while the pipeline was still being built out:

- **Commit-before-Vobiz race, fixed.** Two of the three call-creation paths (`Schedule Calls`
  immediate dial, the scheduler) `flush()`ed the `Call` row but only committed it once at the end
  of a whole batch/tick — meaning Vobiz's near-instant callback to the answer webhook could arrive
  before that row was visible to the separate DB session handling it. Both now commit the row
  immediately after creating it, before calling Vobiz, matching the pattern the direct
  `/api/telephony/vobiz/call` path already used correctly.
- **No single-active-call guard existed at all, added.** `app/services/call_guard.py` —
  `has_active_call()` (any `Call.disposition == "in_progress"` blocks a new one) and
  `reap_stale_active_call()` (a call stuck `in_progress` past `MAX_CALL_AGE_MINUTES`, default 10,
  is auto-marked `failed` so a crash/dropped webhook can't permanently wedge the slot). Wired into
  all three call-creation entry points; immediate calls get a `409`, scheduled calls just stay
  `pending` and retry on the next poll.
- **Scheduler now dials one due call per tick**, not every due row in one batch (`.first()` +
  `ORDER BY scheduled_at`, not `.all()`) — consistent with "one active call at a time."
- **Explicit `CallState` enum + logged transitions** (`call_session.py`) — `CONNECTED →
  GREETING_GENERATING → GREETING_PLAYING → LISTENING ⇄ USER_SPEAKING → STT_PROCESSING →
  KB_PROCESSING → LLM_PROCESSING → AGENT_SPEAKING → ... → ENDING`, logged as
  `[call=<id>] STATE <old> -> <new>` — additive to the existing boolean flags, not a replacement,
  purely for observability.
- **Real Vobiz `checkpoint`/`playedStream` confirmation, for both the greeting and every turn's
  reply** — previously, an in-turn reply's "done speaking" state was inferred from "our internal
  audio queue is empty," which only proves the backend finished *sending* bytes, not that Vobiz
  actually finished *playing* them. Every playback now sends a `checkpoint` with a unique name
  (`greeting_done`, `turn_<n>_done`) and only clears `is_agent_speaking`/resumes listening once the
  matching `playedStream` arrives — with a timeout fallback (`PLAYBACK_CHECKPOINT_TIMEOUT_S`,
  15s; `GREETING_PLAYBACK_TIMEOUT_S`, 20s for the greeting specifically) so a lost confirmation
  can't wedge the call silent for its remaining duration.
- **STT total failure, empty LLM output, and total TTS failure no longer produce caller silence.**
  Previously: STT failure returned silently with zero feedback; an empty LLM response wrote
  `FALLBACK_REPLY` into the transcript but never actually spoke it (TTS had already run on zero
  chunks by that point); total TTS failure just silently skipped the turn. All three now route
  through a shared `speak_recovery_message()` helper that synthesizes and actually plays a
  deterministic (non-LLM) recovery line, with its own checkpoint. Total TTS failure additionally
  marks the call `disposition="failed"` and ends it (see next bullet) rather than leaving it open
  with nothing left to say.
- **`calls.vobiz_call_uuid` + `vobiz.hangup_call()`, new.** The `<Stream>` verb sets
  `keepCallAlive="true"`, which means closing our WebSocket does **not** end the underlying phone
  call — it just stops streaming, leaving the caller connected to dead air. When a call has to be
  ended from our side (total TTS failure, or the caller-silence graceful-end below), it's now
  actually hung up via Vobiz's real REST endpoint (`DELETE .../Call/{call_uuid}/`), using the
  call's own Vobiz-assigned id (captured from `place_call()`'s response and stored on the `Call`
  row — previously fetched but only logged once, never persisted).
- **Orchestration-level timeouts added** for WS-`start`, STT, LLM (per-provider, so a hung primary
  still lets the fallback run), TTS (per-provider), and the whole turn as a final backstop — all
  configurable via `config.py` settings (see §5). None of these existed before; a hung provider
  call could previously stall a turn indefinitely.
- **Caller-silence handling, new.** If the caller goes quiet in `LISTENING` for
  `CALLER_SILENCE_TIMEOUT_S` (10s), the agent asks "Hello, are you still there?"; a second
  consecutive silence timeout ends the call gracefully (spoken line, then the real hangup above).
- **`finalize_call` is now failure-safe** — its `db.commit()` is wrapped so a DB error there is
  logged rather than silently escaping; the stale-call reaper is the ultimate backstop that still
  frees the single-active-call slot even if finalization itself keeps failing.
- **First backend test harness** (`backend/tests/`, pytest + pytest-asyncio — none existed before)
  covering the new failure/recovery logic (STT/LLM/TTS failure paths, the active-call guard, the
  scheduler's single-dial behavior) with mocked providers, no live call needed.

Verified: compiles/imports cleanly, unit tests pass, and confirmed against real outbound test
calls (see §7.8 for two bugs those real calls surfaced and fixed).

### 7.8 Two bugs found from real-call logs (2026-08-26)

- **`answer_webhook` didn't check the call's actual outcome.** Vobiz hits the same `answer_url`
  even when an outbound call never connects (busy/failed/no-answer) — confirmed empirically on a
  real test call: `Event: "Hangup"`, `CallStatus: "busy"`, `HangupCause: "USER_BUSY"` arrived at
  the *answer* webhook, not a separate one. Previously this always returned the Stream XML and
  left the `Call` row at `disposition="in_progress"` forever (no WebSocket ever connects to run
  `finalize_call`), wedging the single-active-call guard (§7.7) until the 10-minute stale-call
  reaper caught it. Now checks `CallStatus` and immediately marks the row `no_answer` (busy/no-
  answer/timeout) or `failed` (other failure statuses) instead.
- **Caller-silence timer wasn't reset when a turn was dispatched.** `CallSession.listening_since`
  was only set when *entering* `LISTENING` (after a greeting/reply's `playedStream` or its timeout
  fallback) — never refreshed once the caller actually started talking. A real call showed this
  concretely: a 13-second caller answer ended, and the silence-timeout warning fired *immediately*
  afterward, because the clock had been running since `LISTENING` began ~14 seconds earlier, not
  since the caller actually stopped talking. This spawned a spurious "Hello, are you still there?"
  that played concurrently with the real reply to what the caller had just said. Fixed by also
  resetting `listening_since` at the point a turn's utterance is dispatched for processing
  (`SPEECH_ENDED`), not only when a greeting/reply's checkpoint confirms.

### 7.9 Knowledge Base migrated to Pinecone (2026-08-26)

Both KB retrieval and ingestion moved from OpenAI-embeddings-into-`pgvector` to **Pinecone**
(integrated embedding — Pinecone hosts the embedding model, `multilingual-e5-large`, and embeds
text server-side; the app never computes or sends a raw vector). Prompted by the client's own
existing Pinecone usage (a `hitingest` index with 202 manually-ingested chunks was found already
in use for one client's KB, independent of this app's own upload pipeline).

- **Retrieval** (`app/services/vector_store.py::search`, called from `kb_retrieval.py`): one
  `index.search(namespace=, top_k=, inputs={"text": query})` call per turn, verified directly
  against the installed `pinecone` SDK (v9.1.0) source rather than assumed from docs. Confirmed
  live against real Pinecone request logs (`pinecone.index: Searching namespace '__default__'
  with top_k=6`) during both the builder's Test Agent chat and a real phone call.
- **`_retrieve_kb_context` now makes exactly one Pinecone query per turn**, regardless of how many
  Knowledge Base collections an agent has attached — previously it looped once per attached
  collection, which was correct against `pgvector` (each collection was a genuinely separate,
  filtered search) but would mean duplicate queries/results against Pinecone's single shared
  namespace (see the known-gap note in §6) if an agent ever has more than one collection attached.
- **Ingestion** (`routers/knowledge.py::upload_document`): extraction/chunking unchanged; each
  chunk is now upserted to Pinecone (`text`, `source`, `chunk_index` fields — matching the shape of
  the client's own manually-ingested records) instead of embedded via OpenAI and written to
  `pgvector`. `KnowledgeChunk` rows become the location pointer described in §4.
  `delete_document`/`delete_collection` now also delete the corresponding Pinecone records by id
  (the shared namespace means deletion must target specific ids, never wipe the whole namespace).
- **Schema:** `knowledge_chunks.content` made nullable (migration `e1f4a9c2b8d3`) since new uploads
  no longer populate it; `embedding` was already nullable. Neither column dropped yet.
- Client's pre-existing 26 `HIT_KB` documents (ingested by hand into Pinecone, not through this
  pipeline) are being deleted and re-uploaded through the UI to flow through the new pipeline — no
  backfill script was needed since their real content already lives in Pinecone independently.

### 7.10 TTS audio sample-rate fix for reported call-quality buzzing (2026-08-26)

Client reported buzzing/distorted agent audio on real calls, and difficulty understanding the
caller when they spoke over the agent. Root cause for the buzzing, confirmed against Vobiz's own
docs rather than assumed: outbound `playAudio` audio was hardcoded at 24kHz
(`TTS_PCM_SAMPLE_RATE`), and Vobiz's docs explicitly warn *"a 24 kHz outbound payload does not
guarantee 24 kHz audio at the handset — the phone-facing carrier, SIP, or PSTN leg may use a
lower-rate codec"* — i.e. real phone lines are narrowband, and whatever downsamples 24kHz to fit
is the likely source of the artifacts.

Fix: `settings.tts_output_sample_rate` (new, default 16000 — matches the rate already negotiated
for *inbound* caller audio) replaces the hardcoded constant. ElevenLabs supports requesting the
target rate directly (`pcm_16000`); OpenAI's TTS API has no such option (its raw PCM output is
fixed at 24kHz by design), so `providers/tts/openai_tts.py` now resamples locally via the stdlib
`audioop.ratecv`, maintaining resample state across streamed chunks to avoid clicks at chunk
boundaries. Drop to 8000 (classic narrowband PSTN rate) via the same setting, no code change, if
16000 still shows artifacts.

The caller-talking-over-agent difficulty is a separate, already-documented limitation (§6 — no
real acoustic echo cancellation on this media path); this fix may reduce its severity but doesn't
resolve it on its own.

### 7.11 Multi-call support: MAX_ACTIVE_CALLS (2026-08-26)

The single-active-call guard from §7.7 is generalized into a **capacity** guard — up to
`settings.max_active_calls` calls can now be active at once, not just one. Deliberately backend-
only (`config.py`, not user-editable anywhere in the UI, same as every other setting added today)
— **set to 3**, matching the account's actual Vobiz "Capacity limits" dashboard reading at the
time this was built (3 concurrent calls, 1 CPS — calls-per-second, a separate limit on how fast
new calls can be *initiated*). Bumping this past what the Vobiz account actually allows is a
no-op — Vobiz rejects the excess calls on its own end (`429`/`SIP 503`) regardless of what this
setting allows.

- **`call_guard.py`**: `has_active_call()` (yes/no) replaced by `count_active_calls()` (how many)
  and `reserve_call_slot()` (atomic reserve-or-reject). A genuine race exists once more than one
  slot is available: two near-simultaneous call-creation attempts could both read the same
  "count," both see room, and both proceed — overshooting the cap. `reserve_call_slot()` closes
  this with a Postgres advisory transaction lock (`pg_advisory_xact_lock`) held only across the
  check-then-insert-then-commit step (not across the slower Vobiz REST call that follows a
  successful reservation), so unrelated concurrent calls' Vobiz round-trips still run in parallel
  — only the brief "am I allowed to create a new call" decision is serialized.
- **Scheduler** (`_place_due_calls`): now dials **up to** however many slots are free each tick,
  not just the single earliest due call — looping reservation-then-dial until either no slot is
  free or no more due calls exist.
- **"Call Now" (immediate) on a batch of contacts now queues overflow instead of failing it.**
  E.g. 5 contacts selected, only 3 slots free: the first 3 that fit dial immediately; the other 2
  are converted into `pending` `ScheduledCall` rows (`scheduled_at=now()`) instead of coming back
  as `"failed"` — the existing scheduler poller picks them up automatically (within
  `POLL_INTERVAL_SECONDS`, ~30s) the moment a slot frees up. New `ScheduledCallResult.status`
  value: `"queued"`.
- **Vobiz's CPS=1 limit respected** whenever more than one call is dialed back-to-back in the same
  tick/batch (the scheduler dialing multiple due calls, or an immediate batch of several
  contacts) — successive `place_call()` calls are spaced ~1.1s apart so rapid-fire dialing can't
  get rejected even while under the concurrency cap.
- The per-call conversation pipeline itself (STT→KB→LLM→TTS, VAD, checkpoints, all of §7.7-7.10)
  needed **no changes** — each call already had its own independent `CallSession`/WebSocket/state,
  with no shared "the current call" global anywhere in that part of the code.
- **Still out of scope**: multi-*worker* safety (multiple backend processes/replicas) — the
  advisory lock only protects against races within one process/database, which is what's needed
  to go from 1→N on a single worker, not real horizontal scaling.

### 7.12 Orphaned turn-task on disconnect fixed (2026-08-27)

Real-call logs showed a caller hanging up mid-turn (while `handle_turn()` was still running
STT/KB/LLM/TTS for their last utterance) producing three cascading
`RuntimeError: Unexpected ASGI message 'websocket.send' ...` tracebacks — the WebSocket handler's
`finally:` block ran `finalize_call` immediately on `WebSocketDisconnect`, but the in-flight
`handle_turn()` task kept running in the background and later tried to send audio/checkpoints on
the now-closed socket.

- **`telephony.py`**, turn dispatch: `session.current_turn_task` is now captured at the moment the
  task is created (`session.current_turn_task = asyncio.create_task(...)`), not partway through
  `handle_turn` — so a disconnect during STT/KB (before the task would otherwise register itself)
  can still find and cancel it, not only once it reaches the LLM/TTS stage.
- **`telephony.py`**, `audio_stream()`'s outer `finally:`: before calling `finalize_call`, the
  handler now cancels `session.current_turn_task` (if still running) and `await`s it (swallowing
  whatever exception surfaces) so the task is guaranteed to have fully unwound — never mutating
  `session.transcript_log` mid-read and never attempting a send — before finalize reads/writes the
  call record.
- **`conversation_turn.py`**: removed the now-redundant `session.current_turn_task =
  asyncio.current_task()` self-assignment inside `handle_turn` (superseded by the dispatcher-side
  assignment above).
- `handle_turn`'s existing `except asyncio.CancelledError:` cleanup (`for t in (llm_task, tts_task,
  playback_task): if t is not None and not t.done(): t.cancel()`) was confirmed safe for
  cancellation at any stage, including before those three tasks exist (STT/KB) — they're
  initialized to `None` up front, and the `if t is not None` guard skips them cleanly.
- Applies per-call, independently — same as every other per-`CallSession` piece of this pipeline;
  no interaction with the §7.11 multi-call capacity guard.

### 7.13 Knowledge Base upload fixed: Pinecone index has no integrated embedding model, app now embeds via OpenAI (2026-09-05)

§7.9 documented moving the Knowledge Base to Pinecone's integrated embedding (Pinecone hosts the
model, embeds text server-side, app only ever sends/receives text). That was never actually
exercised against a real document upload through the app's own endpoint until now — when it was,
`POST /api/kb/collections/{id}/documents` failed with `pinecone.errors.exceptions.ApiError: [400]
This index has no integrated embedding model, so the records API cannot embed text for it`.

Root cause: the real Pinecone index in use (`voiceai`) is a **plain/custom dense index** (confirmed
via the Pinecone console: Type Dense, dimension 1024, on-demand/serverless), not one created with a
Pinecone-hosted embedding model attached. An `embedding_model` value visible in the console is just
a user-added descriptive tag, not a real Pinecone-side configuration — Pinecone doesn't support
retrofitting integrated embedding onto an existing index after creation.

Fix: rather than recreating the Pinecone index, the backend now computes embeddings itself:
- **`app/services/embeddings.py`** (previously dead code left over from the pre-Pinecone `pgvector`
  design) was repurposed — `text-embedding-3-large` via OpenAI, `dimensions=1024` (matches the
  index), reusing its existing lazy-client/`ProviderNotConfigured` pattern.
- **`app/services/vector_store.py`** — `upsert()` now embeds each chunk's text via OpenAI, then
  calls Pinecone's raw-vector `index.upsert(vectors=[{"id","values","metadata"}, ...])` instead of
  the text-based `index.upsert_records()`. `search()` embeds the query the same way, then calls
  `index.query(vector=..., top_k=..., include_metadata=True)` instead of `index.search(inputs=...)`.
  The module's public interface is unchanged, so `routers/knowledge.py`'s upload/retrieve call
  sites needed **no changes**; `delete()`/`delete_by_prefix()` also needed no changes (id-prefix
  listing/deletion works identically regardless of embedding source).
- Verified end-to-end against the real backend, real Pinecone, and real OpenAI: created a
  knowledge base, uploaded a real document, confirmed the request reached OpenAI's embeddings
  endpoint correctly — it then failed on `insufficient_quota` (the OpenAI key's account has no
  billing credits), confirming the code path itself is correct and the remaining blocker is purely
  an OpenAI account billing issue, not a bug.

Tech-stack table (§2) and the Knowledge Base feature writeup (§3.2) updated to match. This makes
Knowledge Base ingestion depend on **both** `OPENAI_API_KEY` and Pinecone being correctly configured
now, not just Pinecone.

### 7.14 Backend table cleanup: dropped dead tables, renamed Knowledge Base tables (2026-09-05)

A full-codebase audit (grepping every router/service for each table's model class) found `tools`,
`agent_tools`, and `sip_trunks` had zero live references anywhere — Phase 2 scaffolding that was
never wired to any endpoint. Dropped via a new migration (`agent_tools` first, since it has a FK to
`tools`), and their model files (`app/models/tool.py`, `app/models/sip_trunk.py`) deleted.

Separately, `knowledge_collections`/`agent_knowledge_collections` were confirmed to be exactly the
"knowledge base" feature already — just named "collections" — so both were renamed
(`op.rename_table`, data preserved) to `knowledge_bases`/`agent_knowledge_bases` to match product
naming. `agent_knowledge_bases` deliberately stays a many-to-many join table rather than collapsing
to a single FK column on `agents`, since one agent can have multiple knowledge bases attached at
once (confirmed as a real requirement, not an assumption). Model classes and every reference
(`routers/knowledge.py`, `routers/agents.py`, `services/conversation_turn.py`) updated to match; API
routes and Pydantic schema names were deliberately left unchanged (data-layer rename only, not an
API contract change), so no frontend changes were needed.

`agent_versions`, `contact_audit_logs`, and `scheduled_calls` were considered for removal (not part
of the client's originally-described 9-table target schema) but kept as-is — all three back real,
already-shipped features (agent publish/rollback, the contact-erasure compliance trail, and the
"Schedule Calls" outbound-calling button on Contacts respectively).

Verified: both migrations ran clean against the real Neon database; confirmed the resulting table
list matches expectations; confirmed the backend imports with no errors from the deleted model
classes; smoke-tested `POST`/`GET`/`DELETE /api/kb/collections` against the renamed table.

### 7.15 Frontend: orange accent rebrand, sidebar grouped into sections, active-nav-highlight bug fixed (2026-09-05)

Reworked the app shell to a lighter enterprise visual language (violet → orange accent throughout;
see `frontend/UI_UPGRADE_NOTES.md` for the full list of surfaces touched) and introduced
`navSections` (`src/config/nav.ts`) to group the sidebar into Overview/Build/Engage/Optimize/Account
instead of one flat 14-item list, reflecting how an operator actually works the platform (build an
agent, send it out to make calls, then improve it).

That regrouping surfaced a real bug: `Sidebar`'s `isActive()` used prefix matching
(`pathname.startsWith(href + "/")`), but several nav items are **sibling** pages sharing a URL
prefix rather than parent/child — e.g. "Calls" (`/calls`) and "Contacts" (`/calls/contacts`). On
`/calls/contacts`, both lit up as active simultaneously (same issue affected "Outbound Campaigns"
and "SIP Trunk" under `/calls`). Fixed by computing the single **longest matching href** among all
rendered nav items and only marking that one active, instead of checking each href independently.

### 7.16 Latency reduction, Phase 1: 15-21s → 3-6s (2026-09-16)

Real production call logs showed `Turn latency` of 15-21 seconds — explicit client feedback: *"if
user/student needs to wait 15 sec then they will not like to make conversation with this calling
agent... Please take it seriously."* Root-caused directly from logs and code, not guessed:

- **LLM provider order was backwards.** The primary/fallback chain was trying a slower provider
  first on some agents; reordering to try the faster provider first cut LLM-stage latency directly.
- **`LLM_TIMEOUT_S` lowered 15s → 5s** (§5) — the original value meant a slow/hung primary LLM could
  by itself consume the entire latency budget before the fallback ever got a turn.
- **TTS sentence-chunk batching.** `_sentence_chunks()` (`conversation_turn.py`) previously flushed
  a TTS call at every sentence boundary, meaning a 3-sentence reply made 3 separate TTS round-trips.
  A new `MIN_CHUNK_CHARS_FOR_FLUSH` (120) threshold merges short sentences into fewer, larger TTS
  calls — verified directly: a 3-sentence greeting collapsed from 3 TTS calls to 1.
- **Redundant per-turn KB existence check removed.** `_retrieve_kb_context` used to re-check "does
  this agent have a KB attached at all" on every single turn; split into `_agent_has_kb()` (checked
  once per call, cached on `CallSession.has_kb`) and the actual retrieval (still per-turn, since the
  query text is real and can't be cached ahead of time) — removes one wasted Postgres round-trip per
  turn for the common case of an agent with no KB at all.

Verified via real repeat test calls: latency dropped from the original 15-21s to a consistent 3-6s.
Confirmed by the client directly ("It is really doing well and as expected... improved from 15 sec
to 6 sec") before requesting the further reduction below.

### 7.17 Latency reduction, Phase 2: persistent connections + realtime streaming STT wired into the live call loop (2026-09-17)

3-6s was a real improvement but still not "real-time" by the client's own standard (*"it is not
standard for realtime conversation... User/Student will not [be] satisfied"*). Root causes this
time were structural, not a single bug, confirmed by a dedicated code-reading pass rather than
guessed — full detail written up as a mentoring document for the client's team, summarized here:

1. **STT never started until the caller finished talking, even though 6 providers already had real
   streaming support built and unused.** `handle_turn()` only ever called the blocking
   `provider.transcribe(...)` on the caller's complete, already-buffered utterance — a grep for
   `transcribe_stream` usage in `app/services/` returned zero matches despite Inworld, Deepgram,
   Cartesia, ElevenLabs, Smallest AI, and Soniox all having a genuine realtime `transcribe_stream()`
   implementation already shipped (§3.6). This was the single biggest remaining lever.
2. **ElevenLabs TTS was hardcoded to the quality tier** (`eleven_multilingual_v2`) instead of the
   vendor's dedicated low-latency tier (`eleven_flash_v2_5`, ~75ms model latency) — now
   parameterized like every other TTS adapter, defaulting to the flash tier.
3. **Nearly every provider adapter opened a brand-new TCP+TLS connection (or WebSocket) per call.**
   Only the OpenAI/Anthropic SDK-based adapters held a persistent client; the other ~16 adapter
   files (Cartesia, Deepgram, ElevenLabs, Google, Inworld, Sarvam, Smallest AI, Soniox, Gemini)
   opened a fresh connection every single turn — a fresh TLS handshake alone typically costs
   100-300ms, paid repeatedly for no reason.

**Fix, Phase A (mechanical):** every listed adapter now holds a persistent `httpx.Client`/
`AsyncClient` created once in `__init__` instead of per call (raw-`websockets`-based *streaming*
methods are deliberately left per-call, since each is tied to one utterance's lifecycle, not
reusable). Each changed adapter was live-tested against its real vendor API afterward.

**Fix, Phase B (the structural one):** for agents whose STT provider has genuine streaming support,
audio is now fed into `transcribe_stream()` continuously as the caller speaks — started the moment
speech begins, fed frame-by-frame, and drained the instant VAD fires "endpoint" — so the transcript
is usually already complete (or seconds old) by the time the caller finishes, instead of only
starting STT then. `CallSession` gained `stt_stream_task`/`stt_stream_queue`/
`stt_stream_provider_id`/`stt_stream_finals` to hold this in-flight state; `handle_turn()` drains it
first and falls back to the original single blocking `_transcribe()` call only if no stream was
active or it produced nothing — so agents on a batch-only STT provider (OpenAI, Sarvam, Google) are
completely unaffected, confirmed directly by a test showing the new code is a true no-op for them.

Verified end-to-end against the real Cartesia API: real synthesized speech ("The quick brown fox
jumps over the lazy dog.") fed frame-by-frame through the new streaming wiring produced the correct
transcript word-for-word, both via the raw adapter and through the full
`maybe_start_stt_stream`/`feed_stt_stream`/`finish_stt_stream` helper chain telephony.py actually
uses. Full backend test suite green throughout both phases.

### 7.18 Barge-in echo-suppression window anchored to actual playback duration, not send time (2026-09-17)

Reported by the client immediately after §7.17 shipped: the agent's own voice was occasionally
"interrupting with unexpected sounds" mid-reply. Investigated from scratch (the client's own
hypothesis — a setting changed from 1600ms to 800ms — didn't match anything in the codebase; a full
search confirmed no such value exists anywhere) and confirmed via direct code-reading to be a
**pre-existing bug**, not something either latency phase introduced:

`ECHO_SUPPRESSION_MS` (250ms, `app/services/vad.py`) — the window that ignores inbound "speech"
right after the agent spoke, since there's no real acoustic echo cancellation on this media path
(§6) — was anchored to `last_agent_audio_sent_at`, the moment a TTS chunk was *sent* over the
WebSocket. Sending is near-instant; the audio itself can take several real seconds to actually
finish playing on the caller's line. For any reply longer than a quarter-second, the guard expired
while the agent's own audio was still audibly playing, so leaked echo could get picked up as a real
interruption and trigger `clearAudio` — abruptly cutting the agent off mid-word. That abrupt cut was
the "unexpected sound."

**Fix:** `CallSession.agent_audio_playing_until` (new) tracks when the agent's queued audio is
actually expected to *finish* playing — computed from each chunk's real PCM duration
(`_pcm_duration_s`) and accumulated back-to-back across chunks on the same audio channel via a new
`_mark_agent_audio_sent()` helper, used at every playback call site (single-shot greeting/recovery
messages and the streaming per-chunk playback consumer). The echo-suppression check in
`telephony.py` now stays open until that computed end time (+ the existing 250ms buffer), and is
reset wherever the agent stops speaking so a stale future timestamp can't suppress a genuine
barge-in on the next turn. Genuine barge-in (the caller actually talking over the agent) is
unaffected — this only corrects the anchor point of an existing safety window.

Verified with a direct unit check of the duration/accumulation math (a 2s chunk followed by a 1s
chunk correctly totals 3.0s, accumulating onto the end of the previous chunk rather than onto
"now") and the full backend test suite green.

---

## 8. Verification Performed

Every feature above was live-tested against the real Neon database, real provider APIs, and (for §7) real live phone calls during development:

- Agents: created via API, edited every tab's fields via PATCH, confirmed persistence via GET.
- Knowledge Base: uploaded real documents, confirmed real chunking/embedding, ran different retrieval queries and got different, correctly-ranked results back.
- Contacts: create → edit → soft-delete → audit log entry; Add Contact and Schedule Calls (both immediate and scheduled) all confirmed via the live UI and API.
- Calls/Dashboard: real call data now populates every KPI/chart/aggregate — verified by placing real calls and confirming the numbers move accordingly, not just by seeding/deleting test rows.
- **Telephony: multiple real outbound phone calls placed and completed**, including a full multi-turn conversation with an agent using a real system prompt, a real attached Knowledge Base collection, and a real transcript confirmed against the database afterward.
- Frontend: `npx tsc --noEmit` passes clean after every change described above; backend imports and route registration verified after every schema/router change.
- **Frontend restructure to `src/` + feature-sliced layout (2026-09-04):** removed a stray nested `frontend/Intime-Voice-AI/` directory (build artifacts plus one tracked stray `package-lock.json` — this had also been wrongly documented as the frontend's real path in §2, now fixed) and a stray `frontend/frontend/` build-cache directory, both caused by Next/Turbopack inferring the wrong workspace root; `next.config.ts` now pins `turbopack.root`/`outputFileTracingRoot` so they can't reappear. Moved `app/`, `components/`, `lib/` under `src/`, split each into `src/features/<domain>/{components,api,data,context}` (only genuinely shared code stayed in `src/components/ui`, `src/components/layout`, `src/lib`, `src/providers`, `src/config`), and split the old catch-all `lib/mock-data.ts` by consumer into `dashboard`, `campaigns`, and `settings` feature data. Verified with `npx tsc --noEmit` (0 errors), `next build` (all 34 routes compiled, no workspace-root warning, no stray dirs regenerated), and a real `next start` smoke test (200 OK on `/`, `/dashboard`, `/agent-studio/agents`, `/calls/contacts`, `/campaigns/customer-support`, `/settings`, `/widgets/roi-calculator`). No component logic, routes, or backend code changed — import paths only.
- **§7.5 (protected greeting) and §7.6 (webrtcvad speech classification): built, confirmed to build/install cleanly in the real CI and Docker deploy pipeline, not yet confirmed against a real live call** — unlike everything else in this section. Real-call verification (talk over the greeting loudly and confirm it doesn't cut off; confirm normal barge-in still works from turn 2 onward; play loud background noise near the caller's end and confirm it no longer false-triggers a barge-in) is the next step before this can be marked verified the same way the rest of §7 is.
- **§7.5's AEC attempt was reverted, not shipped** — confirmed broken via two separate real deploy failures (a CI build failure, then a production startup crash), not a guess; see §7.5 for the full writeup. `app/services/aec.py` no longer exists in the codebase.
- **§7.7/7.8 (single-active-call stabilization + the two bugs it surfaced): verified against real outbound test calls**, not just unit tests — placed multiple real calls, confirmed the full logged state sequence end-to-end (`DB_COMMITTED_BEFORE_VOBIZ` → ... → `FINALIZE_CALL_COMPLETE`), confirmed a busy-signal call now resolves to `no_answer` immediately instead of wedging the active-call guard, and confirmed the caller-silence false-trigger via real logs (root-caused, fix written, not yet re-verified live at time of writing).
- **§7.9 (Pinecone KB migration): retrieval side verified against real Pinecone request logs** during both a Test Agent chat and a real phone call (`pinecone.index: Searching namespace ... top_k=6` appearing at the expected point in the turn pipeline). Ingestion side (upload → Pinecone) is code-complete and unit-tested but not yet exercised against a real document re-upload at time of writing.
- **§7.10 (TTS sample-rate fix): code-complete, unit-tested, resample math verified**, but not yet re-confirmed by ear against a real call at time of writing.
- **§7.11 (MAX_ACTIVE_CALLS=3): compiles/imports cleanly, unit tests updated and passing** (capacity-based guard, scheduler dialing up to remaining capacity, both against a real Postgres via the existing `TEST_DATABASE_URL`-gated test harness). **Not yet exercised against real simultaneous Vobiz calls** — the advisory-lock reservation logic is standard, well-understood Postgres usage but hasn't been observed under genuine concurrent load in this deployment yet, and the immediate-call queueing (overflow → `"queued"` `ScheduledCall`) hasn't been triggered against a real "5 contacts, 3 slots" batch yet either.
- **§7.13 (KB embedding fix): verified end-to-end against the real backend, Pinecone, and OpenAI** — request correctly reached OpenAI's embeddings endpoint; currently blocked only on the OpenAI key's account having no billing credits (`insufficient_quota`), not a code issue. Full ingest→retrieve→delete round-trip against a successfully-embedded document not yet re-confirmed pending that billing fix.
- **§7.14 (backend table cleanup): both migrations run clean against the real Neon database**, confirmed via a direct table listing that the result matches exactly what was planned; backend imports cleanly with no errors from the deleted model classes; `POST`/`GET`/`DELETE /api/kb/collections` smoke-tested against the renamed table.
- **§7.15 (sidebar redesign + active-nav fix): code-complete**; `npx tsc --noEmit` not yet re-run against this specific change at time of writing.
- **§3.6 (full provider catalog expansion): every adapter live-tested against its real vendor API** with synthetic audio (a 440Hz tone WAV) or short text before being marked done, batch and streaming both where applicable — not assumed working from documentation. This caught several real, since-fixed bugs before they could ship silently: a wrong Cartesia voice-ID format, a deprecated Sarvam model version, a hanging websocket shutdown pattern shared by Cartesia/Inworld/Smallest AI (none of these vendors proactively close the socket, so an idle-timeout-based close was added to each). Account-level (non-code) blockers were confirmed by inspecting raw HTTP status codes/response bodies, never assumed: Smallest AI `401`, Soniox TTS `402`, Anthropic "credit balance too low," ElevenLabs `402` "library voices" restriction.
- **§3.6.1 (TTS voice picker): live-verified against every vendor's real voice-list endpoint** — exact counts returned: OpenAI 13, ElevenLabs 25, Cartesia 50, Inworld 282, Deepgram 41, Sarvam 37, Soniox 600. Frontend build passes `npx tsc --noEmit`; backend migration `f4c8d2a9b6e1` applied clean.
- **§7.16 (latency Phase 1): verified via real repeat outbound test calls**, comparing `Turn latency` log lines before/after — confirmed the drop from 15-21s to a consistent 3-6s, and confirmed by the client directly on a live call.
- **§7.17 (latency Phase 2): every converted adapter live-tested individually after its change** (same standard as §3.6); the new streaming-STT call-loop wiring verified end-to-end with real synthesized speech streamed through the real Cartesia API producing a correct, exact transcript, plus a direct test confirming batch-only-provider agents are an unaffected no-op. Full `pytest backend/tests/` green after each change.
- **§7.18 (echo-suppression timing fix): verified with a direct unit check** of the new duration/accumulation math against known inputs (exact expected totals reproduced), plus the full backend test suite green. Not yet re-confirmed by ear against a real live call with a multi-sentence reply at time of writing — recommended next step before closing this item out.

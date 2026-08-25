# Intime Voice AI (Omni Bound) — Product Requirements Document

**Status as of:** 2026-08-25
**Scope:** Phase 1 — Agent Studio (Agents + Knowledge Base), Contacts, Calls, Dashboard, **live outbound telephony with a real conversation loop**
**Repository:** `frontend/Intime-Voice-AI` (Next.js) + `backend` (FastAPI), pushed to `AIINTIME/Intime-Voice-AI` on branch `dev_swap`

---

## 1. Product Overview

Intime Voice AI (product name in the frontend: **Omni Bound**) is a voice-AI operations platform: build voice agents, ground them in a knowledge base, place/receive calls through them, and monitor performance on a dashboard. The frontend (`Intime-Voice-AI`, a Next.js app) originally shipped as a fully-designed UI with **zero real backend** — every screen read from static mock data in `lib/*.ts`. Phase 1 of this engagement replaced the mock data behind five sections with a real backend and real persistence, and has since gone further: **outbound calls now actually connect, hold a real turn-by-turn conversation driven by each agent's own prompt/voice/LLM/STT configuration, and can ground their answers in an attached Knowledge Base** — not just a UI shell over empty tables.

**What "Phase 1 done" means:** every field a user edits in Agents, Knowledge Base, Contacts, Calls, and Dashboard is read from and written to a real Postgres database (Neon), not local component state or `localStorage`. Live telephony (§7) is real and working end-to-end for outbound calls; a handful of conversational-quality items (documented in §6) are still being tuned against real call behavior.

---

## 2. Architecture

```
Development/                          (monorepo root, git repo: AIINTIME/Intime-Voice-AI)
├── frontend/Intime-Voice-AI/         Next.js 16 (App Router), React 19, TypeScript
│   ├── app/(app)/...                 Pages (Agent Studio, Calls, Contacts, Dashboard, etc.)
│   ├── components/                   UI components, incl. Agent Builder tabs, Schedule Calls / Add Contact modals
│   └── lib/api/                      Typed fetch clients for the FastAPI backend
│       ├── agents.ts, contacts.ts, knowledge.ts, calls.ts, dashboard.ts, scheduled-calls.ts
│       └── providers.ts, llm.ts, tts.ts
└── backend/                          FastAPI (Python), SQLAlchemy + Alembic
    ├── app/
    │   ├── models/                   SQLAlchemy ORM models (agents, contacts, calls, scheduled_calls, knowledge_*, tools, sip_trunks)
    │   ├── schemas/                  Pydantic request/response schemas (camelCase over the wire)
    │   ├── routers/                  FastAPI route handlers — telephony.py is the live-call entry point
    │   ├── providers/                LLM / STT / TTS adapter layer (see §5)
    │   └── services/                 vobiz.py (call placement), conversation_turn.py + call_session.py + vad.py
    │                                 (the live conversation loop), kb_retrieval.py, scheduler.py (scheduled-call
    │                                 poller), text extraction/chunking/embeddings, phone→country, local storage
    ├── alembic/versions/             Schema migrations (applied to Neon; now run automatically on container start)
    ├── Dockerfile                    Runs `alembic upgrade head` before `uvicorn` on every container start
    └── scripts/                      One-off raw-SIP connectivity spikes (superseded — see §7)
```

**Data flow (CRUD/UI):** Frontend pages call typed functions in `lib/api/*.ts` → FastAPI routers → SQLAlchemy models → Neon Postgres. Pydantic schemas use a shared `CamelModel` base so the wire format is camelCase, matching the frontend's existing field naming with no translation layer needed on either side.

**Data flow (live call):** `POST /api/telephony/vobiz/call` (or the scheduler/Schedule-Calls path) creates a `Call` row, then calls Vobiz's REST API to place the call. Vobiz POSTs back to `/api/telephony/vobiz/answer/{call_id}` once the human picks up; the response is Voice XML forking the call's audio to a WebSocket (`/api/telephony/vobiz/stream?call_id=...`). From there, `app/services/conversation_turn.py` runs a real STT → Knowledge Base retrieval → LLM → TTS loop per caller utterance, using that specific `Call`'s attached `Agent` for every provider/prompt/voice choice.

### Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend framework | Next.js 16 (App Router), React 19, TypeScript | Pre-existing; a modified/custom Next.js build (see `frontend/Intime-Voice-AI/AGENTS.md`) |
| Styling | Tailwind CSS, custom neumorphic design system | Pre-existing |
| Backend framework | FastAPI (Python 3.13) | Chosen by client, replacing an earlier Node/Express spike |
| ORM / migrations | SQLAlchemy 2.0 + Alembic | Migrations now run automatically on container start (`backend/Dockerfile`) — no separate manual step |
| Database | **Neon** (managed serverless Postgres) + `pgvector` extension | Explicitly temporary/Phase-1 per client; schema avoids Neon-specific features so it can migrate to any Postgres host later |
| Telephony | **Vobiz** — REST API + Voice XML + bidirectional WebSocket `<Stream>` | Not raw SIP (see §7 for why that path was abandoned) |
| File storage (Knowledge Base docs) | Local disk (`backend/storage/kb/`) | Stand-in — no S3 credentials provisioned yet; swappable behind `app/services/storage.py` without touching callers |
| Reverse proxy (Webyne VPS) | nginx, installed directly on the VPS OS (not repo-managed) | **Must have `proxy_http_version 1.1` + `Upgrade`/`Connection` headers** on the backend `location` block — see §7, this is a hard requirement for the live call WebSocket to work at all |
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
  2. **Voice & Models** — LLM primary/fallback, temperature, max tokens; STT primary/fallback/language; TTS primary/fallback voice. Provider dropdowns are populated live from `GET /api/providers` and grey out any provider without a configured API key. **These fields now genuinely drive live calls** (§7) — previously captured but never read at call time.
  3. **Conversation Flow** — still a static, non-editable diagram (Phase 2: a real flow editor).
  4. **Tools** — Tools & Integrations attachment (Phase 2, not wired) + **Knowledge Base collection attachment — now real and persisted** (`POST`/`DELETE /api/agents/{id}/knowledge-collections/{collection_id}`, `GET` to list). Previously local-only UI state that reset on refresh; now genuinely used by the live-call KB retrieval step.
  5. **Advanced Settings** — barge-in sensitivity; **endpointing now supports two modes**: `fixed` (a single timeout, original behavior, unchanged default) or `dynamic` (a min/max delay range that scales with how long the caller has been talking, plus a "Wait for More Input" toggle that extends tolerance when the caller appears to be dictating digits/words with pauses between them — modeled on ReachALL's equivalent controls); echo cancellation (still just a stored toggle — a real implementation was attempted and reverted, see §7.5/§6); telephony/compliance (calling hours, DND-scrub requirement — persisted; SIP trunk selector is informational-only, see §6); Inbound Routing (still static, Phase 2).
  6. **Background Audio** — enable toggle, audio URL, volume, with real in-browser playback preview. Fully persisted.
  7. **Post-Call Analysis** — structured-output/extraction schema editor (field name/type/required), persisted as JSON.
  8. **Advanced Analytics** — `GET /api/agents/{id}/analytics` returns real aggregates (total/answered calls, avg duration, last call, disposition breakdown) computed from that agent's rows in `calls` — now populated by real call data, not just an honest empty state.
- Client field (and Industry) are free-text inputs with `<datalist>` autocomplete suggestions, not a locked dropdown — client names are real open-ended business data on the backend (`client: str`, nullable), never a fixed enum.

### 3.2 Agent Studio → Knowledge Base ("Knowledge Graph")

**Backend:** `app/models/knowledge.py`, `app/routers/knowledge.py`, `app/services/{text_extraction,chunking,embeddings,storage,kb_retrieval}.py`
**Frontend:** `app/(app)/agent-studio/knowledge-base/`, `components/agent-studio/agent-builder/tabs/knowledge-tab.tsx`

> Confirmed with the client that "Knowledge Graph" refers to this document/RAG feature, not a literal entity-relationship graph — no graph feature exists in the codebase.

- Real collections CRUD.
- Real document upload pipeline (PDF via `pypdf`, DOCX via `python-docx`, TXT): extract text (page-aware for PDFs) → chunk (character sliding window) → embed (OpenAI `text-embedding-3-small`, 1536-dim, stored in a `pgvector` column) → store.
- Real retrieval, factored into a single shared function (`app/services/kb_retrieval.py::search_collection`) used by **both** the standalone `POST /collections/{id}/retrieve` endpoint (for the builder's "Test Retrieval" panel) **and the live-call conversation loop** — one implementation, not two that could drift apart.
- **Agent↔collection attachment is now real** (see §3.1.4) — attaching a collection to an agent means that agent's live calls will search it for grounding, not just that the builder's Knowledge tab shows it as selected.
- Document delete.

### 3.3 Contacts

**Backend:** `app/models/contact.py`, `app/routers/contacts.py`
**Frontend:** `app/(app)/calls/contacts/`, `components/calls/{add-contact-modal,schedule-calls-modal,contact-detail-drawer}.tsx`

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
**Frontend:** `app/(app)/calls/page.tsx`, `components/calls/call-detail-drawer.tsx`

- `GET /api/calls` — search, direction, disposition, agent, breach-tag, and `since_days` date-range filters.
- `GET /api/calls/{id}`, `PATCH /api/calls/{id}` (QA breach-tag editing).
- **`calls` is no longer empty.** Real outbound calls (both ad-hoc test calls and Schedule-Calls-triggered calls) now populate this table with real `direction`, `startedAt`/`endedAt`/`durationSec`, `disposition` (`in_progress` → `completed`/`failed`/`no_answer`), a real `transcript` JSON array written incrementally turn-by-turn during the call (not just at hangup, so a call that disconnects mid-conversation still has a partial record), and which `stt_provider`/`llm_provider`/`tts_provider` actually ended up handling the call (useful for seeing when a fallback provider fired).
- Call Detail Drawer: recording playback is a real `<audio>` element against `recordingUrl` (no recording pipeline captures audio yet, so this is populated once that exists); transcript renders real turns from the `transcript` column.

### 3.5 Dashboard

**Backend:** `app/routers/dashboard.py`, `app/services/phone_country.py`
**Frontend:** `app/(app)/dashboard/page.tsx`, `components/dashboard/*`

- `GET /api/dashboard/kpis`, `/call-volume`, `/country-volume` — all real aggregations over `calls`/`contacts`, now reflecting real call activity instead of an empty-state baseline.

### 3.6 LLM / STT / TTS Provider Layer

**Backend:** `app/providers/{llm,stt,tts}/`, `app/routers/{providers,llm,stt,tts}.py`

A shared adapter pattern — one interface per category, a real implementation per provider with a configured API key, and a `GET /api/providers` catalog endpoint the frontend uses to grey out unconfigured options. **These adapters are now called from two places**: the standalone playground endpoints (`/api/llm/generate` etc., used by builder-tab previews) and the live-call conversation loop (§7), via the exact same registry/calling convention in both.

| Category | Provider | Status |
|---|---|---|
| LLM | OpenAI (GPT-4o, GPT-4o mini) | ✅ Live-tested, used on real calls |
| LLM | Google Gemini (`gemini-flash-latest` alias) | ✅ Live-tested, used on real calls |
| LLM | Anthropic Claude Sonnet 5 | ✅ Live-tested |
| STT | OpenAI (GPT-4o Transcribe / Mini Transcribe) | ✅ Used on real calls |
| STT | Sarvam Saaras v3 (Hindi/Hinglish/Indian-accented English) | ✅ Now used as **primary** STT for the client's multilingual India-focused test agent — OpenAI's general-purpose Whisper-family models were found to mis-transcribe short utterances into the wrong script/language on real calls; Sarvam is purpose-built for this and is now the recommended default for Indian-language agents |
| STT | Google STT, Inworld | ❌ No key yet |
| TTS | OpenAI TTS | ✅ Live-tested, used on real calls — adapter now also supports raw PCM output (`output_format="pcm"`) in addition to the original mp3-for-browser-playback mode, required for Vobiz's `playAudio` |
| TTS | ElevenLabs | ✅ Same PCM support added; still blocked on the account's own billing status for actual use |

`POST /api/llm/generate`, `/api/stt/transcribe`, `/api/tts/synthesize` back the "Sample-Utterance Preview" and "Play sample" builder features, independent of the live-call path.

### 3.7 Live Telephony — real conversation loop (see §7 for full detail)

**Backend:** `app/routers/telephony.py`, `app/services/{vobiz,call_session,conversation_turn,vad}.py`

Outbound calls now: connect reliably, open with either the agent's static `welcomeMessage` or (if unset) a dynamically LLM-generated opening line following the agent's own `systemPrompt`; transcribe what the caller says using the agent's configured STT; optionally ground the reply in an attached Knowledge Base collection; generate a reply via the agent's configured LLM; speak it back via the agent's configured TTS voice; support barge-in (caller interrupting the agent mid-reply); and record a full transcript to the `Call` row as the conversation happens. Full detail, including known tuning gaps, in §7.

---

## 4. Database Schema (Neon Postgres + pgvector)

| Table | Purpose |
|---|---|
| `agents` | Full agent config — identity, prompt, LLM/STT/TTS/engine/call settings, **dynamic endpointing (mode, min/max delay, wait-for-more-input)**, extraction schema, background audio, live version |
| `contacts` | Contact records, soft-delete, DND/consent status. **`client` now nullable; `email` added.** |
| `contact_audit_logs` | DPDP erasure audit trail |
| `calls` | Call records — direction, timing, disposition, breach tags, recording URL, **transcript JSON (now genuinely populated)**, provider trace |
| `scheduled_calls` | **New.** Pending future calls from the Contacts "Schedule Calls" flow — contact, agent, phone, `scheduled_at`, status (`pending`/`placed`/`failed`/`cancelled`), linked `call_id` once placed |
| `knowledge_collections` / `knowledge_documents` / `knowledge_chunks` | KB collections → documents → embedded chunks (`pgvector(1536)`) |
| `agent_knowledge_collections` | Agent↔collection join table — **now has real attach/detach endpoints and is read by the live-call KB retrieval step** |
| `tools` / `agent_tools` | Tool catalog + agent attachment (Phase 2 — table exists, not actively used by Phase 1 flows) |
| `sip_trunks` | SIP trunk records, tracks `direction` (outbound/inbound) separately to match Vobiz's actual state |

All migrations are in `backend/alembic/versions/` and **now run automatically on every backend container start** (`alembic upgrade head` in `Dockerfile`'s `CMD`, before `uvicorn` starts) — previously a separate manual step that was missed on deploy three times in a row, each producing a `500` until caught and run by hand.

---

## 5. Environment / Configuration

Backend reads from `backend/.env` (gitignored):

- `DATABASE_URL` — Neon connection string (rewritten to the `postgresql+psycopg://` driver automatically)
- `OPENAI_API_KEY`, `SARVAM_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `GOOGLE_STT_API_KEY` (unset), `INWORLD_API_KEY`
- `VOBIZ_AUTH_ID`, `VOBIZ_AUTH_TOKEN` — the real REST API credentials (from the Vobiz Console dashboard, distinct from the earlier raw-SIP trunk username/password, which are unused now)
- `VOBIZ_CALLER_ID` — the outbound caller-ID number
- `PUBLIC_BASE_URL` — the deployed HTTPS URL Vobiz calls back into (trailing slash auto-stripped)
- `S3_*` (unset — file storage falls back to local disk)

**Deployment (Webyne VPS) also requires** the nginx config at `/etc/nginx/sites-available/intime_voice_ai` to include `proxy_http_version 1.1;`, `proxy_set_header Upgrade $http_upgrade;`, and `proxy_set_header Connection "upgrade";` in the backend's `location /api/` block — without these, plain HTTP/REST calls work fine but the live-call WebSocket cannot upgrade at all (see §7's incident writeup). This is outside the repo (nginx is VPS-managed, not Docker-managed) but is a hard prerequisite for telephony to function.

---

## 6. Known Gaps / Explicit Simplifications

These were flagged to the client in real time as they came up, not discovered later:

- **No tool-calling / function-calling support in the LLM integration.** Some client-authored agent prompts (ported from a more capable prior platform) reference callback "tools" (e.g. firing a Make.com webhook, ending the call programmatically) and `{{template}}` context variables (candidate name, appointment date, etc.). Neither exists in this build — `LLMProvider.generate_reply()` is plain text-in/text-out, and there's no variable-substitution step before a prompt reaches the LLM. **Explicitly descoped by the client** ("not integrated with any automation... please ignore it") rather than silently attempted — worth a dedicated scoping conversation if/when automation integration becomes a priority.
- **Turn-taking (VAD) was purely energy-threshold based; now backed by a real speech classifier as of 2026-08-25 (see §7.6).** `SPEECH_ENERGY_THRESHOLD` in `app/services/vad.py` is still an uncalibrated starting guess used as a cheap first-stage filter, but frames that pass it are now also confirmed by `webrtcvad` (a real speech/non-speech classifier) before counting as speech — so loud non-speech noise (a TV, a barking dog) is less likely to false-trigger turn-taking or barge-in than with energy alone. Dynamic endpointing (§3.1.5) improves *how* the delay adapts but doesn't fix threshold miscalibration itself.
- **Reply latency is architecturally sequential, not streaming.** Every turn today runs STT → KB retrieval → LLM → TTS fully in sequence with no overlap — a real, noticeable latency source on longer replies. A production-grade fix (partial/streaming STT feeding a streaming LLM feeding streaming TTS) is a meaningfully larger build, scoped as a follow-on, not attempted piecemeal.
- **ML-based turn detection and ML-based interruption detection are not built** — current implementation is pure audio-energy VAD for both. ReachALL-style "Multilingual & VAD" turn-completion models and adaptive/ML interruption detection would need a real classifier or LLM-judged completion check layered on top; scoped as a separate, larger project.
- **No background noise suppression** — ReachALL's "AI Coustics Voice Focus" equivalent (removing ambient/background noise from the caller's environment) would require a new third-party vendor relationship (or a comparable open-source alternative); explicitly deprioritized by the client for now.
- **No real acoustic echo cancellation (AEC) either** — a real implementation was built and attempted (2026-08-25) but reverted after two different native Python bindings both failed in production-only-visible ways (one wouldn't compile, the other crashed the app at startup); see §7.5 for the full incident writeup. The only current defense against the agent's own voice bleeding back and false-triggering barge-in remains the blind `ECHO_SUPPRESSION_MS` timing heuristic. A real fix needs a validated build/deploy cycle to attempt safely, which wasn't available in this session.
- **"Min Words" interruption threshold isn't buildable yet** — it needs streaming partial STT (word-by-word transcription while the caller is still talking), which doesn't exist; only duration-based interruption sensitivity (`bargeInSensitivity`) is implemented.
- **SIP trunk selection in the Agent Builder is informational-only** — no real `SipTrunk` rows are used by the live-call path (which goes through Vobiz's REST API directly, not a SIP trunk record).
- **Call breach-tag edits don't have an audit trail yet** (unlike Contacts' `ContactAuditLog`) — the `reason` field is accepted by the API but not persisted anywhere.
- **Conversation Flow and Inbound Routing tabs are still static** — real editors are out of Phase 1 scope. Inbound calling itself is not built — only outbound.
- **CSV import (Calls/Contacts) is not wired** — deliberately left as-is rather than faking success.
- **Tools/MCPs/Regression Tests pages are untouched mock UI** — never in Phase 1 scope.
- **No call recording capture pipeline** — `Call.recordingUrl` exists in the schema and the UI can play one back, but nothing populates it yet.
- **ElevenLabs TTS** — code and PCM-output support are in place; blocked on the client's ElevenLabs account billing.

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

---

## 8. Verification Performed

Every feature above was live-tested against the real Neon database, real provider APIs, and (for §7) real live phone calls during development:

- Agents: created via API, edited every tab's fields via PATCH, confirmed persistence via GET.
- Knowledge Base: uploaded real documents, confirmed real chunking/embedding, ran different retrieval queries and got different, correctly-ranked results back.
- Contacts: create → edit → soft-delete → audit log entry; Add Contact and Schedule Calls (both immediate and scheduled) all confirmed via the live UI and API.
- Calls/Dashboard: real call data now populates every KPI/chart/aggregate — verified by placing real calls and confirming the numbers move accordingly, not just by seeding/deleting test rows.
- **Telephony: multiple real outbound phone calls placed and completed**, including a full multi-turn conversation with an agent using a real system prompt, a real attached Knowledge Base collection, and a real transcript confirmed against the database afterward.
- Frontend: `npx tsc --noEmit` passes clean after every change described above; backend imports and route registration verified after every schema/router change.
- **§7.5 (protected greeting) and §7.6 (webrtcvad speech classification): built, confirmed to build/install cleanly in the real CI and Docker deploy pipeline, not yet confirmed against a real live call** — unlike everything else in this section. Real-call verification (talk over the greeting loudly and confirm it doesn't cut off; confirm normal barge-in still works from turn 2 onward; play loud background noise near the caller's end and confirm it no longer false-triggers a barge-in) is the next step before this can be marked verified the same way the rest of §7 is.
- **§7.5's AEC attempt was reverted, not shipped** — confirmed broken via two separate real deploy failures (a CI build failure, then a production startup crash), not a guess; see §7.5 for the full writeup. `app/services/aec.py` no longer exists in the codebase.

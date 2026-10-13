# Intime Voice AI (Omni Bound) — Product Requirements Document

**Status as of:** 2026-10-12
**Scope:** Phase 3 — real inbound calling (many-to-many Agent Routing Rules replacing the old one-number-one-agent design); call recording (S3-backed) and a multi-lane session timeline; a real-time in-browser voice test of a published agent (alongside the existing text test chat); a from-scratch Agent Studio operability audit that found and fixed several silently-inert settings (STT Fallback Mode, Caller Silence Timeout, Advanced Analytics); a worker-stability pass (a confirmed 2050ms live-audio freeze from a database call on the event loop, a stuck noise-cancellation model, a premature call-finalization bug); two real production/CI incidents (shared-VPS CPU contention from an unrelated tenant, and a CI build failure from Turbopack's Google-Fonts resolver); a real data-isolation fix for the Knowledge Base (per-collection Pinecone namespaces, replacing one shared namespace every collection's documents silently leaked into); and persistence for the Agent Studio Playground's text test-chat (previously discarded the moment its modal closed).
**Repository:** `frontend` (Next.js) + `backend` (FastAPI), pushed to `AIINTIME/Intime-Voice-AI` on branch `dev_swap_updated`

---

## 1. Product Overview

Intime Voice AI (product name in the frontend: **Omni Bound**) is a voice-AI operations platform: build voice agents, ground them in a knowledge base, place and receive calls through them, and monitor performance on a dashboard. Phase 2 (through 2026-09-27) migrated the entire calling engine from a hand-rolled Vobiz REST+VoiceXML+WebSocket stack to **LiveKit** (`livekit-agents`/`livekit-api`), and made every Agent Studio tab's configuration genuinely operational against a real LiveKit call.

**Phase 3** extends that LiveKit foundation in four directions: (1) **real inbound calling**, via a many-to-many Agent Routing Rules model that replaced the old one-number-one-agent design; (2) **call recording and a rich post-call session timeline**, backed by real LiveKit Egress and S3; (3) a **real-time, in-browser voice test** of a published agent, reusing the exact production call pipeline over WebRTC instead of a phone line; and (4) a systematic **Agent Studio audit** — every settings tab was checked against what the live-call code actually reads, which surfaced several controls that saved real data but had zero effect on a call (now either wired up for real or explicitly removed, never left silently broken). Alongside this, three real worker-stability bugs were found directly from production logs and fixed, and two infrastructure/CI incidents were diagnosed and resolved.

**What "Phase 3 done" means:** a phone number can now have one inbound agent and any number of outbound agents sharing it as Caller ID, enforced by a real uniqueness rule, not just UI convention; a completed call's audio is recorded to S3 and playable in-app via a presigned URL, with a synced multi-lane timeline (Audio/Agent/Delay/User/Events) matching the level of detail LiveKit's own cloud dashboard shows; a builder can voice-test an agent in the browser before publishing or placing a real call; and every Agent Studio control either genuinely affects a live call or has been removed/relabeled so it can't quietly mislead someone configuring an agent.

---

## 2. Architecture

```
Development/                          (monorepo root, git repo: AIINTIME/Intime-Voice-AI)
├── .github/workflows/ci-cd.yml        CI (lint/build) + CD (SSH deploy to VPS, docker compose
│                                      build --no-cache && up -d --force-recreate) — the real,
│                                      only deploy mechanism; writes the BACKEND_ENV_FILE secret
│                                      to the VPS's .env on every run (§9.4)
├── docker-compose.yml                 backend + livekit-worker (same image) + frontend, 3 services
├── frontend/                          Next.js (App Router), React, TypeScript
│   └── src/
│       ├── app/(app)/                 Logged-in product shell (Agent Studio, Calls, Telephony, etc.)
│       ├── features/<name>/           One folder per domain: components/, api/ (typed fetch clients), data/
│       │   ├── calls/                 Calls list/detail — recording waveform + multi-lane timeline (§3.9)
│       │   ├── telephony/             Phone Numbers + Agent Routing Rules pages (§3.7)
│       │   └── agent-studio/          Agent Builder tabs, incl. the voice Test Agent panel (§3.10)
│       ├── components/                Cross-feature shared (ui/ primitives, layout/)
│       └── lib/                       api/client.ts, i18n/, utils.ts
└── backend/                           FastAPI (Python), SQLAlchemy + Alembic — ONE requirements.txt,
    ├── app/                           ONE Docker image, shared by both the `backend` and `livekit-worker`
    │   ├── models/                    services — agent_routing_rule.py (new, §3.7), phone_number.py,
    │   │                              call.py (+ session_events, §3.9), agent.py
    │   ├── schemas/                   Pydantic request/response schemas (camelCase over the wire)
    │   ├── routers/                   agent_routing_rules.py (new), phone_numbers.py (simplified to
    │   │                              CRUD-only), agents.py (+ test-call/token, §3.10), calls.py
    │   │                              (+ presigned recording URLs), outbound/scheduled_calls (+
    │   │                              outbound-rule enforcement)
    │   ├── livekit/                   worker.py (job entrypoint — now resolves outbound/inbound/
    │   │                              voice-test rooms via one unified setup path, §3.7/§3.10),
    │   │                              agent_session.py (session timeline capture, §3.9), provider_mapping.py
    │   └── services/                  livekit_dispatch.py (SIP dial-out/transfer + call recording
    │                                  start/stop, §3.9), livekit_inbound.py (trunk/dispatch-rule
    │                                  provisioning, §3.7), s3_storage.py (new — presigned recording
    │                                  playback URLs, §3.9)
    ├── alembic/versions/               Schema migrations (run automatically on container start)
    └── Dockerfile                      Runs `alembic upgrade head` before the app starts
```

**Data flow (live call), current:** outbound is unchanged from Phase 2 (`app/routers/outbound.py` → `livekit_dispatch.py::place_call()`), except that it now enforces a real outbound Agent Routing Rule before dialing (§3.7) and correctly builds the SIP `From`-header Caller-ID override (§9.1). **Inbound is new this phase**: a real LiveKit SIP inbound trunk + dispatch rule is provisioned per enabled inbound rule (`livekit_inbound.py`), embedding the rule's own id as job metadata; `worker.py`'s `entrypoint()` resolves that metadata to the right `Agent` and creates the `Call` row on the spot, since nobody on our side dialed out. A third room kind — a real-time **voice test session** (§3.10) — reuses the exact same entrypoint, just resolving a bare `Agent` id instead of a routing rule, and skips persistence (no `Call` row, no recording) since it isn't a billable call.

### Tech stack (changes from Phase 2)

| Layer | Phase 2 | Phase 3 (current) |
|---|---|---|
| Inbound calling | Not built | Real LiveKit SIP inbound trunk + dispatch rule per `AgentRoutingRule`, auto-provisioned/deprovisioned on create/update/delete (§3.7) |
| Phone-number-to-agent mapping | `PhoneNumber.agent_id`/`call_type` — one number, one agent, one direction | `AgentRoutingRule` — many-to-many join table; at most one *enabled* inbound rule per number (a real LiveKit constraint, not just UI), unlimited outbound rules sharing a number as Caller ID (§3.7) |
| Call recording | Not built (`Call.recordingUrl` existed, nothing populated it) | Real LiveKit Room Composite Egress → private S3 bucket; presigned GET URLs generated fresh per request, never stored (§3.9) |
| Post-call review | Flat transcript only | Transcript **+** a real multi-lane session timeline (Audio waveform, Agent/User speaking segments, STT/EOU/LLM/TTS delay markers, discrete events), stored as `Call.session_events` (§3.9) |
| Agent testing | Text-only chat preview (`/api/agents/{id}/test-chat`) | Same text chat **+** a real-time voice test over a genuine LiveKit WebRTC room — the production call pipeline, browser mic/speaker instead of a phone line (§3.10) |
| STT Fallback Mode, Caller Silence Timeout, Advanced Analytics auto-evaluation | Persisted UI controls with no effect on a live call | Fallback Mode wired to Sarvam's real API parameter (and visibly disabled for any other provider); Caller Silence Timeout made real and per-agent, with its own timing bug fixed; Advanced Analytics' non-functional auto-evaluate controls removed from the UI rather than left silently inert (§3.11–§3.13) |
| Worker process model | — | A confirmed 2050ms live-audio freeze from a database call running on the agent's event loop, fixed by moving all call-setup DB work to a background thread (§9.2) |

---

## 3. Feature Areas (Phase 3 additions)

### 3.7 Telephony — Agent Routing Rules (replaces the old Phone-Number-to-Agent design)

**Backend:** `app/models/agent_routing_rule.py` (new), `app/routers/agent_routing_rules.py` (new), `app/services/livekit_inbound.py` (trunk/dispatch-rule provisioning), `app/models/phone_number.py` (simplified — `agent_id`/`call_type` retired, kept unused)
**Frontend:** `telephony/agent-mapping` page (rewritten as a real routing-rules table), `telephony/phone-numbers` page (simplified to pure CRUD)

Replaced the original one-number-one-agent `PhoneNumber` design with a real many-to-many `AgentRoutingRule` (`agent_id`, `phone_number_id`, `direction: "inbound"|"outbound"`, `enabled`), matching a real technical constraint, not just a UI preference: a phone number's LiveKit dispatch rule can only auto-dispatch to one agent, so **at most one enabled inbound rule may exist per number** (enforced in the router, not the DB, since "enabled" is what actually matters) — but **unlimited outbound rules**, since several agents can legitimately share one number as their outbound Caller ID. A migration backfilled every existing `PhoneNumber.agent_id`/`call_type` into the new table so no existing mapping silently broke.

- **Inbound**: creating/enabling an inbound rule provisions a real LiveKit SIP inbound trunk + dispatch rule (`provision_inbound_number`), embedding the rule's own id as job metadata; disabling/deleting it deprovisions both. Reassigning a number to a different agent deprovisions the old trunk/rule and provisions fresh ones, rather than mutating in place.
- **Outbound**: an enabled outbound rule makes that number the agent's real Caller ID (`resolve_outbound_caller_number`), with no LiveKit-side provisioning needed — it's a pure DB lookup, enforced going forward (not retroactively) at every outbound call site (`outbound.py`, `scheduled_calls.py`, `scheduler.py`): a named agent with no outbound rule gets a clear 400 ("Add one under Telephony → Agent Mapping") instead of a doomed dial attempt.

### 3.8 Inbound Calling — worker-side resolution

**Backend:** `app/livekit/worker.py` (`_routing_rule_id_from_job_metadata`, `_create_inbound_call`, `_find_contact_by_phone`)

An inbound SIP call has no pre-existing `Call` row — `worker.py`'s `entrypoint()` resolves the dispatch rule's embedded `routing_rule_id` metadata to the real `AgentRoutingRule` → `PhoneNumber` → `Agent` chain (each checked for `enabled`/not-deleted) and creates the `Call` row on the spot. The caller's own number (`sip.phoneNumber`, a real SIP participant attribute) is matched against existing Contacts — exact match first, then a last-10-digits fallback for formatting differences — so a known caller is recognized on inbound the same way an outbound Contact already was.

### 3.9 Call Recording + Multi-Lane Session Timeline

**Backend:** `app/services/s3_storage.py` (new), `app/services/livekit_dispatch.py` (`start_call_recording`/`stop_call_recording`), `app/livekit/agent_session.py` (`attach_call_diagnostics`'s `events_log` capture), `app/models/call.py` (`session_events`)
**Frontend:** `recording-player.tsx` (waveform, via `wavesurfer.js`), `call-timeline.tsx` (new — the multi-lane view)

**Recording**: a real LiveKit Room Composite Egress (audio-only, MP3) is started right after `session.start()` and uploaded directly to a private S3 bucket (the real AWS account already used for an unrelated project, reused here under a dedicated `voiceai-recordings/` key prefix for isolation — a deliberate choice over provisioning a second bucket). The bucket is **never public**: `Call.recordingUrl` stores only the S3 object key, and `app/routers/calls.py` generates a fresh, short-lived presigned GET URL on every request. Skipped entirely (logged, never raised) if S3 isn't configured — same "real enhancement, never breaks the call" posture as noise cancellation and background audio.

**Session timeline**: beyond the flat transcript, `attach_call_diagnostics` now also builds a structured, timestamped event list per call — Agent/User speaking-segment bars (from the real `agent_state_changed`/`user_state_changed` transitions, not estimated from the transcript), STT/EOU/LLM/TTS delay markers (from the real `metrics_collected` data already used for log-only diagnostics), and discrete event markers (conversation turns, interruption signals) — stored as `Call.session_events` and rendered as a synced, clickable multi-lane timeline (one lane each for Audio, Agent, Delay, User, Events) matching the depth of LiveKit Cloud's own session-observability page. Falls back to the simpler waveform-only player for any call recorded before this shipped (no `session_events` data).

### 3.10 Real-Time Voice Test Agent

**Backend:** `app/routers/agents.py` (`POST /api/agents/{id}/test-call/token`), `app/livekit/worker.py` (`_test_agent_id_from_job_metadata`, a third `is_test` branch in call setup)
**Frontend:** `test-agent-modal.tsx` (Text/Voice tab toggle), `voice-test-panel.tsx` (new, via `livekit-client`)

Alongside the existing text-only chat preview, the "Test Agent" modal now has a real **Voice** tab: it creates a real LiveKit room (via `CreateRoomRequest` with the agent dispatch embedded directly in room creation, the same proven mechanism inbound SIP dispatch rules use) and the browser joins it over WebRTC using `livekit-client`, with mic capture and the agent's real TTS audio played back live. This exercises the exact production STT→LLM→TTS→interruption-handling→noise-cancellation pipeline a real phone call would — not a separate, simplified test harness — the only difference from a real call being that it tests the agent's *published* version and is never persisted as a `Call` row (no recording, no finalization), since it isn't a billable/trackable call.

### 3.11 STT Fallback Mode — made real

**Backend:** `app/livekit/provider_mapping.py` (`build_stt`/`_build_stt_leaf`, new `fallback_mode` parameter)
**Frontend:** `stt-tab.tsx` (Mode dropdown now disables itself for non-Sarvam fallback providers)

Confirmed via direct inspection of the installed `livekit-plugins-sarvam` package that `Agent.stt_fallback_mode` (`transcribe`/`translate`/`verbatim`/`translit`/`codemix`) maps exactly to Sarvam's own real `mode` constructor parameter (`SarvamSTTModes`) — the field had round-tripped through CRUD since it was built but was never read by any STT construction code. Now threaded through to the fallback STT leg only (there is no primary-STT equivalent, by design). Since no other STT vendor has an equivalent capability, the UI now visibly disables the Mode dropdown — rather than silently accepting a value that would do nothing — whenever the selected Fallback Provider isn't Sarvam.

### 3.12 Caller Silence Timeout — made per-agent, and a real timing bug fixed

**Backend:** `app/models/agent.py` (`caller_silence_timeout_s`, new column), `app/livekit/agent_session.py` (`watch_caller_silence`)

Was a single hardcoded platform-wide value (`app/config.py::caller_silence_timeout_s`, 10s); moved to a real per-agent Agent Studio setting (Engine tab → "Caller Silence" section), seeded at 15s for every existing agent. Separately, a real bug was found and fixed in the watchdog itself: it only ever tracked the **caller's** speaking state, so it kept counting the entire time the **agent** itself was talking as "caller silence" — any agent turn longer than the configured timeout (or several shorter ones back-to-back) could fire the "Are you still there?" reprompt right as the caller started responding or had just interrupted. Fixed by also tracking the agent's own real state: the clock now pauses while the agent is speaking/thinking and only starts once it's genuinely the caller's turn.

### 3.13 Advanced Analytics tab — scoped down to what's real

**Frontend:** `advanced-analytics-tab.tsx`

A from-scratch audit found this tab's "Auto-Evaluate Calls" toggle (plus its Sample Percentage/Min Duration sub-fields) and "Auto-Evaluate Playground Sessions" toggle persisted real data but had zero backend effect — there is no Evaluator entity/registry anywhere in this codebase yet (the "Default Evaluator" dropdown has always rendered a self-documented empty state for exactly this reason), and playground test-chats aren't even persisted as sessions today, so "auto-evaluate playground sessions" couldn't work regardless. Per an explicit product decision, building the real Evaluator registry was deferred to a separate future pass; in the meantime, these two non-operational controls were removed from the UI rather than left silently inert. "Enable Advanced Analytics" and the "Default Evaluator" placeholder remain, ready for that future work; the already-real "Call Metrics" section (live `GET /api/agents/{id}/analytics` data) on the same tab was untouched.

### 3.14 Sidebar branding

Replaced the generic Mic-icon-and-text sidebar header with the real supplied logo (full wordmark when expanded, a cropped standalone mark for the collapsed rail).

### 3.15 Knowledge Base — per-collection Pinecone namespace isolation (real data-isolation fix)

**Backend:** `app/services/vector_store.py` (no change — already namespace-aware), `app/services/kb_retrieval.py::search_collection`, `app/routers/knowledge.py` (`upload_document`/`delete_document`/`delete_collection`), `app/services/prompt_context.py` (`get_agent_kb_collection_ids`, `retrieve_kb_context`), `app/livekit/agent_session.py` (`OmniBoundAgent`, `_cached_kb_search_texts`), `app/livekit/worker.py`

Every Knowledge Base collection previously shared one single Pinecone namespace (`"__default__"`) with **no metadata tag or filter separating them at all** — a genuine, total data-isolation gap, not a theoretical one: any agent's KB search actually searched across every collection's documents, for every client. Fixed by threading `namespace=str(collection_id)` through every upload/search/delete call site (the low-level `vector_store.py` functions already accepted a `namespace` parameter; nothing there needed to change — only the four call sites that never passed one). An agent with more than one attached collection now searches each one in its own namespace and merges results by score, both for live calls (`OmniBoundAgent.on_user_turn_completed`) and the Playground text-chat preview (`prompt_context.retrieve_kb_context_for_agent`) — including fixing the live-call path's result cache key (`_cached_kb_search_texts`) to include `collection_ids`, since the cache itself would otherwise have silently reintroduced the same cross-collection leak it was built to prevent. A one-off migration script moved the one pre-existing production document's vectors into its correct namespace; new uploads are namespaced correctly from day one.

Also added: a **Delete** button on each collection card on the Knowledge Base page (`frontend/.../knowledge-base/page.tsx`), wired to the `DELETE /api/kb/collections/{id}` endpoint that already existed and already correctly cleaned up Pinecone — the endpoint had simply never been called from any page before.

### 3.16 Playground test-chat persistence

**Backend:** `app/models/playground_session.py` (new table), `app/routers/agents.py` (`test_chat` now persists; new `GET`/`DELETE /agents/{id}/playground-sessions` endpoints)
**Frontend:** `test-agent-modal.tsx` (new "History" tab alongside Text/Voice)

The Agent Studio "Test Agent" text-chat was entirely stateless — every conversation lived only in frontend React state and was lost the moment the modal closed, with no DB write anywhere in `POST /api/agents/{id}/test-chat`. Fixed with a new `playground_sessions` table — one row per conversation, `messages` stored as a flat JSON list of `{role, content}` (the same single-JSON-column-per-row convention every other chat-turn-list field in this schema already uses, e.g. `Call.transcript` — never a normalized child-row-per-message table). `test_chat` now creates a session on the first turn and **overwrites** (not appends to) `messages` with the full accumulated history on every later turn, since the client already resends the whole history each time — this sidesteps any duplicate-append risk entirely. The modal gained a "History" tab listing past conversations (preview text, message count, last-updated time); clicking one reloads it to continue, with the same no-confirmation optimistic-delete pattern used for Knowledge Base collections. This was also an explicit prerequisite called out for the still-pending Evaluator registry item (§6) — you can't auto-evaluate a playground conversation that was never saved.

---

## 4. Database Schema (Neon Postgres; Pinecone for Knowledge Base vectors)

Changes from Phase 2's schema (see §4 of the prior PRD revision, git history, for the full Phase 1/2 table list — still accurate for Contacts/Dashboard/Knowledge Base/Tools):

| Table/column | Change |
|---|---|
| `agent_routing_rules` (new table) | `agent_id`, `phone_number_id`, `direction`, `enabled`, `livekit_inbound_trunk_id`, `livekit_dispatch_rule_id` — the real many-to-many routing model (§3.7) |
| `phone_numbers.agent_id`, `call_type`, `livekit_inbound_trunk_id`, `livekit_dispatch_rule_id` | **Retired** — replaced by `agent_routing_rules`; columns kept, unused, backfilled once by the routing-rules migration |
| `calls.session_events` (new column) | The multi-lane timeline data (§3.9) — JSON list, nullable, no backfill (older calls simply show no timeline) |
| `calls.recording_url` | Repurposed, same column — now holds an S3 object key, not a direct playable URL (bucket is private; presigned on every read, §3.9) |
| `agents.stt_fallback_mode` | Existing column, now genuinely read for Sarvam fallback STT (§3.11) |
| `agents.caller_silence_timeout_s` (new column) | Per-agent silence-reprompt threshold, seeded at 15.0 (§3.12) |
| `agents.auto_evaluate_calls`, `evaluation_sample_percentage`, `evaluation_min_call_duration_sec`, `auto_evaluate_playground_sessions` | **Removed from the UI** (§3.13); columns kept, unused — same established retired-field pattern as `agent_transfers`/`background_audio_enabled` from Phase 2 |
| `playground_sessions` (new table) | `agent_id` (FK, `ondelete="CASCADE"`), `messages` (JSON list of `{role, content}`), `created_at`, `updated_at` — persists Playground text-chat conversations (§3.16) |

All migrations are in `backend/alembic/versions/` and run automatically on every backend container start.

**Pinecone (not Postgres, but part of the real data model):** every Knowledge Base collection now has its own namespace (`str(collection_id)`), replacing the single shared `"__default__"` namespace every collection used to silently share (§3.15) — the real isolation boundary this platform relies on for Knowledge Base data lives in Pinecone's namespace partitioning, not in a Postgres column.

---

## 5. Environment / Configuration

Changes from Phase 2's env var list (still accurate for `OPENAI_API_KEY`/other vendor keys, `PINECONE_*`, `LIVEKIT_*`):

- **`AWS_REGION`/`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`/`AWS_S3_BUCKET`** — now genuinely required for call recording (§3.9); `app/config.py` accepts these exact names via `AliasChoices` (the canonical `S3_*` names also still work), since the real deployed `.env` already had AWS credentials under these names for an unrelated project — reused rather than provisioning a second account. **Real incident**: these existed in the GitHub Actions `BACKEND_ENV_FILE` secret but recording stayed silently disabled in production for a full day because updating that secret's value alone never pushes anything — the CI/CD workflow (§9.4) has to actually run before the VPS's `.env` picks up the change (§9.5).
- **`backend/requirements.txt`**: added `boto3` (S3 presigned URLs, §3.9).
- **`frontend/package.json`**: added `wavesurfer.js` (recording waveform, §3.9) and `livekit-client` (real-time voice test, §3.10); `"build"` script changed to `next build --webpack` (§9.6).

---

## 6. Known Gaps / Explicit Simplifications

- **Agent-to-agent transfer is still not built** (unchanged from Phase 2) — would need a fresh LiveKit API investigation before being attempted.
- **Conversation Flow tab is still a static, non-editable diagram** (unchanged from Phase 1/2).
- **No real Evaluator registry/CRUD** — the Advanced Analytics tab's "Default Evaluator" dropdown remains a real, self-documented placeholder; building evaluators themselves was explicitly deferred to a future, separate pass (§3.13). Playground test-chats are now persisted (§3.16), removing the one real prerequisite blocker this item previously had — it's otherwise un-started.
- **STT Fallback Mode is Sarvam-only** by the real capability of the underlying vendor APIs, not a platform limitation — the UI makes this explicit rather than implying broader support.
- **Shared-VPS resource contention is a known, recurring operational risk, not fully resolved** — see §9.3; a restart cleared it once, but the underlying unrelated tenant's app was not itself fixed, and the same CPU-starvation symptom could recur without warning.
- **Two dead DB columns remain from before the Agent Routing Rules redesign** (`phone_numbers`-equivalent per-agent `sip_trunk_id` and `inbound_routes` fields on `Agent`) — confirmed fully superseded by `AgentRoutingRule`, with zero UI or code referencing them anymore; trivial cleanup (delete the columns/fields), not yet done.

---

## 7. Historical: the Vobiz custom engine (removed, Phase 1); the LiveKit migration (Phase 2)

Unchanged from the prior PRD revision — see git history (`PRD.md` as of 2026-09-27) for the full Phase 1 Vobiz-engine writeup and the Phase 2 migration/operability work.

---

## 8. Verification Performed (Phase 3)

Every change in §3 was verified against real, installed packages, the real production database/LiveKit account, or a real behavioral test — never assumed from documentation:

- **Agent Routing Rules (§3.7):** real construction tests for the one-enabled-inbound-rule constraint and the provision/deprovision branching; the migration's backfill was run against the real production database and the result spot-checked directly.
- **Inbound calling (§3.8) + a real production incident chain:** diagnosed and fixed three distinct real bugs found only by querying the live LiveKit account and reading real worker logs — a `SIPNamedDest(raw=...)` field LiveKit's server actually rejects for Caller-ID overrides (§9.1), stale dispatch-rule metadata left over from the routing-rules migration (§9.1), and the Vobiz-side trunk misconfiguration documented in the Phase 2 PRD's inbound-calling gap. Confirmed fixed by re-provisioning the live dispatch rule and placing real inbound/outbound test calls.
- **Call Recording + Timeline (§3.9):** a real end-to-end S3 permission test (PUT/GET/DELETE) against the actual bucket/prefix; a real room created on the live LiveKit account with embedded recording egress, confirmed and cleaned up; 8 real behavioral tests for the timeline's event-capture logic (Agent/User segment boundaries, delay-metric shape, conversation-item capture) run against the actual installed `livekit-agents` package.
- **Voice Test Agent (§3.10):** a real room created on the live LiveKit account with the agent dispatch embedded in room creation, confirmed via a real `list_dispatch` call and cleaned up; `tsc --noEmit` clean after the `livekit-client` integration. Explicitly flagged to the user that an actual microphone/browser-audio click-through needed real human verification, since that can't be exercised from this environment.
- **STT Fallback Mode (§3.11):** real construction tests confirming all five mode values build a correctly-configured Sarvam STT object (inspecting the real `_opts.mode` attribute), and that a non-Sarvam fallback provider silently and safely ignores the parameter.
- **Caller Silence Timeout (§3.12):** real behavioral tests proving the exact bug scenario (a long agent turn no longer falsely triggers the reprompt) and the correct-behavior scenarios (a genuinely silent caller still gets reprompted; a caller who responds in time doesn't).
- **Worker stability (§9.2):** the 2050ms event-loop freeze was reproduced from a real production log line with a full stack trace, then confirmed fixed via `asyncio.to_thread`-wrapped real-logic tests for the refactored call-setup path.
- **KB namespace isolation (§3.15):** a real read-only Pinecone dry run against the production index confirmed the migration script correctly resolves each existing document's file and target namespace before any write; new tests (`test_kb_namespace_isolation.py`, `test_kb_cache_isolation.py`) confirm every call site passes the right namespace and that the live-call result cache can never serve one collection's cached answer for a different collection's identical-text query.
- **Playground persistence (§3.16):** real logic tests confirm a first turn creates a new `PlaygroundSession` row, a later turn with a `sessionId` overwrites (not duplicates) its `messages`, and a `sessionId` belonging to a different agent 404s rather than leaking another agent's conversation.
- **All of the above:** backend test suite grew from 8 skipped (Phase 2 baseline) to 33 passed / 13 skipped (varying by which optional `livekit-agents`-dependent suites a given venv could run) with zero regressions; frontend `npx tsc --noEmit` clean after every change.

---

## 9. Production Incidents (Phase 3)

### 9.1 Inbound/outbound calling broken immediately after the Agent Routing Rules migration

**Symptom:** both inbound and outbound calling stopped working the same day the Agent Routing Rules redesign (§3.7) shipped and its migration ran.

**Root cause 1 (outbound):** `place_call()`'s Caller-ID override set `sip_from_header=SIPNamedDest(raw=from_number)`. LiveKit's server rejects `raw` for this specific field — confirmed directly from the real error (`"twirp error: from header must specify values, not raw uri"`) and from the installed `livekit-api` package's own protobuf descriptors, which show the From header requires the structured `values` (a `SIPUri` with `user`/`host`) form instead. This bug was latent since `place_call()` shipped in Phase 2 but had never been exercised, since the routing-rules feature was the first thing to ever populate a real outbound Caller ID.

**Root cause 2 (inbound):** the routing-rules migration backfilled the new `agent_routing_rules` table by copying the old trunk/dispatch-rule IDs straight across as plain DB values — it never re-provisioned the real LiveKit-side dispatch rule to refresh its embedded job metadata to the new key (`routing_rule_id`, replacing the old `phone_number_id`). The worker's metadata parser silently returned `None` on the old key, so every inbound call was dispatched to the worker and then silently dropped — confirmed by querying the live LiveKit account directly and finding the dispatch rule's metadata still keyed the old way.

**Fix:** both `sip_from_header` call sites (`place_call`, the Call Transfer caller-ID override) switched to the structured `values` form; the one real affected dispatch rule was re-provisioned (deprovision + provision) with corrected metadata, verified via a direct LiveKit API listing.

### 9.2 A confirmed 2050ms live-audio freeze from a database call on the agent's event loop

**Symptom:** reported as generic "voice breaking/stuttering" during real calls, days after the CPU-contention incident below had already been mitigated — meaning a second, distinct cause existed.

**Root cause:** a freshly-spawned worker process's very first database connection to Neon incurs a real, synchronous network round trip (SQLAlchemy's own one-time `first_connect` dialect-initialization hook) — measured directly from a real production log's full stack trace at **2050ms**. This, and every `db.get()`/`db.query()` call in `worker.py`'s call-setup path (resolving the Call/Agent/Contact rows, and `build_agent()`'s own webhook-tools lookup), ran directly on `entrypoint()`'s async coroutine — the same thread processing live call audio — freezing the entire audio pipeline for however long each query took.

**Fix:** all call-setup database work was extracted into plain synchronous helper functions (`_resolve_call_setup`, and `build_agent()` itself) and run via `asyncio.to_thread`, matching the pattern already used elsewhere in this codebase (e.g. `agent_has_kb`). Verified via real mocked-DB tests confirming the refactored functions behave identically, just off the event loop.

### 9.3 Shared-VPS CPU contention from an unrelated tenant (ongoing operational risk)

**Symptom:** intermittent audio stuttering throughout real calls, worsening progressively — a different signature from the two one-time freezes above.

**Root cause:** the production VPS hosts roughly thirty unrelated containers for other projects. `docker stats`, run live during a reported bad call, showed one unrelated container (`voice_api_fcontainer`) consuming **781–805% CPU** — over 7 full cores — while this project's own worker used under 2%. Real-time audio processing was being starved of CPU by a completely unrelated tenant's app.

**Fix applied:** `docker restart voice_api_fcontainer` immediately dropped its CPU usage to near-zero and resolved the symptom for that session. **This is explicitly not a permanent fix** — the underlying bug in that unrelated app was never identified or fixed, so the same starvation could recur without warning (§6). A permanent fix (a dedicated, adequately-sized server) was discussed but intentionally not pursued this phase, since it requires real migration planning outside the scope of a same-day fix.

### 9.4 / 9.5 CI/CD secret updates do not deploy by themselves

**Symptom:** call recording (§3.9) stayed in its "S3 not configured" fallback state in production for a full day after the real AWS credentials were added to the GitHub Actions `BACKEND_ENV_FILE` secret.

**Root cause:** the actual deploy mechanism (`.github/workflows/ci-cd.yml`) only writes that secret's contents to the VPS's real `.env` file, rebuilds images, and recreates containers **when the workflow itself runs** (on a push to a tracked branch, or a manual `workflow_dispatch`) — updating a secret's stored value in GitHub's UI does not, by itself, trigger anything. Confirmed directly from the worker's own logs (`LIVEKIT_RECORDING_SKIPPED — S3 not configured`) persisting unchanged across the secret update.

**Fix:** no code change — manually triggered the workflow (`Run workflow` on `dev_swap_updated`), which deployed the already-correct code and the already-updated secret together, confirmed by the exact same log line changing to `LIVEKIT_RECORDING_STARTED`.

### 9.6 CI build failure: Turbopack's Google Fonts resolver

**Symptom:** the frontend's production build (`next build`, Turbopack by default under Next.js 16) failed only in the CI/Docker build environment with `Module not found: Can't resolve '@vercel/turbopack-next/internal/font/google/font'`, while building successfully on a local dev machine.

**Root cause:** Turbopack's `next/font/google` resolver needs to reach Google's font servers at build time; the CI/Docker build environment likely cannot (unlike the local machine where this was verified to build cleanly), causing the resolver itself to fail rather than the font files being genuinely missing from the code.

**Fix:** `frontend/package.json`'s `"build"` script changed to `next build --webpack` (a real, confirmed-valid flag on the installed Next.js 16.3.0 CLI) — Webpack's font handling doesn't hit the same build-time resolver. No application code change: the same `next/font/google` imports in `layout.tsx` are untouched, and `next.config.ts`'s `turbopack` block is kept for local `next dev`, which was never affected. Verified by a real local production build with the new flag completing successfully with an identical route list to the Turbopack build.

# Intime Voice AI (Omni Bound) — Product Requirements Document

**Status as of:** 2026-10-26
**Scope:** Phase 3 — real inbound calling (many-to-many Agent Routing Rules replacing the old one-number-one-agent design); call recording (S3-backed) and a multi-lane session timeline; a real-time in-browser voice test of a published agent (alongside the existing text test chat); a from-scratch Agent Studio operability audit that found and fixed several silently-inert settings (STT Fallback Mode, Caller Silence Timeout, Advanced Analytics); a worker-stability pass (a confirmed 2050ms live-audio freeze from a database call on the event loop, a stuck noise-cancellation model, a premature call-finalization bug); two real production/CI incidents (shared-VPS CPU contention from an unrelated tenant, and a CI build failure from Turbopack's Google-Fonts resolver); a real data-isolation fix for the Knowledge Base (per-collection Pinecone namespaces, replacing one shared namespace every collection's documents silently leaked into); and persistence for the Agent Studio Playground's text test-chat (previously discarded the moment its modal closed). **Phase 4** (this update) — a real Evaluator registry with LLM-graded auto-evaluation and a Regression Testing "Build + Judge" pipeline (both closing a gap Phase 3 explicitly deferred); real, enforced per-agent Outbound Calling Window restrictions; server-side date/agent filtering on the Dashboard and Calls page; a bulk-call capacity threshold that queues large CSV batches instead of risking a request timeout; Knowledge Base document files now S3-backed; the Integrations section consolidated from three dead mock pages into one real (if not-yet-consumed) webhook registry; and a round of Calls-page fixes — pagination, live filter options, real recording/transcript downloads, visibility for still-queued calls, and a misleading Duration display on unanswered calls.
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
│       │   ├── calls/                 Calls list/detail — recording waveform + multi-lane timeline (§3.9),
│       │   │                          pagination, live filter options, downloads (§3.24)
│       │   ├── telephony/             Phone Numbers + Agent Routing Rules pages (§3.7)
│       │   ├── integrations/          One consolidated webhook-registry page, replacing three dead
│       │   │                          mock pages (§3.19)
│       │   ├── evaluations/           Evaluator CRUD + graded-call Results pages, replacing three dead
│       │   │                          mock pages (§3.17)
│       │   └── agent-studio/          Agent Builder tabs incl. voice Test Agent (§3.10), Regression
│       │                              Tests (§3.18), Advanced Analytics (§3.13/§3.17)
│       ├── components/                Cross-feature shared (ui/ primitives incl. date-range-filter.tsx
│       │                              (§3.21), layout/)
│       └── lib/                       api/client.ts, i18n/, utils.ts
└── backend/                           FastAPI (Python), SQLAlchemy + Alembic — ONE requirements.txt,
    ├── app/                           ONE Docker image, shared by both the `backend` and `livekit-worker`
    │   ├── models/                    services — agent_routing_rule.py (§3.7), phone_number.py,
    │   │                              call.py (+ session_events §3.9, evaluation_result §3.17), agent.py
    │   │                              (+ restrict_outbound_window/outbound_hours §3.20), evaluator.py
    │   │                              (new, §3.17), regression.py (new, §3.18), integration.py (new, §3.19)
    │   ├── schemas/                   Pydantic request/response schemas (camelCase over the wire)
    │   ├── routers/                   agent_routing_rules.py, phone_numbers.py (CRUD-only), agents.py
    │   │                              (+ test-call/token §3.10), calls.py (+ presigned recording URLs,
    │   │                              scheduled-call merge §3.24), outbound/scheduled_calls (+
    │   │                              outbound-window + outbound-rule enforcement, §3.20), evaluators.py
    │   │                              (new, §3.17), regression.py (new, §3.18), integrations.py (new, §3.19)
    │   ├── livekit/                   worker.py (job entrypoint — resolves outbound/inbound/voice-test
    │   │                              rooms via one unified setup path, §3.7/§3.10), agent_session.py
    │   │                              (session timeline capture §3.9, webhook pre-run message §3.25),
    │   │                              provider_mapping.py
    │   └── services/                  livekit_dispatch.py (SIP dial-out/transfer + call recording
    │                                  start/stop, §3.9), livekit_inbound.py (trunk/dispatch-rule
    │                                  provisioning, §3.7), s3_storage.py (presigned recording playback
    │                                  URLs §3.9, now also KB document storage §3.23), call_guard.py
    │                                  (new — capacity slot reservation/stale-call reaping, now also
    │                                  the shared Outbound Calling Window check, §3.20), date_filters.py
    │                                  (new — IST-anchored custom date ranges, §3.21), evaluation.py
    │                                  (new, §3.17), regression_testing.py (new, §3.18)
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

The Agent Studio "Test Agent" text-chat was entirely stateless — every conversation lived only in frontend React state and was lost the moment the modal closed, with no DB write anywhere in `POST /api/agents/{id}/test-chat`. Fixed with a new `playground_sessions` table — one row per conversation, `messages` stored as a flat JSON list of `{role, content}` (the same single-JSON-column-per-row convention every other chat-turn-list field in this schema already uses, e.g. `Call.transcript` — never a normalized child-row-per-message table). `test_chat` now creates a session on the first turn and **overwrites** (not appends to) `messages` with the full accumulated history on every later turn, since the client already resends the whole history each time — this sidesteps any duplicate-append risk entirely. The modal gained a "History" tab listing past conversations (preview text, message count, last-updated time); clicking one reloads it to continue, with the same no-confirmation optimistic-delete pattern used for Knowledge Base collections. This was also an explicit prerequisite for the Evaluator registry's auto-evaluate-playground-sessions path (§3.17, §6) — you can't auto-evaluate a playground conversation that was never saved; that registry has since been built.

---

## 3.17–3.25 Phase 4 additions (2026-10-26)

### 3.17 Evaluator Registry + Auto-Evaluation (closes a Phase 3 gap)

**Backend:** `app/models/evaluator.py` (new), `app/models/agent.py` (`default_evaluator_id` converted from a dead string to a real FK), `app/services/evaluation.py` (new), `app/livekit/call_finalizer.py:82-89`, `app/models/call.py` (`evaluation_result`, new), `app/routers/evaluators.py` (new)
**Frontend:** `evaluations/evaluators/page.tsx`, `evaluations/results/page.tsx` (both new), `advanced-analytics-tab.tsx`

Phase 3's §6 explicitly flagged "no real Evaluator registry/CRUD anywhere in this codebase" as the reason Advanced Analytics' "Auto-Evaluate Calls" controls were removed from the UI (§3.13) rather than left silently inert. That registry now exists for real: `evaluators` (`name`, `criteria` — a JSON array of `{id, name, description}`, server-assigned ids so renames don't break history) with full CRUD plus `POST /{id}/grade-call/{call_id}` for on-demand grading and `GET /results?agent_id=` for review. `services/evaluation.py::grade_call` builds an LLM-as-judge prompt from the evaluator's criteria, calls the agent's configured LLM (primary then fallback, mirroring `post_call_analysis.py`'s existing fallback pattern), and parses a JSON verdict array — returning `None` rather than fabricating a pass whenever parsing fails or no provider responds. `should_auto_evaluate(agent, call)` fails closed on five independent conditions (Advanced Analytics enabled, Auto-Evaluate enabled, a default evaluator actually set, `call.duration_sec` meeting the configured minimum, and a random roll against the configured sample percentage) before `call_finalizer.py` calls it; grading runs in its own try/except so a crash there can never block call finalization or the DB commit. The three Evaluations pages that previously ran entirely on hardcoded seeded-PRNG mock data (`features/evaluations/data/evaluations.ts`, 288 lines, deleted — its own header comment read "Mock data... swap for real fetches without touching component props") are replaced by a real Evaluator CRUD page and a real per-agent graded-call Results page. The Advanced Analytics tab's Auto-Evaluate Calls toggle and its Sample Percentage/Min Duration fields are back in the UI, this time genuinely wired to the columns `should_auto_evaluate` reads.

### 3.18 Regression Testing — a real "Build + Judge" pipeline

**Backend:** `app/models/regression.py` (new), `app/services/regression_testing.py` (new), `app/routers/regression.py` (new)
**Frontend:** `agent-studio/regression-tests/page.tsx` (rewritten), `features/agent-studio/api/regression.ts` (new)

A per-agent `RegressionScenario` (caller input + expected outcome, optionally traced back to a real `Call` it was built from) can be "Built" — `regression_testing.py` reuses the existing `test_reply.py::generate_test_reply` against the agent's **published** version specifically (`resolve_effective_agent_for_testing`, which explicitly `db.expunge()`s the resolved object afterward so a scenario build can never leak draft-mode edits into some unrelated later commit) — and then "Judged" by an LLM-as-judge call using the same provider-fallback/JSON-parsing pattern as §3.17's evaluator, except it fails closed to **fail** rather than pass when ungradable. "Run All" persists a `RegressionRun` plus one `RegressionRunResult` per scenario (snapshotting the scenario's name at run time, so history survives a later rename/delete). The Regression Tests page — previously built on mock `agents`/`regressionScenarios`/`regressionRuns` arrays — now calls these real endpoints for build/run-all/run-history.

### 3.19 Integrations — consolidated into a real, generic webhook registry (not yet consumed by any call)

**Backend:** `app/models/integration.py` (new), `app/routers/integrations.py` (new)
**Frontend:** `integrations/page.tsx` (replaces three deleted pages)

The Integrations section's three sub-pages (`/crm`, `/omnichannel`, `/telephony` — 1,037 lines combined) were confirmed rendering entirely from a hardcoded mock file (`features/integrations/data/integrations.ts`, 325 lines, deleted — again self-documented as "Mock data... swap for real fetches") fabricating a 9-provider CRM list and fake sync-status records; none of it ever touched a backend. They're replaced by one consolidated page backed by a real, generic `Integration` row (`name`, `url`, `headers`, `agent_ids` — modeling an outbound automation webhook, e.g. n8n/Zapier/Make, not a CRM-specific connector) with full CRUD and a `/test` endpoint that fires a genuine live POST via the pre-existing `call_tool_webhook` service and reports real latency/status. **This is a working registry, not a stub** — rows persist and the Test button genuinely calls out — but nothing in the call or agent runtime currently reads the `integrations` table anywhere; see §6.

### 3.20 Outbound Calling Window — real, enforced per-agent calling-hours restriction

**Backend:** `app/models/agent.py` (`restrict_outbound_window`, `outbound_timezone`, `outbound_hours`, new), `app/services/call_guard.py` (new module), `app/routers/outbound.py`, `app/routers/scheduled_calls.py::dial_or_queue`, `app/services/scheduler.py`

A previously entirely-absent capability (confirmed, earlier in this project's life, that no outbound-hours restriction existed on any agent) is now real: each agent can set `restrict_outbound_window` + a per-day `outbound_hours` JSON list (`{day, enabled, start, end}`, no cross-midnight support) in its own `outbound_timezone` (default `Asia/Kolkata`). `within_outbound_window()`/`describe_outbound_window()` live in a new shared module, `call_guard.py`, and fail **open** on any ambiguous state — no agent, the restriction disabled, no hours configured, or an unparseable timezone — a deliberate choice so a misconfiguration can't silently strand every call. This is enforced, not cosmetic, at all three real call-placement sites: `routers/outbound.py` rejects an immediate dial outside the window with a 400 and a human-readable reason; `scheduled_calls.py::dial_or_queue` (shared by the Contacts-based scheduling flow and the Bulk-CSV path, §3.22) re-queues the row as `pending` with an explanatory error instead of dropping it; and `scheduler.py`'s poller applies the same check before dialing a queued row. `call_guard.py` otherwise is a straight extraction, not new logic: `reserve_call_slot`/`reap_stale_active_call` — the `max_active_calls` capacity-slot and stale-call-reaping logic the Phase 3 PRD documented as living inline in `scheduler.py` — moved here unchanged, so `scheduler.py`, `outbound.py`, and `scheduled_calls.py` now all share one implementation instead of three copies.

### 3.21 Dashboard + Calls — real, server-enforced date/agent/disposition filtering

**Backend:** `app/routers/dashboard.py`, `app/routers/calls.py`, `app/services/date_filters.py` (new)
**Frontend:** `components/ui/date-range-filter.tsx` (new), `dashboard/page.tsx`, `calls/page.tsx`

`/kpis`, `/country-volume`, `/calls`, and `/calls/export` now accept real `since_days`/`start_date`/`end_date`/`agent_id`/`disposition` query parameters, applied as genuine SQL `WHERE` clauses rather than being filtered only in the browser — `/call-volume` deliberately keeps ignoring the date range (by design, a fixed trailing-24h window) while still honoring `agent_id`. A new `date_filters.py::ist_day_range_to_utc` anchors a custom range to IST calendar-day boundaries, fixing a real bug where the "Today" preset's rolling `since_days=1` window could still show most of yesterday's calls before midnight IST — the frontend now sends "Today" as an explicit same-day custom range instead of a rolling 24 hours. A new shared `DateRangeFilter` component (presets + native date-picker custom range, capped at today-IST) backs both the Calls and Dashboard pages, which previously had their own inconsistent, partly-hardcoded date logic.

### 3.22 Bulk Call from CSV — a real event-loop bug fix and a new large-batch capacity threshold

**Backend:** `app/routers/bulk_calls.py`, `app/config.py` (`bulk_call_sync_threshold`, new), `app/livekit/agent_session.py`
**Frontend:** `bulk-call-from-csv-modal.tsx`

A real, previously-unhit bug: `/bulk-call` and `/bulk-validate` were declared `async def`, but their call path (`dial_or_queue` → `livekit_dispatch.place_call_sync`) runs `asyncio.run()` internally — which cannot execute from a coroutine already running on the same event loop an `async def` FastAPI route occupies. Every immediate-dial row would raise. Fixed by making both routes plain `def`, so FastAPI dispatches them to its worker thread pool instead — the same pattern `scheduled_calls.py::schedule_calls` already used safely. Separately, a real capacity problem: dialing is rate-limited to 1 call/sec and previously ran entirely inline inside one HTTP request, so a large CSV (a real 371-row upload produced an actual nginx 504) held the request open too long. A new `settings.bulk_call_sync_threshold = 20` is the cutover: at or under 20 rows, every row still dials synchronously in-request as before; above it, every row is instead inserted as a `ScheduledCall(status="pending")` and the request returns immediately — the already-running scheduler poller (itself now capacity/CPS/outbound-window-gated per §3.20) dials them over the following minutes. The upload modal shows a banner explaining this large-batch queuing behavior. A second, unrelated bug bundled into the same commit is covered separately in §3.25.

### 3.23 Knowledge Base document files now also stored in S3

**Backend:** `app/services/storage.py`, `app/services/s3_storage.py`, `app/routers/knowledge.py`, `app/config.py` (`s3_kb_documents_prefix`, new)

The pre-existing local-disk KB document storage (`storage.py::save_kb_document`) now delegates to S3 when configured, reusing the same private bucket call recordings already use (§3.9) under its own `voiceai-kb-documents/` key prefix, and falls back to local disk unchanged if S3 isn't configured. This is explicitly separate from Pinecone, which continues to store only the embedding vectors, not the source files (§3.15's namespace isolation is unaffected). Document deletion now routes to S3 or local disk by inspecting the stored `storage_url`'s prefix, alongside the existing Pinecone vector cleanup.

### 3.24 Calls page — pagination, live filter options, real downloads, queued-call visibility, and a misleading Duration fix

**Backend:** `app/routers/calls.py` (`list_calls` scheduled-call merge), `app/services/s3_storage.py` (presigned download filenames)
**Frontend:** `calls/page.tsx`, `call-detail-drawer.tsx`, `campaign-detail-view.tsx`, `contact-detail-drawer.tsx`

Several real, previously-reported gaps in the Calls page were closed:
- **Pagination**: the table previously rendered every filtered row into the DOM at once with no page controls at all. Now paginates client-side at 20/page, resetting to page 1 on any filter/search/date change so a narrowed filter can never strand the user on an empty page. (The backend's `limit` on `/calls` remains a safety cap, not a real page size — pagination itself is client-side, a known simplification.)
- **Status/Tags filters**: previously hardcoded label sets that didn't match the real machine-readable disposition codes (`no_answer`, not "No Answer"), so selecting a filter option could silently match nothing. Both dropdowns now derive their options live from whatever values the fetched calls actually contain.
- **Recording/Transcript downloads**: the recording download is a genuine presigned S3 URL, now with `ResponseContentDisposition` set so it saves under a real human filename (`{contact}-{date}-{id}.mp3`) rather than an opaque key — the same URL still streams for in-page playback, since Content-Disposition is only honored on a direct navigation/download click. The transcript download, by contrast, has no backend export endpoint — it's built client-side as a plain `.txt` Blob from the already-fetched transcript turns (flagged as a gap in §6, since it can't include anything not already loaded in the drawer).
- **Queued-call visibility**: `list_calls` now merges still-`pending` `ScheduledCall` rows into its response as synthetic rows with `disposition="scheduled"`, so a bulk-CSV batch queued via §3.22's new threshold (or any future-dated Contact schedule) is visible immediately rather than invisible until the scheduler actually dials it — without double-counting, since a dialed row's `ScheduledCall.status` flips away from `pending` the moment its real `Call` row exists.
- **Duration display on unanswered calls** (this session's fix): `call_finalizer.py` computes `duration_sec` identically regardless of outcome — for a `no_answer` call, that number is ring/dial time (how long the SIP trunk rang before giving up), not talk time, since nothing was ever connected. Showing it in the same "Duration" column/field used for genuinely connected calls misleadingly implied a conversation had happened. Fixed by showing "—" for `no_answer` rows specifically, in all four places this field is rendered: the Calls table, the call detail drawer's Details tab, the campaign detail view, and the contact detail drawer's call history list. `tsc --noEmit` clean; uncommitted as of this writing.

### 3.25 Webhook Tool "message before run" — a second real bug, found alongside §3.22

**Backend:** `app/livekit/agent_session.py` (`_make_webhook_tool`, `build_custom_tools`)

A webhook Tool's "Message Before Run" field (Agent Studio → Tools tab) was persisted in `tool_configs` but never actually spoken during a live call — the field round-tripped through CRUD with zero runtime effect. Fixed by having `_make_webhook_tool` fire `session.say(message_before_tool_runs, allow_interruptions=True)` (fire-and-forget) before invoking the webhook, reusing the exact `session.say()` primitive Call Transfer's `talk_while_waiting_message` already relied on.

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
| `agents.auto_evaluate_calls`, `evaluation_sample_percentage`, `evaluation_min_call_duration_sec`, `auto_evaluate_playground_sessions` | Removed from the UI in Phase 3 (§3.13) for lack of a real Evaluator registry; **re-activated in Phase 4** — genuinely read by `should_auto_evaluate()` and back in the Advanced Analytics tab (§3.17) |
| `playground_sessions` (new table) | `agent_id` (FK, `ondelete="CASCADE"`), `messages` (JSON list of `{role, content}`), `created_at`, `updated_at` — persists Playground text-chat conversations (§3.16) |
| `evaluators` (new table, Phase 4) | `name`, `criteria` (JSON array of `{id, name, description}`, server-assigned ids) — the real registry Phase 3's §6 had flagged as missing (§3.17) |
| `agents.default_evaluator_id` | Converted from a dead, never-populated string to a real FK → `evaluators.id` (`ondelete="SET NULL"`) (§3.17) |
| `calls.evaluation_result` (new column, Phase 4) | JSON per-criterion grading verdict from `evaluation.py::grade_call`, kept separate from `extracted_data` since the shapes differ (§3.17) |
| `regression_scenarios`, `regression_runs`, `regression_run_results` (new tables, Phase 4) | Per-agent test cases, batch "Run All" records, and per-scenario outcomes within a run (§3.18) |
| `integrations` (new table, Phase 4) | `name`, `url`, `headers` (JSON), `agent_ids` (JSON, empty = account-wide) — a generic outbound-webhook registry row (§3.19) |
| `agents.restrict_outbound_window`, `outbound_timezone`, `outbound_hours` (new columns, Phase 4) | Real, enforced per-agent outbound calling-hours restriction (§3.20) |

All migrations are in `backend/alembic/versions/` and run automatically on every backend container start.

**Pinecone (not Postgres, but part of the real data model):** every Knowledge Base collection now has its own namespace (`str(collection_id)`), replacing the single shared `"__default__"` namespace every collection used to silently share (§3.15) — the real isolation boundary this platform relies on for Knowledge Base data lives in Pinecone's namespace partitioning, not in a Postgres column.

---

## 5. Environment / Configuration

Changes from Phase 2's env var list (still accurate for `OPENAI_API_KEY`/other vendor keys, `PINECONE_*`, `LIVEKIT_*`):

- **`AWS_REGION`/`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`/`AWS_S3_BUCKET`** — now genuinely required for call recording (§3.9); `app/config.py` accepts these exact names via `AliasChoices` (the canonical `S3_*` names also still work), since the real deployed `.env` already had AWS credentials under these names for an unrelated project — reused rather than provisioning a second account. **Real incident**: these existed in the GitHub Actions `BACKEND_ENV_FILE` secret but recording stayed silently disabled in production for a full day because updating that secret's value alone never pushes anything — the CI/CD workflow (§9.4) has to actually run before the VPS's `.env` picks up the change (§9.5).
- **`backend/requirements.txt`**: added `boto3` (S3 presigned URLs, §3.9).
- **`frontend/package.json`**: added `wavesurfer.js` (recording waveform, §3.9) and `livekit-client` (real-time voice test, §3.10); `"build"` script changed to `next build --webpack` (§9.6).
- **`settings.bulk_call_sync_threshold`** (default `20`, Phase 4) — the row-count cutover between an in-request synchronous bulk-CSV dial and queuing every row as a `ScheduledCall` for the poller (§3.22).
- **`settings.s3_kb_documents_prefix`** (default `"voiceai-kb-documents"`, Phase 4) — isolates Knowledge Base document files from call recordings within the same S3 bucket (§3.23).

---

## 6. Known Gaps / Explicit Simplifications

- **Agent-to-agent transfer is still not built** (unchanged from Phase 2) — would need a fresh LiveKit API investigation before being attempted.
- **Conversation Flow tab is still a static, non-editable diagram** (unchanged from Phase 1/2).
- ~~No real Evaluator registry/CRUD~~ — **resolved in Phase 4** (§3.17): a real Evaluator registry, LLM-graded auto-evaluation, and a Regression Testing "Build + Judge" pipeline (§3.18) are now built and wired in.
- **STT Fallback Mode is Sarvam-only** by the real capability of the underlying vendor APIs, not a platform limitation — the UI makes this explicit rather than implying broader support.
- **Shared-VPS resource contention is a known, recurring operational risk, not fully resolved** — see §9.3; a restart cleared it once, but the underlying unrelated tenant's app was not itself fixed, and the same CPU-starvation symptom could recur without warning.
- **Two dead DB columns remain from before the Agent Routing Rules redesign** (`phone_numbers`-equivalent per-agent `sip_trunk_id` and `inbound_routes` fields on `Agent`) — confirmed fully superseded by `AgentRoutingRule`, with zero UI or code referencing them anymore; trivial cleanup (delete the columns/fields), not yet done.
- **The Integrations webhook registry (§3.19) is real but not yet consumed anywhere** — rows persist and the `/test` endpoint genuinely fires a live POST, but no call-placement, agent-runtime, or post-call code path currently reads the `integrations` table; it's a working registry waiting on a real consumer.
- **Transcript download has no backend export endpoint** (§3.24) — it's assembled client-side as a `.txt` Blob from whatever the drawer already has loaded, unlike the recording download's real presigned-S3-URL path; fine for a single call, but not a basis for any bulk/batch transcript export.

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
- **All of the above (Phase 3):** backend test suite grew from 8 skipped (Phase 2 baseline) to 33 passed / 13 skipped (varying by which optional `livekit-agents`-dependent suites a given venv could run) with zero regressions; frontend `npx tsc --noEmit` clean after every change.
- **Phase 4 (§3.17–§3.25):** each real behavioral claim above is backed by a mock-based logic test (no live DB/LLM, consistent with this suite's existing convention) — `test_evaluation.py` (fail-closed gating, never fabricating a pass), `test_regression_testing.py` (build-from-published-version, fail-closed-to-fail judging), `test_outbound_window.py` (window edges, fail-open on bad config, a real end-to-end block via a mocked restricted agent), `test_dashboard_filters.py`, `test_integrations.py` (webhook-row CRUD, agent-name resolution), `test_bulk_call_from_csv.py` (the `async def`/`asyncio.run()` fix and the sync/queue threshold split), `test_kb_s3_storage.py` (S3-vs-local-disk routing for KB documents), `test_calls_scheduled_merge.py` (the queued-call visibility merge, no double-counting), `test_webhook_tool_message_before_run.py`, `test_date_filters.py` (IST day-boundary anchoring). The Duration-display fix (§3.24) was verified via `tsc --noEmit` only — it's a pure presentation change with no backend logic to unit-test.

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

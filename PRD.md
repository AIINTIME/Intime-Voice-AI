# Intime Voice AI (Omni Bound) — Product Requirements Document

**Status as of:** 2026-09-27
**Scope:** Phase 2 — full migration to **LiveKit as the sole calling engine** (the earlier Vobiz REST+VoiceXML+WebSocket engine has been fully removed); Agent Studio's Advanced Settings, Tools, Call Transfers, Background Audio, and Post-Call Analysis sections made genuinely operational against real calls; a production database-connectivity fix
**Repository:** `frontend` (Next.js) + `backend` (FastAPI), pushed to `AIINTIME/Intime-Voice-AI` on branch `dev_swap_updated`

---

## 1. Product Overview

Intime Voice AI (product name in the frontend: **Omni Bound**) is a voice-AI operations platform: build voice agents, ground them in a knowledge base, place calls through them, and monitor performance on a dashboard. Phase 1 (through 2026-09-18) built this against a custom, hand-rolled telephony stack — Vobiz's REST API + Voice XML + a raw bidirectional WebSocket, with the entire conversation loop (STT → KB → LLM → TTS, turn-taking, barge-in, echo suppression) implemented from scratch in this codebase.

**Phase 2 replaced that entire custom engine with LiveKit** (`livekit-agents`, `livekit-api`), a purpose-built voice-agent SDK. This was a deliberate architectural decision, not an incremental feature: LiveKit's own `AgentSession`/`Agent` classes now own turn detection, endpointing, interruption handling, STT/LLM/TTS orchestration (via `livekit-plugins-*` adapters per vendor), and SIP call origination — replacing the equivalent hand-built logic from Phase 1 (`conversation_turn.py`, `call_session.py`, `vad.py`, `aec.py`, all deleted). One consequence worth being explicit about: this also means Phase 1's extensive custom latency/VAD/echo-suppression tuning work (§7 of the prior PRD revision) is now historical — it describes a system that no longer runs. See §7.0 for a summary of that migration and why.

With the engine swap complete, this phase's second half was making every section of the Agent Studio "Agent Builder" UI **genuinely operational against a real LiveKit call** — several tabs had real, persisted UI and database columns that were never actually read when a call ran (a pattern that recurred across Tools, Call Transfers, and Background Audio, each documented below with what was found and fixed).

**What "Phase 2 done" means:** LiveKit is the only calling engine in this codebase — there is no dual-engine code path anymore. Every Agent Builder tab's configuration (Voice & Models, Advanced Settings, Tools, Transfers, Background Audio, Post-Call Analysis) is both persisted to Postgres and actually read when `app/livekit/worker.py` builds a real call. A production database-connectivity incident (§9) was also found and fixed during this phase.

---

## 2. Architecture

```
Development/                          (monorepo root, git repo: AIINTIME/Intime-Voice-AI)
├── docker-compose.yml                 backend + livekit-worker (same image) + frontend, 3 services
├── frontend/                          Next.js (App Router), React, TypeScript
│   └── src/
│       ├── app/(app)/                 Logged-in product shell (Agent Studio, Calls, Dashboard, etc.)
│       ├── features/<name>/           One folder per domain: components/, api/ (typed fetch clients), data/
│       ├── components/                Cross-feature shared (ui/ primitives, layout/)
│       └── lib/                       api/client.ts, i18n/, utils.ts
└── backend/                           FastAPI (Python), SQLAlchemy + Alembic — ONE requirements.txt,
    ├── app/                           ONE Docker image, shared by both the `backend` and `livekit-worker`
    │   ├── models/                    services (see docker-compose.yml's command: override for the worker)
    │   ├── schemas/                   Pydantic request/response schemas (camelCase over the wire)
    │   ├── routers/                   agents, calls, contacts, dashboard, knowledge, llm/stt/tts, outbound,
    │   │                              scheduled_calls, tools, background_audio — no telephony.py anymore
    │   ├── providers/                 LLM/STT/TTS adapter layer — used by playground/preview endpoints;
    │   │                              live calls go through app/livekit/provider_mapping.py instead (§3.7)
    │   ├── livekit/                   THE calling engine — worker.py (job entrypoint), agent_session.py
    │   │                              (Agent/AgentSession construction, all the "make tab X real" wiring),
    │   │                              provider_mapping.py, call_finalizer.py, smallest_stt.py (custom plugin)
    │   └── services/                  livekit_dispatch.py (SIP dial-out/transfer via livekit-api),
    │                                  post_call_analysis.py, kb_retrieval.py + vector_store.py (Pinecone),
    │                                  scheduler.py, tool_webhook.py, text extraction/chunking, storage
    ├── alembic/versions/               Schema migrations (run automatically on container start)
    └── Dockerfile                      Runs `alembic upgrade head` before the app starts
```

**Data flow (CRUD/UI):** unchanged from Phase 1 — `src/features/<name>/api/*.ts` → FastAPI routers → SQLAlchemy → Neon Postgres, camelCase wire format via a shared `CamelModel` base.

**Data flow (live call), current:** `POST /api/telephony/vobiz/call` no longer exists — outbound calls go through `POST /api/telephony/vobiz/call`'s LiveKit-era replacement in `app/routers/outbound.py`, which creates a `Call` row and calls `app/services/livekit_dispatch.py::place_call()`. That dials the destination into a new LiveKit room (`call-{call_id}`) via `livekit-api`'s `CreateSIPParticipant`, then explicitly requests agent dispatch (`CreateAgentDispatchRequest`) rather than relying on LiveKit's automatic dispatch — confirmed necessary from real production evidence (a worker never received a single dispatched job under automatic dispatch across a multi-hour window with a confirmed-connected worker). `app/livekit/worker.py`'s `entrypoint()` is the actual per-call job: it loads the matching `Call`/`Agent` row from the room name alone, builds a real `AgentSession` + `Agent` (`agent_session.py::build_session`/`build_agent`) from that agent's full configuration, starts the session, speaks a protected (non-interruptible) greeting, and runs until the caller disconnects — LiveKit's own SDK owns the STT→LLM→TTS turn loop from there, not hand-written code.

### Tech stack (changes from Phase 1)

| Layer | Phase 1 | Phase 2 (current) |
|---|---|---|
| Calling engine | Hand-built: Vobiz REST + Voice XML + raw WebSocket, custom VAD/turn-taking/echo-suppression | **LiveKit** (`livekit-agents==1.8.2`, `livekit-api==1.2.1`) — `AgentSession`/`Agent` own turn detection, endpointing, interruption, STT/LLM/TTS orchestration |
| Telephony/SIP | Vobiz REST API, no SIP trunk actually used | LiveKit SIP (`sip.create_sip_participant` for outbound dial and warm transfer; `sip.transfer_sip_participant` for cold transfer, a real SIP REFER) against a configured LiveKit SIP trunk |
| Provider adapters (live calls) | `app/providers/{llm,stt,tts}` custom adapters, called directly from `conversation_turn.py` | `app/livekit/provider_mapping.py` maps this project's provider ids to real `livekit-plugins-*` classes (`livekit-plugins-openai`, `-anthropic`, `-google`, `-deepgram`, `-cartesia`, `-elevenlabs`, `-sarvam`, `-inworld`, `-soniox`, plus a hand-written `app/livekit/smallest_stt.py` for the one vendor with no official plugin). `app/providers/*` still exists and is still used by the standalone playground/preview endpoints (`/api/llm/generate`, etc.) |
| Turn detection / endpointing / barge-in | Custom energy+webrtcvad VAD, hand-tuned timers | LiveKit's own `inference.TurnDetector` / `TurnHandlingOptions` (turn detection model, endpointing mode/delay, interruption thresholds) — see §3.1 |
| Noise cancellation | Not built | Real, via `livekit-plugins-ai-coustics` (`AICousticsAudioEnhancer`) or `livekit-plugins-noise-cancellation` (`NC()`) |
| Background audio | Not built | Real, via `livekit-agents`' own `BackgroundAudioPlayer` and bundled `BuiltinAudioClip` audio files — see §3.5 |
| Database | Neon (managed serverless Postgres) | Unchanged, but see §9 — a real IPv6-connectivity production incident and fix |
| Everything else (Contacts, Dashboard, Knowledge Base, provider catalog, auth) | — | Unchanged from Phase 1; see §3 |

---

## 3. Feature Areas

### 3.0 Custom-engine removal

The entire Vobiz-based engine — `app/routers/telephony.py`, `app/services/{vobiz,call_session,conversation_turn,vad,aec}.py`, the separate `livekit_worker/` Dockerfile/requirements — was deleted outright, not deprecated alongside the new engine. Both the `backend` and `livekit-worker` docker-compose services now build from **one image and one `requirements.txt`** (the two engines previously needed separately-pinned, conflicting dependency sets — `openai>=2,<3`/`pydantic>=2.12.5` for `livekit-agents` vs. the custom engine's own adapter pins — so this consolidation was only possible once one engine was gone). Verified via a clean-venv install of the merged `requirements.txt` with zero resolver conflicts, a full backend test-suite pass, and multiple real outbound test calls placed end-to-end through the new engine before the old one was removed.

Two real bugs were found and fixed once this was live-tested:
- **Agent deletion 500'd.** `agents.id` is referenced (no `ondelete`) by `agent_versions`/`agent_knowledge_bases`/`calls`/`scheduled_calls`, so a hard `DELETE` failed the moment any history existed for that agent — which every real agent has. Fixed with a soft delete (`agents.deleted_at`): `list_agents` filters it out, `get_agent` 404s on it, and `calls`/dashboard history render `"{name} (Deleted)"` for a call whose agent has since been deleted, rather than losing the name to a nulled foreign key.
- **The agent spoke raw `{{context.candidate_name}}` template syntax aloud.** The custom engine always ran a guardrail step (`apply_known_context_vars`) that tells the LLM to skip an unresolved `{{...}}` placeholder naturally instead of reading it literally; the LiveKit engine's `build_agent()`/greeting path never picked up the same step when originally written. Fixed by wiring `apply_known_context_vars` into both the per-call system prompt and the greeting generator, plus a deterministic `_strip_unresolved_placeholders` regex sanitizer applied to whatever text is actually about to be spoken, as a last-resort safety net.

### 3.1 Agent Studio → Agents → Advanced Settings tab

**Backend:** `app/livekit/agent_session.py` (`_resolve_turn_detection`, `_resolve_endpointing`, `_sensitivity_to_interruption_thresholds`, `build_session`, `build_noise_cancellation`)

Made fully operational against real LiveKit APIs (every mapping below confirmed via direct introspection of the installed `livekit-agents` package, not assumed):

- **Turn Detection Model** (None / English & VAD / Multilingual & VAD / VAD Only / STT Only) → LiveKit's real `turn_detection` modes (`"vad"`, `"stt"`, `inference.TurnDetector()`/`TurnDetector(version="v1-mini")`). "None" is deliberately mapped to `"vad"`, not the real `"manual"` mode — `"manual"` requires the caller's own code to explicitly signal every turn boundary, which nothing in this codebase does, so selecting it would silently and permanently break the agent (it would never detect the caller finished speaking).
- **Endpointing Mode** (Fixed/Dynamic) + Min/Max Delay + **Wait for More Input** → LiveKit's real `EndpointingOptions` (`mode`, `min_delay`, `max_delay`, seconds not ms). `wait_for_more_input=True` forces dynamic mode as the nearest real equivalent to its documented intent (extending tolerance for mid-dictation pauses), since there's no pattern-specific detector in the real API.
- **Barge-in Sensitivity** is now the *sole* real interruption dial — Min Duration/Min Words are derived from it (`_sensitivity_to_interruption_thresholds`) and shown read-only in the UI, since the real API only exposes two continuous numbers, not a single 0–100 scale.
- **Adaptive Interruption** — while wiring this in, found and fixed a real, previously-worked-around bug: `resume_false_interruption` is now set, correcting behavior that had caused the agent to misclassify and cut itself off. Adaptive Interruption is safely usable for the first time as a result.
- **Noise Cancellation** (None / AI Coustics Voice Focus / RNNoise) → real `AICousticsAudioEnhancer`/`noise_cancellation.NC()`, attached via `RoomInputOptions` at `session.start()` time (confirmed via signature inspection that this is where it attaches, not on `AgentSession` itself). Falls back to no processor (never fails call setup) if construction fails for any reason.
- **Echo Cancellation** toggle was removed — no real equivalent exists in the new engine, and the old one (Phase 1's Speex-based AEC attempt) was already reverted (see the prior PRD revision's §7.5 for that history).
- Outbound Working Hours (restrict window, timezone, per-day schedule) — already real from Phase 1, unaffected by this migration.

### 3.2 Agent Studio → Agents → Tools tab

**Backend:** `app/models/tool.py` (new `tools` table), `app/schemas/tool.py`, `app/routers/tools.py`, `app/services/tool_webhook.py`, wiring in `app/livekit/agent_session.py` (`build_custom_tools`, `build_mcp_toolsets`)
**Frontend:** `tools-tab.tsx`, `tools-combined-tab.tsx`, `api/tools.ts`, a rewritten `agent-studio/tools/page.tsx`, `tool-editor-drawer.tsx`

Found to be almost entirely decorative before this pass: the per-agent Tools tab read from a hardcoded fixture array with no `onChange` at all (selecting a tool didn't persist or affect anything), and the one part that *did* persist (MCP Servers) was never read when a call ran. Rebuilt as a real feature:

- **Real `Tool` model + `/api/tools` CRUD** — a tool is a name, description, HTTP method, URL, headers, and a typed parameter list (`ToolParameter`: name/type/description/required).
- **Live-call wiring:** every tool a given agent has enabled becomes a real LLM-callable function tool at call time, via `agents.llm.function_tool(fn, raw_schema={...})` — confirmed via direct introspection that a dynamically (DB-)defined tool must be built this way (not decorator syntax), and that the framework's own tool executor always calls the wrapped function with a single `raw_arguments: dict` kwarg. Calling it fires a real HTTP request to the configured URL; failures are surfaced via `agents.llm.ToolError` so the LLM can react/apologize instead of the call silently breaking.
- **MCP Servers** (already real, already persisted, but never read) is now wired in too, via LiveKit's own `MCPServerHTTP`/`MCPToolset` (the non-deprecated construction path — passing `mcp_servers=` directly to `Agent`/`AgentSession` logs a deprecation warning in the installed version).
- **Real "Test" action** — both the per-agent tab and the standalone Tools catalog page's test button fire the exact same HTTP request a live call would make (`app/services/tool_webhook.py::call_tool_webhook`, shared by both the live-call path and the test endpoint), not a fabricated response.
- The old mock top-level Tools catalog page (~800 lines of fake "function/transfer/booking" tool types with no backend meaning) and its `localStorage`-backed "Tools from Catalog" section were deleted and replaced with one real CRUD page.
- Requires `livekit-agents[mcp]` (the `mcp` package extra) — without it, importing the MCP-wiring module raises `ImportError`; added to `requirements.txt` and confirmed via a clean-venv install.

### 3.3 Agent Studio → Agents → Transfers tab

**Backend:** `app/schemas/call_transfer.py` (new `CallTransfer` model), `app/services/livekit_dispatch.py` (`dial_transfer_participant`, `cold_transfer_caller`), wiring in `app/livekit/agent_session.py` (`build_transfer_tools`)
**Frontend:** `transfers-tab.tsx` (agent-to-agent mode removed — see below)

**Phone/human transfer** — real, built this phase. Each configured transfer becomes a real LLM-callable tool, same construction pattern as §3.2's webhook tools. `sip_method` (not `handoff_mode`) drives the actual mechanism, since it names the real SIP operation:
- **`"invite"` (warm transfer)** — dials the destination into the live call room via the same `sip.create_sip_participant` call already used to originate outbound calls (§2); the human joins while the caller and agent both stay connected.
- **`"refer"` (cold transfer)** — a real SIP REFER via `sip.transfer_sip_participant`, confirmed as a genuine, distinct capability of the installed `livekit-api` package (not an approximation): it moves the *caller's own SIP leg* to the new number and removes it from the LiveKit room entirely, so the caller ends up talking directly to the human, off-platform.
- **`talk_while_waiting`** speaks a real message via `session.say()` while the transfer dials — this also revealed that the "message before tool runs" mechanism didn't actually exist anywhere in the codebase for *any* tool type before this (UI/DB-only, same unread-config pattern as MCP Servers); this is its first real implementation.
- **`displayed_caller_id: "caller"`** overrides the outbound dial's SIP `From` header (`sip_from_header`/`SIPNamedDest`) to show the original caller's number to the transfer target, a real field confirmed on the installed `CreateSIPParticipantRequest`.
- Scoped to **outbound calls only** for now — there is no inbound-calling code path anywhere in this backend yet (see §6), so cold transfer's caller-identity lookup (`caller-{call_id}`, already deterministic for outbound) has nothing to generalize to yet.

**Agent-to-agent transfer (handing a live call to a different AI agent) was explicitly removed**, both UI and API, on client request — it was UI-and-database-real but never wired into a live call, and building the real handoff mechanism was descoped as separate, larger work. `add-agent-transfer-modal.tsx` was deleted, `agentTransfers`/`AgentTransfer` removed from the frontend API layer, and `agent_transfers` removed from `AgentBase`/`AgentUpdate` — the underlying DB column is kept, unused, rather than a drop-column migration (matches this schema's established pattern for retired fields, e.g. `realtime_engine`).

### 3.4 Agent Studio → Agents → Background Audio tab

**Backend:** `app/schemas/background_audio.py` (real clip catalog), `app/routers/background_audio.py` (clip list + real audio streaming endpoint), wiring in `app/livekit/agent_session.py` (`build_background_audio`)
**Frontend:** rewritten `background-audio-tab.tsx`, new `api/background-audio.ts`

Previously: a fake three-clip catalog (Office Ambience / Call Center / Quiet Room) that all pointed at the same placeholder silent MP3 hosted on a public CDN, a master "Enable" toggle, and zero wiring into any real call. Rebuilt around LiveKit's own **real, purpose-built `BackgroundAudioPlayer`** component, which ships real bundled audio clips (`BuiltinAudioClip`: office/city/forest ambience, crowded room, keyboard typing ×2, hold music) — no CDN or file-upload system needed at all:

- **Audio Type is now exactly two real categories** — `"ambient"` (loops continuously for the call) and `"thinking"` (plays only while the agent is composing a reply; LiveKit's player watches the session's own `agent_state_changed` event for this, not custom code). "Hold Music"/"Custom URL" types were removed.
- **Audio Clip options are now real, category-filtered**, fetched from a new backend catalog endpoint (`GET /api/background-audio/clips`) instead of a hardcoded frontend list — "Call Center" was replaced with "Keyboard Typing," one of the SDK's real bundled clips.
- **The "Preview" button now plays the actual real clip** the live call would use, streamed from a new backend endpoint (`GET /api/background-audio/clips/{name}`, `FileResponse` over the same file `BuiltinAudioClip.path()` resolves to) — not a placeholder.
- **The master "Enable Background Audio" toggle was removed** — an empty configuration list is itself "off," matching how MCP Servers/Tools already work (no separate enable flag). Removed from `AgentBase`/`AgentUpdate`; the DB column is kept, unused.

### 3.5 Agent Studio → Agents → Post-Call Analysis tab

**Backend:** `app/services/post_call_analysis.py`, `app/livekit/agent_session.py` (`record_conversation_transcript`), `app/livekit/worker.py`

The extraction pipeline itself (`extract_post_call_fields`: builds a schema-derived system prompt, calls the agent's configured LLM, parses JSON, fills unresolved fields with `null`) was already real and already wired into `call_finalizer.py`. Two real gaps were found and fixed:

- **The transcript being analyzed contained almost nothing.** `transcript_log` was previously only ever populated with the agent's single opening greeting — nothing the caller said, and nothing the agent said afterward, ever made it in. Fixed via LiveKit's real `conversation_item_added` event (confirmed against the installed package): every finalized caller/agent turn is now captured for the whole call, filtered to `user`/`assistant` roles only so an internal system-role item (e.g. Knowledge Base context injected mid-turn) doesn't pollute it. Verified by simulating real conversation events against a live `AgentSession` object.
- **Two configured fields were saved but never read.** "Analysis System Prompt" and "Agent Prompt Summary" both persisted correctly from the builder UI but had zero effect on what the extraction LLM actually saw. Both are now passed into `_build_extraction_system_prompt` — the summary as situational context about the agent, the custom prompt as additional extraction rules appended after the schema-derived instructions.
- A "Load Default" button in the UI was also found to describe a capability that doesn't exist (*"listen to the provided conversation audio, cross-check it against the transcript"* — this pipeline only ever sees the text transcript, never audio) and was rewritten to match real behavior.

### 3.6 Agent Studio → Knowledge Base, Contacts, Calls, Dashboard, Provider catalog

Unaffected by the LiveKit migration and this phase's Agent Studio work — see the prior PRD revision (git history) for full detail. Knowledge Base retrieval (`kb_retrieval.py`/`vector_store.py`, Pinecone-backed) is called identically from the new engine's `OmniBoundAgent.on_user_turn_completed` hook as it was from the old engine's `conversation_turn.py`. The LLM/STT/TTS provider catalog (`GET /api/providers`) is unchanged; live calls now route through `provider_mapping.py`'s `livekit-plugins-*` mapping instead of `app/providers/*` directly, but the underlying vendor coverage/API keys are the same.

---

## 4. Database Schema (Neon Postgres; Pinecone for Knowledge Base vectors)

Changes from Phase 1's schema (see prior PRD revision for the full original table list, still accurate for Contacts/Calls/Dashboard/Knowledge Base):

| Table/column | Change |
|---|---|
| `agents.deleted_at` | New — soft delete (§3.0) |
| `agents.turn_detection_model`, `barge_in_sensitivity`, `endpointing_*`, `adaptive_interruption`, `noise_cancellation_*` | Existing Engine/VAD columns from Phase 1, now genuinely read by the live-call path (§3.1) — previously captured but unused under the old engine's own separate VAD logic |
| `agents.tool_configs` | New — `[{toolId, messageBeforeToolRuns, enabled}]`, this agent's attached webhook Tools (§3.2) |
| `agents.mcp_servers` | Existing column, now actually read (§3.2) |
| `agents.call_transfers` | Existing column, now typed (`CallTransfer` schema) and actually read (§3.3) |
| `agents.agent_transfers` | **Removed from the API** (schema + UI); column kept, unused (§3.3) |
| `agents.background_audio_configs` | Existing column, now typed against a real clip catalog and actually read (§3.4) |
| `agents.background_audio_enabled` | **Removed from the API**; column kept, unused (§3.4) |
| `agents.analysis_system_prompt`, `agent_prompt_summary` | Existing columns, now actually read by extraction (§3.5) |
| `tools` (new table) | Reusable webhook tool definitions — `name`, `description`, `http_method`, `url`, `headers`, `parameters`, `timeout_ms` (§3.2) |
| `agents.realtime_engine` | Historical column from the dual-engine era — every agent runs on `"livekit"` now; kept, unread, same pattern as other retired fields |

All migrations are in `backend/alembic/versions/` and run automatically on every backend container start.

---

## 5. Environment / Configuration

Changes from Phase 1's env var list (still accurate for `OPENAI_API_KEY`/other vendor keys, `PINECONE_*`, Contacts/Calls-related settings):

- **Removed:** `VOBIZ_AUTH_ID`, `VOBIZ_AUTH_TOKEN`, `VOBIZ_CALLER_ID`, `PUBLIC_BASE_URL` (the old engine's webhook callback base) — no longer read anywhere.
- **`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET`/`LIVEKIT_URL`/`LIVEKIT_SIP_TRUNK_ID`** — now genuinely required and used (previously present in `config.py` but explicitly unused, per the Phase 1 PRD, since LiveKit was descoped for that pass).
- `DATABASE_URL` — unchanged Neon connection string, but see §9 for a real connectivity fix needed for it to work reliably in this deployment's Docker network.
- The single merged `requirements.txt` (§3.0) now also includes `livekit-plugins-ai-coustics`, `livekit-plugins-noise-cancellation` (§3.1) and the `livekit-agents[mcp]` extra (§3.2).
- The nginx `proxy_http_version 1.1`/`Upgrade`/`Connection` requirement from Phase 1 (needed for the old engine's raw WebSocket) is no longer relevant — LiveKit's own SDK handles its own real-time transport to LiveKit Cloud directly from the worker process, not via this backend's HTTP server.

---

## 6. Known Gaps / Explicit Simplifications

- **No inbound calling.** Only outbound calls are built — there is no SIP inbound-dispatch router or handler anywhere in this backend. This blocks generalizing Call Transfers' cold-transfer path beyond outbound calls (§3.3), and means the Agent type's "inbound" option has no working call path behind it yet.
- **Agent-to-agent transfer is not built** (§3.3) — explicitly removed rather than half-shipped; would need a fresh LiveKit API investigation (a real multi-agent handoff mechanism, not yet verified in this codebase) before being attempted.
- **Conversation Flow tab is still a static, non-editable diagram** — unchanged from Phase 1.
- **Tools/MCPs (top-level pages beyond the rebuilt Tools catalog)/Regression Tests pages** — MCPs and Regression Tests remain untouched mock UI; only the Tools catalog page (§3.2) was rebuilt this phase.
- **No call recording capture pipeline** — unchanged from Phase 1; `Call.recordingUrl` exists but nothing populates it.
- **KB retrieval/ingestion still share one flat Pinecone namespace** — unchanged from Phase 1 (see prior PRD revision §6 for detail); not revisited this phase.
- **Background Audio, Post-Call Analysis, and Tools' "message before tool runs" mechanism are each freshly wired this phase** and have not yet been re-confirmed by ear/read against a real, live phone call in production — each was verified via real construction/invocation tests against the installed LiveKit package and, where applicable, a real local HTTP round-trip, but not yet a live call listen-through.

---

## 7. Historical: the Vobiz custom engine (removed, Phase 1)

Phase 1 built and extensively tuned a from-scratch telephony stack against Vobiz's REST + Voice XML + WebSocket API: real-call-driven fixes for instant-hangup bugs, a protected/uninterruptible greeting, an attempted-then-reverted real acoustic echo canceller (two native Python bindings both failed in ways only visible once actually deployed), `webrtcvad`-backed speech classification layered on top of energy-threshold VAD, single-then-multi-active-call concurrency guards respecting Vobiz's real account limits, and two dedicated rounds of latency reduction (15-21s → 3-6s, then persistent connections + realtime streaming STT wired into the live loop). All of that code — `app/routers/telephony.py`, `app/services/{vobiz,call_session,conversation_turn,vad,aec}.py` — has been deleted; none of it runs today. The full incident-by-incident writeup is preserved in this file's git history (the PRD revision dated 2026-09-18) for anyone who needs the original forensics, but is not reproduced here since it no longer describes the running system.

---

## 8. Verification Performed (this phase)

Every change in §3 was verified against real, installed packages and — where a live call wasn't practical from this environment — the closest real substitute, never assumed from documentation:

- **Custom-engine removal (§3.0):** clean-venv install of the merged `requirements.txt` with zero resolver conflicts; full backend test suite green; multiple real outbound test calls placed end-to-end on the new engine before the old one was deleted.
- **Advanced Settings (§3.1):** real construction tests against the installed `livekit-agents` package for the turn-detection resolver, endpointing resolver, sensitivity-derivation formula, and all four noise-cancellation type values (including confirming `ai_coustics_voice_focus` and `rnnoise` each return a real, correctly-constructed processor object).
- **Tools (§3.2):** a real local HTTP server was stood up and hit end-to-end through the dynamically-built tool (including its failure path, a bad URL correctly raising `ToolError`); real `Agent(tools=[...])` construction confirmed; MCP wiring confirmed via real `MCPServerHTTP`/`MCPToolset` construction with no deprecation warning.
- **Call Transfers (§3.3):** the real `TransferSIPParticipantRequest`/`CreateSIPParticipantRequest` protobuf fields were inspected directly against the installed `livekit-api` package (confirming `headers`, `ringing_timeout`, and `sip_from_header` are real, usable fields); the tool-building/session-announcement logic was tested end-to-end with the actual SIP dial call mocked out.
- **Background Audio (§3.4):** real construction of `BackgroundAudioPlayer` with real `BuiltinAudioClip` sources (confirmed the bundled `.ogg` files genuinely exist and are non-trivial in size); a real FastAPI `TestClient` round-trip against the new clip-catalog and clip-streaming endpoints; confirmed an unknown/stale clip reference is skipped rather than crashing.
- **Post-Call Analysis (§3.5):** real conversation events (`ConversationItemAddedEvent`) emitted against a live `AgentSession` object and confirmed correctly captured (and a system-role item correctly filtered out); the extended extraction-prompt-building logic tested directly with and without the two previously-unused fields.
- **All of the above:** backend test suite stayed at its existing baseline (8 skipped, no regressions) throughout; frontend `npx tsc --noEmit` clean after every change.

---

## 9. Production incident: database unreachable via IPv6 (2026-09-27)

**Symptom:** the Agent Studio agents list (and every other database-backed endpoint) intermittently failed to load in production, with the backend logging `psycopg.OperationalError: connection is bad: connection to server at "2406:da18:...", port 5432 failed`.

**Root cause:** the Neon database hostname resolves to both an IPv4 and an IPv6 address; this deployment's Docker network has no real outbound IPv6 route, so a connection attempt to the IPv6 address fails.

**Two fixes attempted and confirmed NOT sufficient, for real, distinct reasons:**
1. Disabling IPv6 at the container level (`sysctls: net.ipv6.conf.all.disable_ipv6=1` in `docker-compose.yml`, applied to both `backend` and `livekit-worker`) stops the OS from having a *local* IPv6 address to connect *from*, but does nothing about which address gets resolved to connect *to* — it only changed the error from `Network is unreachable` to `Cannot assign requested address`, never causing a fallback to IPv4.
2. Monkey-patching Python's `socket.getaddrinfo` to force IPv4-only resolution had zero effect, because `psycopg` (v3) connects via `libpq`, the C PostgreSQL client library, which performs its own DNS resolution internally and never calls back into Python's `socket` module — confirmed by the identical IPv6 address and error persisting unchanged after this patch was deployed.

**The fix that actually works:** `app/database.py` now resolves the database hostname to its real IPv4 address itself (via Python's `socket.getaddrinfo`, which — unlike `libpq` — does respect an `AF_INET`-only request) and passes it as `libpq`'s own `hostaddr` connection parameter, while leaving `host` as the original hostname so TLS certificate/SNI verification is unaffected. This is `libpq`'s own documented mechanism for skipping DNS resolution while keeping hostname-based TLS verification, not a workaround layered on top of it. Verified with a real connection attempt from a dev machine: the connection successfully reached the real Postgres server over the resolved IPv4 address (TCP + TLS + the Postgres protocol all completed) — the response received back was a genuine Postgres-level rejection (`"Your account or project has exceeded the quota"`, a separate Neon billing/plan matter, not a networking or code issue), which is itself confirmation the network-level fix works: the connection reached the database server at all, on the first real end-to-end test.

The `sysctls` change is kept in `docker-compose.yml` (harmless) but the `hostaddr` fix in `app/database.py` is the one that actually resolves the issue, since it also covers Alembic's migration step (`alembic/env.py` imports `app.database` for `Base` before building its own separate engine, so this one fix covers all three real entry points that talk to the database: the FastAPI app, the LiveKit worker, and Alembic).

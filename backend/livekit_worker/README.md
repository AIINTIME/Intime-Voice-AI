# LiveKit Agents worker — the "livekit" realtime engine

A second, opt-in, per-agent call-orchestration engine, parallel to the default "custom" engine
(`app/services/conversation_turn.py` + `app/routers/telephony.py`, driven by Vobiz's REST +
VoiceXML + WebSocket `<Stream>` product). No existing agent is affected — `agents.realtime_engine`
defaults to `"custom"` for every row and is not exposed in the Agent Builder UI yet.

## What's here

- `provider_mapping.py` — maps an Agent row's stored LLM/STT/TTS provider ids + TTS voice ids to
  real `livekit-plugins-*` instances. Verified by installing the real packages and constructing an
  instance per category — not run against a live call.
- `agent_session.py` — builds a LiveKit `Agent`/`AgentSession` per call, wiring in the same shared
  Knowledge Base retrieval (`app.services.kb_retrieval.search_collection`) the custom engine uses,
  and a protected (`allow_interruptions=False`) greeting matching the custom engine's
  `CallSession.greeting_in_progress` behavior.
- `call_finalizer.py` — writes the exact same `Call` fields on call end that
  `conversation_turn.finalize_call()` does, so Calls/Dashboard need zero changes regardless of
  which engine ran the call.
- `worker.py` — the actual `livekit-agents` worker entrypoint (`agents.cli.run_app`). Recovers
  which `Call`/`Agent` row a dispatched job belongs to from the room name alone (rooms are named
  `call-{call_id}` by `app/services/livekit_dispatch.py`).

## Deployment

This is a **separate, persistent process** — a `livekit-agents` worker holds a long-lived
connection registering it with LiveKit's job dispatch system, unlike the FastAPI backend's
request-scoped WebSocket handler for the custom engine. Do not run it inside the existing backend
container; give it its own Docker service/container in `docker-compose.yml` (or equivalent),
running `python -m livekit_worker.worker start` (or `dev` for local iteration).

## Required environment variables (not yet set)

```
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
LIVEKIT_SIP_TRUNK_ID=...      # the Vobiz SIP trunk (not the REST API) registered with LiveKit
LIVEKIT_SIP_CALLER_ID=...     # the "from" number to originate outbound calls with on that trunk
```

## What's NOT done yet (see the migration plan for the full phase breakdown)

- **No real SIP trunk registration or live test call has been run.** This is the single largest
  open item — everything above has only been verified at the "imports and constructs correctly"
  level (real `pip install` + real class construction with real API keys), which is as far as
  verification can go without a real LiveKit project's SIP trunk wired to Vobiz's SIP trunk
  product. `app/services/livekit_dispatch.py` is explicitly flagged in its own docstring as the
  one adapter in this codebase that hasn't been live-tested, for this reason.
- Turn-by-turn transcript persistence (only the greeting is currently appended to
  `transcript_log`) — needs wiring into `AgentSession`'s own turn-completion events.
- LLM-generated dynamic opening lines when `welcome_message` is unset (falls back to a static
  greeting today; the custom engine's `generate_opening_line()` equivalent isn't ported).
- LLM/STT/TTS fallback is wired via LiveKit's native `FallbackAdapter` in `provider_mapping.py`,
  but has not been exercised by actually killing a primary provider's key mid-call.
- `smallest-pulse` (Smallest AI STT) has no LiveKit plugin on PyPI — confirmed, not guessed — so
  any agent using it as STT cannot run on this engine; it must stay on `"custom"`.
- Side-by-side latency/transcript comparison against the custom engine's baseline — meaningless
  before a real call can be placed at all.

## A correction to the original migration spec

The spec assumed Soniox has no LiveKit TTS plugin. That's incorrect — `livekit-plugins-soniox`
ships both `STT` and `TTS` classes, confirmed by installing the real package and constructing a
`soniox.TTS` instance successfully. It's mapped in `provider_mapping.py` like every other vendor.

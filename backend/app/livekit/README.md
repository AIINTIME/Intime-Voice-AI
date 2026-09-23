# LiveKit Agents worker — the platform's calling engine

This is now the **only** calling engine — the previous "custom" engine (Vobiz REST + VoiceXML +
WebSocket `<Stream>`, `app/services/conversation_turn.py` + `app/routers/telephony.py`) has been
removed after every agent was migrated over and verified on real calls, including a live test of
the LLM/STT/TTS provider fallback.

## What's here

- `provider_mapping.py` — maps an Agent row's stored LLM/STT/TTS provider ids + TTS voice ids to
  real `livekit-plugins-*` instances (or `smallest_stt.py`, this project's own plugin, for the one
  provider with no official package).
- `smallest_stt.py` — a real `stt.STT`/`stt.SpeechStream` plugin for Smallest AI's Pulse STT,
  written directly against the installed `livekit-agents` interfaces (no official
  `livekit-plugins-*` package exists for this vendor).
- `agent_session.py` — builds a LiveKit `Agent`/`AgentSession` per call: KB grounding
  (`app.services.kb_retrieval`), a protected (`allow_interruptions=False`) greeting with an
  LLM-generated dynamic opening line when `welcome_message` is unset, and a caller-silence
  reprompt/hangup watchdog.
- `call_finalizer.py` — writes the `Call` record fields on call end (same shape the removed custom
  engine used, so Calls/Dashboard needed zero changes when it was the only engine left).
- `worker.py` — the `livekit-agents` worker entrypoint (`agents.cli.run_app`). Recovers which
  `Call`/`Agent` row a dispatched job belongs to from the room name alone (rooms are named
  `call-{call_id}` by `app/services/livekit_dispatch.py`).

## Deployment

Runs as its own container (the `livekit-worker` service in `docker-compose.yml`) — a
`livekit-agents` worker holds a long-lived connection registering it with LiveKit's job dispatch
system, which doesn't fit the FastAPI backend's request-scoped process model. It shares the same
Docker image as the `backend` service (one `requirements.txt`, one `Dockerfile` for the whole
repo) via a `command:` override running `python -m app.livekit.worker start` (`dev` for local
iteration) instead of `uvicorn`.

## Required environment variables

```
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
LIVEKIT_SIP_TRUNK_ID=...      # the Vobiz SIP trunk (not the REST API) registered with LiveKit
LIVEKIT_SIP_CALLER_ID=...     # the "from" number to originate outbound calls with on that trunk
```

## Known limitation

`smallest-pulse` is the only STT provider that ever lacked an official LiveKit plugin — closed by
writing a real one (`smallest_stt.py`), verified by constructing it against the actual installed
`livekit-agents` package. If a future provider is added to the catalog without a LiveKit
implementation, that needs its own decision at add-time (write a plugin, or reject that
combination at save time) — there's no other engine left to fall back to.

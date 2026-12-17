# voiceops-backend

FastAPI backend for the Intime Voice AI / Omni Bound Phase 1 build. See `../PRD.md` (the repo's
living product/engineering doc) for full context, architecture, and change history.

## Setup

**Python 3.10** — the Docker image (`FROM python:3.10.22-slim-bookworm`), CI (`actions/setup-python`
pinned to `3.10.22`), and the deployed VPS all run 3.10; create `venv/` with a 3.10 interpreter too,
not whatever `python`/`py` resolves to by default. A 3.11 venv ran for a while without anyone
noticing — it mostly works, but it's untested against what's actually deployed, so don't rely on it.

```bash
# from Development/ (reuses the existing empty venv/)
venv/Scripts/python.exe -m pip install -r backend/requirements.txt

cd backend
cp .env.example .env   # then fill in DATABASE_URL at minimum — see PRD.md §5 for what each var does
```

One-time, from the repo root: `pre-commit install` — activates the gitleaks secret-scan hook (`../.pre-commit-config.yaml`) so a real credential can't be committed by accident. Needs `pip install pre-commit` and Docker Desktop running (the hook scans via a Docker image, not a local gitleaks binary).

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

## International outbound setup

"Buy Phone Numbers" (Telephony → Phone Numbers) lists numbers from every carrier named by `NUMBER_PROVIDER`:
`all` (default; carriers without credentials are shown as "not set up" and skipped), a comma list such as
`vobiz,twilio`, or a single key. Each number shows its carrier and is bought from that carrier.
Inbound works once the carrier's SIP trunk points at your LiveKit SIP address. **Outbound** needs one
more thing: a number can only be presented as Caller ID over the carrier that owns it, so each
carrier other than Vobiz needs its own LiveKit outbound trunk:

1. In the carrier (Twilio: Elastic SIP Trunk → Termination), note the termination URI
   (`<name>.pstn.twilio.com`) and create SIP credentials / allow LiveKit's IPs.
2. In LiveKit, create an outbound SIP trunk with that address, the credentials, and the number(s).
3. Put the trunk id in `.env`: `LIVEKIT_OUTBOUND_TRUNK_IDS={"twilio":"ST_xxxxxxxx"}` and restart.

Calls whose Caller ID number was bought through a listed carrier then dial through that carrier's
trunk. Numbers bought from Vobiz, added manually, or from a carrier with no entry keep using
`LIVEKIT_SIP_TRUNK_ID` (a warning is logged for a bought number whose carrier has no trunk entry).
Human call transfers (bridge) dial through the same trunk and caller ID as the agent's own outbound
calls, falling back to `LIVEKIT_SIP_TRUNK_ID`.

**AVOXI** (`NUMBER_PROVIDER=avoxi`) works the same way. Set `AVOXI_API_TOKEN` (a bearer token for
AVOXI's provisioning API; ask AVOXI how to get one) and `AVOXI_CONTACT_NAME` (AVOXI requires a contact
name on every order). Create a LiveKit outbound trunk against AVOXI's outbound SIP host
(`peer.avoxi.io`, with the authentication type chosen in AVOXI Genius), add it as
`"avoxi":"ST_xxxxxxxx"` in `LIVEKIT_OUTBOUND_TRUNK_IDS`, and in AVOXI point each bought number's
routing rule at your LiveKit SIP address. Some countries need documents (for example proof of
address) before a number activates; the pop-up marks those numbers and the upload is done in the
AVOXI account. The agent's number, not the country being called, decides which carrier a call uses.

**Telnyx** (`NUMBER_PROVIDER=telnyx`) works the same way. Set `TELNYX_API_KEY` (a v2 API key). In Telnyx,
create a SIP connection whose destination is your LiveKit SIP address and put its id in
`TELNYX_CONNECTION_ID`; each bought number is then pointed at it (and numbers bought earlier are
pointed at it when mapped for inbound). For outbound, create a Telnyx SIP connection with credentials
(termination host `sip.telnyx.com`), create a LiveKit outbound trunk against it, and add it as
`"telnyx":"ST_xxxxxxxx"` in `LIVEKIT_OUTBOUND_TRUNK_IDS`. The adapter has not been run against a live
Telnyx account yet: check one search and one purchase on a test account first. Some countries need an
address or identity on file before a number activates; that is done in the Telnyx account.

This is a **one-time** setup. After it, numbers bought through the **Buy Phone Numbers** pop-up are
added to (and, when deleted, removed from) that LiveKit trunk's `numbers` list automatically — the
per-number flow is just Buy → Add Mapping. Only a number you add by hand in the carrier's console
needs adding to the LiveKit trunk yourself (and it will dial out through the default Vobiz trunk,
because the app doesn't know which carrier it came from).

## Integrations (outbound webhooks — n8n, Make, Zapier, any HTTPS receiver)

Integrations page → **Connect External** saves a webhook URL; the backend then POSTs signed JSON
events to it. Delivery is queued in the database (`integration_deliveries`) and sent by a
background loop, so it never slows a call and survives restarts. A 2xx response = delivered;
timeouts / 5xx / 408 / 429 are retried after 1 min, 5 min, 30 min, 2 h and 12 h (6 attempts); any
other 4xx fails immediately. Failed deliveries can be retried from the page's **Delivery log**.

| Event | Sent when |
|---|---|
| `call.ended` | any call reaches a terminal state — completed, no answer or failed (once per call) |
| `call.disposition_changed` | a user changes a call's disposition in Call History |
| `lead.qualified` | a call's disposition is set to "Qualified Lead" |

Each integration chooses its events and agents (none selected = every agent). The transcript and a
recording link are **off by default** — they're personal data; enable them per integration only if
the receiver needs them. The **Test** button sends a sample `call.ended` with `"livemode": false`.

```jsonc
{
  "id": "evt_9f1c…", "type": "call.ended", "createdAt": "2026-11-02T10:03:00+00:00", "livemode": true,
  "data": {
    "call": { "id": "…", "direction": "outbound", "disposition": "completed", "startedAt": "…",
              "endedAt": "…", "durationSec": 180, "hasRecording": true,
              "callerName": "Asha", "callerPhone": "+91…" },
    "agent": { "id": "…", "name": "HIT_Outbound" },
    "contact": { "id": "…", "name": "Asha", "phone": "+91…", "email": null, "tags": [] },
    "extractedData": { "interested": "yes" }, "evaluation": null
    // + "transcript" / "recordingUrl" when enabled · "previousDisposition" on disposition events
  }
}
```

Headers on every request: `X-Omnibound-Event`, `X-Omnibound-Delivery` (unique per delivery — use it
to de-duplicate, since retries re-send the same one) and `X-Omnibound-Signature: t=<unix>,v1=<hex>`.
`v1` is `HMAC-SHA256(signing_secret, "<t>." + <raw request body>)`; the secret is on the
integration's edit drawer. Verify it before trusting a request, and reject old timestamps:

```python
import hashlib, hmac, time
def verify(secret: str, raw_body: bytes, header: str, tolerance=300) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(","))
    if abs(time.time() - int(parts["t"])) > tolerance:
        return False
    expected = hmac.new(secret.encode(), parts["t"].encode() + b"." + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts["v1"])
```

In an n8n **Code** node (Webhook node set to *Raw Body*): `const crypto = require('crypto');` then
compute `crypto.createHmac('sha256', secret).update(t + '.' + rawBody).digest('hex')` and compare it
with `v1`.

**Security.** The server fetches these URLs, so by default they can't point at localhost, private
networks or cloud-metadata addresses (SSRF). For local testing against a receiver on your own
machine set `INTEGRATIONS_ALLOW_PRIVATE_URLS=true` in `.env` — never in production. Header values
(auth tokens) are stored unencrypted for now.

### Native connectors (Salesforce, Microsoft 365 / OneDrive, Google Drive, MySQL, SQL Server)

Integrations → **Connect External** → *Type* also offers these. They consume the same events, queue,
retries and delivery log as webhooks — the only difference is the destination. All use
**server-to-server** logins (no user sign-in or redirect), so setup happens once, in the other
system's admin console. Credentials are encrypted with `INTEGRATIONS_ENCRYPTION_KEY` (required —
generate one, see `.env.example`, and back it up) and are never shown again; editing an integration
keeps saved secrets when you leave their fields blank. **Test** logs in and checks the target
(it doesn't write call data).

| Type | What each event does | One-time setup |
|---|---|---|
| **Salesforce** | Finds the Lead by phone/email (creates one if allowed), then logs a completed call **Task** with the summary. | Setup → App Manager → New Connected App (or External Client App) → enable OAuth, tick **Client Credentials Flow**, scope `api`; set its **Run As** user. Use the **My Domain URL** + Consumer Key + Consumer Secret. |
| **Microsoft 365 / OneDrive** | Emails a summary from a mailbox and/or saves the event as a JSON file in that user's OneDrive folder. | Entra ID → App registrations → New; **API permissions → Microsoft Graph → Application**: `Mail.Send`, `Files.ReadWrite.All` → *Grant admin consent*; create a **client secret** (copy its *Value*). `Mail.Send` as an application can send as any mailbox — restrict it to one with an Exchange *application access policy*. |
| **Google Drive** | Saves each event as a JSON file in a folder. | Google Cloud: enable the **Drive API**, create a **service account**, download its **JSON key**; **share the folder with the service account's email as Editor**; the Folder ID is the last part of the folder URL. |
| **MySQL / SQL Server** | Inserts one row per event into a table (`event_id` is the primary key, so retries never duplicate). Can create the table for you. | The database must be reachable from this server over the internet — allow this server's IP in the DB firewall (private/internal hosts are refused unless `INTEGRATIONS_ALLOW_PRIVATE_URLS=true`). Use a dedicated user with `INSERT` on that table (plus `CREATE` if you want auto-create). |

SQL table layout: `event_id`, `event_type`, `received_at`, `call_id`, `direction`, `disposition`,
`agent_name`, `caller_name`, `caller_phone`, `started_at`, `ended_at`, `duration_sec`,
`extracted_data`, `evaluation`, `transcript` (the last three as JSON text; `transcript` stays NULL
unless the integration opts in). Adding another connector: one module in
`app/services/connectors/` + one line in its `__init__.py` — the API and the form pick it up.

## Developers: API keys, the public API and MCP

**Webhooks** are managed in *Integrations* (one engine, one place); the Developers page has API Keys and MCP.

**API keys → the public API (`/api/v1`).** Developers → API Keys → *Generate New Key*, pick scopes, and copy the
key from the confirmation screen — it's shown **once** (only a SHA-256 hash is stored), so lose it and you
generate a new one. Revoking is permanent and takes effect on the next request. Send the key as
`Authorization: Bearer <key>` (or `X-API-Key: <key>`):

```bash
curl -H "Authorization: Bearer vops_live_…" "http://localhost:8000/api/v1/calls?limit=5&direction=outbound"
```

| Scope | Allows |
|---|---|
| `read:calls` | `GET /api/v1/calls`, `/calls/{id}` (the detail adds transcript, evaluation and a short-lived recording link) |
| `read:contacts` | `GET /api/v1/contacts`, `/contacts/{id}` |
| `read:agents` | `GET /api/v1/agents`, `/agents/{id}` (identity/status only — never prompts or provider settings) |
| `write:agents` | `PATCH /api/v1/agents/{id}/status` with `{"status": "draft"|"active"|"paused"}` |
| `read:compliance` | `GET /api/v1/compliance/breaches` (calls carrying QA breach tags) |
| `write:calls` | `POST /api/v1/calls` (start one outbound call; see below) |
| `write:campaigns` | *not available yet — there's no campaign module* |

#### Start one outbound call: `POST /api/v1/calls` (scope `write:calls`)

```
POST /api/v1/calls
Authorization: Bearer vops_live_...
Idempotency-Key: lead-123            (required: one unique value per call you intend to make)
Content-Type: application/json

{
  "agentId": "<agent uuid>",
  "to": "+919876543210",             (international format, + then 8 to 15 digits)
  "name": "Asha Rao",                (optional)
  "email": "asha@example.com",       (optional)
  "context": { "name": "Asha Rao", "business": "Rao Textiles", "goal": "book a demo", "language": "Hindi" },
  "dryRun": false                    (true = check everything, place nothing, store nothing)
}
```

- The agent reads each `context` key as `{{context.key}}` in its prompt (lowercase keys, up to 20, 200 characters each).
- `202 {"status":"placed","callId":...}`: dialled now. `202 {"status":"queued","scheduledCallId":...}`: no free slot or the
  agent is outside its calling hours; it is dialled automatically. Both ids work with `GET /api/v1/calls/{id}`
  (needs `read:calls`): `disposition` is `in_progress | completed | no_answer | failed` (queued: `queued | placed | failed | cancelled`), plus
  `startedAt`, `endedAt`, `durationSec` and `transcript`. `no_answer` means the call ended with no transcript.
- Retry with the same `Idempotency-Key` and the same body: the first answer comes back (header `Idempotent-Replayed: true`) and no
  second call is made. Same key, different body: `422`. Same key while the first request is still running: `409`.
  A dial that fails releases the key, so a retry can try again. Keys are remembered for 24 hours.
- Other refusals: `400` no Idempotency-Key / agent has no outbound number, `404` agent not found, `409` agent not Active or number
  is Do Not Disturb, `422` bad number or context, `502` the call could not be placed.
- n8n: HTTP Request node, POST, Bearer key, header `Idempotency-Key` = the lead id. Send leads one at a time (Split in Batches,
  wait 1 second): the carrier allows about one new call per second.
- The older `POST /api/telephony/vobiz/call` now needs a login token or an API key with `write:calls`.

Lists take `limit` (max 100) and `offset` and return `{data, total, limit, offset}`. `401` = missing/invalid/revoked
key, `403` = the key lacks that route's scope. Every request is recorded in **Evaluations → Audit Logs**, which also
drives each key's "Last used".

**MCP (`/mcp`).** A real Model Context Protocol server (streamable HTTP) so AI assistants can read platform data.
Developers → MCP → *New connection*: one **named connection per person or tool**, each with its own token (shown once)
and its own allowed tool groups. *Edit* changes the groups (applies on that connection's next call, no reconnect),
*Rotate* replaces only that connection's token, *Revoke* cuts it off at once (even an open session). Then connect a
client, e.g. Claude Code:

```bash
claude mcp add --transport http voiceops http://localhost:8000/mcp --header "Authorization: Bearer vops_mcp_…"
```

It is read-only and **a new connection starts with no tool groups** (Calls, Contacts, Agents/Regression, Compliance,
Scheduled Calls) — tick only what that assistant needs; the check is enforced on the server on every call. Tools return
capped results; transcripts only when a tool is asked for them; recording links are never sent. Each tool call is audited
as "<connection> · <client tool>", which is what "Connected Clients" shows. Upgrading from the single-token version:
the migration turns the existing token (and its enabled groups) into a connection called "Default connection". Clients on other machines need a reachable https
address: set `MCP_PUBLIC_BASE_URL` once the backend is deployed.

**Known gap — read this before exposing the backend publicly.** The app has no user login yet: the internal API the web
UI uses (including *creating* keys and tokens) is open to anyone who can reach the backend. API keys and the MCP token
protect only `/api/v1` and `/mcp`. Add user login/roles (and tighten CORS from `*`) before putting the backend on the internet.

## Customer Support (tickets)

Customer Support (`/campaigns/customer-support`) is backed by `/api/support/*`: tickets with a human number
(`#1001…`), status/priority/category, assignee, an optional linked call or agent, a conversation (public replies and
**internal notes**), file attachments, and an Activity log of who changed what. The header numbers (open, urgent/overdue,
resolved this week, average resolution time) are computed from the tickets; "overdue" = an open ticket that is urgent
or untouched for 3 days. A public reply on a resolved/closed ticket reopens it.

- **Attachments:** up to **20MB per ticket**; png, jpg, gif, webp, pdf, txt, log, csv, json, zip, docx, xlsx only (no
  html/svg/exe/scripts). Names are sanitised, the whole upload is refused if any file is bad, and downloads are always
  forced as attachments. Stored with the Knowledge Base files: S3 under `S3_TICKET_ATTACHMENTS_PREFIX`
  (default `voiceai-ticket-attachments`) when S3 is configured, else `STORAGE_DIR/tickets/`.
- **Events:** `ticket.created`, `ticket.updated` (with what changed) and `ticket.commented` can be ticked on a
  **webhook** integration (Integrations page) to alert Slack/WhatsApp through n8n/Zapier. Internal notes and attachments
  are never sent. New integrations stay call-events-only by default.
- **No login yet:** people are plain names and every ticket is `created_by_type = staff`. A client-facing portal (clients
  see only their own tickets, internal notes hidden) needs user login first and is the next phase — don't expose these
  routes publicly before then (same gap as noted under Developers).

## Outbound campaigns

Outbound Campaigns (`/calls/campaigns`) is backed by `/api/campaigns/*` and the engine in
`app/services/campaign_runner.py`, started with the app (`run_campaign_loop`, every `CAMPAIGN_TICK_SECONDS`).

- **Lifecycle:** draft → *Start* (builds the contact list and runs now, or schedules a future start) → running ⇄ paused
  → completed (nothing left to call) or stopped (by a person; contacts not yet called are marked skipped).
- **Audience:** contacts matching the campaign's client (optional) and ANY of its tags, snapshotted when it starts
  (duplicates by phone dropped). Contacts marked DND (and, if ticked, without captured consent) are kept in the list as
  *skipped* with the reason, and are **re-checked at dial time** against the live contact.
- **Pacing:** each campaign has its own "calls at the same time", capped by the account limit `MAX_ACTIVE_CALLS`
  (shared with every other outbound call). Contacts are dialed in list order; the provider's 1-call-per-second limit is respected.
- **Calling window:** days + hours + timezone per campaign, enforced by the server (and again at dial time) inside
  `CAMPAIGN_EARLIEST_HOUR`–`CAMPAIGN_LATEST_HOUR` (default 09–21). The agent's own "Restrict Outbound Window" also applies.
  Have your compliance owner confirm the legal hours for your use case. A campaign waiting for its window never blocks another.
- **Retries:** a call that isn't answered or fails is retried after `retry delay` until `attempts per contact` is used up.
  Whether a call was answered comes from the call result the platform already records (`completed` vs `no_answer`/`failed`);
  voicemail/busy are not distinguishable yet.
- **Safety:** 3 dial errors in a row pause the campaign (so a broken trunk doesn't burn the whole list); "LiveKit not
  configured" pauses it without counting an attempt; the agent being deleted pauses it.
- **Reporting:** live counters and connect rate on the campaign, the Call Log tab (`GET /api/calls?campaign=<id>`), a CSV
  export of every contact's outcome, and the campaign name in `call.ended` webhook payloads.
- **CSV audiences:** in the wizard, "Upload a CSV file" checks the file (phone numbers valid for the chosen country,
  duplicates dropped, columns `phone`, `name`, `email`, `tags`) and keeps the people **only inside that campaign** - nothing
  is added to the Contacts page. A number that matches a saved contact marked Do-Not-Disturb is never called (checked at
  upload and again right before dialing). Limits: 5 MB and 20,000 rows per file. "Only contacts with consent" is not
  available for CSV campaigns (a CSV has no consent record).
- **Deleting:** a campaign can be deleted when it is a draft, completed or stopped (a running/paused/scheduled one must be
  stopped first, and not while one of its calls is still ringing). Deleting removes its people and progress; Call History keeps
  every call, and saved Contacts are never touched.
- **Not included yet:** NDNC/TRAI registry scrub, voicemail detection, per-contact timezones, caller-ID rotation, a
  prompt version pinned per campaign (calls use the agent's current published prompt).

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
| Knowledge Base embeddings + vector search | Pinecone with integrated embedding, llama-text-embed-v2 (`PINECONE_API_KEY`, `PINECONE_INDEX_HOST`, `PINECONE_TEXT_FIELD`). No OpenAI call for the Knowledge Base. | **Live** — see PRD.md §7.9. Files: PDF, DOCX, TXT, MD, HTML, JSON, CSV, XLSX, XLS, PPTX, up to `KB_MAX_UPLOAD_MB` (20). |
| Knowledge Base file storage | S3-compatible bucket + access key/secret | **Not provisioned** — falls back to local disk (`backend/storage/kb/`, gitignored); swappable behind `app/services/storage.py` without touching callers |
| Outbound calling | Vobiz REST API (`VOBIZ_AUTH_ID`/`VOBIZ_AUTH_TOKEN`), not raw SIP | **Live** — real outbound calls placed and verified, see PRD.md §7 |
| Inbound calling (Phase 1b) | A number linked to the Vobiz inbound trunk | **Not built** — outbound only in Phase 1, off the critical path |

See PRD.md §6 (Known Gaps / Explicit Simplifications) for everything else that's deliberately not
built yet, and why.

## Call-feel settings

The voice pipeline has a few optional, fail-open features (documented in `../PRD.md` §3.40–§3.46); each
can be switched off with an env var in `.env.example` if it ever misbehaves:

| Setting | Default | What it does |
|---|---|---|
| `KB_SKIP_FILLERS` | `true` | skip the Knowledge Base search on "yes / okay / haan…" |
| `PINECONE_TEXT_FIELD` | `chunk_text` | the index's text field (Pinecone console, index, Schema tab); must match exactly |
| `LLM_ROUTING_ENABLED` | `true` | master switch for blended model routing; `false` forces every agent to Off (PRD §9.17) |
| `LLM_ROUTING_LIGHT_MAX_WORDS` | `20` | a turn longer than this never goes to the light model |
| `GEMINI_LIGHT_MODEL` / `OPENROUTER_LIGHT_MODEL` | `gemini-flash-lite-latest` / empty | light-tier model for Gemini and OpenRouter agents (other families use their own lighter dropdown model); confirm the Gemini name exists for your key |
| `KB_MAX_UPLOAD_MB` | `20` | largest Knowledge Base file accepted; keep it at or below nginx `client_max_body_size` (25m) |
| `THINKING_PHRASE_DELAY_S` | `0.6` | per-agent "thinking phrase" fires if the KB search is slower than this |
| `GREETING_PRESYNTH_ENABLED` / `GREETING_CACHE_ENABLED` | `true` | greeting audio prepared while ringing / cached for static inbound greetings |
| `TTS_NORMALIZE_ENABLED` | `true` | numbers, ₹ amounts, phone numbers, URLs, `B.Tech`… made speakable (dictionary: `app/livekit/tts_dictionary.json`) |
| `KB_SPECULATIVE_*` | `true`, 3 words, 250 ms | start the KB search on the live transcript |

Per-agent switches in Agent Studio → Advanced Settings: **Spoken style** and **Thinking Phrases** (both off by default).
Grep the worker log for `LIVEKIT_KB_SKIPPED`, `LIVEKIT_THINKING_PHRASE`, `LIVEKIT_GREETING_*` and `LIVEKIT_KB_SPECULATIVE_*`.

## Expressive voice and the listening test

Agent Studio → Advanced Settings → **Expressive voice** (off by default) works only with Inworld TTS 2, Cartesia,
Soniox and OpenAI GPT-4o mini TTS; for every other voice it does nothing (PRD §3.47). To compare voices blind:

```bash
cd backend
../venv/Scripts/python.exe -m scripts.voice_bakeoff --lang hi \
    --providers inworld-tts-1,inworld-tts-2,cartesia-sonic,sarvam-bulbul,soniox-tts --with-tags --phone --out bakeoff_hi
```

It writes randomly named clips, `answer_key.csv` (keep it away from the raters) and `listening_sheet.csv`. Play the
`*_phone.wav` copies over a real phone, not a laptop. The sentence file `scripts/voice_bakeoff_sentences.json` is a
starter: extend it to ~20 real sentences per language and have a native speaker fix the non-English lines.

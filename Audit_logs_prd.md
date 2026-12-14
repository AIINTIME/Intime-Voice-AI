# Audit Logs: developer guide

| Item | Value |
|---|---|
| Document | Audit_logs_prd.md |
| Status | Current as of 2026-12-10, branch dev-parna, commit da3055f (same commit on DEV-FINAL) |
| Audience | Any developer adding a feature on any branch of this project |
| Standard | ISO/IEC 27002:2022 control 8.15 (Logging); DPDP |
| Table | `app_audit_log` (migration `d4e0a6c3f257`, after `c3d9f5b2e146`) |
| Code | `backend/app/services/audit.py`, `backend/app/models/app_audit_log.py`, `backend/app/routers/audit_logs.py` |
| Longer notes | `PRD.md` section 3.82, `db_change.md` section 31 |

## 1. What you have to do (and what you do not)

The audit log is already built. You do NOT build, change or extend the table, the hash chain, the triggers, the middleware or the Audit Logs screen.

You do ONE thing: when your feature changes data or access in the tenant application, write an audit row for it with `audit.record(...)`, using the pattern in section 3. That is all.

If you think the table, the chain or `audit.py` itself needs a change, stop and ask the owner of the audit log work first. A schema change in this table touches a shared database chain (section 9).

## 2. The rule

- Every action that changes data or access in the tenant app writes one audit row. Create, update, delete, restore, purge, import, export, publish, activate, deactivate, change of access, change of settings.
- Reads (GET) are not logged.
- One business action, one row. Do not write a row per field or per loop pass, unless each item is itself a business action (for example `retention.item_deleted` is one row per destroyed tool or knowledge base).
- Who, which company and when are never taken from the request body. They come from the signed-in user (`ctx.user`, `ctx.tenant_id`) and the database clock.

## 3. How to add an event

Two functions. Pick by what happened.

### 3.1 A change: `audit.record(db, action, **fields)`

Adds the row to YOUR session, in YOUR transaction. The change and its row commit together or not at all. If the audit insert fails, the change fails (fail closed). Call it last, right before `db.commit()`, because on PostgreSQL the insert takes the company's chain lock and holds it until the commit.

Real example, `app/routers/tools.py`:

```python
from app.services import audit

audit.record(
    db, "tool.updated", user=ctx.user, tenant_id=ctx.tenant_id,
    entity_type="tool", entity_id=tool.id,
    details={"name": tool.name, "fields": sorted(fields)},
)
db.commit()
```

A change with before and after, `app/routers/users.py`:

```python
audit.record(
    db, "user.access_changed", user=ctx.user, tenant_id=ctx.tenant_id,
    entity_type="user", entity_id=user.id,
    details={"email": user.email, "before": before, "after": dict(access)},
)
db.commit()
```

### 3.2 Nothing changed, or the change must not depend on the log: `audit.record_separately(action, **fields)`

Writes the row in its own session and commit. Never raises. A failure is logged and `False` is returned. Use it for:

- a refusal (403), a failed or refused sign-in, anything where nothing changed;
- an event that happens AFTER something that cannot be undone. Example: a phone number purchase. The money is spent, so the row is written after the number is saved and a problem with the audit table must never lose the number (`phone_number.purchased` in `app/routers/phone_numbers.py`).

### 3.3 The fields

| Field | Meaning |
|---|---|
| `action` (first argument) | Dotted, lower case, `category.what`. Checked by `ACTION_RE` in `audit.py`; a bad name raises `ValueError`. |
| `user` | The signed-in user object (`ctx.user`). Gives actor id, email and role. |
| `tenant_id` | `ctx.tenant_id`. Required for anything done inside a company. |
| `entity_type`, `entity_id` | What was acted on, for example `tool` and the tool id. |
| `details` | A dict. Field names, counts, and non-secret before and after values. Section 5. |
| `outcome` | `success` (default), `refused` or `failure`. |
| `reason` | Short text for a refusal or failure, at most 200 characters. |
| `category` | Optional. Default is the first part of the action. |
| `actor_type`, `actor_label` | Default `user`. `api_key`, `mcp` and `system` exist; the public API and MCP are already written for you (section 6). |

The request id, IP address (stored masked), browser and route template are added for you from the request. Do not pass them.

## 4. Naming

- `category.what`, lower case, letters, digits and underscores: `contact.imported`, `campaign.started`, `agent.published`.
- The category is the first part. The Audit Logs screen builds its category filter from the values in the table, so a new category appears on its own. No code change, no migration.
- Reuse the existing category when one fits. Categories in use today: `auth`, `consent`, `tenant`, `access`, `user`, `tool`, `knowledge`, `phone_number`, `apikey`, `retention`, `audit`, `api`, `mcp`.
- Past tense for the result: `created`, `updated`, `deleted`, `restored`, `purged`, `activated`, `deactivated`.
- The action list lives in code, not in the database. A new action needs no migration.

## 5. What must never go in `details`

Never store: request bodies, passwords, tokens, API keys, provider keys, webhook headers or URLs (they can carry a secret), call transcripts, recordings, or personal data you do not need to prove what happened.

Store: field names, counts, ids, names of things, and before and after values that are not secret.

`clean_details` in `audit.py` hides keys that look like a secret, shortens long text and caps the size. It matches by substring on the KEY name (for example `secret`, `token`, `key`-style words and even `pin`), so a harmless key such as `pineconeHost` is also hidden: use neutral key names (`searchHost`) for values you want to keep. It is a safety net, not a licence. You are responsible for what you pass. When in doubt, store the field NAMES only, as `tool.updated` does.

## 6. What already writes rows (do not write twice)

- Middleware (`AuditMiddleware`): after a change by a signed-in person (POST, PUT, PATCH, DELETE) it writes one generic row, `api.post`, `api.put`, `api.patch` or `api.delete`, with the route template and the outcome by status, ONLY if no router wrote its own row in that request. This is a safety net for features nobody has wired yet. It does not say what changed. Write an explicit event for anything sensitive. When you call `record` or `record_separately`, the generic row is skipped automatically.
- The middleware skips `/api/v1/*`, `/mcp` and `/api/auth/refresh`.
- Public API requests and MCP tool calls are written by `write_audit` in `app/services/api_keys.py` (`api.call`, `mcp.<tool>`). Do not add your own row for them.
- Access refusals (the access levels, `require_item` and similar) are written by `app/services/access_audit.py` as `access.denied`.
- The old table `api_audit_log` is frozen. Nothing writes to it any more. Never write to it.

## 7. Events written today

Sign-in and account: `auth.login`, `auth.login_failed`, `auth.login_refused`, `auth.logout`, `auth.password_changed`, `auth.password_reset_requested`, `auth.password_reset`, `tenant.signed_up`, `consent.accepted`, `consent.withdrawn`.

Access: `access.denied`.

Settings: `retention.changed` (before and after), `retention.item_deleted`.

Users and access: `user.created`, `user.access_changed`, `user.activated`, `user.deactivated`, `user.renamed`, `user.password_reset_by_admin`.

Tools: `tool.created`, `tool.updated`, `tool.deleted`, `tool.restored`, `tool.removed`.

Knowledge bases: `knowledge.created`, `knowledge.deleted`, `knowledge.restored`, `knowledge.purged`, `knowledge.document_uploaded`, `knowledge.document_deleted`.

Agents (Agent Studio): `agent.created`, `agent.updated` (details: the field NAMES that changed, never the values; a field is named once per person per agent per 10 minutes, because the builder autosaves every few seconds and sends every field each time), `agent.published` (version, notes, status before), `agent.reverted` (version), `agent.status_changed` (from, to: draft, active, paused; Unpublish is active to paused), `agent.deleted` (to the Recycle bin), `agent.restored`, `agent.purged` (deleted for good; details carry the name and counts of what went and what stayed), `agent.version_deleted`. Test Agent use is not an event (it is in the usage rows).

Phone numbers: `phone_number.added`, `phone_number.updated`, `phone_number.deleted`, `phone_number.purchased`.

API keys: `apikey.created`, `apikey.revoked`.

Storage choice (Settings > Database Setup): `storage.choice_set`, `storage.custom_updated`, `storage.kb_wiped` (one per collection deleted from our storage when a company moves to its own accounts). `storage.restored` (a company shows its own accounts' Knowledge Base in the app again; counts only). `storage.choice_set` carries `removed` counts on a move to Managed Services (our records dropped; nothing in the company's own accounts is touched and no confirmation is asked).

Audit log itself: `audit.exported`, `audit.verified`.

Public API and MCP: `api.call`, `mcp.<tool>`. Everything else that changes data and has no explicit event: `api.<method>` (generic).

### Still to do (only the generic `api.*` row today)

Add explicit events for: agents (create, update, publish, revert, delete), contacts, campaigns, calls, integrations, AI preferences, Do Not Call, leads, support tickets, and any new feature. If your branch touches one of these, add its events in the same pull request.

## 8. Reading the log (important)

`app_audit_log` is NOT covered by the automatic tenant guard (the model has no `TenantMixin`, because some rows have no company, such as a failed sign-in by an unknown person). If you write a query on it, you must filter the company yourself:

```python
select(AppAuditLog).where(AppAuditLog.tenant_id == ctx.tenant_id)
```

- The company comes from the login, never from a query parameter or the body.
- If no company is bound, return nothing. Do not write `tenant_id == None`: SQL turns it into `IS NULL` and returns the no-company rows.
- Reference code: `app/routers/audit_logs.py` (the Admin screen) and the two merged readers in `app/routers/developer_api_keys.py` and `app/routers/developer_mcp.py`.
- A leak of this kind was found and fixed during phase 4. Do not reintroduce it.

The Audit Logs screen (Account section, after Settings) is Admin only and shows only the signed-in company's rows. It has filters, a CSV export and a Verify button. Export and verify are themselves logged.

## 9. Database and deploy rules

- This database and its Alembic chain are SHARED with the Super Admin application (its tables start with `sa_`). Pull and copy their migrations before you create one. Check the single head: today it is `d4e0a6c3f257`.
- Do not change `app_audit_log`, its triggers or its functions (`app_audit_hash`, `app_audit_log_before_insert`, `app_audit_log_no_change`, `app_audit_verify`) without the owner.
- The table is append-only. UPDATE, DELETE and TRUNCATE are refused by triggers. Do not write tests or scripts that delete rows from the real database.
- Any new table or table change goes in `db_change.md` in the same commit as the migration.
- Deploy order: the migration `d4e0a6c3f257` must be applied to a database BEFORE code that writes audit rows runs on it. On a database without the table, change events (sign-in, password, retention, users, tools and so on) fail closed, and API and MCP rows are lost without an error. The backend container runs `alembic upgrade head` when it starts (`backend/Dockerfile`).
- There is no setting to turn the audit log off. Only unit tests switch it off.

## 10. Tests

- `tests/conftest.py` has an autouse fixture `_audit_log_off_by_default`. It sets `audit.ENABLED = False`, because unit tests run on SQLite tables without `app_audit_log`.
- A test about audit rows turns it on and builds the table: set `audit.ENABLED = True`, create the `app_audit_log` table on the test database (clear its server defaults for SQLite), and patch `audit._open_session` to the test sessionmaker so `record_separately` writes to the same database.
- Copy a working fixture from `tests/test_audit_events.py` (real routes on SQLite), `tests/test_audit_api_mcp_rows.py` (real sessions) or `tests/test_agent_studio_item_caps.py` (the `_audit_log_on` fixture).
- A fixture that uses `env` must also request `_secret` first, otherwise tokens are signed before the secret is patched and every request gets 401.
- What to assert for a new event: the row exists; it names the right user and company; it has the right entity; for a change, before and after are there; a refused or failed request leaves no `success` row; no secret appears anywhere in the row.
- The trigger and chain behaviour can only be tested on PostgreSQL. Do it inside a transaction that is rolled back, never with real inserts on a shared database.

## 11. Pull request checklist

- [ ] Every new or changed route that changes data or access writes an audit row.
- [ ] `record` is called last, right before `db.commit()`. `record_separately` is used only for refusals, sign-ins and events after an irreversible step.
- [ ] Action name is `category.what`, lower case, past tense.
- [ ] `user=ctx.user` and `tenant_id=ctx.tenant_id` are passed. Nothing about who or which company comes from the request body.
- [ ] `details` holds no password, token, key, header, URL with a secret, body or transcript.
- [ ] No new query on `app_audit_log` without an explicit `tenant_id` filter.
- [ ] Tests cover the new events (section 10).
- [ ] No change to the table, triggers or `audit.py` without the owner.
- [ ] Any new table or column is in `db_change.md`; the Alembic chain has one head.
- [ ] The events you added are added to section 7 of this file.

## 12. Limits and open items

- The table owner can switch the triggers off, edit rows and switch them on again, or drop the table. The hash chain makes this detectable (`app_audit_verify` names the first bad row). It does not prevent it. To decide later: a separate low-privilege database role for the application, and saving each company's latest hash outside the database.
- One hash chain per company. While a request holds an audit row, other writes in the same company wait for the chain lock until it commits. Call `record` last to keep that wait short.
- IP address is stored masked: IPv4 as a /16 network (203.0.113.9 becomes 203.0.0.0/16), IPv6 as a /48. Actor email is stored. [TO CONFIRM with the DPO.]
- The Retention consent proof (`consents` rows) still stores a full IP address, as before.
- `X-Forwarded-For` is trusted for the IP. Behind anything but the production nginx it can be forged.
- Audit Logs is not yet a page in the Super Admin catalogue, so the platform cannot switch it per company. [TO CONFIRM]
- Verified on the develop database only. DEV-FINAL gets the migration when its deploy runs; check the deploy result. Other databases: not applied.

## 13. Who to ask

The owner of the audit log work on branch `dev-parna`. [TO CONFIRM name]

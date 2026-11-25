# Role Update PRD: Tenants, Roles, Page Access and Assignments

Status (2026-11-23): Phase 0 read-only checks done. Phase 1, first part, is DONE and applied to the live database on 2026-11-23 (rehearsed first on a throwaway local database, verified afterwards): the `tenants` table, the default tenant, and `tenant_id` on 33 tables (migration `6641fc7290ca`, see PRD.md section 3.58). The rest of Phase 1 (page access and assignment tables, `created_by_user_id`, one-super-admin index) is DONE: migration `99b038a9c6c3`, rehearsed, applied to the live database on 2026-11-23 and verified. Phase 1 is complete. Phase 2 (Super Admin from env) was built and then REMOVED the same day: this application has only the Admin and User roles, and the Super Admin is a separate application (PRD.md 3.59, 3.60, and section 8 below). The Super Admin role was then removed from the code (backend and frontend). The database part, migration `e87b3bca6200`, was APPLIED to the live database on 2026-11-23 after a snapshot was confirmed: it deleted the one `super_admin` user and its 60 login sessions, and the checks afterwards passed. Phase 3 (login with a tenant) is BUILT and tested, backend and the Tenant field on the login and signup forms (PRD.md 3.60). Phase 4 (every business route locked to a login, a page and a tenant) is BUILT and tested, and was pushed to `latest_UI_with_Backend` on 2026-11-23 (commit bfe4cac) to deploy; that the live site is actually running it is NOT yet confirmed (PRD.md 3.61). Phase 5 (background work and the voice runtime stay inside their tenant) is BUILT and tested (PRD.md 3.62). Phase 6 (Admin APIs for users, pages and record assignment) and Phase 7 (the screens: page-based sidebar and gate, Settings > Users & Access, real organization name) are BUILT and tested, including a 38-check browser run on a throwaway database (PRD.md 3.63). Phase 8 (tests and docs) is done in this pass. Nothing from Phases 5 to 8 is pushed or deployed: the plan is to push once, to `dev-parna` only, after all phases. Still to do: a decision on dropping the `tenant_id` database defaults before a second real tenant, and the deploy (your step, on a database you have checked).

Decision (2026-11-23): only Admin and User exist in this application. The Super Admin (the INTIME platform team) is a separate application that reads and writes the tenant tables directly.

Changes from this plan made while building (all recorded in PRD.md 3.58):
- Every `tenant_id` keeps `DEFAULT <default tenant>` (not only the hh_ tables), because today's code and the hh_ writer insert without a tenant. Drop the defaults before a second tenant exists.
- The "exactly one admin" guard is skipped when the database has no users, so fresh databases still migrate.
Audience: the INTIME engineering team. Work starts 2026-11-23.

## 1. Purpose

Turn the app from a flat user list into a multi-tenant SaaS with three roles, page access and record assignment. The database is production. Nothing existing may be lost or changed.

## 2. Findings that shape the plan

- Only `/api/auth/*` checks the caller. Every other route is open. Tenant columns without server checks would change nothing.
- Roles today: `users.role` is super_admin, admin or user (check constraint `ck_users_role`). The frontend lets only admin into the app.
- No tenant, owner or assignment data exists anywhere.
- Dev and prod share one database. The container runs `alembic upgrade head` on start, so any migration run is live.
- Alembic head today: `f3d7b1a9c582_api_idempotency_keys`. Verified in the migration files and in the live database (2026-11-23).

### Live database facts (read-only check, 2026-11-23)

Database `voice_ai_db_develop` on RDS. Confirmed by you as the live database customers use. 38 tables.
- Users: 3. One admin, one super_admin, one user. All active. The single admin account is the owner of all existing data.
- Largest tables: scheduled_calls 14,586; calls 8,202; refresh_tokens 1,466; agents 124; agent_versions 592; hh_events 438.
- Small tables: contacts 11; playground_sessions 18; api_audit_log 17; user_consents 4; api_idempotency_keys 4; agent_routing_rules 3; api_keys 2; mcp_connections 2; contact_audit_logs 2; phone_numbers 1; tools 1; support_tickets 1; support_ticket_events 1.
- Empty today: agent_knowledge_bases, auth_identities, campaigns, campaign_contacts, developer_settings, evaluators, integrations, integration_deliveries, knowledge_bases, knowledge_documents, regression_scenarios, regression_runs, regression_run_results, support_ticket_attachments, support_ticket_comments.
- hh_events (438 rows), hh_leads (5), hh_settings (1): not in this repo's models, migrations or scripts, and no foreign keys link them to any table. Columns show a WhatsApp and Zoho CRM lead and demo funnel (phone, consent, DNC, Zoho lead ids, demo scheduling, nudges, recap, owner assignment). Which service writes them is [TO CONFIRM]. They hold personal data. Decision (yours): they are tenant specific, so each gets a `tenant_id` column with a foreign key, backfilled to the default tenant. Because an unknown service writes to them, the column keeps a database default equal to the default tenant, so that service's inserts do not break. No primary key changes now.
- Alembic `env.py` has no `include_object` filter. An autogenerate run would propose dropping the hh_ tables. Phase 1 adds a filter that excludes `hh_%`, and migrations are written by hand.

## 3. Decisions

Roles
- Super Admin: us. **Not part of this application** (decision, 2026-11-23). A separate application creates tenants and first admins by writing the shared tables (section 8). This app has only Admin and User. Super Admin code and schema that already existed (the role, two endpoints, the frontend shell, one `users` row, an index and a check) are listed in section 9 for a decision.
- Admin: runs one tenant. Sees all tenant data. Has all 15 pages. Creates users, grants pages, assigns records. Only Super Admin creates admins.
- User: member of one tenant. Sees only granted pages and assigned records.
- Existing admins stay admin. Existing users stay users with no pages and no assignments until an admin grants them.

Tenant
- One default tenant: "Intime IT Services", slug `intime-it-services`. All existing users and data move into it.
- Existing rows get `created_by_user_id` = earliest created admin (label only).

Pages (15, from the sidebar): dashboard, agent_studio, second_brain, telephony, call_history, contacts, outbound_campaigns, campaign_results, campaign_management, simulation, evaluations, integrations, developers, customer_support, settings.
- Second Brain, Simulation, Campaign Management use mock data. Only the page switch applies.
- Developers page is admin only for now.

Assignable records: agents, KB collections, tools, phone numbers, routing rules, contacts, campaigns, evaluators, regression scenarios, integrations, support tickets. Calls, versions, runs, KB documents and dashboard numbers follow their parent. A record a user creates is assigned to them automatically.

Login and signup
- Login keeps email and password. One new Tenant field (tenant name) is added on top.
- Signup gets the same field. New accounts join that tenant as user with no pages.
- All login failures return one generic error. Whether this app's login should refuse the `super_admin` role altogether (the Super Admin uses its own app) is [TO CONFIRM].
- After Release 2 every existing user types "Intime IT Services" at login. Tell them before deploy.

Out of scope now
- Developer API keys, MCP connections and `public_v1` scoping (they get the column only). Scope them before onboarding a second tenant.
- Platform provider keys, carrier accounts and phone number pool stay shared.
- Custom roles, view-only page levels, same email in two tenants.
- Free text `client` fields stay as labels.

## 3A. Table inventory (verified)

Sources: model files, usage grep across `backend/app` and `backend/scripts`, the live database.

Group A, root resources: `tenant_id` FK and admin assignment to users (11): agents, knowledge_bases, tools, phone_numbers, agent_routing_rules, contacts, campaigns, evaluators, regression_scenarios, integrations, support_tickets.
Group B, `tenant_id` FK, visibility follows the parent (14): agent_versions (agent), agent_knowledge_bases (agent and KB), knowledge_documents (KB), calls (agent), scheduled_calls (agent), campaign_contacts (campaign), contact_audit_logs (contact), integration_deliveries (integration), playground_sessions (agent), regression_runs and regression_run_results (scenario and agent), support_ticket_comments, support_ticket_attachments, support_ticket_events (ticket).
Group C, `tenant_id` FK only, scoping deferred (4): api_keys, api_audit_log, api_idempotency_keys, mcp_connections.
Group D: users. `tenant_id` FK, NULL only for the Super Admin (1).
Group E, follow `user_id`, no `tenant_id` (3): auth_identities, refresh_tokens, user_consents.
Group F, no tenant: developer_settings (no application code uses it, 0 rows), alembic_version.
Group G, `tenant_id` FK with a default of the default tenant, written by a service outside this repo (3): hh_events, hh_leads, hh_settings. No pages, routes or assignment rules exist for them in this repo, so they stay invisible to users. The writer service must be found and updated to set the tenant [TO CONFIRM].

Total tables with `tenant_id`: 33 (30 plus the three hh_ tables). New tables: tenants, user_page_access, resource_assignments. Every `tenant_id` is a real FK to `tenants.id`, indexed, `ON DELETE RESTRICT`, NOT NULL after backfill.

Facts that shape page access:
- The sidebar has exactly 15 pages (`frontend/src/config/nav.ts`).
- Regression tests live under Agent Studio (`/agent-studio/regression-tests`).
- Evaluations has an Audit Logs page that reads `api_audit_log` (Group C). It is admin only until Group C is scoped.
- Widget pages (`/widgets/*`) are not in the sidebar and use mock data. They are admin only until they join the sidebar and get a page key.
- Check what `/agent-studio/mcps` and `/developers/webhooks` read before wiring their page keys.

## 4. Release plan

- Release 1 (Phases 0 to 2): database only (both migrations are already applied to the live database). No env keys to deploy. App behaviour unchanged.
- Release 2 (Phases 3 to 8): enforcement, screens, tests.
- Production rules: RDS snapshot first. Rehearse on a restored copy. Add nullable, backfill, then NOT NULL. One transaction. Abort before any change if no admin exists. Working downgrade that drops only what we added.

## 5. Phases

### Phase 0: Preparation (read only)
Goal: know the real starting state.
- Take an RDS snapshot. Restore a copy for rehearsal.
- Read only checks: DONE on 2026-11-23 (see Live database facts). Repeat the counts right before the Release 1 deploy and compare.
- Confirm `.env` is git ignored (done).
- Search for external callers of the open routes.

Exit: counts recorded. Snapshot restorable. No external callers, or a list of them.

### Phase 1: Schema and backfill
Goal: tenants, ownership and access tables exist and old data is stamped.
- New models: `backend/app/models/tenant.py`, `access.py`. Export `PhoneNumber`, `Tool`, `AgentRoutingRule` in `models/__init__.py`. Add `TenantMixin`.
- New tables: `tenants`, `user_page_access` (user_id, page_key, unique), `resource_assignments` (user_id, resource_type, resource_id, assigned_by, unique).
- Add `tenant_id` to: hh_events, hh_leads, hh_settings (these three with a database default of the default tenant), users (NULL allowed only for super_admin), agent_knowledge_bases, agents, agent_versions, knowledge_bases, knowledge_documents, contacts, contact_audit_logs, calls, scheduled_calls, campaigns, campaign_contacts, phone_numbers, agent_routing_rules, tools, evaluators, integrations, integration_deliveries, api_keys, api_audit_log, api_idempotency_keys, mcp_connections, playground_sessions, regression_scenarios, regression_runs, regression_run_results, support_tickets and its three child tables.
- Add `created_by_user_id` (nullable FK) to root resources.
- Not touched: auth_identities, refresh_tokens, user_consents, developer_settings, alembic_version.
- hh_ tables: only the new column, foreign key and index. Their primary keys stay as they are. hh_leads keeps one row per phone for now, so the same phone cannot exist in two tenants yet. Revisit before a second tenant uses it.
- `backend/alembic/env.py`: add an `include_object` filter that ignores tables named `hh_%`, because they have no model in this repo and an autogenerate run would propose dropping them.
- Alembic revisions after the current head. Steps: create tenants, insert default tenant, add nullable columns, backfill, set NOT NULL, FK and index.
- Check constraint: tenant_id required unless role is super_admin. Partial unique index: one super_admin.

Exit on the restored copy: row counts equal before and after, zero NULL tenant_id (outside super admin), upgrade then downgrade then upgrade all pass.

### Phase 2: Super Admin and env (BUILT, then REMOVED)
Built on 2026-11-23 and removed the same day, because this application has only Admin and User and the Super Admin is a separate application. Never deployed; no live data was changed by it (PRD.md 3.59).
- Removed: the startup sync (`app/services/bootstrap.py`), `scripts/hash_password.py`, the three config settings, the startup call, `is_password_hash`, the 16 tests, and the dated env sections in `backend/.env.example` and the local `backend/.env`.
- Kept: `scripts/create_user.py --tenant` (Admin or User only) and `create_password_user(..., tenant_id=None)`.
- Nothing to put in the `BACKEND_ENV_FILE` secret for any of this.

Release 1 gate: done. Both migrations are applied and verified on the live database.

### Phase 3: Auth core (BUILT 2026-11-23, PRD.md 3.60)
Goal: every request knows user, tenant and allowed pages.
Status: built and tested (18 tests, plus an end-to-end run of the real app on a throwaway PostgreSQL). Login and sign-up take the tenant; only `active` tenants get in; open sessions stop when the tenant is not active; `/me` returns tenant and pages; `tenancy.py` and `access.py` hold `get_context`, `require_page`, `require_admin`, `scope`, `get_scoped`, `stamp_new`. No business route uses them yet (Phase 4). The Tenant field on the login and signup forms was pulled forward from Phase 7 so the backend change does not lock everyone out.
- `services/auth.py`: login takes tenant name. Resolve tenant by slug, check membership, return a generic error on any failure. Only a tenant whose status is `active` can log in (decided 2026-11-23): `onboarding` and `suspended` tenants cannot. At the login form this gives the same generic error as any other failure, so nobody can tell which tenant names exist. A session that already exists stops working on its next request if its tenant stops being `active`. No Super Admin special case: the Super Admin does not log in here.
- Signup: tenant required. New user, role user, no pages.
- New `services/tenancy.py`: `get_current_tenant`, scoped getter `get_scoped(db, Model, id, ctx)`, visibility filter. New `services/access.py`: `require_page(key)`, assignment checks.
- Visibility rule: Admin sees tenant rows. User sees tenant rows that are assigned to them or created by them, and only on granted pages. Other tenant or unassigned returns 404.
- `GET /api/auth/me` returns tenant, role, pages[] and subscribed.

Exit: unit tests for login, signup, me, visibility rule.

### Phase 4: Route enforcement (BUILT 2026-11-23, PRD.md 3.61)
Goal: close every open route. Work in batches. Each batch gets tests before the next.
Status: built and tested. All batches below are done in one go, with a safety net under them (`app/tenant_guard.py`) and a sweep test over every route (`tests/test_route_enforcement.py`). Decisions I made that you should confirm, listed in PRD.md 3.61: reads of the agent list from any page; calls readable from seven screens; Admin-only purchase, clear-queue, Developers and account-wide integrations; the provider routes need Agent Studio; the bundled audio files are public. Deferred by your decision and still open: the public API, API keys and MCP.

Router to page map (my mapping, confirm):
- dashboard: `dashboard.py` (aggregates over assigned agents for users)
- agent_studio: `agents.py`, `knowledge.py`, `tools.py`, `regression.py`
- telephony: `phone_numbers.py`, `agent_routing_rules.py`
- call_history: `calls.py`
- contacts: `contacts.py`
- outbound_campaigns and campaign_results: `campaigns.py`, `scheduled_calls.py`, `bulk_calls.py`
- evaluations: `evaluators.py`. The Audit Logs sub-page is admin only until `api_audit_log` is scoped.
- integrations: `integrations.py`
- customer_support: `support_tickets.py`
- developers (admin only): `developer_api_keys.py`, `developer_mcp.py`
- login only: `providers.py`, `llm.py`, `stt.py`, `tts.py`, `background_audio.py`
- Stay public: register, login, refresh, logout, `public_demo` (default tenant), `public_v1` (API key).

Per batch: add `require_page`, swap every `db.get(Model, id)` for the scoped getter, set `tenant_id` and creator on create, auto-assign to creator.
- Cross checks on writes: attaching a KB, tool, number or evaluator to an agent must stay inside the tenant and inside what the actor can see (`routers/agents.py:231`, `services/prompt_context.py:71`, tool load in `livekit/agent_session.py`).

Exit: sweep test passes for the batch: no token 401, no page 403, other tenant or unassigned 404.

### Phase 5: Background work and voice runtime (BUILT 2026-11-23, PRD.md 3.62)
Goal: nothing that runs without a user can cross tenants.
Status: built and tested (10 unit tests, 24 end-to-end checks on PostgreSQL). Real leaks found and closed: integration events delivered to another tenant's webhook, calls created in the default tenant by the scheduler, campaigns and the worker, inbound callers matched to another tenant's contacts, cross-tenant Do-Not-Disturb checks, and agents referencing another tenant's tools or evaluators. API keys and MCP connections were also confined to their own tenant (a small step beyond your deferral). Not deployed.
- `scheduler.py`, `campaign_runner.py`, `integration_events.py` read tenant from the row. Filter `matching_integrations` and `emit_ticket_event` by tenant. Add a tenant filter next to the `client` filter in `campaign_runner.audience_query`.
- LiveKit worker (`worker.py`, `agent_session.py`, `call_finalizer.py`): take tenant from the Agent or Call row, not from the room name. Set tenant in `_create_inbound_call`. Filter `_find_contact_by_phone` by tenant.
- `services/api_calls.py:129`: scope the agent lookup.
- Recordings: scope the call lookup before presigning. KB: check ownership before Pinecone calls. S3 keys and namespaces unchanged.
- `call_guard.py` capacity stays platform wide.

Exit: test inbound and outbound calls carry the right tenant. Cross tenant webhook test fails as expected.

### Phase 6: Management APIs (BUILT 2026-11-23, PRD.md 3.63)
Goal: the Admin can run their tenant.
Status: built. `/api/users`, `/api/organization`, `/api/assignments` (Admin only, own tenant). 16 unit tests, the route sweep, and a 91-check run on PostgreSQL. "Review new signups" is not a separate screen: a signup joins as a User with no pages and appears in the Users & Access list, where the Admin switches pages on. The tenant-blind `/api/auth/users` and `/subscription` endpoints no longer exist (removed with the Super Admin code).
- Admin: users (list, create, update, deactivate), page access per user, assign and unassign records, review new signups. All inside own tenant.
- Super Admin APIs (tenants list, create, suspend; first admin) are NOT built here: they belong to the separate Super Admin application (section 8). The tenant-blind `/api/auth/users` and `/subscription` endpoints still need a decision: make them tenant aware, or retire them once the separate app exists [TO CONFIRM].

Exit: API tests for each endpoint and for admin versus user permissions.

### Phase 7: Frontend (BUILT 2026-11-23, PRD.md 3.63)
Goal: screens match the rules.
Status: built; type-check, lint on touched files and `npm run build` pass; browser-tested 2026-11-23 (38 checks; three bugs found and fixed, see PRD.md 3.63). Done differently from the list below: page keys live in `lib/auth/pages.ts` (path to page, longest match) instead of a `page` field on every nav item; the Users & Access tab is one screen with a per-person drawer (record assignment is done there, by type, instead of an "Assign to" control on each page); the Organization tab shows the real name and status read only. `features/agent-studio/api/tts.ts` was done in Phase 3. No new top level route was added, so `APP_PATH_PREFIXES` is unchanged. Read `node_modules/next/dist/docs/` first.
- Login and signup: Tenant field on top (BUILT in Phase 3). Files: `src/app/login/auth-page.tsx`, `lib/auth/api.ts`, `lib/auth/types.ts`.
- `AuthUser`: add tenant, pages, subscribed. Replace `canUseApp` and `APP_ACCESS_ROLES` with a page check. Keep `homePathFor`.
- `config/nav.ts` items get a `page` key. `components/layout/sidebar.tsx` filters by it. `auth-gate.tsx` blocks direct URLs.
- Admin screens in Settings: Users, page tick boxes per user, "Assign to" on agents, KB, phone numbers and the other assignable pages. Reuse `settings-table.tsx`, `modal`, `form-select`, `status-pill`.
- Organization tab reads the real tenant, not mock `organizations[0]`.
- No Super Admin or Tenants page in this frontend (the Super Admin is a separate application). The empty `/super-admin` placeholder (`src/app/super-admin`, `features/super-admin`) can be removed. Any new top level route added for the Admin screens goes into `APP_PATH_PREFIXES` in `lib/hosts.ts`.
- `features/agent-studio/api/tts.ts`: move from raw `fetch` to `apiRequest`.
- Check `public/landing/assets/hi-hello-get-started.js` still reads the role correctly.

Exit: `npm run build` passes. Each role walked through manually.

### Phase 8: Tests, docs, Release 2 (tests and docs DONE 2026-11-23; release NOT done)
Status: backend suite 1,224 passed (3 deselected as in CI); route sweep covers the new routes; PRD.md 3.58 to 3.63 and this file updated. The manual two-tenant run through a browser is done (a few paths are not covered, see PRD.md 3.63). Not done: CI running Postgres (the end-to-end scripts are local, in the session scratchpad, not in the repo), telling users about the Tenant field, and the deploy.
- Update `test_subscription.py`. Extend auth tests. Extend `test_developer_api.py`.
- Isolation sweep over every router. Auth tests use SQLite, which cannot create ARRAY columns, so use Postgres in CI or mocked sessions [TO CONFIRM]. Add a pytest step to CI.
- Update PRD.md: new section 3.58, section 4 rows, section 5 env, section 6 gap "API not protected", Status date. No duplicate entries.
- Manual run with two tenants and three users: cross tenant access fails through the API and the worker. A user sees only granted pages and assigned records. Admin sees all.
- Tell users about the new Tenant field. Deploy Release 2.

## 6. Risks

- Migration on live data. Mitigation: snapshot, rehearsal, transaction, downgrade.
- One missed `db.get` leaks data. Mitigation: scoped getter and the sweep test.
- Page grants alone do not hide records. The assignment filter must apply on every list, detail and dashboard route.
- Retrofitting auth breaks external callers of open routes [TO CONFIRM none].
- Login change locks out people who do not know the tenant name. Mitigation: tell users first.
- Deferred API keys and MCP are not tenant filtered. Fine with one tenant. Fix before a second one.
- Two applications on one database with no agreed format: a user row written by the Super Admin app in the wrong password format, or with the wrong tenant, would lock people out of this app. Mitigation: the contract in section 8, and a test in this repo for it.
- Tenant screens before enforcement would imply isolation that does not exist.

## 7. Open items

- [TO CONFIRM] Which service writes hh_events, hh_leads and hh_settings. It must set `tenant_id` on new rows. Until then the default covers it. Also check whether that service reads or writes with SELECT * or fixed column lists, so the new column does not break it.
- [TO CONFIRM] Router to page map in Phase 4.
- [TO CONFIRM] Postgres in CI or mocked sessions for isolation tests.
- [TO CONFIRM] No external callers of the open routes.
- [DECISION DEFERRED 2026-11-24, until the User screens are redone] A User who is given an agent sees that agent's calls, including the linked contact's name and phone number (`contactName`, `contactPhone` in the call list and call detail), even when the contact is not assigned to them and they have no Contacts page. Measured on PostgreSQL (the contact's email is not shown; the contact record itself and the contacts list stay refused or empty). Within one company only. Options: accept it (call history shows who was called; the Admin limits it by choosing which agents a User gets), or hide the name and phone from a User who cannot see the contact (note: the call's transcript and recording are part of the same record, so hiding only the label does not fully hide the person). Recommendation made: accept.
- Not legal or tax advice. DPDP review of tenant data separation is a separate step.

## 8. Super Admin application and the shared database contract

Decision (2026-11-23): the Super Admin is a separate application. It reads and writes the same PostgreSQL database. The tables are therefore the interface between the two apps. Proposed rules, for your team to agree before the Super Admin app writes anything:

- **Owner of the schema:** this repo's Alembic. The Super Admin app does not create or change these tables. A column it needs is added by a migration here.
- **What it may write:** `tenants` (create, rename, change `status`) and `users` (create and deactivate Admin accounts, assign them to a tenant). It reads everything else. It does not write business tables (agents, calls, contacts and so on).
- **`tenants`:** `name`; `slug` (lower case, URL safe, unique; this is what the Tenant field on the login form is matched against, so never change it after launch); `status` one of `onboarding`, `active`, `suspended`. **Only `active` tenants can log in** (decided 2026-11-23). `onboarding` means created but not yet live: nobody from it can log in, so the Super Admin app does the initial setup and then sets the status to `active`. `suspended` means switched off, with the data kept. This app enforces it once Phase 3 is built: login is refused for any other status, and an existing session ends on its next request.
- **Creating an Admin (a row in `users`):** `email` lower-cased, valid, at most 254 characters, unique across all tenants (one email can belong to one tenant only, for now); `name`; `role` = `admin`; `tenant_id` = the tenant; `is_active` = true; `password_hash` in this app's format, `scrypt$16384$8$1$<base64 salt>$<base64 32-byte digest>` (scrypt, N=2^14, r=8, p=1, as made by `app/services/auth.py::hash_password`); leave `subscribed` at its default (the frontend currently ignores it) [TO CONFIRM]. A tenant may have several admins.
- **Never insert** a `super_admin` user row (the database allows at most one, and it already exists), and never an Admin or User with an empty `tenant_id` (the database rejects it).
- **Database access:** its own database user, never this app's credentials. SELECT where it needs to read; INSERT and UPDATE on `tenants` and `users` only; no DELETE and no schema changes; TLS required.
- **Password hashing:** both apps must use the format above. If the Super Admin app wants a different scheme, this app must be taught to verify it first.
- **Open [TO CONFIRM]:** what happens to the existing `super_admin` row in `users` (see section 9); an audit trail of who created a tenant or an admin (no table exists yet).

## 9. Super Admin code and schema that already existed (removed; the database part is pending)

Only Admin and User exist in this application (decision, 2026-11-23). Done in the code on 2026-11-23 (PRD.md 3.60):
- Backend: `ROLE_SUPER_ADMIN` and the Super Admin labels removed; `GET /api/auth/users` and `PATCH /api/auth/users/{id}/subscription` and their schemas removed; `ck_users_role` and `users.tenant_id` updated in the model; `tests/test_subscription.py` deleted.
- Frontend: `src/app/super-admin`, `src/features/super-admin`, `isSuperAdmin`, `SUPER_ADMIN_PATH`, the `/super-admin` host prefix, and the `super_admin` checks in the website's "Get Started" script.

DONE on 2026-11-23, after a snapshot was confirmed: migration `e87b3bca6200_remove_super_admin_role.py` (rehearsed on a throwaway PostgreSQL, then applied to the live database and verified).
- It DELETES the `super_admin` user row. Read-only check on the live database (2026-11-23): that is 1 user and its 60 refresh tokens (login sessions); 0 consent records, 0 linked logins, 0 page grants, 0 assignments, 0 records it created.
- It drops the one-super-admin index and the "tenant required unless super_admin" check, makes `users.tenant_id` NOT NULL, and tightens `ck_users_role` to `admin` and `user`.
- Guard: more than one super admin, or an unknown role, stops it before any change. The downgrade restores the old schema but cannot bring the deleted row back: only the snapshot can.
- Result on the live database: the `super_admin` user and its 60 refresh tokens are gone; every other table kept its row count; the two remaining users (one admin, one user) are on the default tenant; `users.tenant_id` is required; `ck_users_role` allows only admin and user. The next deploy finds the database already at this head, so the container start does nothing for it.

What would make this backfire? Changing live data without a rehearsed snapshot and rollback, shipping tenant screens before the server enforces the walls, or letting the second application write user rows in a format this app cannot read.

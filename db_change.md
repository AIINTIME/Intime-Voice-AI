# Database changes

This file records every database change: each new table and each change to an existing table. Update it in the same commit as the migration. Never write passwords, connection strings or keys here.

For every entry:
- Status: PLANNED, BUILT (code and migration written, tested on a throwaway database), or APPLIED with the date and the database.
- Usage: why the table or change exists.
- What one row means (for tables).
- Schema: columns, types, defaults, keys, indexes, constraints.
- Migration id and rollback.

## Index

| Date | Change | Type | Migration | Status |
|---|---|---|---|---|
| 2026-11-24 | pages | New table | c5f1a7d93e28 | APPLIED to `voice_ai_db_develop` on 2026-11-24 |
| 2026-11-24 | sub_pages | New table | c5f1a7d93e28 | APPLIED to `voice_ai_db_develop` on 2026-11-24 |
| 2026-11-24 | user_page_access: sub_page_id, level added, page_key now optional | Changed table | c5f1a7d93e28 | APPLIED to `voice_ai_db_develop` on 2026-11-24 |
| 2026-11-24 | tenant_id: the default tenant dropped on 30 tables | Changed columns | d4b8e1f6a307 | APPLIED to `voice_ai_db_develop` on 2026-11-24 |
| 2026-11-25 | sa_auth_sessions, sa_support_tickets: Super Admin tables, migrations kept here unchanged | New tables (owned by the Super Admin backend) | b5e2a8c1d647, b6f3a9d2e758 | APPLIED to `voice_ai_db_develop` by the Super Admin backend; no change from this repository |
| 2026-11-25 | tenants.gstin (optional, unique when present) | Changed table | e2a7c4f9b613 | APPLIED to `voice_ai_db_develop` on 2026-11-25 |
| 2026-11-25 | contacts.pii_encrypted flag; two merge revisions | Changed table, no-op merges | b2b890864ec8, abd46ddcff74, ad6555d6d681 | APPLIED to `voice_ai_db_develop` by the other team (dev_subha); no change from this repository |
| 2026-11-25 | sa_audit_log: Super Admin audit table, migration kept here unchanged | New table (owned by the Super Admin backend) | c8d1f4a7e925 | APPLIED to `voice_ai_db_develop` on 2026-11-25 |
| 2026-11-25 | tenant_storage_settings, tenant_storage_consents | New tables; default tenant dropped on tenant_id | c5e8a1d3f742, f4a9c2e7b153 | APPLIED to `voice_ai_db_develop` on 2026-11-25 (c5e8a1d3f742 and f4a9c2e7b153 together) |
| 2026-12-01 | sa_kb_details: Knowledge Base limits per tenant; three new sa_audit_log actions | New table (owned by the Super Admin backend), changed check | a4f1c8e2b937 | BUILT, migration kept here unchanged; applied status per database [TO CONFIRM] |
| 2026-12-01 | sa_llm_providers.token_limit; one new sa_audit_log action | Changed table, changed check (owned by the Super Admin backend) | q9c4e6a8b730 | BUILT, migration kept here unchanged; applied status per database [TO CONFIRM] |
| 2026-12-01 | merge of a4f1c8e2b937 and q9c4e6a8b730 | No-op merge revision | r1d7f3a9c850 | BUILT; applied status per database [TO CONFIRM] |
| 2026-12-01 | sa_profile: the Super Admin's own profile | New table (owned by the Super Admin backend) | q9c4e6a8b732 | BUILT, migration kept here unchanged; applied status per database [TO CONFIRM] |
| 2026-12-02 | sa_auth_sessions.user_agent, ip_address | Changed table (owned by the Super Admin backend) | s3f9b5d7c041 | BUILT, migration kept here unchanged; applied status per database [TO CONFIRM] |
| 2026-12-02 | sa_support_tickets rebuilt for tenant tickets; four new sa_audit_log actions | Table dropped and recreated (owned by the Super Admin backend) | s2e8b4d6f071 | BUILT, migration kept here unchanged; applied status per database [TO CONFIRM] |
| 2026-12-03 | sa_tenant_agent_config: Agent Config limits per tenant; one new sa_audit_log action | New table (owned by the Super Admin backend), changed check | t5b1d7f9a263 | BUILT, migration kept here unchanged; applied status per database [TO CONFIRM] |
| 2026-12-03 | support_tickets, support_ticket_comments, support_ticket_attachments, support_ticket_events: soft delete, last message time, sender type, tenant-checked foreign keys, two triggers | Changed tables (OUR tables; the migration comes from the Super Admin backend), additive only | t3a9c1e5b742 | BUILT, migration kept here unchanged; APPLIED to `voice_ai_db_develop` on 2026-12-03 (see the row below) |
| 2026-12-03 | sa_support_tickets becomes the Super Admin overlay on an admin ticket | Changed table (owned by the Super Admin backend): columns dropped and added. Stops with an error if the table holds rows | u4b0d2f6c853 | BUILT, migration kept here unchanged; APPLIED to `voice_ai_db_develop` on 2026-12-03 (see the row below) |
| 2026-12-03 | merge of t5b1d7f9a263 and u4b0d2f6c853 | No-op merge revision (made by the Super Admin backend, kept here unchanged) | v6c2e8a0d374 | BUILT, migration kept here unchanged; the shared database already records it (the backend refused to start without this file). APPLIED to `voice_ai_db_develop` on 2026-12-03 (see the next row) |
| 2026-12-03 | Support tickets shared with the Super Admin: deleted_at, last_message_at, sender_type, author_user_id, actor_type, composite foreign keys, 2 triggers; sa_support_tickets becomes the overlay; merge revision | Changed tables | s2e8b4d6f071, t3a9c1e5b742, u4b0d2f6c853, merge v6c2e8a0d374 (t5b1d7f9a263 already applied by the Super Admin team) | APPLIED to `voice_ai_db_develop` on 2026-12-03 at the user's request (no snapshot confirmed). One transaction, 15 second lock timeout. Checked before: 0 mismatched child rows, 0 rows in sa_support_tickets, no long transactions. Checked after: version v6c2e8a0d374 (single head); new columns, 2 triggers present; row counts unchanged (1 ticket, 1 event). Undo: `alembic downgrade -1` (u4b0d2f6c853 downgrade is safe only while sa_support_tickets is empty) |
| 2026-12-04 | call_usage and call_usage_items: stored LLM, STT and TTS consumption per call; calls.placed_by_user_id; scheduled_calls.scheduled_by_user_id | New tables, two new nullable columns | w7d3f9b1c485 | APPLIED to the dev database by the `DEV-FINAL` deploy (reported working by the user on 2026-12-04; exact time [TO CONFIRM]); other databases not applied |
| 2026-12-04 | tenant_ai_defaults | New table | 8121b65dfe16 | APPLIED to `voice_ai_db_develop` on 2026-12-04 at the user's request (no snapshot confirmed). Revises w7d3f9b1c485. One transaction, 15 second lock timeout. Checked before: database name, version w7d3f9b1c485, table absent, 0 long transactions. Checked after: version 8121b65dfe16, 8 columns, 3 constraints plus FKs present, 0 rows in the new table, row counts of tenants, users, agents, sa_tenant_llm_allocations and sa_tenant_agent_config unchanged. Undo: `alembic downgrade -1`. |
| 2026-12-16 | users.role: ck_users_role widens to admin, user, test_admin | Changed check | k1f7b3c5d924 | APPLIED to `voice_ai_db_develop` on 2026-12-16 at the user's request. Revises j0e6a2b4c813. Checked before: database name, version j0e6a2b4c813, 9 rows in `users`, constraint read `role IN ('admin','user')`. Ran `ALTER TABLE ... DROP CONSTRAINT` + `ADD CONSTRAINT ... NOT VALID` + `VALIDATE CONSTRAINT` (no row rewritten: every existing role already satisfied the new list). Checked after: version k1f7b3c5d924, constraint reads `role = ANY ('admin','user','test_admin')` (validated, not `NOT VALID`), `users` still 9 rows. Undo: `alembic downgrade -1` (refuses while any user holds `test_admin`). |

Context: per-page and per-sub-page access levels (No access, View, Edit). One migration, `backend/alembic/versions/c5f1a7d93e28_pages_sub_pages_access_level.py`, revises `b30c2efd9711` (the head before it). Rehearsed on a throwaway PostgreSQL (build at the old head, write old-style grants, upgrade, check every User's access, check the constraints, downgrade, upgrade again): all checks pass. Applied to `voice_ai_db_develop` on 2026-11-24 at the user's request (no snapshot was confirmed): `alembic upgrade head` from `b30c2efd9711` to `c5f1a7d93e28` in one transaction with a 15 second lock timeout, after checks that the database name, the old version and the absence of the new tables were as expected and that no transaction had been open for more than 60 seconds. It took under a few seconds. Checked afterwards: version `c5f1a7d93e28`; `pages` 15 rows and `sub_pages` 36 rows; `user_page_access` has `sub_page_id` and `level` with the foreign key, unique and level check constraints; the row counts of 16 key tables are unchanged; and, through the real API on a read-only connection, the Admin list, the access catalogue and 15 screen calls answer 200, Users with nothing given get 403, and `dev-tenant` sees only its own two people. Undo, if ever needed: `alembic downgrade -1` (tested on a throwaway database).

## 1. pages (new table)

Status: APPLIED to `voice_ai_db_develop` on 2026-11-24 (15 rows).

Usage:
- The platform-wide list of sidebar pages an Admin can give access to.
- One shared list for all tenants. Only a migration changes it. A tenant Admin cannot add or rename pages.
- The code keeps a copy in `backend/app/models/catalogue.py` and uses the `key` to guard routes. The ids are fixed (uuid5 of the key), so every database holds the same ids. `tests/test_access_levels.py` fails if the migration's frozen copy and the code copy ever disagree.

What one row means:
- One page of the application, for example Agent Studio or Call History.
- Example: key `agent_studio`, name `Agent Studio`, sort_order 1, admin_only false.

Schema:

| Column | Type | Rules | Meaning |
|---|---|---|---|
| id | UUID | primary key, default gen_random_uuid(); the migration supplies fixed values | Identity. The same value in every database |
| key | VARCHAR | NOT NULL, unique (uq_pages_key) | Code name used by route guards, e.g. agent_studio |
| name | VARCHAR | NOT NULL | Display name, e.g. Agent Studio |
| sort_order | INTEGER | NOT NULL, default 0 | Position in the sidebar |
| admin_only | BOOLEAN | NOT NULL, default false | True for Developers. Cannot be granted to a User |
| created_at | TIMESTAMPTZ | default now() | When the row was added |

- No tenant_id. The table is platform-wide. `tenant_guard` finds tenant tables by the presence of a tenant_id column, so these two tables are left alone automatically. `tests/test_tenant_schema.py` lists them as deliberate no-tenant tables.
- 15 rows: dashboard, agent_studio, second_brain, telephony, call_history, contacts, outbound_campaigns, campaign_results, campaign_management, simulation, evaluations, integrations, developers, customer_support, settings.

Rollback: dropped by `alembic downgrade -1`, after user_page_access is put back.

## 2. sub_pages (new table)

Status: APPLIED to `voice_ai_db_develop` on 2026-11-24 (36 rows).

Usage:
- The tabs and sub-pages inside each page. This is the unit an Admin grants access to, and the unit route guards name.
- Every page has at least one sub-page. A page with no tabs, such as Contacts, has one default sub-page named `<page>.main`.
- The link to the page it belongs to is the foreign key page_id.

What one row means:
- One tab or sub-page of one page, for example Tools inside Agent Studio.
- Example: key `agent_studio.tools`, name `Tools`, page_id pointing at the Agent Studio row in pages.

Schema:

| Column | Type | Rules | Meaning |
|---|---|---|---|
| id | UUID | primary key, default gen_random_uuid(); the migration supplies fixed values | Identity. The same value in every database |
| page_id | UUID | NOT NULL, foreign key to pages.id, ON DELETE RESTRICT, indexed (ix_sub_pages_page_id) | The page this sub-page belongs to |
| key | VARCHAR | NOT NULL, unique (uq_sub_pages_key) | Code name, e.g. agent_studio.tools |
| name | VARCHAR | NOT NULL | Display name, e.g. Tools |
| sort_order | INTEGER | NOT NULL, default 0 | Position inside the page |
| admin_only | BOOLEAN | NOT NULL, default false | True for API Keys, MCP, Users & Access, Database Setup and Audit Logs. A grant can never give these to a User |
| server_enforced | BOOLEAN | NOT NULL, default true | False for screens that are mock or local only (Second Brain, Simulation, Campaign Management and the Settings tabs except Users & Access). For those the permission only shows or hides the screen |
| created_at | TIMESTAMPTZ | default now() | When the row was added |

- No tenant_id. Platform-wide, same handling as pages.
- 36 rows:
  - dashboard.main
  - agent_studio.agents, .tools, .knowledge_base, .regression_tests
  - second_brain.telephone_gpt, .prompt_builder, .persona_builder, .template_builders
  - telephony.phone_numbers, .agent_mapping
  - call_history.calls, .bulk_and_scheduled, .export
  - contacts.main, outbound_campaigns.main, campaign_results.main, campaign_management.main, simulation.main
  - evaluations.evaluators, .results, .audit_logs (Admin only)
  - integrations.main, customer_support.main
  - developers.api_keys, .mcp (Admin only)
  - settings.organization, .database_setup (Admin only), .users_access (Admin only), .security, .data_compliance, .notifications, .personalization, .model_ai, .connectors_plugins, .billing_usage
- Profile and change-password are not in the list. They are always available to every User.

Rollback: dropped by `alembic downgrade -1`, after user_page_access is put back.

## 3. user_page_access (existing table, changed)

Status: APPLIED to `voice_ai_db_develop` on 2026-11-24. The table was created by migration 99b038a9c6c3; this migration changed it. It had 0 rows, so nothing was converted.

Usage:
- Unchanged: the access an Admin gave to one User. An Admin has no rows, because an Admin gets everything from users.role. A sub-page added later is therefore an Admin's at once.
- Changed: a grant now points at a sub-page and carries a level, so access can differ per page and per sub-page.

What one row means (new):
- This User has this level, view or edit, on this sub-page. No row means no access. Edit includes View and includes run actions (placing calls, starting campaigns, tests).
- The page is found through sub_pages.page_id. It is not stored in this table.
- Example: user Ravi, sub-page agent_studio.tools, level view, granted_by his Admin.

Columns added:

| Column | Type | Rules | Meaning |
|---|---|---|---|
| sub_page_id | UUID | NOT NULL (after the conversion), foreign key to sub_pages.id (fk_user_page_access_sub_page_id), ON DELETE RESTRICT, indexed (ix_user_page_access_sub_page_id) | The sub-page granted |
| level | VARCHAR | NOT NULL, default 'edit', CHECK level IN ('view','edit') (ck_user_page_access_level) | What the User may do. The default of edit keeps today's behaviour for converted rows |

Constraint added: unique (user_id, sub_page_id) (uq_user_page_access_user_sub_page), one level per User per sub-page.

Column altered:
- page_key changes from NOT NULL to NULL.
- It is a plain text column with no foreign key, such as `agent_studio`. After the conversion it is empty on every row. It is kept for now only because dropping it is a separate, later cleanup (together with the old unique constraint uq_user_page_access_user_page on (user_id, page_key), which does not affect new rows).

Columns unchanged: id, tenant_id (foreign key to tenants.id, RESTRICT, indexed), user_id (foreign key to users.id, CASCADE, indexed), granted_by (foreign key to users.id, SET NULL), created_at.

Conversion done by the migration, in one transaction:
- Each old row (one per page) becomes one row per grantable sub-page of that page, at level edit. This is the access the User has today.
- Old rows that name nothing grantable are removed: an unknown key, and the Developers page (it never gave a User anything on the server, because those routes are Admin only; it only made the page show in the menu).
- Checked on the rehearsal database: every User's access after equals the access before, row counts of the other tables are unchanged, no grant sits in another tenant than its User.

Rollback (`alembic downgrade -1`):
- Rebuilds one old-style row per User and page from the sub-page rows, then drops the new columns, constraints, index and the two new tables.
- Only pages where the User has at least one sub-page at edit come back. A view-only grant has no old equivalent and is dropped. This is the safe direction (less access, never more).
- Verified on the rehearsal database, including upgrade, downgrade, upgrade again with identical grants.

## 4. tenant_id on 30 existing tables: the default tenant is dropped (changed columns)

Status: APPLIED to `voice_ai_db_develop` on 2026-11-24 (rehearsed first on a throwaway PostgreSQL). Migration `d4b8e1f6a307`, revises `c5f1a7d93e28`.

Applied to `voice_ai_db_develop` on 2026-11-24 at the user's request (no snapshot was confirmed): `alembic upgrade head` from `c5f1a7d93e28` to `d4b8e1f6a307` in one transaction with a 15 second lock timeout, after checks that the database name and version were as expected, that 33 `tenant_id` columns carried the default, and that no transaction had been open for more than 60 seconds. Checked afterwards: version `d4b8e1f6a307`; only `hh_events`, `hh_leads` and `hh_settings` still carry the default (32 `tenant_id` columns have none, 35 are NOT NULL); the row counts of 23 tables, including the three `hh_` tables, were identical before and after; and through the real API on a read-only connection the Admin list, the access catalogue and 15 screen calls answer 200. The migration changed no data.

Usage:
- The first tenant migration (6641fc7290ca) gave every `tenant_id` column `DEFAULT '<Intime IT Services>'::uuid`, so code that named no company kept working. A row that forgot its company was silently filed under Intime.
- Company sign-up now creates real second companies, so that safety net is a hazard. After this change a row that does not name its company is REFUSED by the database (NOT NULL violation).

What changes (no row, constraint or index is touched): `ALTER TABLE <t> ALTER COLUMN tenant_id DROP DEFAULT` on: agent_knowledge_bases, agent_routing_rules, agent_versions, agents, api_audit_log, api_idempotency_keys, api_keys, calls, campaign_contacts, campaigns, contact_audit_logs, contacts, evaluators, integration_deliveries, integrations, knowledge_bases, knowledge_documents, mcp_connections, phone_numbers, playground_sessions, regression_run_results, regression_runs, regression_scenarios, scheduled_calls, support_ticket_attachments, support_ticket_comments, support_ticket_events, support_tickets, tools, and `users` (30 tables). Online it also drops the default on any other table that still carries it. `resource_assignments` and `user_page_access` never had one.

NOT changed: `hh_events`, `hh_leads`, `hh_settings` (3 tables). A separate service (the website's lead and event capture, not in this repository) writes them without naming a company and relies on the default; live data shows rows as recent as 2026-11-17. Dropping it would make its inserts fail. Drop those three in a later revision once that service names a company.

Schema after: `tenant_id UUID NOT NULL` (foreign key to `tenants.id`, ON DELETE RESTRICT, indexed) with NO default, on every table above. The models no longer declare a default either (`TenantMixin`, `users.tenant_id`), and `DEFAULT_TENANT_SQL` was removed from `app/models/tenant.py`. `create_password_user(...)` now requires `tenant_id`.

Checked on the throwaway database: 33 tables had the default before (30 plus the 3 `hh_` tables created for the test); after, only the 3 `hh_` tables keep it; no row count changed; a row naming no company is refused on contacts, tools, agents and users; an `hh_` insert naming no company still works; a row that names its company is accepted; the offline SQL renders only `DROP DEFAULT`; downgrade puts the default back on the same 33 tables; upgrade again gives the same result. Real code paths that relied on the default were also looked for by running every end-to-end suite on a database built from the real migrations; one was found and fixed (a refused MCP call wrote its audit row with no company).

Rollback: `alembic downgrade -1` puts the default back on the same tables.

Related, no database change: company sign-up stores a new `tenants` row with the EXISTING status `onboarding` (shown as "On verification"). The allowed statuses stay `onboarding`, `active`, `suspended`.

## 5. sa_auth_sessions and sa_support_tickets (Super Admin tables; migrations kept here, not ours)

Status: APPLIED to `voice_ai_db_develop` by the Super Admin backend (found there on 2026-11-25, `alembic_version` = `b6f3a9d2e758`). This repository only holds a copy of the two migration files so the chain stays linear. No change is made to the database from here.

Why they are here: the Super Admin backend (a separate application, `Voice-AI-Super-Admin`) uses the SAME database and the SAME `alembic_version` table as this application. Alembic keeps one version in that table, so both applications must follow ONE linear chain: `d4b8e1f6a307` (ours) then `b5e2a8c1d647` then `b6f3a9d2e758` (the Super Admin's two), then anything new from either side. The two files are copied byte for byte from `Voice-AI-Super-Admin/backend/alembic/versions` (a comparison of the two folders shows no other difference at that time). Do not edit them here. Rule agreed with the user: before any schema change, bring in the other application's new migrations first.

Effect: any database that deploys from this branch (the Dockerfile runs `alembic upgrade head` at start-up) also gets these two tables. The application code here never reads or writes them, and `alembic/env.py` makes autogenerate ignore every `sa_*` table (like `hh_*`) so it never proposes dropping them.

Tables (owned by the Super Admin backend, no foreign keys to our tables, no `tenant_id`):
- `sa_auth_sessions` (migration `b5e2a8c1d647`, revises `d4b8e1f6a307`): one row is one Super Admin login session. Columns: `id` varchar(36) primary key; `user_email` varchar(320) not null; `refresh_token_hash` varchar(64) not null, unique; `created_at`, `last_activity_at`, `expires_at` bigint not null (epoch); `revoked_at` bigint null. Indexes on `refresh_token_hash` and `user_email`. Rollback: drop the table.
- `sa_support_tickets` (migration `b6f3a9d2e758`, revises `b5e2a8c1d647`): one row is one support ticket raised for a Super Admin. Columns: `id` varchar(36) primary key; `number` integer identity, unique; `subject` varchar(200); `problem` text; `admin_id` varchar(64); `category`, `priority`, `status` with check constraints; `created_at`, `updated_at` bigint not null; `resolved_at` bigint null. Indexes on `status`, `admin_id`, `created_at`. Rollback: drop the table.

## 6. tenants.gstin (existing table, changed)

Status: APPLIED to `voice_ai_db_develop` on 2026-11-25 (rehearsed first on a throwaway PostgreSQL). Migration `e2a7c4f9b613`, revises `b6f3a9d2e758` (the Super Admin's last revision, section 5).

Applied on 2026-11-25 at the user's explicit yes (no snapshot was confirmed): `alembic upgrade head` from `b6f3a9d2e758` to `e2a7c4f9b613` in one transaction with a 15 second lock timeout, after checks that the database name was `voice_ai_db_develop`, the version was `b6f3a9d2e758`, `tenants` had no `gstin` column, and no transaction had been open for more than 60 seconds. Checked afterwards: version `e2a7c4f9b613`; `tenants` has `gstin`; the partial unique index `uq_tenants_gstin` exists; the row counts of 25 tables (including `sa_auth_sessions` and `sa_support_tickets`) and every company row are identical to before; no company has a GSTIN yet; the two Super Admin tables are untouched.

Usage: company sign-up now asks for an optional GSTIN (the company's GST number). It is stored on the company, so the Super Admin can verify it, and no two companies can register the same one.

What one row means (unchanged): one company using the platform. The new column holds that company's GSTIN, or NULL when none was given.

Added:
- `gstin` TEXT, nullable, no default. Stored upper-case without spaces; the application checks the 15-character format only.
- `uq_tenants_gstin`: UNIQUE index on `tenants (gstin) WHERE gstin IS NOT NULL` (partial), so many companies may have no GSTIN but two cannot share one.

Not changed: every other column, index and constraint of `tenants`; no row is rewritten (existing companies get NULL). No other table is touched, including `sa_*` and `alembic_version` beyond the normal version bump.

Rehearsal (throwaway PostgreSQL built at `b6f3a9d2e758` with two companies and a Super Admin session row): offline SQL shows only ADD COLUMN and CREATE UNIQUE INDEX; upgrade; the column is nullable text; existing companies unchanged with no GSTIN; a company with a GSTIN is accepted, the same GSTIN for another company is refused by the database, many companies with NULL are accepted; the Super Admin table and row untouched; downgrade removes the column and the index and leaves everything else as it was; upgrade again gives the same result. 22 checks pass.

Rollback: `alembic downgrade -1` (drops the index, then the column; any GSTINs entered are lost).

To apply to any other database: only with the user's explicit yes, `alembic upgrade head` in one transaction with a lock timeout, after checking the database name and that its version is `b6f3a9d2e758`, with row counts before and after.

## 7. sa_audit_log (Super Admin table; migration kept here, not ours)

Status: APPLIED to `voice_ai_db_develop` on 2026-11-25 at the user's explicit yes. Migration `c8d1f4a7e925`, revises `ad6555d6d681`. The file is copied byte for byte from `Voice-AI-Super-Admin/backend/alembic/versions`; do not edit it here.

Why it was needed: the Super Admin's "Generate password" call writes an audit row and commits. The table did not exist, so the commit failed and the call returned 500. The password update and the audit row share one transaction, so nothing was stored.

Applied: `alembic upgrade head` from `ad6555d6d681` in one transaction with a 15 second lock timeout, after checks of the database name, the version, the absence of the table and no transaction open longer than 60 seconds. Afterwards: version `c8d1f4a7e925`; the table has 0 rows and 3 indexes (primary key, tenant_id, created_at); row counts of 25 tables and every company row are unchanged; the other `sa_*` tables are untouched.

What one row means: one action the Super Admin took on a company (password generated, password regenerated, status changed). Never holds a password. Columns: `id` varchar(36) primary key; `actor_email` varchar(320); `action` varchar(32) with a check (`password_generated`, `password_regenerated`, `status_changed`); `tenant_id` varchar(36), no foreign key; `old_value`, `new_value` varchar(64) null; `created_at` bigint (epoch). Rollback: `alembic downgrade -1` (drops the table and its history).

Also noted: `b2b890864ec8` (contacts.pii_encrypted) and the two merge revisions came from the dev_subha branch and were already applied to this database before this repository had the files.

## 8. tenant_storage_settings and tenant_storage_consents (new tables, from dev_swapnanil)

Status: APPLIED to `voice_ai_db_develop` on 2026-11-25 at the user's explicit yes, `alembic upgrade head` from `c8d1f4a7e925` to `f4a9c2e7b153` in one transaction with a 15 second lock timeout. Migration `c5e8a1d3f742` (written on dev_swapnanil), revises `b30c2efd9711`. Merged into dev-parna on 2026-11-25. Revision `f4a9c2e7b153` joins it with `c8d1f4a7e925` and drops the default tenant on both tables (see Schema). It was not applied by its author; both revisions were applied here from dev-parna. Checked after: version `f4a9c2e7b153`; both tables exist with 0 rows; `tenant_id` is NOT NULL with no default on both; `tenants` 3, `users` 3, `agents` 124 rows unchanged.

Usage:
- Lets a company keep its Knowledge Base files (S3) and vectors (Pinecone) in its own accounts instead of the platform's managed ones. Set in Settings, Database Setup (Admin only).
- The consents table keeps the audit trail of the Admin accepting or withdrawing that choice.

What one row means:
- `tenant_storage_settings`: one company's storage choice. One row per tenant (unique).
- `tenant_storage_consents`: one accept or withdraw action by one Admin, with the wording shown.

Schema:
- `tenant_storage_settings`: `id` uuid PK; `tenant_id` uuid, required, FK to `tenants.id` RESTRICT, UNIQUE; `mode` text, default `managed`, check in (`managed`, `custom`); `aws_region`, `s3_bucket`, `pinecone_host`, `pinecone_index_name`, `pinecone_namespace` text, nullable; `secrets_enc` text, nullable (encrypted keys; never shown); `updated_by_user_id` uuid FK to `users.id` SET NULL; `created_at`, `updated_at` timestamptz default now(). Index on `tenant_id`.
- `tenant_storage_consents`: `id` uuid PK; `tenant_id` uuid required FK RESTRICT; `user_id` uuid FK to `users.id` SET NULL; `email` text; `action` text check in (`accepted`, `withdrawn`); `version`, `wording` text; `ip`, `user_agent` text nullable; `created_at` timestamptz default now(). Indexes on `tenant_id` and (`tenant_id`, `created_at`).
- `tenant_id` on both tables: `c5e8a1d3f742` created it with a server default of the old default tenant. `f4a9c2e7b153` drops that default (as item 4 did elsewhere). The column stays NOT NULL, so a save without a tenant fails. The code always sets it from the logged-in user's company.

Rollback: `alembic downgrade -1` on `f4a9c2e7b153` puts the default tenant back on both columns, no data change. Downgrading `c5e8a1d3f742` drops both tables (stored settings and consent history are lost).

## 9. password_reset_tokens (new table, self-service password reset)

Status: **APPLIED** to `voice_ai_db_develop` — `alembic upgrade head`, run by the user. Migration `4f02aafadd32`, revises `f4a9c2e7b153`. Checked after: `alembic_version` reads `4f02aafadd32`, `password_reset_tokens` exists.

Why it was needed: self-service password reset (dev_related_docs/security-checklist.md) — until now the only way to reset a password was an Admin setting one directly (`POST /api/users/{id}/password`).

What one row means: one issued reset link. `used_at` set the moment it is redeemed (or superseded by a newer request for the same user) — a row is never deleted, so the table is also a complete history of reset attempts per user.

Schema: `id` uuid PK; `user_id` uuid, required, FK to `users.id` CASCADE; `token_hash` text, required, UNIQUE (SHA-256 of the raw token — only the hash is ever stored, same reasoning as an API key); `expires_at` timestamptz, required; `used_at` timestamptz, nullable; `created_at` timestamptz default now(). Indexes on `token_hash` (unique) and `user_id`.

Rollback: `alembic downgrade -1` drops the table; no other table is affected.

## 10. sa_tenant_page_access (Super Admin table; migration kept here, READ by this application)

Status: APPLIED to `voice_ai_db_develop` by the Super Admin backend (live version `8d3b6f1a4c27` on 2026-11-26, revises `4f02aafadd32`). This repository holds a copy of the migration file, byte for byte; do not edit it. No database change is made from here.

What one row means: the platform (the Super Admin application) switched one page on for one company, at `view` or `edit`. No row means the company does not have the page: nobody in it can open it, the Admin included. A page row stands for all of its sub-pages. Columns: `id` uuid primary key; `tenant_id` uuid, FK to `tenants.id` (ON DELETE CASCADE); `page_id` uuid, FK to `pages.id` (ON DELETE RESTRICT); `level` text, `view` or `edit` (check), default `edit`; `granted_by` varchar(320) null; `created_at`, `updated_at`. Unique (`tenant_id`, `page_id`); index on `tenant_id`. The same migration adds `sa_audit_log.snapshot` (JSONB, null) and lets `sa_audit_log.action` also be `page_enabled` or `page_disabled`.

Usage in this application: `app/services/access.py::company_levels` READS it (model `TenantPageAccess`) to cap what the Admin and every User can open (PRD 3.73). This application never inserts, updates or deletes a row. It is the only `sa_` table with a model here; `alembic/env.py` still ignores `sa_*` for autogenerate.

Live data seen on 2026-11-26 (read only): 29 rows. Intime IT Services 15 pages, intime-dev 14; ABC, dev-tenant and CORS Debug Test Co 0, so their people see "Access not granted" until the Super Admin switches pages on.

## 11. sa_audit_log: LLM registry hard-delete actions (Super Admin table; migration kept here, not ours)

Status: APPLIED to `voice_ai_db_develop` by the Super Admin backend before this repository had the file. Migration `d3e7b1f5a924`, revises `c9a4e2d7f136`. The file is copied byte for byte from `Voice-AI-Super-Admin/backend/alembic/versions`; do not edit it here.

Found missing here on 2026-11-27: the dev backend container (`dev_intime_voice_ai_bcontainer`) crash-looped on startup with `alembic.util.messaging: Can't locate revision identified by 'd3e7b1f5a924'` — `voice_ai_db_develop`'s `alembic_version` was already stamped at this revision by the Super Admin backend, but this repository's migration chain had never been given the file, so `alembic upgrade head` failed before the API could ever start. Added here from a teammate's copy so the chain is complete again; no change was made to `voice_ai_db_develop` itself (it was already at this revision).

What it does: the Super Admin can now hard-delete an LLM provider (and its models/allocations); `sa_audit_log.action`'s check constraint is widened to also allow `llm_provider_deleted`, `llm_model_deleted`, `llm_alloc_deleted`. Additive only — no column, table or SaaS-side schema changes.

Rollback: `alembic downgrade -1` (deletes any rows with the three new actions first, since the old check would otherwise reject them on the way back down).

Also noted: `b3f9d1a7c852` (sa_llm_registry: sa_llm_providers, sa_llm_models, sa_tenant_llm_allocations) and `c9a4e2d7f136` (sa_llm_key_status) came from the Super Admin backend the same way and are already in `alembic/versions` here, but have no entry above this one — [TO CONFIRM] with whoever added them whether that was an oversight.


## 12. sa_kb_details (Super Admin table; migration kept here, not ours)

Status: BUILT. Migration `a4f1c8e2b937`, revises `cdf0c95d9de3`. Copied here unchanged from the Super Admin backend so the shared chain stays linear (see section 5). Applied status on each database: [TO CONFIRM].

Usage: the Super Admin sets the Knowledge Base access and upload limits of each company (Agent Config > Knowledge Base).

What one row means: one company's Knowledge Base settings. No row means "disabled, with the defaults".

Schema:
- `tenant_id` UUID, primary key (`pk_sa_kb_details`), foreign key to `tenants.id` ON DELETE RESTRICT.
- `max_file_size_mb` integer, default 20, check 5 to 25.
- `max_number_of_files` integer, default 10, check 5 to 15.
- `status` varchar, default `'disabled'`, check `'enabled'` or `'disabled'`.
- `created_at`, `updated_at` timestamptz, default now().

Also: `ck_sa_audit_log_action` allows three new actions: `kb_alloc_enabled`, `kb_alloc_disabled`, `kb_alloc_limits`.

Read by the tenant app since 2026-12-11 (read only, no schema change here): `enabled` lets the company set up a Knowledge Base within `max_file_size_mb` per file and `max_number_of_files` documents in total; `disabled` or no row means it may not. See PRD 3.95. On a database without this table the app enforces nothing.

Rollback: `alembic downgrade -1` drops the table (limits are lost) and restores the old action check as NOT VALID, so audit rows already written stay.

## 13. sa_llm_providers.token_limit (Super Admin table, changed; migration kept here, not ours)

Status: BUILT. Migration `q9c4e6a8b730`, revises `p8b3d5f7a621`. Applied status on each database: [TO CONFIRM].

Usage: one token limit per LLM provider, set in Settings, shared by all the provider's models. All companies together cannot be given more than it.

Added:
- `sa_llm_providers.token_limit` bigint, nullable. NULL means no limit is set, and then no company can be given tokens from that provider. Check `ck_sa_llm_providers_token_limit`: NULL or 0 or more.
- `ck_sa_audit_log_action` allows `llm_balance_updated`. The migration reads the current allowed actions from the database and adds this one.

Rollback: `alembic downgrade -1`. It switches the audit table's user triggers off for one delete of `llm_balance_updated` rows, switches them on again, removes the action from the check and drops the column. The limits are lost. This needs the table owner.

## 14. Merge revision r1d7f3a9c850 (no table change)

Status: BUILT. Migration `r1d7f3a9c850`, revises `a4f1c8e2b937` and `q9c4e6a8b730`. Applied status on each database: [TO CONFIRM].

Why: the two parents both widen `ck_sa_audit_log_action`. On a fresh database, the first parent's fixed list would remove the second parent's action. This merge adds any missing action. On a database where the check is already complete, it changes nothing. It changes no table and no row. Downgrade does nothing.

## 15. sa_profile (new table; Super Admin table, migration kept here, not ours)

Status: BUILT. Migration `q9c4e6a8b732`, revises `r1d7f3a9c850`. Applied status on each database: [TO CONFIRM].

Usage: the Super Admin's own profile details.

What one row means: one Super Admin.

Schema: `email` varchar(320) primary key; `full_name` varchar(100); `phone_number` varchar(30); `role` varchar(50); `org_name` varchar(100); `org_id` varchar(30); `account_created_on` date. All except `email` are not null.

Data written by the migration: one row for the address in the `SUPERADMIN_EMAIL` environment variable (full name Super Admin, role Super Admin, org InTime, org id INT, created today). If the variable is empty, no row is written. The phone number in that row is a sample number [TO CONFIRM: replace with the real one].

Rollback: `alembic downgrade -1` drops the table and its row.

## 16. sa_auth_sessions: user_agent and ip_address (Super Admin table, changed; migration kept here, not ours)

Status: BUILT. Migration `s3f9b5d7c041`, revises `q9c4e6a8b732`. Applied status on each database: [TO CONFIRM].

Usage: the Profile screen shows the real browser and address of each sign-in under Active Sessions.

Added: `user_agent` varchar(300), nullable; `ip_address` varchar(45), nullable (IPv4 or IPv6). Existing sessions keep NULL and show as "Unknown device".

Rollback: `alembic downgrade -1` drops the two columns.

## 17. sa_support_tickets rebuilt (Super Admin table; migration kept here, not ours)

Status: BUILT. Migration `s2e8b4d6f071`, revises `s3f9b5d7c041`. Its child is `t5b1d7f9a263` (section 18). Applied status on each database: [TO CONFIRM].

Usage: support tickets raised by company admins. The old table from section 5 was never used by any API. This migration DROPS it and creates it again.

Safety: the upgrade stops with an error when the old table holds any row, so nothing is lost by accident. Check the row count on the target database before running it.

What one row means: one support ticket.

Schema:
- `ticket_id` varchar(20), primary key, default `'HH-' + 4 or more digits` from sequence `sa_support_ticket_seq`. Check `^HH-[0-9]{4,}$`.
- `tenant_id` UUID, foreign key to `tenants.id` ON DELETE RESTRICT.
- `title` varchar(200); `description` text.
- `status` varchar(32), default `'open'`; allowed `open`, `in-progress`, `resolved`.
- `priority` varchar(16), default `'medium'`; allowed `high`, `medium`, `low`.
- `date_created` timestamptz, default now().
- `live_chat` JSONB, nullable. Only the text of each message is encrypted (AES-256-GCM).
- `attachment_details` JSONB, nullable. The S3 folder name and the encrypted object key of each file.
- `remarks` text, nullable.
- Indexes on `tenant_id`, `status`, `date_created`.

Also: `ck_sa_audit_log_action` allows four new actions: `ticket_status_changed`, `ticket_priority_changed`, `ticket_chat_sent`, `ticket_remark_added`.

Rollback: `alembic downgrade -1` drops the new table and sequence (tickets are lost), recreates the old empty table and restores the old action check as NOT VALID.

## 18. sa_tenant_agent_config (new table; Super Admin table, migration kept here, not ours)

Status: BUILT. Migration `t5b1d7f9a263`, revises `s2e8b4d6f071`. A second line starts at the same revision (`t3a9c1e5b742` then `u4b0d2f6c853`, sections 19 and 20); `v6c2e8a0d374` (section 21) merges the two and is the single head of the chain. Applied status on each database: [TO CONFIRM]. The Super Admin application shares this database and the `alembic_version` table, so its migration is kept here unchanged to keep one chain; this application does not read or write the table.

Usage: the Agent Config limits the Super Admin sets for each tenant in Studio Controls > Agent Config.

What one row means: one tenant. No row means the defaults.

Schema:
- `tenant_id` UUID, primary key, foreign key to `tenants.id` ON DELETE RESTRICT.
- `max_agents` integer, default 10, check 1 to 100: the most agents the tenant's admin can create.
- `max_versions_per_agent` integer, default 5, check 1 to 50: the most versions one agent can have.
- `created_at`, `updated_at` timestamptz, default now().

Also: `ck_sa_audit_log_action` allows one new action, `agent_alloc_limits` (read from the live constraint, so no earlier action is lost).

Additive only. No SaaS table is changed. Read-only display since 2026-12-03 (`services/ai_preferences.py`). ENFORCED by this application since 2026-12-14 (`services/agent_limits.py`, section 33): no row means the defaults 10 and 5.

Rollback: `alembic downgrade -1` drops the table (the limits are lost) and puts the old action check back as NOT VALID, so audit rows already written with `agent_alloc_limits` stay.

## 19. Support tickets: additive changes to OUR ticket tables (migration from the Super Admin backend, kept here unchanged)

Status: BUILT. Migration `t3a9c1e5b742`, revises `s2e8b4d6f071`. APPLIED to `voice_ai_db_develop` on 2026-12-03 (index row, with the checks made before and after). Other databases: [TO CONFIRM].

Usage: the Super Admin now reads and answers the tickets that the tenant admin app raises in `support_tickets` and its three child tables (created by `d7a3b9e5c120`). This revision only adds; nothing is dropped.

Added:
- `support_tickets`: `deleted_at` timestamptz null (soft delete); `last_message_at` timestamptz null (time of the last message that is not an internal note); unique `uq_support_tickets_id_tenant` on (`id`, `tenant_id`); trigger `trg_support_tickets_touch` (BEFORE UPDATE, function `sa_support_touch_updated_at()`) sets `updated_at` on every update.
- `support_ticket_comments`: `sender_type` varchar(16), default `'tenant'`, allowed `tenant` or `support`; `author_user_id` UUID null, foreign key to `users.id` ON DELETE SET NULL; foreign key (`ticket_id`, `tenant_id`) to the ticket ON DELETE CASCADE; trigger `trg_support_ticket_comments_bump` (AFTER INSERT, function `sa_support_comment_bump()`) sets `support_tickets.last_message_at` for a comment that is not an internal note.
- `support_ticket_attachments`: foreign key (`ticket_id`, `tenant_id`) to the ticket ON DELETE CASCADE.
- `support_ticket_events`: `actor_type` varchar(16), default `'tenant'`, allowed `tenant` or `support`; foreign key (`ticket_id`, `tenant_id`) to the ticket ON DELETE CASCADE.

Risk to check before running on a database: the new (`ticket_id`, `tenant_id`) foreign keys fail if any existing comment, attachment or event has a `tenant_id` that differs from its ticket's [TO CONFIRM against live data].

Rollback: `alembic downgrade -1` drops the constraints, triggers, functions and columns it added.

## 20. sa_support_tickets becomes the Super Admin overlay on an admin ticket (Super Admin table, changed; migration kept here, not ours)

Status: BUILT. Migration `u4b0d2f6c853`, revises `t3a9c1e5b742`. APPLIED to `voice_ai_db_develop` on 2026-12-03 (index row; `sa_support_tickets` held 0 rows). Other databases: [TO CONFIRM].

Usage: the ticket itself lives in the admin tables (section 19). `sa_support_tickets` now holds only what the tenant must never see: one row per admin ticket.

Safety: the upgrade stops with an error when `sa_support_tickets` holds any row (old shape, cannot be mapped). This is the one revision that loses data on downgrade: take a backup first.

Dropped columns: `ticket_id` (and sequence `sa_support_ticket_seq`), `title`, `description`, `status`, `priority`, `date_created`, `live_chat`, `attachment_details`; their indexes and check constraints and the old primary key go too.

Now: `support_ticket_id` UUID primary key (the admin ticket); `tenant_id` kept, with a foreign key (`support_ticket_id`, `tenant_id`) to `support_tickets` ON DELETE RESTRICT; `remarks` kept; `sa_assigned_to` varchar(320) null; `first_response_at` timestamptz null; `created_at`, `updated_at` timestamptz default now().

Rollback: `alembic downgrade -1` rebuilds the old shape (also refuses when the table holds rows).

## 21. Merge of the Agent Config revision and the support overlay line (Super Admin merge; migration kept here, not ours)

Status: BUILT. Migration `v6c2e8a0d374`, revises `t5b1d7f9a263` and `u4b0d2f6c853`. This is the single head of the chain. The shared database already records it (found on 2026-12-03 from the backend start-up error "Can't locate revision identified by 'v6c2e8a0d374'"). Source: branch `dev_sourin` of the Super Admin repository, copied byte for byte.

Why: `t5b1d7f9a263` and the line `t3a9c1e5b742` then `u4b0d2f6c853` both start at `s2e8b4d6f071`. With two heads `alembic upgrade head` refuses to run ("Multiple head revisions are present"). The backend container starts with `alembic upgrade head && uvicorn ...`, so a repository that does not hold the revision the database records cannot start: nginx answered 502.

It changes no table, no row and no constraint. Upgrade and downgrade do nothing.

History: on 2026-12-03 a merge of our own (`v5d2f4b8e176`) was pushed to `dev-parna` and `DEV-FINAL` before this file was found. It was removed the same day. No database ran it: the backend stopped on the missing `v6c2e8a0d374` before alembic could apply anything.

## 22. call_usage and call_usage_items: stored per-call consumption (new tables), plus two new nullable columns

Status: BUILT. Migration `w7d3f9b1c485`, revises `v6c2e8a0d374` (the single head before it). Code and tests pass. The migration SQL was generated in offline mode and reviewed. Deployed to dev by the `DEV-FINAL` push (`b34e1f9`, fixed by `aa0b780`), which runs `alembic upgrade head` when the container starts; the user reported it working on dev on 2026-12-04 [exact apply time and `alembic current` output TO CONFIRM]. Other databases: not applied. Rows are written for every call, whatever `CONSUMPTION_LOGGING_ENABLED` says (that switch controls the log lines only).

Usage:
- Keeps what each call consumed on LLM, STT and TTS so it can be queried per tenant, user, agent and contact. It stores the same numbers the `CALL_USAGE_*` log lines show (PRD.md 3.74), taken from LiveKit's own usage reports.
- Raw units only: tokens, characters, seconds. No price and no credit is stored. The numbers are what LiveKit reported, so a provider may bill more (failed and cancelled requests).
- Real calls and browser test calls are both stored. A test call has no Calls row, so its `call_id` is empty.
- No contact name or phone, no transcript, no prompt and no key is stored. Nothing here needs encryption. The contact is only an id.
- Written for every call, whatever `CONSUMPTION_LOGGING_ENABLED` says (that switch controls the log lines only). Written once at call end, in a worker thread, after the call is finalized. A failed save is logged (`CALL_USAGE_SAVE_FAILED`) and never touches the call. A worker killed mid-call loses that call's row.

### 22a. call_usage (new table)

What one row means: one call, real or test. Who started it, which agent and contact, when, and what the agent was set to use. It holds no usage numbers (those are in the items).

Example: Ravi, from Acme Loans, places a call to Meena with the agent "Loan Reminder": tenant Acme Loans, user_id Ravi, started_by `user`, contact Meena, direction `outbound`.

| Column | Type | Rules | Meaning |
|---|---|---|---|
| id | UUID | primary key, no default | The id the logs print as `call=...`. For a real call it equals `calls.id`. A test call has no Calls row, so this is its own id |
| tenant_id | UUID | NOT NULL, FK tenants ON DELETE RESTRICT, indexed | The company |
| user_id | UUID | FK users ON DELETE SET NULL, indexed | The logged-in person who started the call. Empty for inbound calls and when no person is known |
| started_by | VARCHAR | NOT NULL, check: `user`, `external_user`, `system` | `user`: a logged-in person. `external_user`: an inbound caller, or a visitor on the public demo. `system`: no person known (an API key, or a row from before the creator was saved) |
| call_id | UUID | FK calls ON DELETE SET NULL, indexed | The Calls page row. Empty for a test call |
| contact_id | UUID | FK contacts ON DELETE SET NULL | Who was called. Id only |
| agent_id | UUID | FK agents ON DELETE SET NULL, indexed | Which agent |
| is_test | BOOLEAN | NOT NULL, default false | Browser test call or real call |
| direction | VARCHAR | NOT NULL, check: `inbound`, `outbound`, `test` | |
| started_at, ended_at | TIMESTAMPTZ | started_at NOT NULL | When the call began and when the worker finished it |
| duration_sec | INTEGER | | ended_at minus started_at |
| llm_primary, llm_fallback, stt_primary, stt_fallback, tts_primary, tts_fallback | VARCHAR | | What the agent was set to use when the call began (the configured ids) |
| crosscheck_match | BOOLEAN | | Our totals equalled LiveKit's own running totals. Empty when that total was not available |
| created_at | TIMESTAMPTZ | default now() | When the row was written |

- Index (tenant_id, started_at) for "this tenant, this month".
- Who is `user_id`: test call, the person who pressed Test (the public demo has none). Manual and Bulk calls, the person who placed them. Campaign calls, the campaign creator. Scheduled calls, the person who scheduled them. Inbound calls, nobody.

### 22b. call_usage_items (new table)

What one row means: one service, provider and model used in one call, with its totals. A call that fell back to a second LLM has two LLM rows.

Example: `service=llm provider=OpenAI model=gpt-4o role=primary requests=8 input_tokens=14200 output_tokens=610`.

| Column | Type | Rules | Meaning |
|---|---|---|---|
| id | UUID | primary key, default gen_random_uuid() | |
| tenant_id | UUID | NOT NULL, FK tenants ON DELETE RESTRICT, indexed | Copied from the call, so tenant totals need no join |
| call_usage_id | UUID | NOT NULL, FK call_usage ON DELETE CASCADE, indexed | The call |
| service | VARCHAR | NOT NULL, check: `llm`, `stt`, `tts` | |
| provider, model | VARCHAR | NOT NULL | Who actually served the requests, as LiveKit's report names them |
| role | VARCHAR | NOT NULL, default `other`, check: `primary`, `fallback`, `other` | Best effort: matched against the instances the agent's session was built with. `other` when it matches neither (a router, an unknown name) [TO CONFIRM with a live fallback call] |
| requests, cancelled | INTEGER | NOT NULL, default 0 | Reports counted, and how many were cancelled |
| input_tokens, output_tokens | INTEGER | | LLM tokens. For STT and TTS only when the plugin reports them |
| cached_tokens, cache_creation_tokens, reasoning_tokens | INTEGER | | LLM only. Part of the input served from the provider cache, cache writes, reasoning tokens |
| audio_seconds | DOUBLE PRECISION | | STT audio sent or processed, and TTS audio made |
| characters | INTEGER | | TTS only |
| created_at | TIMESTAMPTZ | default now() | When the row was written, so "tenant, this month" needs no join |

- Unique (call_usage_id, service, provider, model).
- Index (tenant_id, created_at).
- Empty means "not reported", never zero. For LLM, a `0` can still mean "not reported" for some providers (see PRD.md 3.74).
- `started_by` is not copied here. "Tokens used by external users" joins to call_usage.

### 22c. Two new nullable columns on existing tables

| Table.column | Type | Rules | Meaning |
|---|---|---|---|
| calls.placed_by_user_id | UUID | nullable, FK users ON DELETE SET NULL (fk_calls_placed_by_user) | The logged-in person who placed an outbound call. Empty for inbound calls, API-key calls and rows from before this column. Read by the voice worker for call_usage.user_id |
| scheduled_calls.scheduled_by_user_id | UUID | nullable, FK users ON DELETE SET NULL (fk_scheduled_calls_scheduled_by_user) | The logged-in person who scheduled or bulk-queued the call. Copied to calls.placed_by_user_id when the scheduler places it |

Why not `created_by_user_id`: that name is reserved for the assignable root tables (`tests/test_tenant_schema.py` enforces it) and the tenant guard fills it in automatically. These two columns are filled explicitly. They do not change who may see a call.

Existing rows keep NULL. Calls that come from rows older than this change therefore show `started_by = system` once their usage is stored.

Rollback: `alembic downgrade -1` drops both tables and both columns. The stored usage is lost: take a backup first if it matters. No other table or row changes.

## 23. sa_access_items and sa_tenant_access_caps (Super Admin tables; migrations kept here, READ by this application)

Status: the tables exist on the shared database (read-only check on 2026-12-05: 26 active rows in `sa_access_items`, 10 rows in `sa_tenant_access_caps` for one company). The Super Admin backend owns them. This repository holds byte for byte copies of its migrations: `8121b65dfe16` (tenant AI defaults, section 24), `y9f5b1d3e607` (the two tables and the 11 first items) and `z0a6c2e4f718` (15 more items). Chain here: `w7d3f9b1c485`, `8121b65dfe16`, `y9f5b1d3e607`, `z0a6c2e4f718` (one head). Do not edit these files. No database change is made from here.

What one row of `sa_access_items` means: one tab or one button of a sub-page that the Super Admin can set to View for a company. Columns: `id`, `key` (unique, for example `agent_studio.tools.action.new_tool`), `name`, `kind` (`tab` or `action`), `sub_page_id` (FK to `sub_pages.id`), `sort_order`, `is_active` (false = retired, ignored here), `created_at`. No `tenant_id`: shared by every company. The 26 keys are the 8 tabs and 3 buttons of Agents plus 15 more buttons (New Agent, Edit name and category, Delete agent; New tool, Edit tool, Delete tool, Test tool; New collection, Delete collection, Upload documents, Delete documents; New scenario, Build scenario, Delete scenario, Run suite).

What one row of `sa_tenant_access_caps` means: the Super Admin lowered one sub-page (`sub_page_id`) or one item (`item_id`), exactly one of the two, to View for one company (`tenant_id`). A row means View. No row means Edit. `level` is always `view`. Unique (`tenant_id`, `sub_page_id`) and (`tenant_id`, `item_id`).

Usage here: `app/services/access.py::company_caps` reads both tables (models `AccessItem`, `TenantAccessCap`) once per request. The lowest level on the chain page, sub-page, item applies, to the Admin and to every User. This application never inserts, updates or deletes a row. If the tables are missing, everything runs at Edit and one warning (`ACCESS_CAPS_TABLES_MISSING`) is logged.

Found on 2026-12-05 (read only): the shared database's `alembic_version` is `x8e4a0c2d596f`. That file is now in this repository too (`x8e4a0c2d596f_drop_tenant_ai_defaults.py`, same bytes as the Super Admin copy, parent `z0a6c2e4f718`), so the chain has one head again: `w7d3f9b1c485`, `8121b65dfe16`, `y9f5b1d3e607`, `z0a6c2e4f718`, `x8e4a0c2d596f`. It drops the empty `tenant_ai_defaults` table (section 24). The database is recorded at the head, so `alembic upgrade head` from here should do nothing on it (expected from how Alembic reads a chain; not run, because nothing is run against the shared database from this repository). [TO CONFIRM] on a copy of the database before anyone relies on it.

Grants (checked 2026-12-05): the role this application connects with has SELECT on `sa_tenant_page_access`, `sa_access_items` and `sa_tenant_access_caps`. It also has INSERT, UPDATE and DELETE on `sa_tenant_access_caps`, which this application does not need. Not changed.

Rollback of the code: revert the commit. Rollback of the migrations is the Super Admin's: `alembic downgrade -1` on `z0a6c2e4f718` deletes its 15 rows; on `y9f5b1d3e607` it drops both tables.

## 24. tenant_ai_defaults (migration `8121b65dfe16` copied here from the Super Admin repository; the table is not used by the code of this branch)

Status: file copied byte for byte so the chain has one head. It creates `tenant_ai_defaults` (the LLM, STT and TTS default an Admin chose in Settings, Model and AI Preferences), parent `w7d3f9b1c485`. Nothing in this branch reads or writes the table. Later revision `x8e4a0c2d596f` (added to this repository on 2026-12-05) drops the table and its index; it held 0 rows on the develop database. Downgrade of that revision creates it again, empty.

Applied: `voice_ai_db_develop` (0 rows, 2026-12-04), then dropped by `x8e4a0c2d596f` on 2026-12-05. Checked before the drop: database version `z0a6c2e4f718`, 0 rows in the table, 0 long transactions. Checked after: version `x8e4a0c2d596f`, table gone, row counts of tenants (6), users (6), agents (124), `sa_tenant_llm_allocations` (12) and `sa_tenant_agent_config` (4) unchanged. Lock timeout 15 seconds, one transaction, no snapshot taken (table was empty). Undo: `alembic downgrade -1` recreates the empty table. Other databases: not applied.

## 25. support_tickets CHECK constraints (migration `y9f5b1d3e847`)

Status: adds three `NOT VALID` → validated CHECK constraints to `support_tickets` (`category`, `priority`, `status`), restricting each to the same words the API already enforces (`app/schemas/support_ticket.py`). Shared with the Super Admin app (docs/support-tickets-contract.md, rule 6); only the agreed status/priority words are written from here. Revises `x8e4a0c2d596f`. Rollback: `alembic downgrade -1` drops the three constraints, no data change either direction.

## 26. knowledge_bases recycle bin: deleted_at, purged_at (migration `k3f8a2c9d716`)

Status: BUILT, migration kept here; applied to `voice_ai_db_develop` on 2026-12-07 (`alembic upgrade k3f8a2c9d716`, run directly since the chain had a sibling fork at the time; the database's `alembic_version` now reads `k3f8a2c9d716`).

Usage: a two-layer soft delete for the Knowledge Base page's recycle bin (`app/routers/knowledge.py`). Deleting a collection sets `deleted_at` (moves it to the recycle bin, still fully restorable); deleting it again from the recycle bin sets `purged_at` (gone from the tenant's own view, but the row, its documents and its Pinecone vectors are left untouched for a future Super Admin restore screen). Both columns nullable timestamptz, no default. Revises `y9f5b1d3e847`. Rollback: `alembic downgrade -1` drops both columns.

## 27. leads (CRM cards), lead_activities, and automatic follow-up on campaigns (migration `e4c9a7b1d205`, from dev_swapnanil)

Status: BUILT, migration kept here; applied status [TO CONFIRM]. Originally writen against an older point in the chain (`d7b3f9a2c418`, do-not-call numbers); rebased onto `k3f8a2c9d716` while merging dev_swapnanil into dev_subha on 2026-12-07, since nothing in it depends on anything created between those two revisions.

Usage: two new tables (`leads`, `lead_activities`, `app/models/lead.py`) backing the Leads page (`app/routers/leads.py`), plus `campaigns.auto_follow_up` / `follow_up_delay_hours` / `max_follow_ups` for automatic follow-up calls (off by default). On upgrade, every call already scored hot/warm/cold is copied into one lead per person (idempotent, `ON CONFLICT DO NOTHING`); nothing existing is changed. Revises `k3f8a2c9d716`. Rollback: `alembic downgrade -1` drops the two tables and the three columns.

## 28. tools.deleted_at and tools.removed_at (migration `a1b7d3f9c024`, from dev-parna)

Usage. A tool is never deleted from the database. Delete on an active tool moves it to the Deleted tools view (`deleted_at` set). Delete in that view removes it from the company and its users (`removed_at` set); the row stays. Only the Super Admin application gives a removed tool back.

What a row means:
- Active: `deleted_at` NULL and `removed_at` NULL.
- In Deleted tools: `deleted_at` set, `removed_at` NULL. The company can restore it (`deleted_at` back to NULL).
- Removed: `removed_at` set (and `deleted_at` set). Hidden everywhere in the tenant application. For the later Super Admin restore: set both columns to NULL.

Schema:
- `tools.deleted_at` timestamptz, nullable, no default.
- `tools.removed_at` timestamptz, nullable, no default.
No index (the lists filter inside one company, which is already indexed by `ix_tools_tenant_id`). Every existing row stays Active, and the previous code keeps working with the columns present.

Originally written with parent `k3f8a2c9d716` directly (chain: `x8e4a0c2d596f`, `y9f5b1d3e847`, `k3f8a2c9d716`, `a1b7d3f9c024`). Rebased onto `e4c9a7b1d205` (section 27) while merging dev-parna into dev_subha on 2026-12-07, since dev_swapnanil's leads migration had meanwhile landed between them too. Chain now: `x8e4a0c2d596f`, `y9f5b1d3e847`, `k3f8a2c9d716`, `e4c9a7b1d205`, `a1b7d3f9c024` (single head). The new code selects both columns, so they must exist on every database that runs it; the file uses `ADD COLUMN IF NOT EXISTS` and `DROP COLUMN IF EXISTS`, so re-running it where the columns were already added by hand is safe. Applied on `voice_ai_db_develop` on 2026-12-07, with the user's approval: the `upgrade()` of the file was run in one transaction through Alembic's operations, without touching `alembic_version` (it stayed `y9f5b1d3e847` at the time). That database's `alembic_version` should be brought up to the new head (`a1b7d3f9c024`) the next time `alembic upgrade head` is run there — safe, because both this file and section 26's are idempotent. Other databases: [TO CONFIRM].

Rollback: `alembic downgrade -1` drops both columns. Tools that were in Deleted tools or removed would then look Active again, so the Super Admin should handle those rows first.

## 29. user_consents renamed consents; tenant_id and four retention columns (migration `b2c8e4a1d935`, from dev-parna)

Status: BUILT. Applied to `voice_ai_db_develop` on 2026-12-09 with the user's approval (`alembic upgrade b2c8e4a1d935`, lock timeout 15 seconds, one transaction). Checked before: version `a1b7d3f9c024`, 4 rows, none without a tenant, no foreign keys into the table, no locks on it (4 idle application connections, about 20 hours old, left alone). Checked after: version `b2c8e4a1d935`, `user_consents` gone, `consents` has 4 rows, all with `tenant_id` matching their user, the four retention fields NULL on all rows, tenants (6), users (6) and agents (124) unchanged. Other databases: not applied. Revises `a1b7d3f9c024`. The Super Admin team confirmed (2026-12-09) that their application does not read `user_consents`.

Usage. The agreement history table is renamed `consents` and now also holds the company's Retention setting (Settings > Personalization). Retention decides, for the whole company, whether a tool or knowledge base purged from the recycle bin is kept so the Super Admin application can restore it (box on) or deleted for good (box off). The agreement logic is unchanged.

What a row means:
- An agreement row (as before): one accept or withdraw by one user, append-only. The four retention fields are NULL on it until a setting is saved.
- Retention values are written onto the newest agreement row of every Admin of the company (an UPDATE, never a new row). The company's current value of a flag is the one on the row with the newest `<flag>_updated_at`. NULL everywhere means off.
- Super Admin restore rule: restorable when the flag is on AND `tools.removed_at` / `knowledge_bases.purged_at` is at or after `<flag>_updated_at`.

Schema changes:
- Table renamed `user_consents` to `consents`. Primary key, foreign key, check constraint (`ck_consents_action`) and index (`ix_consents_user_created`) renamed to match.
- `tenant_id` uuid, filled with `UPDATE consents SET tenant_id = users.tenant_id FROM users WHERE users.id = consents.user_id`, then NOT NULL, FK `consents_tenant_id_fkey` to `tenants` (RESTRICT), index `ix_consents_tenant_id`.
- `tools_consent` boolean, nullable.
- `kb_consent` boolean, nullable.
- `tools_consent_updated_at` timestamptz, nullable.
- `kb_consent_updated_at` timestamptz, nullable.

Facts checked read only on `voice_ai_db_develop` (2026-12-09): 4 rows in `user_consents`, every user has a tenant, nothing references the table.

Idempotent: every step checks before it acts, so a second run changes nothing. Rollback: `alembic downgrade -1` drops the four columns, `tenant_id` and its index and FK, and renames the table and its objects back. Retention settings would be lost; purged rows already deleted for good cannot come back. Other databases: [TO CONFIRM].

## 30. consents.tools_consent_proof and consents.kb_consent_proof (migration `c3d9f5b2e146`, from dev-parna)

Status: BUILT. Applied to `voice_ai_db_develop` on 2026-12-09 with the user's approval (`alembic upgrade c3d9f5b2e146`, lock timeout 15 seconds, one transaction). Checked before: version `b2c8e4a1d935`, no proof columns, 4 consent rows. Checked after: version `c3d9f5b2e146`, both columns present (json, nullable), 4 rows, no proof values set, retention values unchanged, tenants (6), users (6) and agents (124) unchanged. Other databases: not applied. Revises `b2c8e4a1d935` (section 29).

Usage. The proof of who gave or withdrew each Retention box's consent (Settings > Personalization). Written together with the flag, by UPDATE onto the same rows (the newest consent row of every Admin of the company), never as a new row, so the agreement logic is untouched. Latest proof per box only. The full history will come from the application audit log, to be built.

What a value means (json, NULL until a box is saved):
- Granted: `{"state": "granted", "at", "email", "userId", "organisationName", "designation", "version", "ip", "userAgent"}`. `version` is the wording of the consent form (`RETENTION_CONSENT_VERSION`). `ip` and `userAgent` are taken from the request.
- Revoked (after an uncheck): `{"state": "revoked", "at", "email", "userId", "itemsDeleted"}`.
- NULL: never set, or the first explicit "off" (no consent was given).

Schema:
- `consents.tools_consent_proof` json, nullable, no default.
- `consents.kb_consent_proof` json, nullable, no default.

Idempotent (`ADD COLUMN IF NOT EXISTS`, `DROP COLUMN IF EXISTS`). Code deployed before this migration: the Retention card shows "not available" and a purge keeps the row, because the retention read fails safely. Rollback: `alembic downgrade -1` drops both columns; the proof saved meanwhile is lost with them.


## 31. app_audit_log: the application audit log (migration `d4e0a6c3f257`, from dev-parna)

Status: BUILT. Applied to `voice_ai_db_develop` on 2026-12-09 with the user's approval (`alembic upgrade d4e0a6c3f257`, lock timeout 15 seconds). Checked before: version `c3d9f5b2e146`, no table, tenants 6, users 7, agents 124. Checked after: version `d4e0a6c3f257`, table present, same counts. Before applying, the SQL was syntax-checked with pglast and run inside one rolled-back transaction (26 checks). After applying, two real test rows (failed sign-ins of a person who does not exist, no company) were written through the real app: seq 1 and 2 of the no-company chain, linked, `app_audit_verify(null)` ok. They are permanent (append-only). Other databases: not applied. Revises `c3d9f5b2e146` (section 30).

Usage. What happened in this application, by whom, for which company, from where, and whether it worked (ISO/IEC 27002:2022 control 8.15). Built like the Super Admin's `sa_audit_log` (same hashing technique, append-only, tamper-evident), but with ONE HASH CHAIN PER COMPANY so companies never wait for each other. Rows with no company (a failed sign-in by an unknown person) form one chain of their own. The old `api_audit_log` was untouched by the migration. Since phase 4 (2026-12-10, no migration) its writers write here instead and `api_audit_log` is frozen: no new rows, nothing dropped, old rows still read by the Developers screens.

What a row means: one event. Written by `app/services/audit.py`: `record()` in the caller's transaction for changes (the change and its row commit together; if the insert fails the change fails), `record_separately()` in its own commit for refusals and sign-ins (never changes the answer), and a middleware that adds one generic row (`api.post`, `api.put`, `api.patch`, `api.delete`) for a change by a signed-in person when no router wrote its own row. Reads (GET) are not logged. Token refresh is not logged. Public API (`/api/v1`) requests and MCP tool calls are written by `services/api_keys.py::write_audit` (phase 4): `api.call` (actor_type api_key, route template in `route`) and `mcp.<tool>` (actor_type mcp), in a savepoint so they never fail the request. Status ok, denied, error map to outcome success, refused, failure.

Schema (no foreign keys, so the log outlives any company, user or record):
- `id` uuid pk (default gen_random_uuid()), `tenant_id` uuid NULL, `seq` bigint (set by the trigger, gap free per company), `occurred_at` timestamptz (set by the trigger from the database clock).
- Actor: `actor_user_id` uuid NULL, `actor_email` varchar(320) (a snapshot), `actor_role` varchar(32), `actor_type` varchar(10) (user, api_key, mcp, system), `actor_label` varchar(120).
- What: `action` varchar(64) (dotted lower case, checked by a format rule; the list lives in code), `category` varchar(24) (first part of the action unless given), `outcome` varchar(10) (success, refused, failure), `reason` varchar(200), `entity_type` varchar(48), `entity_id` varchar(64), `details` jsonb (field names and non-secret before and after values; never a request body, password, token or key).
- Where and how: `source_ip` inet (stored MASKED by the application: IPv4 as a /16 network, 203.0.113.9 becomes 203.0.0.0/16; IPv6 as a /48; never the full address), `user_agent` varchar(256), `request_id` uuid (also sent back as the X-Request-ID header), `route` varchar(200) (method and route template, never the real path), `app_version` varchar(32).
- Chain: `prev_hash` varchar(64) NULL (first row of a chain), `row_hash` varchar(64) NOT NULL (sha256 hex over a JSON array of every column above plus the previous hash; time in UTC text).
- Indexes: unique on (COALESCE(tenant_id, nil uuid), seq); (tenant_id, occurred_at DESC); actor_user_id; (entity_type, entity_id); request_id; category.
- Triggers: BEFORE INSERT sets seq, occurred_at, category (when empty), prev_hash, row_hash under `pg_advisory_xact_lock(727011, hashtext(tenant))`; BEFORE UPDATE or DELETE and BEFORE TRUNCATE refuse (`insufficient_privilege`).
- Functions: `app_audit_hash(row, prev)`, `app_audit_log_before_insert()`, `app_audit_log_no_change()`, `app_audit_verify(tenant, from, to)` (returns ok, checked, head_seq, head_hash, first_bad_seq, reason: a row missing, a broken link, or a row changed).

Events written today (phase 1): `auth.login`, `auth.login_failed`, `auth.login_refused`, `auth.logout`, `auth.password_changed`, `auth.password_reset_requested`, `auth.password_reset`, `tenant.signed_up`, `consent.accepted`, `consent.withdrawn`, `access.denied`, `retention.changed` (before and after, consent version, organisation, designation, counts), `retention.item_deleted` (one per tool or knowledge base destroyed), and the generic `api.*` row.

Events written today (phase 2): `user.created`, `user.access_changed`, `user.activated`, `user.deactivated`, `user.renamed`, `user.password_reset_by_admin`, `tool.created`, `tool.updated`, `tool.deleted`, `tool.restored`, `tool.removed`, `knowledge.created`, `knowledge.deleted`, `knowledge.restored`, `knowledge.purged`, `knowledge.document_uploaded`, `knowledge.document_deleted`, `phone_number.added`, `phone_number.updated`, `phone_number.deleted`, `phone_number.purchased`, `apikey.created`, `apikey.revoked`.

Stated limit (same as the Super Admin's): the table owner can switch the triggers off, edit and switch them on again, or drop the table. The chain makes this detectable (`app_audit_verify` names the first bad row); it does not prevent it. To decide later: a separate low-privilege database role for the application, and saving each company's head hash outside the database.

Dev note: to clear test rows an owner can run `ALTER TABLE app_audit_log DISABLE TRIGGER USER`, delete, then `ENABLE TRIGGER USER`.

Idempotent (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, triggers dropped and created). Code deployed before this migration and the code of this step without it: every audit write fails; a change that writes an audit row (retention, sign-in, password) fails with it (fail closed), a refusal still answers 403. Apply the migration before the code. Rollback: `alembic downgrade -1` drops the triggers, the functions and the table; the audit rows are lost with it.

## 32. consents: the company's storage choice (migration `e5f1b7d4a368`, from dev-parna)

Status: APPLIED to `voice_ai_db_develop` on 2026-12-10 (alembic_version now `e5f1b7d4a368`; 4 consent rows, all NULL); not applied anywhere else. Dry run first on 2026-12-10 inside one rolled-back transaction (11 of 11 checks: columns absent before, three nullable columns added, every row NULL, row count unchanged, upgrade twice does not fail, the check refuses a bad value and accepts managed and custom, JSON proof accepted, downgrade removes the columns and the check). Develop is at `d4e0a6c3f257`. Revises `d4e0a6c3f257` (section 31). The Super Admin application does not read `consents` (confirmed 2026-12-09) and the columns are nullable.

Usage. Where a company's Knowledge Base files (AWS S3) and search data (Pinecone) live (Settings > Database Setup): the platform's own accounts (`managed`) or the company's own (`custom`). NULL means the company has not chosen yet, and a Knowledge Base upload is refused until it does. Same pattern as the Retention choice (section on `consents`, revision `b2c8e4a1d935`): written by UPDATE onto the newest consent row of every Admin of the company, read as the company's newest non-NULL value.

New columns on `consents` (all NULL on every existing row):
- `storage_consent` varchar NULL, check `ck_consents_storage_consent`: NULL or in (`managed`, `custom`).
- `storage_consent_updated_at` timestamptz NULL: when the choice last changed.
- `storage_consent_proof` json NULL, latest only: `{"state", "at", "email", "userId", "ip" (masked), "userAgent"}` plus `version` and `wording` for managed, or `location` (awsRegion, s3Bucket, pineconeHost, pineconeIndexName, pineconeNamespace) for custom. NEVER a secret.

Not changed: `tenant_storage_settings` keeps its columns. Its `secrets_enc` now holds the company's own AWS and Pinecone keys encrypted with that company's own key (HKDF from `PII_ENCRYPTION_MASTER_KEY`, `app/services/pii_crypto.py`) instead of `INTEGRATIONS_ENCRYPTION_KEY`; the table had 0 rows on develop, so no value needs re-encrypting. Its `mode` column is now only a mirror of the flag; the flag on `consents` is the one that counts. `tenant_storage_consents` (0 rows on develop) is no longer written or read and is NOT dropped.

Deploy. Apply the migration before the code runs on a database: the code reads the new columns. Without them a Knowledge Base upload answers 503 and Database Setup answers 503; the platform storage keeps serving search. The backend container runs `alembic upgrade head` at start (`backend/Dockerfile`).

Step 2 of the storage work (2026-12-10) changes no table. When a company moves from Managed Services to its own accounts the application deletes that company's rows in `knowledge_bases`, `knowledge_documents` and `agent_knowledge_bases` (and its files and vectors); moving back removes the same rows without touching the company's own accounts.

Rollback: `alembic downgrade -1` drops the check and the three columns. A choice saved meanwhile is lost with them.

## 33. Agent Recycle bin: deleting an agent for good keeps its history (migration `f6a2c8d0b479`, from dev-parna)

Status: APPLIED to `voice_ai_db_develop` on 2026-12-14 (alembic_version now `f6a2c8d0b479`); not applied anywhere else. A dry run ran first in one rolled-back transaction (upgrade and downgrade both worked and left the database as it was). After the upgrade a read-only check showed all five foreign keys ON DELETE SET NULL, `campaigns.agent_id` and `playground_sessions.agent_id` nullable, and no row changed by the migration itself. Revises `e5f1b7d4a368`; it is the single head.

Usage. The Agents page has a Recycle bin. Delete moves an agent there (`agents.deleted_at`, as before). Restore brings it back. "Delete permanently" removes the `agents` row. The history of that agent must not go with it, so the link from the history rows to the agent may become empty. A row with an empty agent is shown as "Deleted agent".

What changes (no new table, no new column, no data change):
- `campaigns.agent_id`: NOT NULL becomes NULL allowed; foreign key becomes ON DELETE SET NULL.
- `playground_sessions.agent_id` (the Test Agent text chats): NOT NULL becomes NULL allowed; foreign key goes from ON DELETE CASCADE to ON DELETE SET NULL, so the chats stay.
- `calls.agent_id`, `scheduled_calls.agent_id`, `phone_numbers.agent_id`: foreign key becomes ON DELETE SET NULL (the columns were already nullable; `phone_numbers.agent_id` is a retired column).
- The foreign key names are read from the live database, not assumed. Every existing row keeps its `agent_id`.

What a row means after a permanent delete: `agent_id IS NULL` on `calls`, `scheduled_calls`, `campaigns`, `playground_sessions`, `call_usage` and `support_tickets.related_agent_id` (the last two were already ON DELETE SET NULL). The application sets them to NULL itself before it deletes the agent row; the foreign keys are the safety net.

Deleted together with the agent (application code, `services/agent_purge.py`): its `agent_versions`, `agent_knowledge_bases` links (the collections stay), `agent_routing_rules` (the carrier inbound trunk and dispatch rule are removed too, as when a rule is deleted), `regression_scenarios`, `regression_runs` and their results, and its `resource_assignments` (User assignments). Integrations keep a stale agent id in `agent_ids`: it matches no agent, and removing it could turn a one-agent integration into an account-wide one.

Limits: `sa_tenant_agent_config` (section 18) is now enforced, no schema change. Company agents (not in the Recycle bin) at most `max_agents` (default 10); one agent at most `max_versions_per_agent` versions (default 5). A company above a limit keeps what it has.

Deploy. Apply the migration before the code runs on a database: the code writes NULL into `campaigns.agent_id` and `playground_sessions.agent_id`, which fail while the columns are NOT NULL. Without the migration a permanent delete of an agent that has a campaign or a Test Agent chat answers 500 and changes nothing (one transaction).

Rollback: `alembic downgrade -1` puts the foreign keys back (calls, scheduled_calls, phone_numbers without ON DELETE; playground_sessions CASCADE) and makes the two columns NOT NULL again. It FAILS while a campaign or chat has an empty agent (an agent was deleted for good). That is deliberate; fix those rows first.

## 34. Agent config limits widened (migration `g7b3d9e1c580`, Super Admin side)

Status: APPLIED to `voice_ai_db_develop` (reported by the user on 2026-12-14); not confirmed anywhere else [TO CONFIRM].

Usage. `sa_tenant_agent_config` (section 18) holds the agents and versions a company may have. This migration widens the allowed range and changes the column defaults. No table, column or foreign key is added or removed.

What changes:
- `max_versions_per_agent`: check rule `ck_sa_tenant_agent_config_max_versions_per_agent` goes from 1 to 50 to 1 to 100.
- `max_agents`: column default 10 becomes 50 (range stays 1 to 100).
- `max_versions_per_agent`: column default 5 becomes 50.
- Rows already saved keep their values.

Tenant app note: `app/services/agent_limits.py` still uses 10 agents and 5 versions when a company has no row (DEFAULT_MAX_AGENTS, DEFAULT_MAX_VERSIONS). Move those to 50 and 50 to match [TO CONFIRM with the Super Admin side].

Rollback: `alembic downgrade -1` restores the 1 to 50 rule and the 10 and 5 defaults. It FAILS if any company has more than 50 versions saved. Lower those rows first.

## 35. Recycle Bin setting (per kind, per tenant), Telephony recycle bin, Contacts kept for good (migrations `e2a7c4f9b315`, `f3c6b8a1d947`, `a8d2f6c4e193`)

Status: APPLIED to `voice_ai_db_develop` on 2026-12-15 (alembic_version now `a8d2f6c4e193`); not applied anywhere else. Applied directly with `alembic upgrade head` from `g7b3d9e1c580`; all three ran in order with no error. Not dry-run first (no destructive step: one new table, one FK change, one new column). The chain is the single head.

Usage. A new company-wide setting, Settings -> Recycle Bin, one on/off switch per kind: Agents, Telephony numbers, Tools, Knowledge bases, Contacts. On (the default, every existing tenant included) is today's two-step delete: soft delete into a Recycle bin, then a separate "Delete permanently". Off skips the Recycle bin: the first delete does both steps at once, in the same request. Turning a kind off also empties that kind's Recycle bin for good right then, once the Admin confirms a count-carrying 409 (`recycle_bin_confirm_required`); turning it back on only protects what is deleted after that point, it restores nothing already purged. This is a different, upstream setting from the existing `consents` table's tools/kb retention (migration `b2c8e4a1d935`): that one only decides whether the Super Admin keeps a hidden copy once a company empties its own bin; this one decides whether the bin exists at all, and now covers Agents, Telephony and Contacts too.

What changes:
- New table `recycle_bin_settings` (`e2a7c4f9b315`): one row per tenant, five nullable booleans (`agent_enabled`, `telephony_enabled`, `tools_enabled`, `kb_enabled`, `contact_enabled`) plus a per-kind `_updated_at`. No row, or a NULL column, both mean "on"; the service (`app/services/recycle_bin.py`) creates the row lazily on first change, so no backfill was needed.
- `calls.contact_id`, `scheduled_calls.contact_id`: foreign key `NO ACTION` -> `ON DELETE SET NULL` (`f3c6b8a1d947`), same shape as the agent FKs in section 33. `contact_audit_logs.contact_id`: made nullable, `NO ACTION` -> `ON DELETE SET NULL` — this table is the contact's own compliance trail (erasure_requested/restored/purged rows) and must survive the contact it is about.
- `phone_numbers.deleted_at` (`a8d2f6c4e193`): one nullable timestamp, same shape as `agents.deleted_at`. No second `removed_at`/`purged_at` column, since phone numbers have no Super Admin retention concept — delete is a plain two-step soft/hard, not three states.

New routes and behaviour that depend on these columns:
- `GET/PUT /api/settings/recycle-bin` (`app/routers/recycle_bin.py`), Admin-only to change.
- `POST /api/contacts/{id}/restore`, `DELETE /api/contacts/{id}/permanent` — a contact can now actually be erased. Before the row is deleted, `contact_purge.purge_contact_with_trail` writes one final `ContactAuditLog(action="purged")` row, then nulls `calls.contact_id`/`scheduled_calls.contact_id` and deletes the row. A call or scheduled call with an empty contact renders "Deleted contact" (`app/services/contact_label.py`), the same way an empty `agent_id` renders "Deleted agent" (section 33). The Do-Not-Call list is untouched: it is keyed by phone digits, not `contact_id`.
- `DELETE /api/phone-numbers/{id}` is now a soft delete (sets `deleted_at`, detaches the number from routing) when the Telephony kind is on; `POST /api/phone-numbers/{id}/restore` and `DELETE /api/phone-numbers/{id}/permanent` are new. No call, scheduled call or campaign table references `phone_numbers` by row, so purging a number for good carries no "Deleted number" placeholder risk.
- Agents, Tools and Knowledge bases already had a Recycle bin (sections 26, 28, 33); they now also respect the per-kind on/off switch and gained a delete-confirmation dialog on the first (soft-delete) step, not only on the permanent-delete step.
- An opt-in Celery beat job (`app/tasks.py`, `app/services/phone_lapse.py`) detects a Vobiz number that lapsed at the carrier's end (non-renewal) and soft-deletes it locally with a distinct audit action, `phone_number.vobiz_lapsed`; it never calls a "release the number" endpoint itself and never hard-purges automatically.

Frontend: a new sub-page, Settings -> Recycle Bin, one card per kind with the on/off toggle and the same type-DELETE-to-confirm destructive dialog shape as the existing Retention screen. Every delete-confirmation popup across all five entities now reads the setting and shows one of two messages with a link to that page. Contacts and Telephony also gained their own Recycle bin panel (list, Restore, Delete permanently), mirroring the Agents one.

Verified live (not only in pytest): logged into `voice_ai_db_develop` as an Admin and drove the real UI with Playwright/Chromium end to end — created and deleted a contact, a phone number, a tool and a knowledge base collection, confirmed the notice copy and the "Recycle Bin settings" hyperlink render in each delete dialog, confirmed Restore and Delete permanently both work from the Contacts and Telephony bin panels, and confirmed the Settings page's destructive toggle-off dialog shows the correct per-kind count and that cancelling it changes nothing. One bug found this way and fixed before commit: restoring an item from the Contacts or Telephony Recycle bin did not refresh the active list behind it until a manual page reload (Agents already had this covered through an existing `AGENTS_CHANGED_EVENT`; Contacts/Telephony did not) — both pages now re-fetch when the bin panel closes. Agents' own delete-confirmation dialog could not be exercised live in this pass: this tenant's Admin has "Delete agent" lowered to view-only at the platform level, unrelated to this change; it is covered by the pytest suite and by code review instead.

Deploy. Apply the three migrations before the code runs on a database with any existing contact: `contact_purge.purge_contact_with_trail` nulls `calls.contact_id`/`scheduled_calls.contact_id` itself and that fails while those columns have no `ON DELETE SET NULL`/are still `NOT NULL` on `contact_audit_logs`. `recycle_bin_settings` missing is handled without a 500 (`recycle_bin.enabled()` fails open to "on"), but the new Settings page and the Telephony/Contacts bin panels need their columns to exist.

Rollback: `alembic downgrade -1` three times. The contact FK downgrade (`f3c6b8a1d947`) FAILS if any contact has already been deleted for good while a call, scheduled call or audit log row was left with an empty link — fix those rows first, same condition as section 33's agent rollback. The phone number and recycle-bin-settings downgrades have no such condition: a number currently in its Recycle bin becomes an ordinary active number again, and the settings table is simply dropped (every tenant reverts to "on" for everything, which is also the implicit default when the table doesn't exist).

## 36. calls.recording_storage: which bucket holds a call's recording (migration `h8c4e0f2d691`, from dev-parna)

Status: APPLIED to `voice_ai_db_develop` on 2026-12-15 (checked afterwards: version `h8c4e0f2d691`, column NOT NULL default `'platform'`, check present, 8,207 rows `platform`); not applied anywhere else. Revises `a8d2f6c4e193`.

Usage. A company on "Use Your Own Services" has its call recordings saved in its own S3 bucket; a company on Managed Services (or with no choice) keeps them in the platform bucket. `calls.recording_url` holds only the object key, so this column says which bucket that key is in. Call History playback, the public API and webhook recording links read the column.

What changes: one new column, `calls.recording_storage` (text, NOT NULL, default `'platform'`), with check `ck_calls_recording_storage` (`'platform'` or `'custom'`). Every existing row becomes `'platform'` (true: all recordings so far are in the platform bucket; 8,207 rows on develop). A fixed default on a NOT NULL column does not rewrite the table on Postgres 11 and later.

Deploy. Apply the migration before the code runs on a database: the voice worker writes the column when a call ends.

Rollback: `alembic downgrade -1` drops the check and the column. It loses only the record of which calls were saved in a company's own bucket; no recording file is touched.

## 37. users.role: test_admin, a restricted demo account (migration `k1f7b3c5d924`)

Status: APPLIED to `voice_ai_db_develop` on 2026-12-16 at the user's request.

Usage. A third role, `test_admin`, alongside the existing `admin` and `user`. It is a restricted demo account for a reviewer or prospect to click through the product without touching real configuration: only Dashboard, Agent Studio's Basic Settings tab, Telephony, Call History and Contacts actually work. The row itself (who is `test_admin`) is assigned by a separate application, not by anything in this repository or its API — this migration only widens the column's CHECK constraint so that value is legal to store. `app/models/user.py`'s `ROLES = (ROLE_ADMIN, ROLE_USER)` and `app/services/auth.py`'s role validation were deliberately left unchanged: this app's own code paths (signup, invite, role change) still refuse to create or set `test_admin` through themselves; only a direct write (the other application, or a migration/console) can set it. A future `alembic revision --autogenerate` will see the model and the live constraint disagree and may propose reverting this change — that is expected and should be dismissed, not applied, unless `ROLES` is deliberately extended at the same time.

What changes:
- `ck_users_role` (`users` table): `role IN ('admin', 'user')` becomes `role IN ('admin', 'user', 'test_admin')`. No column, table or data change; every existing row already satisfied the wider list, so nothing was rewritten. Added `NOT VALID` then validated separately (same safe order as section 7's support_tickets check constraints), so no write was blocked for more than the instant of the `ALTER TABLE`.

Frontend (not a database change, noted for context): the restriction is enforced by intercepting navigation, not by hiding menu items. A `test_admin` account sees every sidebar entry, every Agent Studio sub-tab (Tools, Knowledge Base, Regression Tests) and every agent-builder tab/button exactly as an Admin would — clicking one that is not Dashboard / Agent Studio → Basic Settings / Telephony / Call History / Contacts pops up "Not available for a test account" and does not navigate or act. A direct URL to a locked page (typed address, bookmark, a click that slipped through) is still caught server-side-of-the-UI by `PageGuard`, which shows the same message as a full-page fallback. See `frontend/src/lib/auth/roles.ts` (`isTestAdmin`, `isLockedForTestAdmin`, `isPathLockedForTestAdmin`) and `frontend/src/lib/auth/test-admin-gate.tsx` (the popup).

Verified: the migration ran cleanly against `voice_ai_db_develop` (checked before/after per the index row above) and the live constraint was read back from `pg_constraint` to confirm the exact wording. The account used to validate this (`soudippanja555@gmail.com`, tenant `tcompany`) was already set to `role = 'test_admin'` by the other application once the constraint allowed it, confirming that end of the flow works. The frontend click-popup behaviour was verified by code reading and a TypeScript compile only in this pass, not by driving the UI live — that is still [TO CONFIRM].

Deploy. Apply before anything writes `test_admin` into `role` — with the constraint as it was, Postgres refuses that insert/update outright (a hard `CHECK constraint "ck_users_role" is violated` error, not a soft failure), which is exactly why the other application could not set this account's role until this migration ran.

Rollback: `alembic downgrade -1` puts `ck_users_role` back to `admin`/`user` only. It refuses to run while any user still holds `role = 'test_admin'` — change those rows to `admin` or `user` first (the `test_admin` account used above will need to be reset before a downgrade is attempted).

## 38. calls: partial index for the data retention job (migration `k5a9c1e3b748`, from dev-parna)

Status: built, NOT applied anywhere. Revises `k1f7b3c5d924` (the Super Admin's `users.role` test_admin migration, on their `sa_tenant_data_retention` chain `i9d5f1a3e702`, `j0e6a2b4c813`); the develop database is at `k1f7b3c5d924` on 2026-12-16. Apply only when approved.

Usage. The data retention job (`app/services/call_retention.py`, section 3.98 of PRD.md) runs every hour and looks for calls that are past their company's retention days and still hold real data. This index lists only those calls, so a run reads only the pending calls instead of every call ever made. It is optional: the job works without it, only slower as `calls` grows.

What changes: one partial index, `ix_calls_retention_pending` on `calls (started_at)` where the call still has a real transcript (not the text `deleted_under<days>days_rule`) or a recording in our bucket (`recording_storage = 'platform'`) whose `recording_url` is not that text yet. No table, column or data is added or changed. A call leaves the index when the job cleans it. The WHERE text equals `PENDING_SQL` in `call_retention.py` (a unit test checks it).

Build note. `CREATE INDEX` without CONCURRENTLY blocks writes to `calls` while it builds (milliseconds at about 8,000 rows). On a much larger table build it CONCURRENTLY by hand first; the migration uses IF NOT EXISTS.

Rollback: `alembic downgrade -1` drops the index. Nothing else changes.

## 39. sa_telephony_providers: carrier credentials managed by the Super Admin (migration `n2b6d4f8a913`, from dev_subha)

Status: built by dev_subha (commit `850b9b7`), merged into dev-parna on 2026-12-17, NOT applied anywhere by us. Revises `k5a9c1e3b748`. Apply only when approved; the Super Admin app shares this database and its alembic chain.

Usage. The "Buy Phone Numbers" carriers (Twilio, Vobiz, AVOXI, Telnyx) no longer read their credentials from this app's `.env`. The Super Admin sets and rotates them on their Telephony Providers screen; this app reads them per request through `app/services/telephony_resolver.py`. There is no fallback to `.env`: a carrier with no row, no credentials or switched off is shown as not configured and skipped when buying. The table is platform-wide, with no tenant_id (there is no per-tenant carrier choice today).

A row means one carrier. Columns: `id` (uuid), `provider_key` (`twilio`, `vobiz`, `avoxi` or `telnyx`, a CHECK constraint, must match an adapter in `app/services/number_providers/`), `display_name`, `is_active` (can be true only when every required field for that carrier is present), `sort_order`, `credential_label` (a free note about which account, never a credential), `encrypted_credentials` (AES-256-GCM of one JSON object per carrier, same key `LLM_KEY_ENCRYPTION_KEY` and cipher as the `sa_llm_providers`, `sa_stt_providers` and `sa_tts_providers` tables), `encryption_nonce` (12 bytes, set together with the ciphertext or not at all), `created_at`, `updated_at`. Seeded with the 4 carriers, off, no credentials.

Also changes: `sa_audit_log` accepts 7 new actions (`telephony_provider_created`, `_updated`, `_enabled`, `_disabled`, `_deleted`, `telephony_cred_set`, `telephony_cred_removed`). The allowed list is read from the live constraint, so actions added by later migrations are kept.

Needs on every server: `TELEPHONY_ENCRYPTION_KEY` set (its own key, same value as in the Super Admin app, since the second dev_subha merge; not `LLM_KEY_ENCRYPTION_KEY`), or the resolver cannot decrypt. The old `.env` lines `NUMBER_PROVIDER`, `VOBIZ_*`, `TWILIO_*`, `AVOXI_*` are dead after this change.

Rollback: `alembic downgrade -1` deletes the `telephony_*` audit rows, restores the old action check and drops the table. Every stored credential is lost.

Follow-up migration `l2c8e4a0f957` (written by the Super Admin app, copied here unchanged; revises `n2b6d4f8a913`, 2026-12-17; already applied to the develop database): adds `sa_telephony_providers.concurrent_calls` (integer, NOT NULL, default 3, CHECK `concurrent_calls >= 1`, constraint `ck_sa_telephony_providers_concurrent_calls`). It is how many calls a carrier may run at once, set by the Super Admin in Settings > AI Service Console > Telephony > Edit credentials. No upper limit in the rule. It is not a secret. Every carrier row gets 3 from the column default, so nothing is backfilled. The column only stores the number; the tenant app must read it and hold calls to that limit (not built here yet, the app still uses the single `MAX_ACTIVE_CALLS` cap, PRD section 3.92) [TO CONFIRM]. Rollback: `alembic downgrade -1` drops the check and the column; saved numbers are lost.

Third, migration `m3d9f5b1c068` (Super Admin app, copied here unchanged; revises `l2c8e4a0f957`; already applied to the develop database, which is at this revision): lets `sa_audit_log` accept one more action, `telephony_cred_viewed`. No table is created or changed. Rollback puts the old action check back as NOT VALID so existing audit rows stay.

Fourth, migration `o3c7e5a9f024` (written by dev_subha on `n2b6d4f8a913`; re-parented here onto `m3d9f5b1c068` on 2026-12-17 so the chain has one head; APPLIED to the develop database on 2026-12-17, which is now at `o3c7e5a9f024`; not applied anywhere else): adds four nullable columns to `phone_numbers`, no backfill, no existing row changes.
- `provider_ref`: the carrier's own id for a bought number (Twilio sid, Telnyx number_order id, AVOXI reference_id). Stays NULL for a Vobiz number (its purchase call returns none) and for numbers added by hand.
- `purchased_at`: when the number was bought through Buy Phone Numbers. NULL for a number added by hand.
- `purchase_monthly_fee` (numeric 10,2) and `purchase_currency` (3 letters): the price shown in the search result the admin bought from. The browser sends it back at purchase time, it is not re-fetched from the carrier. Informational only, never a billing source.
Rollback: `alembic downgrade -1` drops the four columns; the values are lost. Confirmed by the 2026-12-18 dev-parna merge, no longer [TO CONFIRM]: the Super Admin repo carries this file with the same re-parented order — `n2b6d4f8a913`, `l2c8e4a0f957`, `m3d9f5b1c068`, `o3c7e5a9f024`, `p4d8f6b2a135`, `q5e9a7c3b246` — one alembic head in both repos.

Fifth, migration `p4d8f6b2a135` (written here on `o3c7e5a9f024`, 2026-12-17; APPLIED to the develop database on 2026-12-17, which is now at `p4d8f6b2a135`; not applied anywhere else): adds `phone_numbers.provider_id` (uuid, NULL, FOREIGN KEY to `sa_telephony_providers(id)` ON DELETE SET NULL, constraint `fk_phone_numbers_provider_id`, index `ix_phone_numbers_provider_id`). It links a number to the Super Admin's carrier row it was bought from. `provider` stays as text (routing, trunks and the lapse job read it) and is written from the row's `provider_key`.
- Data: nothing is deleted. Existing numbers are linked by matching `provider` to `sa_telephony_providers.provider_key` (trimmed, lower case); the row's `provider_key` is then written into `provider` (no change for clean data). A number added by hand, or with a provider that has no row, keeps `provider_id` NULL. On develop the one number (provider `vobiz`) is now linked to the Vobiz row (checked after the upgrade: 1 row before, 1 row after).
- New purchases (`app/routers/phone_numbers.py::purchase_phone_number`) save `provider_id` and `provider` from the carrier row (`telephony_resolver.provider_row_ref`). If that row cannot be read, the number is still saved (it is already paid for) with `provider_id` NULL and the key as text.
- ON DELETE SET NULL: if the Super Admin deletes a carrier row, the number stays and only the link clears.
- In the ORM the column is a plain UUID (this app has no model of the Super Admin's table); the database enforces the foreign key.
Rollback: `alembic downgrade -1` drops the index, the foreign key and the column; `provider` is untouched. Confirmed by the 2026-12-18 dev-parna merge: the Super Admin repo carries this file too, same revision id.

Sixth, migration `q5e9a7c3b246` (Super Admin app, copied here unchanged; revises `p4d8f6b2a135`; already applied to the develop database, which is at this revision): creates `sa_tenant_concurrent_calls`, one row per tenant and carrier, set by the Super Admin in Tenant Telephony. Columns: `id` (uuid), `tenant_id` (FK to `tenants.id`, ON DELETE RESTRICT), `telephony_provider_id` (FK to `sa_telephony_providers.id`, ON DELETE CASCADE), `concurrent_calls` (integer, default 0, CHECK `>= 0`), `created_at`, `updated_at`; unique on (tenant_id, telephony_provider_id), index on `telephony_provider_id`. No row means 0. The carrier's total is `sa_telephony_providers.concurrent_calls`; the amounts given to all tenants on a carrier must not add up to more, and the Super Admin app enforces that on save. It also lets `sa_audit_log` accept the action `telephony_alloc_changed`. No SaaS table is changed. This app does not read the table yet: calls are still held only by the single `MAX_ACTIVE_CALLS` cap (PRD section 3.92) [TO CONFIRM]. Rollback: drops the table (the amounts are lost) and puts the old action check back as NOT VALID.

Seventh, migration `r6f0b8d4e357` (revises `q5e9a7c3b246`, the head; built on `dev-parna`, NOT applied to any database): adds `knowledge_bases.kb_revision`, a big integer, NOT NULL. Usage: the Knowledge Base search cache (`app/kbcache/`) puts it in every cache key. A row means "the content of this collection changed": the app raises it in the same transaction as every upload, document delete, collection delete, restore and purge, and for every collection of a company when it changes where its knowledge is stored (`app/kbcache/admin.py::bump`, `bump_tenant`). Value: the clock in milliseconds (`extract(epoch from now()) * 1000`), for existing rows at upgrade and for new rows by the column default (the ORM default does the same), and it only ever moves forward (`GREATEST(kb_revision + 1, now_ms)`), so a restored or recreated collection can never repeat a revision an old cache entry was saved under. Existing rows all get the same starting value. Additive: no other column or table changes. If the column is missing the cache stays off. The migration must be applied before this code runs, as for every model change in this app. Rollback: `alembic downgrade -1` drops the column.

Eighth, migration `s7a1c9e5d468` (revises `r6f0b8d4e357`, the head; built on `dev-parna`, NOT applied to any database): adds five columns to `agents`, all NOT NULL with a safe default, so every existing agent behaves exactly as before. Usage: the Enhancements section at the bottom of the Advanced Settings tab in Agent Studio. A value belongs to one agent and is read at the start of each call. `pause_resume_enabled` (boolean, default false): when the caller says "wait" or "ruko" the agent answers with one short line and goes quiet; "go ahead" makes it continue; the silence prompt waits up to 45 seconds. `acks_enabled` (boolean, default false): a short cached "hmm" or "okay" after a long caller turn; needs the audio cache. `interruption_recovery_enabled` (boolean, default false): after the caller talks over the agent it answers first and then offers to continue. `kb_min_score` (double precision, default 0): Knowledge Base passages scoring below it are ignored; 0 means off. `kb_no_match_rule_enabled` (boolean, default false): when the Knowledge Base returns nothing usable the agent says it does not have that detail instead of guessing. A row means one agent. Both Knowledge Base settings apply only when the agent has a knowledge base attached. Additive: no other column or table changes, no data is rewritten. The migration must be applied before this code runs, as for every model change in this app. The Super Admin app shares this database and revision table, so copy the migration file there unchanged. Rollback: `alembic downgrade -1` drops the five columns; the saved choices are lost.

Ninth, migration `t8b2d0f6a579` (revises `s7a1c9e5d468`, the head; built on `dev-parna`, NOT applied to any database): drops the five `agents` columns that `s7a1c9e5d468` added: `pause_resume_enabled`, `acks_enabled`, `interruption_recovery_enabled`, `kb_min_score`, `kb_no_match_rule_enabled`. Usage: none. The Enhancements section of Agent Studio was removed because its options did not work in a real call, so no code reads these columns any more. A row still means one agent; every other column and table is untouched. Old published agent versions that hold these keys keep working (the snapshot loader ignores keys the row no longer has). The migration must be applied after this code is deployed, or the old code would fail on a missing column. The Super Admin app shares this database and revision table, so copy the migration file there unchanged. Rollback: `alembic downgrade -1` adds the five columns back with their old defaults (booleans false, `kb_min_score` 0); the values saved in them are lost by the upgrade.


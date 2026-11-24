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
| 2026-11-24 | pages | New table | c5f1a7d93e28 | BUILT. Not applied to any real database |
| 2026-11-24 | sub_pages | New table | c5f1a7d93e28 | BUILT. Not applied to any real database |
| 2026-11-24 | user_page_access: sub_page_id, level added, page_key now optional | Changed table | c5f1a7d93e28 | BUILT. Not applied to any real database |

Context: per-page and per-sub-page access levels (No access, View, Edit). One migration, `backend/alembic/versions/c5f1a7d93e28_pages_sub_pages_access_level.py`, revises `b30c2efd9711` (the head before it). Rehearsed on a throwaway PostgreSQL (build at the old head, write old-style grants, upgrade, check every User's access, check the constraints, downgrade, upgrade again): all checks pass. Applying it to `voice_ai_db_develop` needs explicit approval.

## 1. pages (new table)

Status: BUILT. Not created in any real database.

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

Status: BUILT. Not created in any real database.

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

Status: BUILT. The table exists today in `voice_ai_db_develop` (migration 99b038a9c6c3). The change is not applied there.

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

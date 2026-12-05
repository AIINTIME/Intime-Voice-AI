"""The catalogue of pages and sub-pages an Admin can give a User access to.

This is plain data (no database, no imports from the rest of the app) so models, services, routes and migrations can all
read it. The database tables `pages` and `sub_pages` (app/models/access.py) hold the same rows; the migration that
created them seeds them from a frozen copy of this list, and tests/test_catalogue.py fails if the two ever disagree.

A page always has at least one sub-page. A page with no tabs gets one default sub-page, `<page>.main`. An Admin grants
access to sub-pages (No access, View or Edit); a page is open to a User when at least one of its sub-pages is.

To add a page or a sub-page: add it here AND write a migration that inserts the row (see db_change.md).
"""

import uuid
from dataclasses import dataclass

# Fixed namespace so the same key always gets the same id in every database (dev, DEV-FINAL, live, tests).
ID_NAMESPACE = uuid.UUID("5d0a8f4e-2f0c-4a77-9d3b-6c1e1b7a9f10")

LEVEL_VIEW = "view"
LEVEL_EDIT = "edit"
LEVELS = (LEVEL_VIEW, LEVEL_EDIT)  # the choices stored in the database; "No access" is the absence of a row
_RANK = {LEVEL_VIEW: 1, LEVEL_EDIT: 2}


def page_id(key: str) -> uuid.UUID:
    return uuid.uuid5(ID_NAMESPACE, f"page:{key}")


def sub_page_id(key: str) -> uuid.UUID:
    return uuid.uuid5(ID_NAMESPACE, f"sub_page:{key}")


def level_at_least(have: str | None, need: str) -> bool:
    return have is not None and _RANK.get(have, 0) >= _RANK[need]


@dataclass(frozen=True)
class SubPageDef:
    key: str
    name: str
    admin_only: bool = False  # only an Admin can use it; it can never be granted to a User
    server_enforced: bool = True  # False: the screen is mock or local only, so the permission shows or hides it, nothing more


@dataclass(frozen=True)
class PageDef:
    key: str
    name: str
    sub_pages: tuple[SubPageDef, ...]
    admin_only: bool = False


def _main(page_key: str, name: str, **kw) -> tuple[SubPageDef, ...]:
    return (SubPageDef(f"{page_key}.main", name, **kw),)


CATALOGUE: tuple[PageDef, ...] = (
    PageDef("dashboard", "Dashboard", _main("dashboard", "Dashboard")),
    PageDef(
        "agent_studio",
        "Agent Studio",
        (
            SubPageDef("agent_studio.agents", "Agents"),
            SubPageDef("agent_studio.tools", "Tools"),
            SubPageDef("agent_studio.knowledge_base", "Knowledge Base"),
            SubPageDef("agent_studio.regression_tests", "Regression Tests"),
        ),
    ),
    PageDef(
        "second_brain",
        "Second Brain",
        (
            SubPageDef("second_brain.telephone_gpt", "Telephone GPT", server_enforced=False),
            SubPageDef("second_brain.prompt_builder", "Prompt Builder", server_enforced=False),
            SubPageDef("second_brain.persona_builder", "Persona Builder", server_enforced=False),
            SubPageDef("second_brain.template_builders", "Template Builders", server_enforced=False),
        ),
    ),
    PageDef(
        "telephony",
        "Telephony",
        (SubPageDef("telephony.phone_numbers", "Phone Numbers"), SubPageDef("telephony.agent_mapping", "Agent Mapping")),
    ),
    PageDef(
        "call_history",
        "Call History",
        (
            SubPageDef("call_history.calls", "Calls"),
            SubPageDef("call_history.bulk_and_scheduled", "Bulk and Scheduled Calls"),
            SubPageDef("call_history.export", "Export"),
        ),
    ),
    PageDef("contacts", "Contacts", _main("contacts", "Contacts")),
    PageDef("outbound_campaigns", "Outbound Campaigns", _main("outbound_campaigns", "Outbound Campaigns")),
    PageDef("campaign_results", "Campaign Results", _main("campaign_results", "Campaign Results")),
    PageDef("campaign_management", "Campaign Management", _main("campaign_management", "Campaign Management", server_enforced=False)),
    PageDef("simulation", "Simulation", _main("simulation", "Simulation", server_enforced=False)),
    PageDef(
        "evaluations",
        "Evaluations",
        (
            SubPageDef("evaluations.evaluators", "Evaluators"),
            SubPageDef("evaluations.results", "Results"),
            SubPageDef("evaluations.audit_logs", "Audit Logs", admin_only=True),  # reads the Developers audit log, which is Admin-only
        ),
    ),
    PageDef("integrations", "Integrations", _main("integrations", "Integrations")),
    PageDef(
        "developers",
        "Developers",
        (SubPageDef("developers.api_keys", "API Keys", admin_only=True), SubPageDef("developers.mcp", "MCP", admin_only=True)),
        admin_only=True,
    ),
    PageDef("customer_support", "Customer Support", _main("customer_support", "Customer Support")),
    PageDef(
        "settings",
        "Settings",
        (
            SubPageDef("settings.organization", "Organization", server_enforced=False),
            SubPageDef("settings.database_setup", "Database Setup", admin_only=True, server_enforced=False),  # takes cloud credentials; UI only for now
            SubPageDef("settings.users_access", "Users & Access", admin_only=True),
            SubPageDef("settings.security", "Security", server_enforced=False),
            SubPageDef("settings.data_compliance", "Data Compliance", server_enforced=False),
            SubPageDef("settings.notifications", "Notifications", server_enforced=False),
            SubPageDef("settings.personalization", "Personalization", server_enforced=False),
            SubPageDef("settings.model_ai", "Model & AI Preferences", server_enforced=False),
            SubPageDef("settings.connectors_plugins", "Connectors & Plugins", server_enforced=False),
            SubPageDef("settings.billing_usage", "Billing & Usage", server_enforced=False),
        ),
    ),
)

# ---- lookups (built once) -------------------------------------------------------------------------------------------

PAGE_KEYS: tuple[str, ...] = tuple(p.key for p in CATALOGUE)  # sidebar order
SUB_PAGE_KEYS: tuple[str, ...] = tuple(s.key for p in CATALOGUE for s in p.sub_pages)
CHILDREN: dict[str, tuple[str, ...]] = {p.key: tuple(s.key for s in p.sub_pages) for p in CATALOGUE}
PARENT: dict[str, str] = {s.key: p.key for p in CATALOGUE for s in p.sub_pages}
ADMIN_ONLY_SUB_PAGES: frozenset[str] = frozenset(
    s.key for p in CATALOGUE for s in p.sub_pages if s.admin_only or p.admin_only
)
GRANTABLE_SUB_PAGES: tuple[str, ...] = tuple(k for k in SUB_PAGE_KEYS if k not in ADMIN_ONLY_SUB_PAGES)
GRANTABLE_PAGES: tuple[str, ...] = tuple(p for p in PAGE_KEYS if any(c in GRANTABLE_SUB_PAGES for c in CHILDREN[p]))


def expand_keys(keys) -> list[str]:
    """Sub-page keys for a list of page keys and/or sub-page keys (a page key means all of its sub-pages). Unknown keys
    are returned unchanged so the caller can refuse them."""
    out: list[str] = []
    for key in keys:
        out.extend(CHILDREN.get(key, (key,)))
    return list(dict.fromkeys(out))


def effective_levels(sub_levels: dict[str, str]) -> dict[str, str]:
    """The sub-page levels plus, for each page, the best level any of its sub-pages has (so a gate can name a page)."""
    out = dict(sub_levels)
    for page, children in CHILDREN.items():
        best = None
        for child in children:
            have = sub_levels.get(child)
            if have is not None and (best is None or _RANK[have] > _RANK[best]):
                best = have
        if best is not None:
            out[page] = best
    return out


# ---- the items the platform (Super Admin application) can set to View below a page ----------------------------------------
#
# The platform can lower a page, a sub-page, a tab or a button to View for a whole company. A page is stored in
# `sa_tenant_page_access.level`. A sub-page, a tab or a button is a row of `sa_tenant_access_caps` (a row means View, no row
# means no cap). The lowest level on the chain page > sub-page > tab or button is what applies, and it applies to the Admin
# as well as to Users. This list is the same one the Super Admin application keeps (tenant_modules/catalogue.py there); a test
# in each repo holds the same key list.
#
# Control stops at the tab: there is no key for a single setting inside a tab.

AGENTS_SUB_PAGE = "agent_studio.agents"
TOOLS_SUB_PAGE = "agent_studio.tools"
KNOWLEDGE_SUB_PAGE = "agent_studio.knowledge_base"
REGRESSION_SUB_PAGE = "agent_studio.regression_tests"


@dataclass(frozen=True)
class CapItem:
    key: str
    name: str
    kind: str  # "tab" | "action"
    parent: str  # the sub-page the item sits under


CAP_ITEMS: tuple[CapItem, ...] = (
    CapItem("agent_studio.agents.tab.basic_settings", "Basic Settings", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.tab.voice_models", "Voice & Models", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.tab.tools", "Tools", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.tab.transfers", "Transfers", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.tab.advanced_settings", "Advanced Settings", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.tab.background_audio", "Background Audio", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.tab.post_call_analysis", "Post-Call Analysis", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.tab.advanced_analytics", "Advanced Analytics", "tab", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.action.test_agent", "Test Agent", "action", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.action.publish", "Publish and Unpublish", "action", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.action.revert_version", "Revert to a version", "action", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.action.new_agent", "New Agent", "action", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.action.edit_details", "Edit name and category", "action", AGENTS_SUB_PAGE),
    CapItem("agent_studio.agents.action.delete_agent", "Delete agent", "action", AGENTS_SUB_PAGE),
    CapItem("agent_studio.tools.action.new_tool", "New tool", "action", TOOLS_SUB_PAGE),
    CapItem("agent_studio.tools.action.edit_tool", "Edit tool", "action", TOOLS_SUB_PAGE),
    CapItem("agent_studio.tools.action.delete_tool", "Delete tool", "action", TOOLS_SUB_PAGE),
    CapItem("agent_studio.tools.action.test_tool", "Test tool", "action", TOOLS_SUB_PAGE),
    CapItem("agent_studio.knowledge_base.action.new_collection", "New collection", "action", KNOWLEDGE_SUB_PAGE),
    CapItem("agent_studio.knowledge_base.action.delete_collection", "Delete collection", "action", KNOWLEDGE_SUB_PAGE),
    CapItem("agent_studio.knowledge_base.action.upload_documents", "Upload documents", "action", KNOWLEDGE_SUB_PAGE),
    CapItem("agent_studio.knowledge_base.action.delete_documents", "Delete documents", "action", KNOWLEDGE_SUB_PAGE),
    CapItem("agent_studio.regression_tests.action.new_scenario", "New scenario", "action", REGRESSION_SUB_PAGE),
    CapItem("agent_studio.regression_tests.action.build_scenario", "Build scenario", "action", REGRESSION_SUB_PAGE),
    CapItem("agent_studio.regression_tests.action.delete_scenario", "Delete scenario", "action", REGRESSION_SUB_PAGE),
    CapItem("agent_studio.regression_tests.action.run_suite", "Run suite", "action", REGRESSION_SUB_PAGE),
)

CAP_ITEM_KEYS: tuple[str, ...] = tuple(i.key for i in CAP_ITEMS)
CAP_ITEM_NAMES: dict[str, str] = {i.key: i.name for i in CAP_ITEMS}
TAB_KEYS: tuple[str, ...] = tuple(i.key for i in CAP_ITEMS if i.kind == "tab")

# What the Super Admin application can cap, sub-pages included (a sub-page cap is read into the sub-page level, see
# services/access.py::company_levels; a tab or button cap is read into `Context.caps`).
ALL_CAP_KEYS: tuple[str, ...] = (
    "agent_studio.agents", "agent_studio.tools", "agent_studio.knowledge_base", "agent_studio.regression_tests",
) + CAP_ITEM_KEYS

TAB_BASIC = "agent_studio.agents.tab.basic_settings"
TAB_VOICE = "agent_studio.agents.tab.voice_models"
TAB_TOOLS = "agent_studio.agents.tab.tools"
TAB_TRANSFERS = "agent_studio.agents.tab.transfers"
TAB_ADVANCED = "agent_studio.agents.tab.advanced_settings"
TAB_BACKGROUND = "agent_studio.agents.tab.background_audio"
TAB_POST_CALL = "agent_studio.agents.tab.post_call_analysis"
TAB_ANALYTICS = "agent_studio.agents.tab.advanced_analytics"
ACTION_TEST = "agent_studio.agents.action.test_agent"
ACTION_PUBLISH = "agent_studio.agents.action.publish"
ACTION_REVERT = "agent_studio.agents.action.revert_version"
ACTION_NEW_AGENT = "agent_studio.agents.action.new_agent"
ACTION_EDIT_DETAILS = "agent_studio.agents.action.edit_details"
ACTION_DELETE_AGENT = "agent_studio.agents.action.delete_agent"
ACTION_NEW_TOOL = "agent_studio.tools.action.new_tool"
ACTION_EDIT_TOOL = "agent_studio.tools.action.edit_tool"
ACTION_DELETE_TOOL = "agent_studio.tools.action.delete_tool"
ACTION_TEST_TOOL = "agent_studio.tools.action.test_tool"
ACTION_NEW_COLLECTION = "agent_studio.knowledge_base.action.new_collection"
ACTION_DELETE_COLLECTION = "agent_studio.knowledge_base.action.delete_collection"
ACTION_UPLOAD_DOCUMENTS = "agent_studio.knowledge_base.action.upload_documents"
ACTION_DELETE_DOCUMENTS = "agent_studio.knowledge_base.action.delete_documents"
ACTION_NEW_SCENARIO = "agent_studio.regression_tests.action.new_scenario"
ACTION_BUILD_SCENARIO = "agent_studio.regression_tests.action.build_scenario"
ACTION_DELETE_SCENARIO = "agent_studio.regression_tests.action.delete_scenario"
ACTION_RUN_SUITE = "agent_studio.regression_tests.action.run_suite"

# The agent settings "Edit name and category" controls. Not the other fields of the header (agent type, telephony links).
EDIT_DETAILS_FIELDS: frozenset[str] = frozenset({"name", "client", "industry"})

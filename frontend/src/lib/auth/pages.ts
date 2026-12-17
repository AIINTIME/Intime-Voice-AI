/**
 * Pages and sub-pages an Admin can give a User access to (the same keys as backend/app/models/catalogue.py), and the route
 * each one owns. This is only about what to SHOW: the server is what actually refuses a request.
 *
 * A page is a sidebar item ("agent_studio"). A sub-page is one tab or screen inside it ("agent_studio.tools"); a page with
 * no tabs has one default sub-page, "<page>.main". An Admin sets No access, View or Edit per sub-page for each User.
 */
export type PageKey =
  | "dashboard"
  | "agent_studio"
  | "second_brain"
  | "telephony"
  | "call_history"
  | "contacts"
  | "outbound_campaigns"
  | "campaign_results"
  | "campaign_management"
  | "simulation"
  | "evaluations"
  | "integrations"
  | "developers"
  | "customer_support"
  | "settings";

/** What a person may do on a page or sub-page. No access is the absence of a level. Edit includes View. */
export type AccessLevel = "view" | "edit";

export interface PageRoute {
  page: PageKey;
  /** Every route under this path belongs to the page. The longest matching root wins. */
  root: string;
  /** Where the page opens from the sidebar. */
  home: string;
  label: string;
}

/** In sidebar order. */
export const PAGE_ROUTES: readonly PageRoute[] = [
  { page: "dashboard", root: "/dashboard", home: "/dashboard", label: "Dashboard" },
  { page: "agent_studio", root: "/agent-studio", home: "/agent-studio/agents", label: "Agent Studio" },
  { page: "second_brain", root: "/second-brain", home: "/second-brain/telephone-gpt", label: "Second Brain" },
  { page: "telephony", root: "/telephony", home: "/telephony/phone-numbers", label: "Telephony" },
  { page: "call_history", root: "/calls", home: "/calls", label: "Call History" },
  { page: "contacts", root: "/calls/contacts", home: "/calls/contacts", label: "Contacts" },
  { page: "outbound_campaigns", root: "/calls/campaigns", home: "/calls/campaigns", label: "Outbound Campaigns" },
  { page: "campaign_results", root: "/calls/campaigns/results", home: "/calls/campaigns/results", label: "Campaign Results" },
  { page: "campaign_management", root: "/campaigns/management", home: "/campaigns/management", label: "Campaign Management" },
  { page: "simulation", root: "/simulation", home: "/simulation", label: "Simulation" },
  { page: "evaluations", root: "/evaluations", home: "/evaluations/evaluators", label: "Evaluations" },
  { page: "integrations", root: "/integrations", home: "/integrations", label: "Integrations" },
  { page: "developers", root: "/developers", home: "/developers/api-keys", label: "Developers" },
  { page: "customer_support", root: "/campaigns/customer-support", home: "/campaigns/customer-support", label: "Customer Support" },
  { page: "settings", root: "/settings", home: "/settings", label: "Settings" },
];

/** Where a page opens from the sidebar, with no access check at all — the fixed route, not "the first sub-page this
 *  person may open" (see roles.ts's pageHome for that). Used for a test_admin account, whose menu is fixed by the role
 *  and must not depend on whatever per-user access record the backend happens to have on file for it. */
export function pageDefaultHome(page: PageKey): string {
  return PAGE_ROUTES.find((r) => r.page === page)!.home;
}

/** The page that owns a path, or null for a path that belongs to none (the widgets demos). */
export function pageForPath(pathname: string | null | undefined): PageKey | null {
  if (!pathname) return null;
  let best: PageRoute | null = null;
  for (const route of PAGE_ROUTES) {
    const hit = pathname === route.root || pathname.startsWith(route.root + "/");
    if (hit && (!best || route.root.length > best.root.length)) best = route;
  }
  return best ? best.page : null;
}

export interface SubPageRoute {
  /** The sub-page key, e.g. "agent_studio.tools". */
  sub: string;
  /** Every route under this path belongs to the sub-page. The longest matching root wins. */
  root: string;
  /** Where it opens when a menu or a redirect sends someone to it. Absent for routes that are only reachable from inside. */
  home?: string;
}

/** Which sub-page owns which route. In sidebar order, so the first one a person may open is where their page opens. */
export const SUB_PAGE_ROUTES: readonly SubPageRoute[] = [
  { sub: "dashboard.main", root: "/dashboard", home: "/dashboard" },
  { sub: "agent_studio.agents", root: "/agent-studio/agents", home: "/agent-studio/agents" },
  { sub: "agent_studio.tools", root: "/agent-studio/tools", home: "/agent-studio/tools" },
  { sub: "agent_studio.knowledge_base", root: "/agent-studio/knowledge-base", home: "/agent-studio/knowledge-base" },
  { sub: "agent_studio.regression_tests", root: "/agent-studio/regression-tests", home: "/agent-studio/regression-tests" },
  { sub: "agent_studio.agents", root: "/agent-studio/mcps" }, // not in the tab strip; part of the agent builder
  { sub: "agent_studio.agents", root: "/agent-studio" },
  { sub: "second_brain.telephone_gpt", root: "/second-brain/telephone-gpt", home: "/second-brain/telephone-gpt" },
  { sub: "second_brain.prompt_builder", root: "/second-brain/prompt-builder", home: "/second-brain/prompt-builder" },
  { sub: "second_brain.persona_builder", root: "/second-brain/persona-builder", home: "/second-brain/persona-builder" },
  { sub: "second_brain.template_builders", root: "/second-brain/template-builders", home: "/second-brain/template-builders" },
  { sub: "second_brain.telephone_gpt", root: "/second-brain" },
  { sub: "telephony.phone_numbers", root: "/telephony/phone-numbers", home: "/telephony/phone-numbers" },
  { sub: "telephony.agent_mapping", root: "/telephony/agent-mapping", home: "/telephony/agent-mapping" },
  { sub: "telephony.phone_numbers", root: "/telephony" },
  // Call History is one screen; its Export and Bulk and Scheduled sub-pages are controls on it, so the screen opens for a
  // person with any of the three (a page key here means "any of its sub-pages").
  { sub: "call_history", root: "/calls", home: "/calls" },
  { sub: "contacts.main", root: "/calls/contacts", home: "/calls/contacts" },
  { sub: "outbound_campaigns.main", root: "/calls/campaigns", home: "/calls/campaigns" },
  { sub: "campaign_results.main", root: "/calls/campaigns/results", home: "/calls/campaigns/results" },
  { sub: "campaign_management.main", root: "/campaigns/management", home: "/campaigns/management" },
  { sub: "simulation.main", root: "/simulation", home: "/simulation" },
  { sub: "evaluations.evaluators", root: "/evaluations/evaluators", home: "/evaluations/evaluators" },
  { sub: "evaluations.results", root: "/evaluations/results", home: "/evaluations/results" },
  { sub: "evaluations.audit_logs", root: "/evaluations/audit-logs", home: "/evaluations/audit-logs" },
  { sub: "evaluations.evaluators", root: "/evaluations" },
  { sub: "integrations.main", root: "/integrations", home: "/integrations" },
  { sub: "integrations.main", root: "/developers/webhooks" }, // only redirects to Integrations
  { sub: "developers.api_keys", root: "/developers/api-keys", home: "/developers/api-keys" },
  { sub: "developers.mcp", root: "/developers/mcp", home: "/developers/mcp" },
  { sub: "developers.api_keys", root: "/developers" },
  { sub: "customer_support.main", root: "/campaigns/customer-support", home: "/campaigns/customer-support" },
];

/** The sub-page that owns a path, or null for a path that belongs to none (the widgets demos, Settings). */
export function subPageForPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  let best: SubPageRoute | null = null;
  for (const route of SUB_PAGE_ROUTES) {
    const hit = pathname === route.root || pathname.startsWith(route.root + "/");
    if (hit && (!best || route.root.length > best.root.length)) best = route;
  }
  return best ? best.sub : null;
}

/** The page a sub-page belongs to ("agent_studio.tools" -> "agent_studio"). */
export function pageOfSub(sub: string): string {
  const dot = sub.indexOf(".");
  return dot === -1 ? sub : sub.slice(0, dot);
}

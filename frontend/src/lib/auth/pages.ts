/**
 * The 15 pages an Admin can switch on for a User (the same keys as backend/app/models/access.py PAGE_KEYS), and the
 * route each one owns. This is only about what to SHOW: the server is what actually refuses a request.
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

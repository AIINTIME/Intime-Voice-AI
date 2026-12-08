// Every KPI a user can place on the Dashboard.
//
// Two separate things, on purpose:
//  - the Add KPI panel shows each KPI with SAMPLE numbers (KPI_PREVIEW_SAMPLES) so people can see what it looks like;
//  - a KPI placed on the page shows REAL data when it is in LIVE_KPI_IDS, and a blank zero state otherwise.
// Sample numbers never reach the page itself.

export type KpiCategory = "calls" | "leads" | "business" | "operations";

/** How a small KPI card is drawn. Every KPI has its own design; the preview in the panel uses the same one. */
export type KpiDesign =
  | "classic" | "bars" | "ring" | "dark" | "gauge" | "calendar" | "solid" | "progress" | "avatars" | "alert" | "chips" | "spotlight";

/** "kpi" = a small card in the KPI row; "widget" = a large chart or table in the area below it. */
export type DashboardZone = "kpi" | "widget";

export interface KpiMeta {
  id: string;
  icon: string;
  color: string;
  category: KpiCategory;
  zone: DashboardZone;
  /** KPI cards only: the visual design of the card. */
  design?: KpiDesign;
  /** Widgets only: share of a row this widget takes by default (percent), so the default layout matches the original rows. */
  basisPct?: number;
  /** Widgets only: takes a full row once the page is narrower than 1360px, as the original layout did. */
  fullWhenNarrow?: boolean;
  label: { key: string; fallback: string };
  description: { key: string; fallback: string };
}

export const KPI_CATEGORIES: { id: KpiCategory; key: string; fallback: string }[] = [
  { id: "calls", key: "dashboard.kpiCat.calls", fallback: "Calls" },
  { id: "leads", key: "dashboard.kpiCat.leads", fallback: "Leads" },
  { id: "business", key: "dashboard.kpiCat.business", fallback: "Business" },
  { id: "operations", key: "dashboard.kpiCat.operations", fallback: "Operations" },
];

export const KPI_CATALOG: KpiMeta[] = [
  {
    id: "calls", icon: "Phone", color: "#2f9a6a", category: "calls", zone: "kpi", design: "classic",
    label: { key: "dashboard.kpi.totalCalls", fallback: "Total Calls" },
    description: { key: "dashboard.kpiDesc.calls", fallback: "Calls placed in the selected period." },
  },
  {
    id: "connected", icon: "Users", color: "#22c55e", category: "calls", zone: "kpi", design: "bars",
    label: { key: "dashboard.kpi.connected", fallback: "Connected Calls" },
    description: { key: "dashboard.kpiDesc.connected", fallback: "Calls that the contact answered." },
  },
  {
    id: "connectRate", icon: "PhoneIncoming", color: "#0ea5e9", category: "calls", zone: "kpi", design: "ring",
    label: { key: "dashboard.kpi.connectRate", fallback: "Connect Rate" },
    description: { key: "dashboard.kpiDesc.connectRate", fallback: "Share of calls that were answered." },
  },
  {
    id: "qualified", icon: "Filter", color: "#8b5cf6", category: "leads", zone: "kpi", design: "dark",
    label: { key: "dashboard.kpi.qualified", fallback: "Qualified Leads" },
    description: { key: "dashboard.kpiDesc.qualified", fallback: "Calls marked as a qualified lead." },
  },
  {
    id: "qualRate", icon: "Target", color: "#a855f7", category: "leads", zone: "kpi", design: "gauge",
    label: { key: "dashboard.kpi.qualRate", fallback: "Qualification Rate" },
    description: { key: "dashboard.kpiDesc.qualRate", fallback: "Share of connected calls that became qualified leads." },
  },
  {
    id: "appointments", icon: "CalendarCheck", color: "#f59e0b", category: "leads", zone: "kpi", design: "calendar",
    label: { key: "dashboard.kpi.appointments", fallback: "Appointments" },
    description: { key: "dashboard.kpiDesc.appointments", fallback: "Appointments booked by your agents." },
  },
  {
    id: "revenue", icon: "IndianRupee", color: "#2f9a6a", category: "business", zone: "kpi", design: "solid",
    label: { key: "dashboard.kpi.revenue", fallback: "Revenue" },
    description: { key: "dashboard.kpiDesc.revenue", fallback: "Revenue linked to voice AI calls." },
  },
  {
    id: "conversion", icon: "Zap", color: "#ec4899", category: "business", zone: "kpi", design: "progress",
    label: { key: "dashboard.kpi.conversion", fallback: "Conversion Rate" },
    description: { key: "dashboard.kpiDesc.conversion", fallback: "Share of contacts converted to customers." },
  },
  {
    id: "activeAgents", icon: "Bot", color: "#14b8a6", category: "operations", zone: "kpi", design: "avatars",
    label: { key: "dashboard.kpi.activeAgents", fallback: "Active Agents" },
    description: { key: "dashboard.kpiDesc.activeAgents", fallback: "Agents currently live in Agent Studio." },
  },
  {
    id: "openAlerts", icon: "BellRing", color: "#ef4444", category: "operations", zone: "kpi", design: "alert",
    label: { key: "dashboard.kpi.openAlerts", fallback: "Open Alerts" },
    description: { key: "dashboard.kpiDesc.openAlerts", fallback: "Operational issues that need attention." },
  },
  {
    id: "languagesUsed", icon: "Languages", color: "#6366f1", category: "operations", zone: "kpi", design: "chips",
    label: { key: "dashboard.kpi.languagesUsed", fallback: "Languages Used" },
    description: { key: "dashboard.kpiDesc.languagesUsed", fallback: "Agent languages that handled calls." },
  },
  {
    id: "topAgent", icon: "Trophy", color: "#f59e0b", category: "operations", zone: "kpi", design: "spotlight",
    label: { key: "dashboard.kpi.topAgent", fallback: "Top Agent" },
    description: { key: "dashboard.kpiDesc.topAgent", fallback: "Best agent by qualified leads." },
  },
  // ---- large widgets: the charts and tables that were always on the page. They sit in the same themed categories as the KPI cards ----
  {
    id: "callsChart", icon: "Filter", color: "#2f9a6a", category: "calls", zone: "widget", basisPct: 43.24, fullWhenNarrow: true,
    label: { key: "dashboard.chart.title", fallback: "Calls & Outcomes" },
    description: { key: "dashboard.chart.sub", fallback: "Volume and conversion trends for the selected period" },
  },
  {
    id: "funnel", icon: "Filter", color: "#2f9a6a", category: "leads", zone: "widget", basisPct: 32.43,
    label: { key: "dashboard.funnel.title", fallback: "Campaign Funnel" },
    description: { key: "dashboard.funnel.sub", fallback: "From uploaded contacts to converted customers" },
  },
  {
    id: "languages", icon: "Filter", color: "#2f9a6a", category: "operations", zone: "widget", basisPct: 24.32,
    label: { key: "dashboard.langDist.title", fallback: "Language Distribution" },
    description: { key: "dashboard.langDist.sub", fallback: "Share of calls by agent language" },
  },
  {
    id: "recent", icon: "Filter", color: "#2f9a6a", category: "calls", zone: "widget", basisPct: 54.65, fullWhenNarrow: true,
    label: { key: "dashboard.recent.title", fallback: "Recent Conversations" },
    description: { key: "dashboard.recent.sub", fallback: "Latest completed and in-progress interactions" },
  },
  {
    id: "topAgents", icon: "Filter", color: "#2f9a6a", category: "operations", zone: "widget", basisPct: 23.26,
    label: { key: "dashboard.top.title", fallback: "Top Agent Performance" },
    description: { key: "dashboard.top.desc", fallback: "Agents ranked by qualified leads or connect rate" },
  },
  {
    id: "alerts", icon: "Filter", color: "#2f9a6a", category: "operations", zone: "widget", basisPct: 22.09,
    label: { key: "dashboard.alerts.title", fallback: "Alerts & Exceptions" },
    description: { key: "dashboard.alerts.sub", fallback: "Operational issues requiring attention." },
  },
];

/** KPIs wired to real data. Every other KPI starts as a zero state when added. To switch one on, add its id here
 *  (page.tsx already computes the real value for Connect Rate, Qualification Rate, Active Agents, Open Alerts,
 *  Languages Used and Top Agent). */
export const LIVE_KPI_IDS: ReadonlySet<string> = new Set(["calls", "connected", "qualified"]);

interface PreviewSample {
  value: string;
  delta: { dir: "up" | "down"; pct: string; good: boolean };
  trend: number[];
  /** Replaces the "vs. yesterday" line. `params` fill {placeholders} in `fallback`. */
  caption?: { key: string; fallback: string; params?: Record<string, string | number> };
  noSpark?: boolean;
  textValue?: boolean;
  /** Pills for the Languages Used card. */
  chips?: string[];
}

const up = (pct: string) => ({ dir: "up" as const, pct, good: true });

/** SAMPLE data for the Add KPI panel previews only. Not real, not shown on the dashboard. */
export const KPI_PREVIEW_SAMPLES: Record<string, PreviewSample> = {
  calls: { value: "12,480", delta: up("12%"), trend: [3, 4.2, 3.6, 5, 4.4, 5.6, 5.2, 7.4] },
  connected: { value: "8,972", delta: up("8%"), trend: [3, 3.6, 3.2, 4.6, 4.2, 5.4, 5.8, 7.2] },
  connectRate: { value: "71.9%", delta: up("3%"), trend: [4.6, 4.9, 4.7, 5.2, 5, 5.5, 5.4, 6.1] },
  qualified: { value: "1,246", delta: up("15%"), trend: [3, 3.8, 3.4, 4.8, 4.2, 5.6, 5.2, 7.4] },
  qualRate: { value: "13.9%", delta: up("6%"), trend: [3.2, 3.5, 3.4, 4, 3.8, 4.4, 4.3, 5.2] },
  appointments: { value: "318", delta: up("9%"), trend: [4, 3.2, 4.6, 3.8, 5.2, 4.4, 5, 6] },
  revenue: { value: "₹ 28.4L", delta: up("22%"), trend: [2.5, 3.4, 3, 4.2, 3.6, 5, 4.6, 7.2] },
  conversion: { value: "68.2%", delta: up("4%"), trend: [3.2, 4, 3.4, 4.6, 4, 5.4, 5, 6.8] },
  activeAgents: {
    value: "12", delta: up("0%"), trend: [0, 0], noSpark: true,
    caption: { key: "dashboard.kpi.agentsTotal", fallback: "{n} in total", params: { n: 14 } },
  },
  openAlerts: {
    value: "5", delta: up("0%"), trend: [0, 0], noSpark: true,
    caption: { key: "dashboard.kpi.alertsHigh", fallback: "{n} high priority", params: { n: 2 } },
  },
  languagesUsed: {
    value: "6", delta: up("0%"), trend: [0, 0], noSpark: true,
    caption: { key: "dashboard.kpi.languagesCaption", fallback: "Languages with calls" },
    chips: ["English", "Hindi", "Bengali", "Tamil", "Marathi", "Telugu"],
  },
  topAgent: {
    value: "Realty Advisor", delta: up("0%"), trend: [0, 0], noSpark: true, textValue: true,
    caption: { key: "dashboard.kpi.topAgentLeads", fallback: "{n} qualified leads", params: { n: 28 } },
  },
};

export const KPI_META: Record<string, KpiMeta> = Object.fromEntries(KPI_CATALOG.map((m) => [m.id, m]));

/** What a user sees until they customise the page: the original six cards and six widgets, in the original order. */
export const DEFAULT_KPI_IDS = ["calls", "connected", "qualified", "appointments", "revenue", "conversion"];
export const DEFAULT_WIDGET_IDS = ["callsChart", "funnel", "languages", "recent", "topAgents", "alerts"];

export interface DashboardLayout {
  kpis: string[];
  widgets: string[];
}

export const DEFAULT_LAYOUT: DashboardLayout = { kpis: DEFAULT_KPI_IDS, widgets: DEFAULT_WIDGET_IDS };

// ---- persistence (browser-local, per device) -------------------------------------------------
// Exposed as an external store so the page can read it with useSyncExternalStore: the server render
// sees `undefined` ("not read yet") and the client then swaps in the saved layout without a hydration mismatch.

const STORAGE_KEY = "voiceops.dashboard.layout.v2";
const LEGACY_KEY = "voiceops.dashboard.kpis.v1"; // v1 saved only the KPI row; it is still read so nobody loses their layout
const listeners = new Set<() => void>();
let memoryRaw: string | null = null; // fallback when localStorage is blocked (private mode, policy)

export function subscribeLayout(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function getLayoutSnapshot(): string | null {
  try {
    const current = window.localStorage.getItem(STORAGE_KEY);
    if (current) return current;
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) return `{"kpis":${legacy}}`; // no "widgets" key: the widgets fall back to their defaults
  } catch {
    // fall through to the in-memory copy
  }
  return memoryRaw;
}

export function getLayoutServerSnapshot(): undefined {
  return undefined;
}

function cleanIds(value: unknown, zone: DashboardZone, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<string>();
  return value.filter((id): id is string => typeof id === "string" && KPI_META[id]?.zone === zone && !seen.has(id) && !!seen.add(id));
}

export function parseLayout(raw: string | null | undefined): DashboardLayout {
  if (!raw) return DEFAULT_LAYOUT;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_LAYOUT;
    const obj = parsed as { kpis?: unknown; widgets?: unknown };
    return { kpis: cleanIds(obj.kpis, "kpi", DEFAULT_KPI_IDS), widgets: cleanIds(obj.widgets, "widget", DEFAULT_WIDGET_IDS) };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveLayout(layout: DashboardLayout): void {
  const raw = JSON.stringify(layout);
  memoryRaw = raw;
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    // keep the in-memory copy
  }
  listeners.forEach((l) => l());
}

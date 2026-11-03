// Executive Dashboard data — ported from the InTime Voice AI repo (src/data/Dashboard.js).
// `trend` arrays feed the KPI sparklines. `delta.good` says whether the change is favourable.

export type Tone = "green" | "blue" | "orange" | "red" | "indigo" | "gray";

export interface Kpi {
  key: string;
  label: string;
  icon: string;
  value: string;
  delta: { dir: "up" | "down"; pct: string; good: boolean };
  color: string;
  trend: number[];
}

export interface Series {
  key: string;
  label: string;
  color: string;
  values: number[];
}

export interface CallsOutcomes {
  range: string;
  /** `day`/`weekday` are the two axis lines (weekday may be "" for week/month buckets); `full` is
   *  the tooltip heading for that bucket. */
  labels: { day: string; weekday: string; full?: string }[];
  series: Series[];
  yMax: number;
  yTicks: number[];
}

export interface FunnelStage { label: string; value: number; color: string; color2: string }
export interface LanguageShare { language: string; pct: number; color: string }
export interface Conversation {
  id: number;
  name: string;
  initials: string;
  phone: string;
  agent: string;
  language: string;
  duration: string;
  outcome: { label: string; tone: Tone };
  status: { label: string; tone: Tone };
}
export interface AgentMetric { key: "qualified" | "appointments" | "connect"; label: string }
export interface TopAgent { name: string; values: Record<AgentMetric["key"], number> }
export interface Alert {
  id: number;
  title: string;
  detail: string;
  time: string;
  severity: "High" | "Medium" | "Low";
  tone: Tone;
  icon: string;
}

export const pageMeta = {
  title: "Executive Dashboard",
  subtitle: "Overview of voice AI operations, campaign outcomes and platform health.",
};

export const workspace = { name: "INTIME Demo", short: "ID" };

export const kpis: Kpi[] = [
  { key: "calls", label: "Calls Today", icon: "Phone", value: "12,480", delta: { dir: "up", pct: "12%", good: true }, color: "#2563eb", trend: [3, 4.2, 3.6, 5, 4.4, 5.6, 5.2, 7.4] },
  { key: "connected", label: "Connected Calls", icon: "Users", value: "8,972", delta: { dir: "up", pct: "8%", good: true }, color: "#22c55e", trend: [3, 3.6, 3.2, 4.6, 4.2, 5.4, 5.8, 7.2] },
  { key: "qualified", label: "Qualified Leads", icon: "Filter", value: "1,246", delta: { dir: "up", pct: "15%", good: true }, color: "#8b5cf6", trend: [3, 3.8, 3.4, 4.8, 4.2, 5.6, 5.2, 7.4] },
  { key: "appointments", label: "Appointments", icon: "CalendarCheck", value: "318", delta: { dir: "up", pct: "9%", good: true }, color: "#f59e0b", trend: [4, 3.2, 4.6, 3.8, 5.2, 4.4, 5, 6] },
  { key: "revenue", label: "Revenue", icon: "IndianRupee", value: "₹ 28.4L", delta: { dir: "up", pct: "22%", good: true }, color: "#2563eb", trend: [2.5, 3.4, 3, 4.2, 3.6, 5, 4.6, 7.2] },
  { key: "conversion", label: "Conversion Rate", icon: "Zap", value: "68.2%", delta: { dir: "up", pct: "4%", good: true }, color: "#ec4899", trend: [3.2, 4, 3.4, 4.6, 4, 5.4, 5, 6.8] },
];

export const callsOutcomes: CallsOutcomes = {
  range: "Last 7 days",
  labels: [
    { day: "Apr 21", weekday: "Mon" },
    { day: "Apr 22", weekday: "Tue" },
    { day: "Apr 23", weekday: "Wed" },
    { day: "Apr 24", weekday: "Thu" },
    { day: "Apr 25", weekday: "Fri" },
    { day: "Apr 26", weekday: "Sat" },
    { day: "Apr 27", weekday: "Sun" },
  ],
  // values are in thousands of calls
  series: [
    { key: "total", label: "Total Calls", color: "#2563eb", values: [11.8, 14.0, 14.6, 13.9, 16.7, 12.7, 14.5] },
    { key: "connected", label: "Connected Calls", color: "#16a34a", values: [6.8, 8.3, 9.0, 8.6, 10.8, 8.9, 9.7] },
    { key: "qualified", label: "Qualified Leads", color: "#8b5cf6", values: [2.2, 3.1, 3.8, 3.5, 4.0, 3.4, 3.8] },
    { key: "appointments", label: "Appointments", color: "#f59e0b", values: [0.7, 1.0, 1.3, 1.1, 1.5, 1.1, 1.4] },
  ],
  yMax: 20,
  yTicks: [0, 5, 10, 15, 20],
};

export const campaignFunnel: FunnelStage[] = [
  { label: "Uploaded Contacts", value: 18540, color: "#3b82f6", color2: "#60a5fa" },
  { label: "Calls Attempted", value: 14920, color: "#22c55e", color2: "#4ade80" },
  { label: "Connected", value: 8972, color: "#8b5cf6", color2: "#a78bfa" },
  { label: "Qualified", value: 1246, color: "#f59e0b", color2: "#fbbf24" },
  { label: "Appointments", value: 318, color: "#ec4899", color2: "#f472b6" },
  { label: "Converted", value: 74, color: "#ef4444", color2: "#f87171" },
];

export const languageDistribution: LanguageShare[] = [
  { language: "English", pct: 34, color: "#2563eb" },
  { language: "Hindi", pct: 28, color: "#22c55e" },
  { language: "Bengali", pct: 12, color: "#8b5cf6" },
  { language: "Tamil", pct: 9, color: "#f59e0b" },
  { language: "Marathi", pct: 7, color: "#ef4444" },
  { language: "English + Hindi", pct: 6, color: "#6366f1" },
  { language: "Other", pct: 4, color: "#94a3b8" },
];

export const recentConversations: Conversation[] = [
  { id: 1, name: "Rahul Sharma", initials: "RS", phone: "+91 98765 43210", agent: "Realty Advisor", language: "Hindi", duration: "03:18", outcome: { label: "Qualified", tone: "green" }, status: { label: "Completed", tone: "green" } },
  { id: 2, name: "Farhana Akter", initials: "FA", phone: "+91 91234 56789", agent: "Admission Counsellor", language: "Bengali", duration: "04:52", outcome: { label: "Appointment Booked", tone: "blue" }, status: { label: "Completed", tone: "green" } },
  { id: 3, name: "S. Banerjee", initials: "SB", phone: "+91 98301 24567", agent: "Customer Support", language: "English + Bengali", duration: "02:41", outcome: { label: "Follow-Up Needed", tone: "orange" }, status: { label: "Completed", tone: "green" } },
  { id: 4, name: "Vinod Nair", initials: "VN", phone: "+91 97658 70901", agent: "Collections Agent", language: "English", duration: "01:56", outcome: { label: "Promise to Pay", tone: "blue" }, status: { label: "Completed", tone: "green" } },
  { id: 5, name: "Priya Singh", initials: "PS", phone: "+91 98123 45678", agent: "Healthcare Front Desk", language: "Hindi", duration: "03:06", outcome: { label: "Escalated", tone: "red" }, status: { label: "Live", tone: "blue" } },
];

export const topAgentMetrics: AgentMetric[] = [
  { key: "qualified", label: "Qualified Leads" },
  { key: "appointments", label: "Appointments" },
  { key: "connect", label: "Connect Rate" },
];

export const topAgents: TopAgent[] = [
  { name: "Realty Advisor", values: { qualified: 28.4, appointments: 31.2, connect: 76.4 } },
  { name: "Admission Counsellor", values: { qualified: 24.1, appointments: 26.8, connect: 72.9 } },
  { name: "Support Assistant", values: { qualified: 18.7, appointments: 14.3, connect: 81.5 } },
  { name: "Collections Agent", values: { qualified: 12.6, appointments: 17.9, connect: 64.2 } },
  { name: "Interview Assistant", values: { qualified: 9.8, appointments: 9.8, connect: 69.8 } },
];

export const rankColors = ["#2563eb", "#22c55e", "#8b5cf6", "#f59e0b", "#ec4899"];

export const alerts: Alert[] = [
  { id: 1, title: "Telephony latency spike", detail: "Avg. latency at 2.8s (threshold 2.0s)", time: "12 min ago", severity: "High", tone: "red", icon: "CircleAlert" },
  { id: 2, title: "High failed call rate", detail: "8.4% failed calls in last 30 minutes", time: "28 min ago", severity: "Medium", tone: "orange", icon: "TriangleAlert" },
  { id: 3, title: "TTS fallback rate increased", detail: "Fallback to secondary TTS at 6.1%", time: "1 hour ago", severity: "Medium", tone: "orange", icon: "TriangleAlert" },
  { id: 4, title: "Simulation score below threshold", detail: "Agent 'Support Assistant' scored 62%", time: "2 hours ago", severity: "Low", tone: "blue", icon: "Info" },
  { id: 5, title: "API rate limit approaching", detail: "82% of daily limit consumed", time: "3 hours ago", severity: "Medium", tone: "orange", icon: "TriangleAlert" },
  { id: 6, title: "Storage threshold", detail: "Call recordings storage at 78%", time: "5 hours ago", severity: "Low", tone: "blue", icon: "Info" },
];

export const industryTypes = [
  "Travel",
  "Marketplaces",
  "Healthcare",
  "Education",
  "HR & Recruitment",
  "E-Commerce",
  "IT services",
  "Logistics",
  "FMCG",
  "Real Estate",
  "Hyperlocal",
  "Manufacturing",
  "Hospitality",
  "Marketing & Advertising",
  "Food & Beverage",
  "NGO & Social Enterprises",
  "BFSI & NBFC",
  "Others",
] as const;

export type IndustryType = (typeof industryTypes)[number];

export type OrgStatus = "onboarding" | "active" | "suspended";

export interface Organization {
  id: string;
  name: string;
  logoUrl: string | null;
  registrationNo: string;
  gstin: string;
  pan: string;
  registeredAddress: string;
  industryType: IndustryType | null;
  timezone: string;
  region: "India — DPDP";
  status: OrgStatus;
  createdAt: string;
}

export const organizations: Organization[] = [
  { id: "org-hit", name: "HIT", logoUrl: null, registrationNo: "FRN-HIT-2025-014", gstin: "19AAECH1234F1Z5", pan: "AAECH1234F", registeredAddress: "Salt Lake Sector V, Kolkata, WB 700091", industryType: "Education", timezone: "Asia/Kolkata", region: "India — DPDP", status: "active", createdAt: "2025-11-02" },
  { id: "org-psvoice", name: "PS Voice AI", logoUrl: null, registrationNo: "FRN-PSV-2025-021", gstin: "19AAJCP5678K1Z2", pan: "AAJCP5678K", registeredAddress: "Sector V, Kolkata, WB 700091", industryType: "IT services", timezone: "Asia/Kolkata", region: "India — DPDP", status: "active", createdAt: "2025-12-10" },
  { id: "org-afe", name: "AI For Everyone", logoUrl: null, registrationNo: "FRN-AFE-2026-003", gstin: "19AADCA9012L1Z8", pan: "AADCA9012L", registeredAddress: "Park Street, Kolkata, WB 700016", industryType: "Education", timezone: "Asia/Kolkata", region: "India — DPDP", status: "active", createdAt: "2026-01-15" },
  { id: "org-c1", name: "Client Pending — Logistics Co", logoUrl: null, registrationNo: "", gstin: "", pan: "", registeredAddress: "", industryType: null, timezone: "Asia/Kolkata", region: "India — DPDP", status: "onboarding", createdAt: "2026-06-20" },
  { id: "org-c2", name: "Client Pending — Real Estate Group", logoUrl: null, registrationNo: "", gstin: "", pan: "", registeredAddress: "", industryType: null, timezone: "Asia/Kolkata", region: "India — DPDP", status: "onboarding", createdAt: "2026-06-28" },
  { id: "org-c3", name: "Client Pending — BFSI Corp", logoUrl: null, registrationNo: "", gstin: "", pan: "", registeredAddress: "", industryType: null, timezone: "Asia/Kolkata", region: "India — DPDP", status: "onboarding", createdAt: "2026-07-05" },
  { id: "org-c4", name: "Client Pending — Hospitality Chain", logoUrl: null, registrationNo: "", gstin: "", pan: "", registeredAddress: "", industryType: null, timezone: "Asia/Kolkata", region: "India — DPDP", status: "onboarding", createdAt: "2026-07-18" },
  { id: "org-c5", name: "Client Pending — FMCG Brand", logoUrl: null, registrationNo: "", gstin: "", pan: "", registeredAddress: "", industryType: null, timezone: "Asia/Kolkata", region: "India — DPDP", status: "onboarding", createdAt: "2026-08-01" },
];

export const userProfile = {
  id: "u1",
  name: "Mainak Chaudhuri",
  email: "mainakchaudhuri671@gmail.com",
  avatarUrl: null as string | null,
  role: "Founder / Platform Admin",
  lastLoginAt: "2026-08-11 09:14 IST",
};

export interface ActiveSession {
  id: string;
  device: string;
  location: string;
  lastActive: string;
  isCurrent: boolean;
}

export const activeSessions: ActiveSession[] = [
  { id: "s1", device: "Chrome — Windows 11", location: "Kolkata, IN", lastActive: "Active now", isCurrent: true },
  { id: "s2", device: "Safari — iPhone 15", location: "Kolkata, IN", lastActive: "2 hr ago", isCurrent: false },
  { id: "s3", device: "Chrome — macOS", location: "Bengaluru, IN", lastActive: "1 day ago", isCurrent: false },
];

export const securityConfig = {
  mfaRequired: true,
  ssoEnabled: false,
  ssoProvider: "",
  ssoMetadataUrl: "",
  sessionTimeoutMinutes: 60,
  ipAllowlist: ["203.0.113.4/32", "198.51.100.0/24"] as string[],
};

export const dataComplianceConfig = {
  recordingRetentionDays: 90,
  defaultConsentLanguage: "English (India)",
  dpdpContactEmail: "compliance@intimevoice.ai",
  dataResidencyRegion: "India",
};

export type ProviderCategory = "llm" | "stt" | "tts";

export const modelAiPreferences = {
  llm: { primary: "Gemini 2.5 Flash", fallback: "GPT-4.1-mini" },
  stt: { primary: "Sarvam", fallback: "Google STT" },
  tts: { primary: "ElevenLabs", fallback: "Fallback TTS" },
};

export const providerOptions: Record<ProviderCategory, string[]> = {
  llm: ["Gemini 2.5 Flash", "GPT-4.1-mini", "GPT-4o", "Claude Sonnet 5"],
  stt: ["Sarvam", "Google STT", "Deepgram", "Whisper"],
  tts: ["ElevenLabs", "Fallback TTS", "Google TTS", "Sarvam TTS"],
};

export type NotificationChannel = "email" | "inApp" | "slack";

export interface NotificationEvent {
  eventType: string;
  group: "Calls" | "Agent Studio" | "Evaluations" | "Campaigns";
  channels: Record<NotificationChannel, boolean>;
}

export const notificationEvents: NotificationEvent[] = [
  { eventType: "Trunk down", group: "Calls", channels: { email: true, inApp: true, slack: false } },
  { eventType: "Call volume spike", group: "Calls", channels: { email: false, inApp: true, slack: false } },
  { eventType: "Recording upload failed", group: "Calls", channels: { email: true, inApp: true, slack: false } },
  { eventType: "Agent published", group: "Agent Studio", channels: { email: false, inApp: true, slack: false } },
  { eventType: "Regression test failed", group: "Agent Studio", channels: { email: true, inApp: true, slack: true } },
  { eventType: "Compliance violation", group: "Evaluations", channels: { email: true, inApp: true, slack: true } },
  { eventType: "Quality score dropped", group: "Evaluations", channels: { email: false, inApp: true, slack: false } },
  { eventType: "Audit log flagged", group: "Evaluations", channels: { email: true, inApp: false, slack: false } },
  { eventType: "Campaign finished", group: "Campaigns", channels: { email: true, inApp: true, slack: false } },
  { eventType: "Campaign target overdue", group: "Campaigns", channels: { email: false, inApp: true, slack: false } },
];

export const personalizationPreference = {
  defaultLandingTabGroup: "Dashboard",
  defaultTableDensity: "comfortable" as "comfortable" | "dense",
  dateFormat: "DD/MM/YYYY",
  timeFormat: "24-hour" as "12-hour" | "24-hour",
  savedFilterDefaults: [
    { id: "f1", name: "My open Call History for HIT" },
    { id: "f2", name: "Unresolved compliance flags" },
  ],
};

export const tabGroupOptions = [
  "Dashboard",
  "Calls",
  "Agent Studio",
  "Evaluations",
  "Integrations",
  "Developers",
  "Second Brain",
  "Widgets",
];

export const dateFormatOptions = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"];

export type ConnectorType = "CRM" | "Omnichannel" | "Secondary Carrier" | "MCP";

export interface ConnectorSummary {
  name: string;
  type: ConnectorType;
  status: "connected" | "degraded" | "disconnected";
  lastChecked: string;
  manageHref: string;
}

export const connectorsSummary: ConnectorSummary[] = [
  { name: "HubSpot CRM", type: "CRM", status: "connected", lastChecked: "3 min ago", manageHref: "/integrations/crm" },
  { name: "Salesforce", type: "CRM", status: "disconnected", lastChecked: "2 days ago", manageHref: "/integrations/crm" },
  { name: "WhatsApp Business", type: "Omnichannel", status: "connected", lastChecked: "1 min ago", manageHref: "/integrations/omnichannel" },
  { name: "Email Channel", type: "Omnichannel", status: "connected", lastChecked: "5 min ago", manageHref: "/integrations/omnichannel" },
  { name: "Secondary SIP Carrier — Airtel", type: "Secondary Carrier", status: "connected", lastChecked: "8 min ago", manageHref: "/calls/sip-trunk" },
  { name: "Knowledge Base MCP", type: "MCP", status: "connected", lastChecked: "2 min ago", manageHref: "/developers/mcp" },
  { name: "CRM Sync MCP", type: "MCP", status: "degraded", lastChecked: "14 min ago", manageHref: "/developers/mcp" },
];

export const billingUsageStrip = {
  totalMinutes: "28,410",
  estimatedCost: "$4,286.90",
  daysLeftInPeriod: 12,
};

export interface BillingUsageRow {
  provider: string;
  metric: "Minutes" | "Characters" | "Tokens";
  usage: string;
  estimatedCost: string;
}

export const billingUsageByProvider: BillingUsageRow[] = [
  { provider: "Vobiz (Telephony)", metric: "Minutes", usage: "28,410", estimatedCost: "$1,704.60" },
  { provider: "Sarvam (STT)", metric: "Minutes", usage: "26,980", estimatedCost: "$647.52" },
  { provider: "ElevenLabs (TTS)", metric: "Characters", usage: "4,820,000", estimatedCost: "$1,205.00" },
  { provider: "Gemini 2.5 Flash (LLM)", metric: "Tokens", usage: "18,240,000", estimatedCost: "$620.16" },
  { provider: "GPT-4.1-mini (LLM fallback)", metric: "Tokens", usage: "1,120,000", estimatedCost: "$109.62" },
];

export interface Invoice {
  id: string;
  period: string;
  amount: string;
  status: "paid" | "due";
  pdfUrl: string;
}

export const invoices: Invoice[] = [
  { id: "inv-2026-07", period: "Jul 2026", amount: "$4,102.30", status: "paid", pdfUrl: "#" },
  { id: "inv-2026-06", period: "Jun 2026", amount: "$3,884.15", status: "paid", pdfUrl: "#" },
  { id: "inv-2026-05", period: "May 2026", amount: "$3,512.80", status: "paid", pdfUrl: "#" },
  { id: "inv-2026-08", period: "Aug 2026 (in progress)", amount: "$4,286.90", status: "due", pdfUrl: "#" },
];

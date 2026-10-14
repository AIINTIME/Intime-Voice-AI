// Mock data for the Calls tab group (Contacts, Call History, Outbound Campaigns, SIP Trunk, Recordings).
// Shapes mirror the indicative API contracts — swap for real fetches without touching component props.

// Fixed instead of Date.now(): this module re-evaluates per SSR request, and
// Date.now() would drift between the server render and the client hydration,
// producing a text mismatch on every relative timestamp derived from it.
const MOCK_NOW = new Date("2026-08-14T12:00:00Z").getTime();

export type Direction = "inbound" | "outbound";

export type Disposition =
  | "Qualified Lead"
  | "Follow-up Needed"
  | "Not Interested"
  | "Voicemail"
  | "No Answer"
  | "Call Dropped";

export const dispositionStatus: Record<
  Disposition,
  "success" | "warning" | "danger" | "neutral" | "info"
> = {
  "Qualified Lead": "success",
  "Follow-up Needed": "info",
  "Not Interested": "neutral",
  Voicemail: "warning",
  "No Answer": "danger",
  "Call Dropped": "danger",
};

export const breachTypes = [
  "Calling Hours Violation",
  "DND Not Honored",
  "No Consent on File",
  "Script Deviation",
  "PII Exposure",
  "Aggressive Retry",
  "Missing Disclosure",
  "Recording Consent Missing",
  "Escalation Not Offered",
  "Data Retention Overrun",
] as const;
export type BreachType = (typeof breachTypes)[number];

const breachSeverity: Record<BreachType, "danger" | "warning"> = {
  "Calling Hours Violation": "danger",
  "DND Not Honored": "danger",
  "No Consent on File": "danger",
  "Script Deviation": "warning",
  "PII Exposure": "danger",
  "Aggressive Retry": "warning",
  "Missing Disclosure": "warning",
  "Recording Consent Missing": "danger",
  "Escalation Not Offered": "warning",
  "Data Retention Overrun": "warning",
};
export { breachSeverity };

export type Client = "HIT" | "PS Voice AI" | "AI For Everyone";
export const clients: Client[] = ["HIT", "PS Voice AI", "AI For Everyone"];

export interface CallRecord {
  id: string;
  timestamp: string; // ISO
  contactId: string;
  contactName: string;
  contactPhone: string;
  direction: Direction;
  durationSec: number;
  disposition: Disposition;
  breachTags: BreachType[];
  agent: string;
  promptVersion: string;
  client: Client;
  campaignId: string | null;
  hasRecording: boolean;
  hasTranscript: boolean;
  sttProvider: string;
  llmProvider: string;
  ttsProvider: string;
}

function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

// Pin locale + timezone so server-rendered and client-rendered markup always match
// (toLocaleString without a fixed locale/timeZone resolves from the runtime environment,
// which differs between the Node SSR process and the browser and causes hydration mismatches).
const FIXED_LOCALE = "en-US";
const FIXED_TZ = "Asia/Kolkata";

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString(FIXED_LOCALE, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: FIXED_TZ,
  });
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString(FIXED_LOCALE, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: FIXED_TZ,
  });
}

function fmtOrdinalDate(iso: string) {
  const d = new Date(iso);
  const day = Number(
    d.toLocaleString(FIXED_LOCALE, { day: "numeric", timeZone: FIXED_TZ })
  );
  const month = d.toLocaleString(FIXED_LOCALE, { month: "short", timeZone: FIXED_TZ });
  const suffix =
    day % 10 === 1 && day !== 11
      ? "st"
      : day % 10 === 2 && day !== 12
        ? "nd"
        : day % 10 === 3 && day !== 13
          ? "rd"
          : "th";
  return `${day}${suffix} ${month}`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(FIXED_LOCALE, {
    month: "short",
    day: "numeric",
    timeZone: FIXED_TZ,
  });
}

function fmtFullDateTime(iso: string) {
  return new Date(iso).toLocaleString(FIXED_LOCALE, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: FIXED_TZ,
  });
}

export { fmtDateTime, fmtDate, fmtFullDateTime, fmtTime, fmtOrdinalDate };

const agents = [
  "HIT Inbound Admissions",
  "HIT Outbound Admissions",
  "HIT Support Concierge",
  "HIT Billing Assistant",
  "HIT Callback Scheduler",
];

const firstNames = ["Aarav", "Priya", "Rohan", "Sneha", "Vikram", "Ananya", "Karan", "Isha", "Nikhil", "Meera", "Arjun", "Divya"];
const lastNames = ["Sharma", "Verma", "Iyer", "Nair", "Gupta", "Reddy", "Khan", "Joshi", "Menon", "Rao"];

function seedRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}
const rand = seedRandom(42);

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

export const contacts: {
  id: string;
  name: string;
  phone: string;
  source: string;
  tags: string[];
  dndStatus: "clear" | "flagged";
  consentStatus: "captured" | "pending";
  consentCapturedAt: string | null;
  client: Client;
  lastCallAt: string | null;
  lastCallDisposition: Disposition | null;
  createdAt: string;
  updatedAt: string;
}[] = Array.from({ length: 42 }, (_, i) => {
  const name = `${pick(firstNames)} ${pick(lastNames)}`;
  const dnd = rand() < 0.12 ? "flagged" : "clear";
  const consent = rand() < 0.82 ? "captured" : "pending";
  const daysAgo = Math.floor(rand() * 30);
  const createdDaysAgo = daysAgo + Math.floor(rand() * 60);
  const updatedDaysAgo = Math.floor(rand() * createdDaysAgo);
  return {
    id: `ct_${i + 1}`,
    name,
    phone: `+91 9${Math.floor(100000000 + rand() * 899999999)}`.slice(0, 13),
    source: pick(["Website Form", "CSV Import", "Referral", "Ad Campaign"]),
    tags: [pick(["Admissions", "Support", "Billing", "VIP", "Callback"]), ...(rand() < 0.3 ? [pick(["Hot Lead", "Repeat Caller"])] : [])],
    dndStatus: dnd,
    consentStatus: consent,
    consentCapturedAt:
      consent === "captured"
        ? new Date(MOCK_NOW - daysAgo * 86400000).toISOString()
        : null,
    client: pick(clients),
    lastCallAt: rand() < 0.9 ? new Date(MOCK_NOW - Math.floor(rand() * 20) * 3600000).toISOString() : null,
    lastCallDisposition: rand() < 0.9 ? pick(Object.keys(dispositionStatus) as Disposition[]) : null,
    createdAt: new Date(MOCK_NOW - createdDaysAgo * 86400000).toISOString(),
    updatedAt: new Date(MOCK_NOW - updatedDaysAgo * 86400000).toISOString(),
  };
});

const sttProviders = ["Sarvam", "Google STT"];
const llmProviders = ["Gemini 2.5 Flash", "GPT-4.1-mini"];
const ttsProviders = ["ElevenLabs", "Fallback TTS"];

export const calls: CallRecord[] = Array.from({ length: 68 }, (_, i) => {
  const contact = pick(contacts);
  const disposition = pick(Object.keys(dispositionStatus) as Disposition[]);
  const hasBreach = rand() < 0.22;
  const breachCount = hasBreach ? 1 + Math.floor(rand() * 2) : 0;
  const tags = Array.from({ length: breachCount }, () => pick(breachTypes));
  const hoursAgo = Math.floor(rand() * 240);
  return {
    id: `call_${i + 1}`,
    timestamp: new Date(MOCK_NOW - hoursAgo * 3600000).toISOString(),
    contactId: contact.id,
    contactName: contact.name,
    contactPhone: contact.phone,
    direction: rand() < 0.55 ? "inbound" : "outbound",
    durationSec: Math.floor(20 + rand() * 420),
    disposition,
    breachTags: Array.from(new Set(tags)),
    agent: pick(agents),
    promptVersion: `v${1 + Math.floor(rand() * 4)}.${Math.floor(rand() * 9)}`,
    client: contact.client,
    campaignId: rand() < 0.5 ? `camp_${1 + Math.floor(rand() * 4)}` : null,
    hasRecording: rand() < 0.92,
    hasTranscript: rand() < 0.88,
    sttProvider: pick(sttProviders),
    llmProvider: pick(llmProviders),
    ttsProvider: pick(ttsProviders),
  };
});

export { fmtDuration };

export type CampaignStatus = "draft" | "scheduled" | "running" | "paused" | "completed";

export const campaignStatusLabel: Record<CampaignStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  running: "Running",
  paused: "Paused",
  completed: "Completed",
};

export const campaignStatusTone: Record<CampaignStatus, "success" | "warning" | "danger" | "neutral" | "info"> = {
  draft: "neutral",
  scheduled: "info",
  running: "success",
  paused: "warning",
  completed: "neutral",
};

export interface Campaign {
  id: string;
  name: string;
  client: Client;
  status: CampaignStatus;
  agent: string;
  promptVersion: string;
  contactsTotal: number;
  callsPlaced: number;
  connectRate: number;
  callingHours: string;
  ddndScrubbed: boolean;
}

export const campaigns: Campaign[] = [
  { id: "camp_1", name: "Fall Admissions Push", client: "HIT", status: "running", agent: "HIT Outbound Admissions", promptVersion: "v3.2", contactsTotal: 1000, callsPlaced: 612, connectRate: 34, callingHours: "9:00 AM – 7:00 PM IST", ddndScrubbed: true },
  { id: "camp_2", name: "MEA Expansion", client: "PS Voice AI", status: "scheduled", agent: "HIT Outbound Admissions", promptVersion: "v1.0", contactsTotal: 480, callsPlaced: 0, connectRate: 0, callingHours: "10:00 AM – 6:00 PM GST", ddndScrubbed: true },
  { id: "camp_3", name: "Callback Recovery", client: "HIT", status: "paused", agent: "HIT Callback Scheduler", promptVersion: "v2.4", contactsTotal: 220, callsPlaced: 145, connectRate: 41, callingHours: "9:00 AM – 8:00 PM IST", ddndScrubbed: true },
  { id: "camp_4", name: "Billing Cleanup", client: "HIT", status: "completed", agent: "HIT Billing Assistant", promptVersion: "v1.7", contactsTotal: 340, callsPlaced: 340, connectRate: 52, callingHours: "9:00 AM – 6:00 PM IST", ddndScrubbed: true },
  { id: "camp_5", name: "AIFE Pilot Outreach", client: "AI For Everyone", status: "draft", agent: "HIT Support Concierge", promptVersion: "v1.0", contactsTotal: 150, callsPlaced: 0, connectRate: 0, callingHours: "Not set", ddndScrubbed: false },
];

export type TrunkProvider = "vobiz" | "plivo" | "exotel";
export type TrunkStatus = "healthy" | "degraded" | "down" | "not_configured";

export interface OriginationUri {
  uri: string;
  priority: number;
  weight: number;
}

export interface Trunk {
  id: string;
  provider: TrunkProvider;
  label: string;
  status: TrunkStatus;
  isPrimary: boolean;
  cpsCurrent: number;
  cpsLimit: number;
  concurrencyCurrent: number;
  concurrencyLimit: number;
  credentialUser: string;
  credentialSecretMasked: string;
  credentialSecretFull: string;
  ipAcl: string[];
  originationUris: OriginationUri[];
}

export const trunks: Trunk[] = [
  {
    id: "trunk_vobiz",
    provider: "vobiz",
    label: "Vobiz Primary",
    status: "healthy",
    isPrimary: true,
    cpsCurrent: 8,
    cpsLimit: 20,
    concurrencyCurrent: 34,
    concurrencyLimit: 100,
    credentialUser: "voiceops-hit-prod",
    credentialSecretMasked: "••••••••••••4F2A",
    credentialSecretFull: "sk_live_vb_9f7a2c1e4b3d4F2A",
    ipAcl: ["103.21.244.0/22", "203.0.113.14/32"],
    originationUris: [
      { uri: "sip:pri1.vobiz.in:5060", priority: 1, weight: 60 },
      { uri: "sip:pri2.vobiz.in:5060", priority: 1, weight: 40 },
      { uri: "sip:sec1.vobiz.in:5060", priority: 2, weight: 100 },
    ],
  },
  {
    id: "trunk_plivo",
    provider: "plivo",
    label: "Plivo",
    status: "not_configured",
    isPrimary: false,
    cpsCurrent: 0,
    cpsLimit: 0,
    concurrencyCurrent: 0,
    concurrencyLimit: 0,
    credentialUser: "",
    credentialSecretMasked: "",
    credentialSecretFull: "",
    ipAcl: [],
    originationUris: [],
  },
  {
    id: "trunk_exotel",
    provider: "exotel",
    label: "Exotel",
    status: "not_configured",
    isPrimary: false,
    cpsCurrent: 0,
    cpsLimit: 0,
    concurrencyCurrent: 0,
    concurrencyLimit: 0,
    credentialUser: "",
    credentialSecretMasked: "",
    credentialSecretFull: "",
    ipAcl: [],
    originationUris: [],
  },
];

export interface ExchangeNumber {
  id: string;
  number: string;
  region: string;
  carrier: TrunkProvider;
  priority: number;
  monthlyCost: number;
  perMinCost: number;
  quality: "premium" | "standard" | "economy";
  available: boolean;
}

const exchangeRegions = ["Mumbai", "Delhi NCR", "Bengaluru", "Hyderabad", "Chennai", "Pune", "Kolkata"];
const exchangeCarriers: TrunkProvider[] = ["vobiz", "plivo", "exotel"];
const exchangeQuality: ExchangeNumber["quality"][] = ["premium", "standard", "economy"];
const qualityRate: Record<ExchangeNumber["quality"], number> = { premium: 1.6, standard: 1, economy: 0.65 };

export const exchangeNumbers: ExchangeNumber[] = Array.from({ length: 18 }, (_, i) => {
  const quality = pick(exchangeQuality);
  const base = 399 + Math.floor(rand() * 900);
  return {
    id: `xnum_${i + 1}`,
    number: `+91 8${Math.floor(10000000 + rand() * 89999999)}`.slice(0, 12),
    region: pick(exchangeRegions),
    carrier: pick(exchangeCarriers),
    priority: 1 + Math.floor(rand() * 5),
    monthlyCost: Math.round(base * qualityRate[quality]),
    perMinCost: Math.round((0.35 + rand() * 0.9) * qualityRate[quality] * 100) / 100,
    quality,
    available: rand() < 0.85,
  };
});

export interface Recording {
  id: string;
  callId: string;
  contactName: string;
  durationSec: number;
  sizeMb: number;
  retentionExpiresAt: string;
  urlExpired: boolean;
}

export const recordings: Recording[] = calls
  .filter((c) => c.hasRecording)
  .slice(0, 24)
  .map((c, i) => {
    const daysUntilExpiry = Math.floor(rand() * 45) - 5;
    return {
      id: `rec_${i + 1}`,
      callId: c.id,
      contactName: c.contactName,
      durationSec: c.durationSec,
      sizeMb: Math.round((c.durationSec / 60) * 0.9 * 10) / 10,
      retentionExpiresAt: new Date(MOCK_NOW + daysUntilExpiry * 86400000).toISOString(),
      urlExpired: rand() < 0.08,
    };
  });

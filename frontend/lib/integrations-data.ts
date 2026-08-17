// Mock data for the Integrations tab group (CRM, Omnichannel, Telephony).
// Shapes mirror the indicative API contracts named in the build spec — swap for real fetches without touching component props.

import { clients, type Client } from "@/lib/calls-data";

export { clients };
export type { Client };

function fmtRelative(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export { fmtRelative };

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export { fmtDateTime };

// ---------------------------------------------------------------------------
// CRM
// ---------------------------------------------------------------------------

export type CRMProvider =
  | "salesforce"
  | "hubspot"
  | "zoho"
  | "microsoft-dynamics-365"
  | "pipedrive"
  | "zendesk-sell"
  | "sap"
  | "leadsquared"
  | "freshsales";

export type CRMAuthStatus = "connected" | "error" | "expired";
export type CRMSyncDirection = "inbound-only" | "bidirectional";
export type FieldTypeCheck = "valid" | "mismatch";

interface ProviderMeta {
  label: string;
  authMode: "oauth" | "api-key";
  icon?: keyof typeof import("simple-icons");
  customMark?: import("@/components/integrations/brand-logo").CustomMarkKey;
  fallback?: { initial: string; color: string };
}

// Top 9 CRMs. Where simple-icons has no real mark for the brand (pulled for
// trademark reasons, or never added), a locally-vendored SVG (customMark) or
// a colored initial badge stands in — see components/integrations/brand-logo.tsx.
export const crmProviderMeta: Record<CRMProvider, ProviderMeta> = {
  salesforce: { label: "Salesforce", authMode: "oauth", customMark: "salesforce" },
  hubspot: { label: "HubSpot", authMode: "oauth", icon: "siHubspot" },
  zoho: { label: "Zoho CRM", authMode: "oauth", icon: "siZoho" },
  "microsoft-dynamics-365": { label: "Microsoft Dynamics 365", authMode: "oauth", fallback: { initial: "D365", color: "#0078D4" } },
  pipedrive: { label: "Pipedrive", authMode: "oauth", fallback: { initial: "PD", color: "#000000" } },
  "zendesk-sell": { label: "Zendesk Sell", authMode: "oauth", icon: "siZendesk" },
  sap: { label: "SAP", authMode: "oauth", icon: "siSap" },
  leadsquared: { label: "LeadSquared", authMode: "api-key", fallback: { initial: "LSQ", color: "#4C9AFF" } },
  freshsales: { label: "Freshsales", authMode: "api-key", fallback: { initial: "FS", color: "#D63D8A" } },
};

// The VoiceOps Contact fields a CRM field can map onto.
export const contactFields = ["name", "phone", "email", "tags", "client", "consentStatus"] as const;
export type ContactField = (typeof contactFields)[number];

export interface FieldMapping {
  crmField: string;
  contactField: ContactField;
  typeCheck: FieldTypeCheck;
  mismatchReason?: string;
}

export interface CRMConnection {
  id: string;
  client: Client;
  provider: CRMProvider;
  authStatus: CRMAuthStatus;
  syncDirection: CRMSyncDirection;
  fieldMapping: FieldMapping[];
  lastSyncedAt: string;
  recordsSyncedCount: number;
}

export interface CRMSyncRun {
  id: string;
  connectionId: string;
  startedAt: string;
  recordsCreated: number;
  recordsUpdated: number;
  recordsFailed: number;
  errorSummary: string | null;
}

export const crmConnections: CRMConnection[] = [
  {
    id: "crm_hit_salesforce",
    client: "HIT",
    provider: "salesforce",
    authStatus: "connected",
    syncDirection: "bidirectional",
    lastSyncedAt: "2026-08-11T08:40:00Z",
    recordsSyncedCount: 4820,
    fieldMapping: [
      { crmField: "Phone", contactField: "phone", typeCheck: "valid" },
      { crmField: "FullName__c", contactField: "name", typeCheck: "valid" },
      { crmField: "Email", contactField: "email", typeCheck: "valid" },
      { crmField: "LeadSource", contactField: "tags", typeCheck: "valid" },
      { crmField: "CampusCode__c", contactField: "client", typeCheck: "valid" },
    ],
  },
  {
    id: "crm_hit_zoho",
    client: "HIT",
    provider: "zoho",
    authStatus: "error",
    syncDirection: "inbound-only",
    lastSyncedAt: "2026-08-08T11:10:00Z",
    recordsSyncedCount: 1120,
    fieldMapping: [
      { crmField: "Mobile", contactField: "phone", typeCheck: "valid" },
      { crmField: "Lead_Name", contactField: "name", typeCheck: "valid" },
      { crmField: "Consent_Note", contactField: "consentStatus", typeCheck: "mismatch", mismatchReason: "Zoho field is free-text; consentStatus expects captured/pending enum." },
    ],
  },
  {
    id: "crm_psvoice_hubspot",
    client: "PS Voice AI",
    provider: "hubspot",
    authStatus: "connected",
    syncDirection: "bidirectional",
    lastSyncedAt: "2026-08-11T07:55:00Z",
    recordsSyncedCount: 2310,
    fieldMapping: [
      { crmField: "phone", contactField: "phone", typeCheck: "valid" },
      { crmField: "firstname+lastname", contactField: "name", typeCheck: "valid" },
      { crmField: "email", contactField: "email", typeCheck: "valid" },
    ],
  },
  {
    id: "crm_aife_leadsquared",
    client: "AI For Everyone",
    provider: "leadsquared",
    authStatus: "expired",
    syncDirection: "inbound-only",
    lastSyncedAt: "2026-08-05T15:30:00Z",
    recordsSyncedCount: 640,
    fieldMapping: [
      { crmField: "Phone", contactField: "phone", typeCheck: "valid" },
      { crmField: "LeadName", contactField: "name", typeCheck: "valid" },
    ],
  },
];

export const crmSyncRuns: CRMSyncRun[] = [
  { id: "run_1", connectionId: "crm_hit_salesforce", startedAt: "2026-08-11T08:40:00Z", recordsCreated: 42, recordsUpdated: 118, recordsFailed: 0, errorSummary: null },
  { id: "run_2", connectionId: "crm_hit_salesforce", startedAt: "2026-08-11T04:40:00Z", recordsCreated: 31, recordsUpdated: 96, recordsFailed: 2, errorSummary: "2 records failed: missing required Phone field." },
  { id: "run_3", connectionId: "crm_hit_salesforce", startedAt: "2026-08-11T00:40:00Z", recordsCreated: 18, recordsUpdated: 74, recordsFailed: 0, errorSummary: null },
  { id: "run_4", connectionId: "crm_hit_zoho", startedAt: "2026-08-08T11:10:00Z", recordsCreated: 0, recordsUpdated: 0, recordsFailed: 14, errorSummary: "Auth token expired mid-sync — 14 records failed to write." },
  { id: "run_5", connectionId: "crm_psvoice_hubspot", startedAt: "2026-08-11T07:55:00Z", recordsCreated: 12, recordsUpdated: 54, recordsFailed: 0, errorSummary: null },
  { id: "run_6", connectionId: "crm_aife_leadsquared", startedAt: "2026-08-05T15:30:00Z", recordsCreated: 9, recordsUpdated: 20, recordsFailed: 1, errorSummary: "1 record failed: duplicate phone number." },
];

// ---------------------------------------------------------------------------
// Omnichannel
// ---------------------------------------------------------------------------

export type LeadChannelProvider =
  | "whatsapp"
  | "sms"
  | "instagram"
  | "messenger"
  | "telegram"
  | "linkedin"
  | "google-business-messages"
  | "email"
  | "slack"
  | "tiktok"
  | "snapchat"
  | "wechat"
  | "line"
  | "viber"
  | "twilio";

export type ChannelAuthStatus = "connected" | "error" | "expired";
export type TemplateStatus = "approved" | "pending" | "rejected";

// Top 15 lead channels. Same real-logo-or-fallback rule as CRM providers.
export const leadChannelMeta: Record<LeadChannelProvider, ProviderMeta> = {
  whatsapp: { label: "WhatsApp Business API", authMode: "oauth", icon: "siWhatsapp" },
  sms: { label: "SMS", authMode: "api-key", fallback: { initial: "SMS", color: "#6B7280" } },
  instagram: { label: "Instagram DMs", authMode: "oauth", icon: "siInstagram" },
  messenger: { label: "Facebook Messenger", authMode: "oauth", icon: "siMessenger" },
  telegram: { label: "Telegram", authMode: "oauth", icon: "siTelegram" },
  linkedin: { label: "LinkedIn", authMode: "oauth", customMark: "linkedin" },
  "google-business-messages": { label: "Google Business Messages", authMode: "oauth", icon: "siGooglemessages" },
  email: { label: "Email", authMode: "api-key", icon: "siGmail" },
  slack: { label: "Slack", authMode: "oauth", customMark: "slack" },
  tiktok: { label: "TikTok", authMode: "oauth", icon: "siTiktok" },
  snapchat: { label: "Snapchat", authMode: "oauth", icon: "siSnapchat" },
  wechat: { label: "WeChat", authMode: "api-key", icon: "siWechat" },
  line: { label: "LINE", authMode: "oauth", icon: "siLine" },
  viber: { label: "Viber", authMode: "api-key", icon: "siViber" },
  twilio: { label: "Twilio", authMode: "api-key", fallback: { initial: "TW", color: "#F22F46" } },
};

export interface OmnichannelChannel {
  id: string;
  client: Client;
  type: LeadChannelProvider;
  provider: string;
  senderId: string;
  authStatus: ChannelAuthStatus;
  templateCount: number;
}

export interface MessageTemplate {
  id: string;
  channelId: string;
  name: string;
  category: string;
  status: TemplateStatus;
  rejectionReason?: string;
  lastUsedAt: string | null;
}

export const omnichannelChannels: OmnichannelChannel[] = [
  {
    id: "ch_hit_whatsapp",
    client: "HIT",
    type: "whatsapp",
    provider: "Meta WhatsApp Business API",
    senderId: "+91 98765 43210",
    authStatus: "connected",
    templateCount: 5,
  },
  {
    id: "ch_hit_sms",
    client: "HIT",
    type: "sms",
    provider: "Vobiz SMS",
    senderId: "HITADM",
    authStatus: "connected",
    templateCount: 3,
  },
  {
    id: "ch_psvoice_whatsapp",
    client: "PS Voice AI",
    type: "whatsapp",
    provider: "Meta WhatsApp Business API",
    senderId: "+971 50 123 4567",
    authStatus: "expired",
    templateCount: 2,
  },
];

export const messageTemplates: MessageTemplate[] = [
  { id: "tpl_1", channelId: "ch_hit_whatsapp", name: "application_link_followup", category: "Marketing", status: "approved", lastUsedAt: "2026-08-11T09:10:00Z" },
  { id: "tpl_2", channelId: "ch_hit_whatsapp", name: "callback_confirmation", category: "Utility", status: "approved", lastUsedAt: "2026-08-11T06:30:00Z" },
  { id: "tpl_3", channelId: "ch_hit_whatsapp", name: "fee_reminder", category: "Utility", status: "pending", lastUsedAt: null },
  { id: "tpl_4", channelId: "ch_hit_whatsapp", name: "campus_tour_invite", category: "Marketing", status: "rejected", rejectionReason: "Template copy includes a discount claim that requires pre-approval under Meta's commerce policy.", lastUsedAt: null },
  { id: "tpl_5", channelId: "ch_hit_whatsapp", name: "document_checklist", category: "Utility", status: "approved", lastUsedAt: "2026-08-10T12:00:00Z" },
  { id: "tpl_6", channelId: "ch_hit_sms", name: "otp_verification", category: "Authentication", status: "approved", lastUsedAt: "2026-08-11T09:00:00Z" },
  { id: "tpl_7", channelId: "ch_hit_sms", name: "callback_sms", category: "Utility", status: "approved", lastUsedAt: "2026-08-09T17:20:00Z" },
  { id: "tpl_8", channelId: "ch_hit_sms", name: "missed_call_followup", category: "Utility", status: "pending", lastUsedAt: null },
  { id: "tpl_9", channelId: "ch_psvoice_whatsapp", name: "lead_welcome", category: "Marketing", status: "rejected", rejectionReason: "Sender display name mismatch with registered business name.", lastUsedAt: null },
  { id: "tpl_10", channelId: "ch_psvoice_whatsapp", name: "appointment_reminder", category: "Utility", status: "approved", lastUsedAt: "2026-08-07T10:15:00Z" },
];

// ---------------------------------------------------------------------------
// Telephony (secondary carriers)
// ---------------------------------------------------------------------------

export type SecondaryCarrierProvider = "plivo" | "exotel";
export type SecondaryCarrierStatus = "not_configured" | "configured" | "standby" | "active";
export type SecondaryAuthStatus = "connected" | "error" | "not_connected";

export interface SecondaryCarrierConnection {
  id: string;
  provider: SecondaryCarrierProvider;
  authStatus: SecondaryAuthStatus;
  status: SecondaryCarrierStatus;
  failoverPriority: number | null;
  failoverTriggerSeconds: number;
}

export const secondaryCarriers: SecondaryCarrierConnection[] = [
  {
    id: "carrier_plivo",
    provider: "plivo",
    authStatus: "not_connected",
    status: "not_configured",
    failoverPriority: null,
    failoverTriggerSeconds: 30,
  },
  {
    id: "carrier_exotel",
    provider: "exotel",
    authStatus: "not_connected",
    status: "not_configured",
    failoverPriority: null,
    failoverTriggerSeconds: 30,
  },
];

export const secondaryCarrierMeta: Record<SecondaryCarrierProvider, { label: string }> = {
  plivo: { label: "Plivo" },
  exotel: { label: "Exotel" },
};

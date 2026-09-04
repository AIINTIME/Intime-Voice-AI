// Mock data for the Widgets tab group (Email Marketing, Lead Cost Calculator, ROI Calculator,
// Call Script Builder, Widget Marketplace). Five loosely-related utility tools, not one operational
// loop — each type below stands alone, none write to Contact/Call/Campaign entities.
// Shapes mirror the indicative API contracts — swap for real fetches without touching component props.

import { clients, type Client } from "@/features/calls/data/calls";

export { clients };
export type { Client };

function fmtRelative(iso: string | null) {
  if (!iso) return "—";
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

// ---------------------------------------------------------------------------
// Call Script Builder
// ---------------------------------------------------------------------------

export type ScriptCategory = "inbound-admissions" | "outbound-admissions" | "fee-reminder" | "support";
export type ScriptStatus = "draft" | "approved" | "exported";

export const scriptCategories: { value: ScriptCategory; label: string }[] = [
  { value: "inbound-admissions", label: "Inbound Admissions" },
  { value: "outbound-admissions", label: "Outbound Admissions" },
  { value: "fee-reminder", label: "Fee Reminder" },
  { value: "support", label: "Support" },
];

export interface ScriptTurn {
  id: string;
  agentLine: string;
  expectedCallerResponse: string;
  agentFollowup: string;
}

export interface CallScript {
  id: string;
  name: string;
  category: ScriptCategory;
  client: Client;
  status: ScriptStatus;
  turns: ScriptTurn[];
  exportedPromptComponentId: string | null;
  updatedAt: string;
}

export const callScripts: CallScript[] = [
  {
    id: "cs_1",
    name: "HIT Admissions — Warm Opener",
    category: "inbound-admissions",
    client: "HIT",
    status: "approved",
    turns: [
      {
        id: "t_1",
        agentLine: "Hi, this is an AI assistant calling on behalf of HIT — is now an okay time to talk about your application?",
        expectedCallerResponse: "Caller confirms it's a fine time, or asks who's calling.",
        agentFollowup: "Great — I can help check your application status or answer questions about programs. What would be most helpful?",
      },
      {
        id: "t_2",
        agentLine: "Before we go further, can I confirm which program you applied for?",
        expectedCallerResponse: "Caller names a program, or says they're not sure.",
        agentFollowup: "No problem — I can pull up your file by phone number instead.",
      },
    ],
    exportedPromptComponentId: "pc_3",
    updatedAt: "2026-08-09T10:00:00Z",
  },
  {
    id: "cs_2",
    name: "Fee Reminder — Soft Collections Draft",
    category: "fee-reminder",
    client: "HIT",
    status: "draft",
    turns: [
      {
        id: "t_3",
        agentLine: "Hi, calling about an outstanding balance on your student account — is this a good time?",
        expectedCallerResponse: "Caller agrees, or asks for the amount right away.",
        agentFollowup: "Sure — before I share the number, can I confirm your student ID?",
      },
    ],
    exportedPromptComponentId: null,
    updatedAt: "2026-08-10T14:20:00Z",
  },
  {
    id: "cs_3",
    name: "AIFE Concierge — Support Intake",
    category: "support",
    client: "AI For Everyone",
    status: "draft",
    turns: [
      {
        id: "t_4",
        agentLine: "Hi! Thanks for calling AI For Everyone — what can I help you with today?",
        expectedCallerResponse: "Caller states an issue or question in their own words.",
        agentFollowup: "Got it — let me see what I can find for you.",
      },
      {
        id: "t_5",
        agentLine: "Would it help if I texted you a summary after this call?",
        expectedCallerResponse: "Caller says yes or no.",
        agentFollowup: "Done — anything else before we wrap up?",
      },
    ],
    exportedPromptComponentId: null,
    updatedAt: "2026-08-07T09:15:00Z",
  },
  {
    id: "cs_4",
    name: "PSVA Outbound — Application Nudge",
    category: "outbound-admissions",
    client: "PS Voice AI",
    status: "exported",
    turns: [
      {
        id: "t_6",
        agentLine: "Hi, this is an AI assistant calling about your incomplete application — is now an okay time?",
        expectedCallerResponse: "Caller agrees, asks to be called back, or declines.",
        agentFollowup: "Understood — I can also send a text with a link if that's easier. Would that help?",
      },
    ],
    exportedPromptComponentId: "pc_7",
    updatedAt: "2026-08-03T11:40:00Z",
  },
];

// ---------------------------------------------------------------------------
// Email Marketing
// ---------------------------------------------------------------------------

export type CampaignStatus = "draft" | "scheduled" | "sent";

export interface EmailCampaign {
  id: string;
  name: string;
  client: Client;
  status: CampaignStatus;
  subject: string;
  body: string;
  audienceTag: string;
  sentCount: number;
  openRate: number | null;
  clickRate: number | null;
  scheduledAt: string | null;
}

export const emailCampaigns: EmailCampaign[] = [
  {
    id: "ec_1",
    name: "Fall Intake Deadline Reminder",
    client: "HIT",
    status: "sent",
    subject: "3 days left to complete your HIT application",
    body: "Hi {{first_name}},\n\nJust a friendly reminder that the Fall intake application deadline is in 3 days. If you have any outstanding documents, now's the time to upload them.\n\nQuestions? Just reply to this email.",
    audienceTag: "Admissions",
    sentCount: 1284,
    openRate: 0.42,
    clickRate: 0.11,
    scheduledAt: "2026-08-01T09:00:00Z",
  },
  {
    id: "ec_2",
    name: "Hot Lead Nurture — Week 1",
    client: "HIT",
    status: "scheduled",
    subject: "Still deciding? Here's what HIT students say",
    body: "Hi {{first_name}},\n\nWe know choosing a program is a big decision. Here are a few things current students wish they'd known before applying...",
    audienceTag: "Hot Lead",
    sentCount: 0,
    openRate: null,
    clickRate: null,
    scheduledAt: "2026-08-15T09:00:00Z",
  },
  {
    id: "ec_3",
    name: "VIP Applicant Welcome",
    client: "AI For Everyone",
    status: "draft",
    subject: "Welcome to AI For Everyone — next steps",
    body: "Hi {{first_name}},\n\nWelcome! Here's what happens next in your application journey...",
    audienceTag: "VIP",
    sentCount: 0,
    openRate: null,
    clickRate: null,
    scheduledAt: null,
  },
  {
    id: "ec_4",
    name: "Repeat Caller Check-In",
    client: "PS Voice AI",
    status: "sent",
    subject: "We noticed you've called a few times — need anything?",
    body: "Hi {{first_name}},\n\nWe wanted to check in directly since you've reached out to us more than once recently...",
    audienceTag: "Repeat Caller",
    sentCount: 312,
    openRate: 0.51,
    clickRate: 0.18,
    scheduledAt: "2026-07-28T09:00:00Z",
  },
];

// ---------------------------------------------------------------------------
// Calculators (Lead Cost + ROI) — stateless computation, saved "scenarios" only
// ---------------------------------------------------------------------------

export type CalculatorType = "lead-cost" | "roi";

export interface LeadCostInputs {
  monthlyLeadVolume: number;
  currentCostPerLead: number;
  voiceOpsCostPerMinute: number;
  avgCallDurationMinutes: number;
}

export interface LeadCostOutputs {
  currentCostPerLead: number;
  voiceOpsCostPerLead: number;
  savingsPercent: number;
}

export interface RoiInputs {
  currentConversionRate: number;
  monthlyLeadVolume: number;
  avgEnrollmentValue: number;
  projectedUpliftPercent: number;
  period: "monthly" | "quarterly" | "annual";
}

export interface RoiOutputs {
  additionalEnrollments: number;
  additionalRevenue: number;
}

export interface CalculatorScenario<T extends CalculatorType> {
  id: string;
  calculatorType: T;
  name: string;
  inputs: T extends "lead-cost" ? LeadCostInputs : RoiInputs;
  outputs: T extends "lead-cost" ? LeadCostOutputs : RoiOutputs;
  createdBy: string;
  createdAt: string;
}

export const leadCostScenarios: CalculatorScenario<"lead-cost">[] = [
  {
    id: "sc_1",
    calculatorType: "lead-cost",
    name: "HIT Q3 Pitch",
    inputs: {
      monthlyLeadVolume: 800,
      currentCostPerLead: 42,
      voiceOpsCostPerMinute: 6,
      avgCallDurationMinutes: 3.5,
    },
    outputs: {
      currentCostPerLead: 42,
      voiceOpsCostPerLead: 21,
      savingsPercent: 0.5,
    },
    createdBy: "Mainak Chaudhuri",
    createdAt: "2026-08-05T10:00:00Z",
  },
  {
    id: "sc_2",
    calculatorType: "lead-cost",
    name: "AIFE Prospect Call — Aug 8",
    inputs: {
      monthlyLeadVolume: 350,
      currentCostPerLead: 65,
      voiceOpsCostPerMinute: 6,
      avgCallDurationMinutes: 4,
    },
    outputs: {
      currentCostPerLead: 65,
      voiceOpsCostPerLead: 24,
      savingsPercent: 0.6308,
    },
    createdBy: "Mainak Chaudhuri",
    createdAt: "2026-08-08T15:30:00Z",
  },
];

export const roiScenarios: CalculatorScenario<"roi">[] = [
  {
    id: "sr_1",
    calculatorType: "roi",
    name: "HIT Dean Pitch — Annual",
    inputs: {
      currentConversionRate: 18,
      monthlyLeadVolume: 800,
      avgEnrollmentValue: 185000,
      projectedUpliftPercent: 15,
      period: "annual",
    },
    outputs: {
      additionalEnrollments: 259,
      additionalRevenue: 47915000,
    },
    createdBy: "Mainak Chaudhuri",
    createdAt: "2026-08-06T12:00:00Z",
  },
];

// Mock data for the Second Brain tab group (Prompt Builder, Persona Builder, Template Builders, Telephone GPT).
// Pre-production/reusable authoring layer — references Agent Studio's `agents` by id for "used by," never writes to a live version.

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
// Prompt Components
// ---------------------------------------------------------------------------

export type PromptComponentType = "persona-block" | "guardrail" | "example-dialogue" | "full-template";

export const promptComponentTypes: { value: PromptComponentType; label: string }[] = [
  { value: "persona-block", label: "Persona Block" },
  { value: "guardrail", label: "Guardrail" },
  { value: "example-dialogue", label: "Example Dialogue" },
  { value: "full-template", label: "Full Template" },
];

export interface PromptComponent {
  id: string;
  name: string;
  type: PromptComponentType;
  content: string;
  clientId: string | null; // null = global
  clientLabel: string | null;
  usedByAgentIds: string[];
  createdBy: string;
  updatedAt: string;
}

export const promptComponents: PromptComponent[] = [
  {
    id: "pc_1",
    name: "Confirm Program Before Fees",
    type: "guardrail",
    content:
      "Always confirm the applicant's program and intake before discussing any fee amount. If the program is ambiguous, ask a clarifying question before quoting a number. Never state a fee for a program the caller hasn't confirmed.",
    clientId: null,
    clientLabel: null,
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_billing", "agent_aife_concierge"],
    createdBy: "Priya Nair",
    updatedAt: "2026-08-09T10:20:00Z",
  },
  {
    id: "pc_2",
    name: "AI Disclosure Opener",
    type: "guardrail",
    content:
      "Hi, this is an AI assistant calling on behalf of {{client_name}}. I can help with admissions questions — is now an okay time to talk?",
    clientId: null,
    clientLabel: null,
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_outbound", "agent_psva_pilot", "agent_aife_concierge"],
    createdBy: "Mainak Chaudhuri",
    updatedAt: "2026-08-10T07:45:00Z",
  },
  {
    id: "pc_3",
    name: "Warm Admissions Counselor — Persona Block",
    type: "persona-block",
    content:
      "You are a warm, patient admissions counselor. Speak in short, clear sentences. Acknowledge what the caller says before moving on. Never rush a caller who sounds confused or upset.",
    clientId: null,
    clientLabel: null,
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_support"],
    createdBy: "Priya Nair",
    updatedAt: "2026-08-08T14:05:00Z",
  },
  {
    id: "pc_4",
    name: "Objection: 'Too Expensive'",
    type: "example-dialogue",
    content:
      "Caller: That's more than I expected.\nAgent: Totally understand — a lot of applicants feel that way at first. We do have a few payment plan options that spread this out monthly. Want me to walk you through them?",
    clientId: "hit",
    clientLabel: "HIT",
    usedByAgentIds: ["agent_hit_billing"],
    createdBy: "Rohan Mehta",
    updatedAt: "2026-08-05T09:15:00Z",
  },
  {
    id: "pc_5",
    name: "Escalation: Angry Caller Guardrail",
    type: "guardrail",
    content:
      "If the caller raises their voice, uses profanity, or explicitly asks for a human twice, stop attempting to resolve the issue yourself and transfer immediately. Do not argue or over-apologize.",
    clientId: null,
    clientLabel: null,
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_support", "agent_hit_billing", "agent_psva_pilot"],
    createdBy: "Mainak Chaudhuri",
    updatedAt: "2026-08-11T06:30:00Z",
  },
  {
    id: "pc_6",
    name: "AIFE Full Inbound Skeleton",
    type: "full-template",
    content:
      "Full base prompt for AIFE inbound concierge — greeting, intent classification, KB routing, transfer fallback. See linked Flow Template for the matching conversation graph.",
    clientId: "aife",
    clientLabel: "AI For Everyone",
    usedByAgentIds: ["agent_aife_concierge"],
    createdBy: "Rohan Mehta",
    updatedAt: "2026-07-28T11:00:00Z",
  },
  {
    id: "pc_7",
    name: "Callback Confirmation Phrasing",
    type: "example-dialogue",
    content:
      "Agent: I've booked your callback for {{callback_time}}. You'll get a confirmation text shortly — anything else I can help with before we wrap up?",
    clientId: null,
    clientLabel: null,
    usedByAgentIds: ["agent_hit_callback"],
    createdBy: "Ananya Iyer",
    updatedAt: "2026-08-02T16:40:00Z",
  },
];

// ---------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------

export interface VoiceGuidelines {
  dos: string[];
  donts: string[];
  samplePhrases: string[];
  aiDisclosureText: string;
}

export interface Persona {
  id: string;
  name: string;
  toneDescriptors: string[];
  voiceGuidelines: VoiceGuidelines;
  linkedTtsVoiceLabel: string | null;
  usedByAgentIds: string[];
  updatedAt: string;
}

export const personas: Persona[] = [
  {
    id: "per_1",
    name: "Warm Admissions Counselor",
    toneDescriptors: ["Warm", "Patient", "Encouraging"],
    voiceGuidelines: {
      dos: [
        "Use the caller's name once you know it",
        "Acknowledge concerns before answering",
        "Speak in short sentences, one idea at a time",
      ],
      donts: [
        "Don't use jargon like 'matriculation' without explaining it",
        "Don't rush a caller who sounds unsure",
      ],
      samplePhrases: [
        "Totally understand — let's figure this out together.",
        "That's a great question, here's how it works.",
      ],
      aiDisclosureText:
        "Hi, this is an AI assistant calling on behalf of {{client_name}}. I can help with admissions questions today.",
    },
    linkedTtsVoiceLabel: "ElevenLabs — Aria (Warm Female, en-IN)",
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_support"],
    updatedAt: "2026-08-09T12:00:00Z",
  },
  {
    id: "per_2",
    name: "Formal Billing Specialist",
    toneDescriptors: ["Formal", "Precise", "Reassuring"],
    voiceGuidelines: {
      dos: ["State exact figures with currency", "Confirm the student ID before quoting a balance"],
      donts: ["Don't editorialize about fee amounts", "Don't offer discounts not in the approved list"],
      samplePhrases: [
        "Your outstanding balance is ₹{{amount}}, due on {{due_date}}.",
        "I can set up a payment plan for you right now, if that helps.",
      ],
      aiDisclosureText:
        "This is an AI assistant from {{client_name}} billing support. I'm calling about your account balance.",
    },
    linkedTtsVoiceLabel: "ElevenLabs — Marcus (Formal Male, en-IN)",
    usedByAgentIds: ["agent_hit_billing"],
    updatedAt: "2026-08-06T09:30:00Z",
  },
  {
    id: "per_3",
    name: "Concise Outbound Opener",
    toneDescriptors: ["Concise", "Respectful", "Direct"],
    voiceGuidelines: {
      dos: ["Get to the reason for the call within the first two sentences", "Offer an easy opt-out"],
      donts: ["Don't use a hard sales tone", "Don't call outside consented hours"],
      samplePhrases: ["I'll keep this brief — is now an okay time?", "No problem, I can call back another time."],
      aiDisclosureText:
        "Hi, this is an AI assistant calling on behalf of {{client_name}} regarding your recent inquiry.",
    },
    linkedTtsVoiceLabel: "Sarvam — Kavya (Neutral Female, hi-IN)",
    usedByAgentIds: ["agent_hit_outbound", "agent_psva_pilot"],
    updatedAt: "2026-08-04T15:10:00Z",
  },
  {
    id: "per_4",
    name: "AIFE Friendly Concierge",
    toneDescriptors: ["Friendly", "Upbeat", "Helpful"],
    voiceGuidelines: {
      dos: ["Sound genuinely enthusiastic about helping", "Offer to text a summary after the call"],
      donts: ["Don't overpromise on application outcomes"],
      samplePhrases: ["Happy to help with that!", "I'll text you a quick summary so you have it handy."],
      aiDisclosureText: "Hi! This is an AI assistant from AI For Everyone, here to help with your questions.",
    },
    linkedTtsVoiceLabel: "ElevenLabs — Noa (Upbeat Female, en-US)",
    usedByAgentIds: ["agent_aife_concierge"],
    updatedAt: "2026-07-30T08:20:00Z",
  },
];

// ---------------------------------------------------------------------------
// Flow Templates
// ---------------------------------------------------------------------------

export type FlowTemplateCategory = "inbound-admissions" | "outbound-admissions" | "fee-reminder" | "support-concierge";

export const flowTemplateCategories: { value: FlowTemplateCategory; label: string }[] = [
  { value: "inbound-admissions", label: "Inbound Admissions" },
  { value: "outbound-admissions", label: "Outbound Admissions" },
  { value: "fee-reminder", label: "Fee Reminder" },
  { value: "support-concierge", label: "Support Concierge" },
];

export type FlowNodeKind = "start" | "llm" | "tool" | "transfer" | "end";

export interface FlowNode {
  id: string;
  kind: FlowNodeKind;
  label: string;
  x: number;
  y: number;
}

export interface FlowTemplate {
  id: string;
  name: string;
  category: FlowTemplateCategory;
  description: string;
  nodes: FlowNode[];
  edges: [string, string][];
  usedByAgentIds: string[];
  updatedAt: string;
}

export const flowTemplates: FlowTemplate[] = [
  {
    id: "ft_1",
    name: "Standard Inbound Admissions",
    category: "inbound-admissions",
    description: "Greet, classify intent, route to KB / status lookup / counselor transfer.",
    nodes: [
      { id: "n_start", kind: "start", label: "Call Start", x: 40, y: 160 },
      { id: "n_greet", kind: "llm", label: "Greet & Disclose AI", x: 260, y: 160 },
      { id: "n_intent", kind: "llm", label: "Classify Intent", x: 500, y: 160 },
      { id: "n_status", kind: "tool", label: "check_application_status", x: 740, y: 60 },
      { id: "n_kb", kind: "llm", label: "Answer from Knowledge Base", x: 740, y: 160 },
      { id: "n_transfer", kind: "transfer", label: "Transfer to Counselor", x: 740, y: 260 },
      { id: "n_end", kind: "end", label: "Call End", x: 980, y: 160 },
    ],
    edges: [
      ["n_start", "n_greet"],
      ["n_greet", "n_intent"],
      ["n_intent", "n_status"],
      ["n_intent", "n_kb"],
      ["n_intent", "n_transfer"],
      ["n_status", "n_end"],
      ["n_kb", "n_end"],
      ["n_transfer", "n_end"],
    ],
    usedByAgentIds: ["agent_hit_inbound", "agent_aife_concierge"],
    updatedAt: "2026-08-09T11:00:00Z",
  },
  {
    id: "ft_2",
    name: "Outbound Follow-Up — Application Nudge",
    category: "outbound-admissions",
    description: "Consent check, remind about incomplete application, offer callback or booking.",
    nodes: [
      { id: "n_start", kind: "start", label: "Call Start", x: 40, y: 140 },
      { id: "n_consent", kind: "llm", label: "Consent & AI Disclosure", x: 260, y: 140 },
      { id: "n_remind", kind: "llm", label: "Remind: Incomplete Application", x: 500, y: 140 },
      { id: "n_book", kind: "tool", label: "book_campus_visit", x: 740, y: 60 },
      { id: "n_callback", kind: "tool", label: "schedule_callback", x: 740, y: 220 },
      { id: "n_end", kind: "end", label: "Call End", x: 980, y: 140 },
    ],
    edges: [
      ["n_start", "n_consent"],
      ["n_consent", "n_remind"],
      ["n_remind", "n_book"],
      ["n_remind", "n_callback"],
      ["n_book", "n_end"],
      ["n_callback", "n_end"],
    ],
    usedByAgentIds: ["agent_hit_outbound"],
    updatedAt: "2026-08-03T13:30:00Z",
  },
  {
    id: "ft_3",
    name: "Fee Reminder — Soft Collections",
    category: "fee-reminder",
    description: "Confirm identity, state balance, offer payment plan, log outcome.",
    nodes: [
      { id: "n_start", kind: "start", label: "Call Start", x: 40, y: 140 },
      { id: "n_verify", kind: "llm", label: "Verify Student ID", x: 260, y: 140 },
      { id: "n_balance", kind: "tool", label: "lookup_billing_balance", x: 500, y: 140 },
      { id: "n_offer", kind: "llm", label: "Offer Payment Plan", x: 740, y: 140 },
      { id: "n_log", kind: "tool", label: "log_crm_note", x: 980, y: 140 },
      { id: "n_end", kind: "end", label: "Call End", x: 1220, y: 140 },
    ],
    edges: [
      ["n_start", "n_verify"],
      ["n_verify", "n_balance"],
      ["n_balance", "n_offer"],
      ["n_offer", "n_log"],
      ["n_log", "n_end"],
    ],
    usedByAgentIds: ["agent_hit_billing"],
    updatedAt: "2026-07-25T10:00:00Z",
  },
  {
    id: "ft_4",
    name: "General Support Concierge",
    category: "support-concierge",
    description: "Open-ended intake, KB-first resolution, escalation guardrail on repeated frustration.",
    nodes: [
      { id: "n_start", kind: "start", label: "Call Start", x: 40, y: 140 },
      { id: "n_greet", kind: "llm", label: "Greet & Ask Reason for Call", x: 260, y: 140 },
      { id: "n_kb", kind: "llm", label: "Resolve via Knowledge Base", x: 500, y: 140 },
      { id: "n_transfer", kind: "transfer", label: "Escalate to Human", x: 740, y: 140 },
      { id: "n_end", kind: "end", label: "Call End", x: 980, y: 140 },
    ],
    edges: [
      ["n_start", "n_greet"],
      ["n_greet", "n_kb"],
      ["n_kb", "n_transfer"],
      ["n_kb", "n_end"],
      ["n_transfer", "n_end"],
    ],
    usedByAgentIds: ["agent_hit_support"],
    updatedAt: "2026-07-20T09:45:00Z",
  },
];

// ---------------------------------------------------------------------------
// Telephone GPT — Threads, Messages, Patch Proposals
// ---------------------------------------------------------------------------

export type CitationSourceType = "kb-doc" | "call-record" | "breach-trend";

export interface Citation {
  id: string;
  type: CitationSourceType;
  label: string;
  detail: string;
}

export type GPTPatchStatus = "pending" | "applied" | "discarded";

export interface PromptPatchProposal {
  id: string;
  targetType: "prompt-component" | "agent-version-draft";
  targetLabel: string;
  diffBefore: string;
  diffAfter: string;
  status: GPTPatchStatus;
}

export interface GPTMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  proposedPatch?: PromptPatchProposal;
}

export interface GPTThread {
  id: string;
  title: string;
  createdBy: string;
  lastMessageAt: string;
  messages: GPTMessage[];
}

export const gptThreads: GPTThread[] = [
  {
    id: "th_1",
    title: "Tighten fee-confirmation guardrail for HIT",
    createdBy: "Priya Nair",
    lastMessageAt: "2026-08-11T08:40:00Z",
    messages: [
      {
        id: "m_1",
        role: "user",
        content:
          "A few HIT inbound calls last week quoted a fee before confirming the program. Can you propose a stricter version of the guardrail?",
      },
      {
        id: "m_2",
        role: "assistant",
        content:
          "Looked at 3 flagged calls from Aug 4–8 where the agent stated a fee before the applicant's program was confirmed. The current guardrail says to 'confirm before discussing fees' but doesn't block the agent from answering a direct fee question early. Here's a tightened version that adds an explicit refusal-to-answer-until-confirmed rule.",
        citations: [
          { id: "c_1", type: "call-record", label: "call_8f21", detail: "HIT inbound, Aug 8 — fee quoted at 0:42 before program confirmed at 1:10" },
          { id: "c_2", type: "call-record", label: "call_8f19", detail: "HIT inbound, Aug 7 — same pattern" },
          { id: "c_3", type: "kb-doc", label: "HIT Fee Schedule 2026.pdf", detail: "Program-specific fee table — source of truth for amounts" },
        ],
        proposedPatch: {
          id: "patch_1",
          targetType: "prompt-component",
          targetLabel: "Confirm Program Before Fees",
          diffBefore:
            "Always confirm the applicant's program and intake before discussing any fee amount. If the program is ambiguous, ask a clarifying question before quoting a number. Never state a fee for a program the caller hasn't confirmed.",
          diffAfter:
            "Always confirm the applicant's program and intake before discussing any fee amount. If the program is ambiguous, ask a clarifying question before quoting a number. Never state a fee for a program the caller hasn't confirmed. If the caller asks for a fee directly before the program is confirmed, respond with a clarifying question instead of an amount — do not partially answer.",
          status: "pending",
        },
      },
    ],
  },
  {
    id: "th_2",
    title: "AIFE disclosure wording — DPDP review",
    createdBy: "Mainak Chaudhuri",
    lastMessageAt: "2026-08-10T15:05:00Z",
    messages: [
      {
        id: "m_3",
        role: "user",
        content: "Does the AIFE Concierge disclosure line hold up against our DPDP checklist?",
      },
      {
        id: "m_4",
        role: "assistant",
        content:
          "The current AIFE disclosure identifies the assistant as AI and names the organization, which covers the two required elements on the checklist. It doesn't currently mention that the call may be recorded, which the checklist lists as recommended but not required for this call type.",
        citations: [
          { id: "c_4", type: "kb-doc", label: "DPDP AI-Disclosure Checklist.pdf", detail: "Section 2 — required disclosure elements" },
        ],
      },
    ],
  },
  {
    id: "th_3",
    title: "Breach trend — DND scrub failures",
    createdBy: "Rohan Mehta",
    lastMessageAt: "2026-08-09T11:20:00Z",
    messages: [
      {
        id: "m_5",
        role: "user",
        content: "Why did DND scrub breaches tick up this week for the outbound campaigns?",
      },
      {
        id: "m_6",
        role: "assistant",
        content:
          "Breach count went from 2 to 7 week-over-week, concentrated in one campaign list. All 7 map to contacts added to the DND registry after the list was last scrubbed but before the campaign ran.",
        citations: [
          { id: "c_5", type: "breach-trend", label: "DND Scrub — Weekly Trend", detail: "7 breaches, Aug 4–10, campaign 'HIT Fall Intake Reminder'" },
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Client scope options (shared filter across Prompt Builder / Persona Builder)
// ---------------------------------------------------------------------------

export const clientScopeOptions = [
  { value: "hit", label: "HIT" },
  { value: "aife", label: "AI For Everyone" },
  { value: "psva", label: "PS Voice AI" },
];

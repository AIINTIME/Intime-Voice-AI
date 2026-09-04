// Mock data for the Agent Studio tab group (Agents, Tools, MCPs, Knowledge Base, Regression Tests).
// Shapes mirror the indicative API contracts named in the build spec — swap for real fetches without touching component props.

import { clients, type Client } from "@/features/calls/data/calls";

export type AgentType = "inbound" | "outbound";
export type AgentStatus = "draft" | "active" | "paused";
export type RegressionBadge = "pass" | "fail" | "never-run";

export interface Agent {
  id: string;
  name: string;
  client: Client;
  type: AgentType;
  status: AgentStatus;
  currentPublishedVersion: string | null;
  latestDraftVersion: string;
  latestRegressionResult: RegressionBadge;
  lastEditedAt: string;
  industry?: string;
  languages?: string[];
  createdAt?: string;
}

export interface AgentVersion {
  id: string;
  agentId: string;
  versionNumber: string;
  isPublished: boolean;
  createdBy: string;
  createdAt: string;
  regressionResult: RegressionBadge;
  promptText: string;
}

export const agents: Agent[] = [
  {
    id: "agent_hit_inbound",
    name: "HIT Inbound Admissions",
    client: "HIT",
    type: "inbound",
    status: "active",
    currentPublishedVersion: "v42",
    latestDraftVersion: "v43",
    latestRegressionResult: "fail",
    lastEditedAt: "2026-08-10T14:20:00Z",
  },
  {
    id: "agent_hit_outbound",
    name: "HIT Outbound Admissions",
    client: "HIT",
    type: "outbound",
    status: "active",
    currentPublishedVersion: "v110",
    latestDraftVersion: "v110",
    latestRegressionResult: "never-run",
    lastEditedAt: "2026-08-09T09:05:00Z",
  },
  {
    id: "agent_hit_support",
    name: "HIT Support Concierge",
    client: "HIT",
    type: "inbound",
    status: "active",
    currentPublishedVersion: "v8",
    latestDraftVersion: "v9",
    latestRegressionResult: "pass",
    lastEditedAt: "2026-08-08T11:40:00Z",
  },
  {
    id: "agent_hit_billing",
    name: "HIT Billing Assistant",
    client: "HIT",
    type: "inbound",
    status: "paused",
    currentPublishedVersion: "v5",
    latestDraftVersion: "v5",
    latestRegressionResult: "pass",
    lastEditedAt: "2026-07-30T16:00:00Z",
  },
  {
    id: "agent_hit_callback",
    name: "HIT Callback Scheduler",
    client: "HIT",
    type: "outbound",
    status: "active",
    currentPublishedVersion: "v14",
    latestDraftVersion: "v15",
    latestRegressionResult: "pass",
    lastEditedAt: "2026-08-05T13:15:00Z",
  },
  {
    id: "agent_psva_pilot",
    name: "PS Voice AI Pilot Agent",
    client: "PS Voice AI",
    type: "outbound",
    status: "draft",
    currentPublishedVersion: null,
    latestDraftVersion: "v1",
    latestRegressionResult: "never-run",
    lastEditedAt: "2026-08-11T08:00:00Z",
  },
  {
    id: "agent_aife_concierge",
    name: "AIFE Concierge",
    client: "AI For Everyone",
    type: "inbound",
    status: "draft",
    currentPublishedVersion: null,
    latestDraftVersion: "v2",
    latestRegressionResult: "fail",
    lastEditedAt: "2026-08-07T10:30:00Z",
  },
];

const DEFAULT_PROMPT = `You are the HIT Admissions Assistant, a voice agent representing Horizon Institute of Technology.

Goals:
1. Greet the caller and identify whether they are a prospective student, parent, or existing applicant.
2. Answer questions about admissions using the attached Knowledge Base only — never guess fee amounts or deadlines.
3. If the caller wants to check application status, use the check_application_status tool.
4. If the request is outside scope (financial aid disputes, legal questions), transfer to a human counselor using the transfer_to_counselor tool.

Tone: warm, concise, never rushed. Confirm spellings of names and emails back to the caller.

Never fabricate a deadline, fee, or program detail that is not present in retrieved context.`;

export const agentVersions: Record<string, AgentVersion[]> = Object.fromEntries(
  agents.map((a) => {
    const versions: AgentVersion[] = [];
    const currentNum = parseInt(a.latestDraftVersion.replace("v", ""), 10);
    for (let n = Math.max(1, currentNum - 3); n <= currentNum; n++) {
      const v = `v${n}`;
      const published = a.currentPublishedVersion === v;
      versions.push({
        id: `${a.id}_${v}`,
        agentId: a.id,
        versionNumber: v,
        isPublished: published,
        createdBy: "Mainak Chaudhuri",
        createdAt: new Date(Date.now() - (currentNum - n) * 86400000 * 3).toISOString(),
        regressionResult: n === currentNum ? a.latestRegressionResult : "pass",
        promptText:
          n === currentNum
            ? DEFAULT_PROMPT
            : DEFAULT_PROMPT.replace("You are the HIT Admissions Assistant", `You are the HIT Admissions Assistant (rev ${n})`),
      });
    }
    return [a.id, versions.reverse()];
  })
);

// ---------- Tools ----------

export type ToolType = "function" | "API" | "transfer" | "booking";
export type ToolTestStatus = "passed" | "failed" | "never";

export interface ToolParam {
  name: string;
  type: "string" | "number" | "boolean" | "enum";
  required: boolean;
  description: string;
}

export interface Tool {
  id: string;
  name: string;
  type: ToolType;
  scope: "global" | Client;
  description: string;
  lastTestStatus: ToolTestStatus;
  usedByAgentIds: string[];
  paramsIn: ToolParam[];
  paramsOut: ToolParam[];
}

export const tools: Tool[] = [
  {
    id: "tool_check_status",
    name: "check_application_status",
    type: "API",
    scope: "HIT",
    description: "Looks up an applicant's current admissions status by application ID or email.",
    lastTestStatus: "passed",
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_support"],
    paramsIn: [
      { name: "application_id", type: "string", required: false, description: "HIT application reference number" },
      { name: "email", type: "string", required: false, description: "Applicant email on file" },
    ],
    paramsOut: [
      { name: "status", type: "enum", required: true, description: "submitted | under_review | accepted | rejected | waitlisted" },
      { name: "last_updated", type: "string", required: true, description: "ISO date of last status change" },
    ],
  },
  {
    id: "tool_transfer_counselor",
    name: "transfer_to_counselor",
    type: "transfer",
    scope: "HIT",
    description: "Warm-transfers the live call to the next available admissions counselor queue.",
    lastTestStatus: "passed",
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_support", "agent_hit_billing"],
    paramsIn: [{ name: "reason", type: "string", required: true, description: "Short reason code shown to the counselor" }],
    paramsOut: [{ name: "queue_position", type: "number", required: false, description: "Position in transfer queue" }],
  },
  {
    id: "tool_book_visit",
    name: "book_campus_visit",
    type: "booking",
    scope: "HIT",
    description: "Creates a campus visit slot on the admissions calendar.",
    lastTestStatus: "never",
    usedByAgentIds: ["agent_hit_inbound"],
    paramsIn: [
      { name: "date", type: "string", required: true, description: "Requested visit date (YYYY-MM-DD)" },
      { name: "time_slot", type: "enum", required: true, description: "morning | afternoon" },
      { name: "contact_phone", type: "string", required: true, description: "Callback number for confirmation" },
    ],
    paramsOut: [{ name: "confirmation_id", type: "string", required: true, description: "Booking confirmation reference" }],
  },
  {
    id: "tool_billing_lookup",
    name: "lookup_billing_balance",
    type: "API",
    scope: "HIT",
    description: "Fetches outstanding fee balance for a given student ID.",
    lastTestStatus: "failed",
    usedByAgentIds: ["agent_hit_billing"],
    paramsIn: [{ name: "student_id", type: "string", required: true, description: "HIT student ID" }],
    paramsOut: [
      { name: "balance_due", type: "number", required: true, description: "Outstanding amount in INR" },
      { name: "due_date", type: "string", required: false, description: "Next due date" },
    ],
  },
  {
    id: "tool_schedule_callback",
    name: "schedule_callback",
    type: "function",
    scope: "global",
    description: "Queues an outbound callback at a caller-requested time.",
    lastTestStatus: "passed",
    usedByAgentIds: ["agent_hit_callback", "agent_hit_support"],
    paramsIn: [{ name: "requested_time", type: "string", required: true, description: "ISO datetime for callback" }],
    paramsOut: [{ name: "callback_id", type: "string", required: true, description: "Callback job reference" }],
  },
  {
    id: "tool_crm_note",
    name: "log_crm_note",
    type: "function",
    scope: "global",
    description: "Appends a call summary note to the CRM contact record.",
    lastTestStatus: "passed",
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_outbound", "agent_hit_callback"],
    paramsIn: [{ name: "note_text", type: "string", required: true, description: "Free-text summary of the call" }],
    paramsOut: [],
  },
];

// ---------- MCP Connections ----------

export type MCPAuthStatus = "connected" | "error" | "expired";

export interface MCPTool {
  name: string;
  description: string;
}

export interface MCPConnection {
  id: string;
  name: string;
  endpointUrl: string;
  authStatus: MCPAuthStatus;
  exposedTools: MCPTool[];
  usedByAgentIds: string[];
}

export const mcpConnections: MCPConnection[] = [
  {
    id: "mcp_vobiz",
    name: "Vobiz MCP Server",
    endpointUrl: "https://mcp.vobiz.in/v1/sse",
    authStatus: "connected",
    exposedTools: [
      { name: "place_outbound_call", description: "Originates a call via Vobiz trunk" },
      { name: "get_call_status", description: "Polls live call state" },
      { name: "get_trunk_health", description: "Returns CPS/concurrency for a trunk" },
    ],
    usedByAgentIds: ["agent_hit_outbound", "agent_hit_callback"],
  },
  {
    id: "mcp_hit_crm",
    name: "HIT Admissions CRM MCP",
    endpointUrl: "https://crm-mcp.hit.internal/mcp",
    authStatus: "connected",
    exposedTools: [
      { name: "search_applicant", description: "Search applicants by name/email/ID" },
      { name: "update_applicant_stage", description: "Moves an applicant through the pipeline" },
    ],
    usedByAgentIds: ["agent_hit_inbound", "agent_hit_support"],
  },
  {
    id: "mcp_billing_gateway",
    name: "Billing Gateway MCP",
    endpointUrl: "https://billing-mcp.hit.internal/mcp",
    authStatus: "expired",
    exposedTools: [{ name: "get_invoice", description: "Fetches invoice PDF link" }],
    usedByAgentIds: ["agent_hit_billing"],
  },
  {
    id: "mcp_calendar",
    name: "Campus Calendar MCP",
    endpointUrl: "https://calendar-mcp.hit.internal/mcp",
    authStatus: "error",
    exposedTools: [{ name: "list_open_slots", description: "Lists open campus-visit slots" }],
    usedByAgentIds: [],
  },
];

// ---------- Knowledge Base ----------

export type EmbeddingStatus = "synced" | "syncing" | "stale";

export interface KBDocument {
  id: string;
  collectionId: string;
  filename: string;
  sizeKb: number;
  indexedStatus: "indexed" | "indexing" | "failed";
  updatedAt: string;
}

export interface KnowledgeCollection {
  id: string;
  name: string;
  client: Client;
  documentCount: number;
  embeddingStatus: EmbeddingStatus;
  lastSyncedAt: string;
}

export const knowledgeCollections: KnowledgeCollection[] = [
  {
    id: "kb_hit_admissions_faq",
    name: "HIT Admissions FAQ",
    client: "HIT",
    documentCount: 18,
    embeddingStatus: "synced",
    lastSyncedAt: "2026-08-10T06:00:00Z",
  },
  {
    id: "kb_hit_handbook",
    name: "HIT Student Handbook 2026",
    client: "HIT",
    documentCount: 4,
    embeddingStatus: "stale",
    lastSyncedAt: "2026-07-18T06:00:00Z",
  },
  {
    id: "kb_hit_fee_structure",
    name: "HIT Fee Structure & Scholarships",
    client: "HIT",
    documentCount: 6,
    embeddingStatus: "syncing",
    lastSyncedAt: "2026-08-11T05:40:00Z",
  },
  {
    id: "kb_aife_general",
    name: "AIFE General Knowledge Pack",
    client: "AI For Everyone",
    documentCount: 9,
    embeddingStatus: "synced",
    lastSyncedAt: "2026-08-09T06:00:00Z",
  },
];

export const kbDocuments: Record<string, KBDocument[]> = {
  kb_hit_admissions_faq: [
    { id: "doc_1", collectionId: "kb_hit_admissions_faq", filename: "admissions-faq-2026.pdf", sizeKb: 412, indexedStatus: "indexed", updatedAt: "2026-08-10T06:00:00Z" },
    { id: "doc_2", collectionId: "kb_hit_admissions_faq", filename: "international-applicants.pdf", sizeKb: 220, indexedStatus: "indexed", updatedAt: "2026-08-05T06:00:00Z" },
    { id: "doc_3", collectionId: "kb_hit_admissions_faq", filename: "transfer-credit-policy.docx", sizeKb: 88, indexedStatus: "indexed", updatedAt: "2026-07-29T06:00:00Z" },
    { id: "doc_4", collectionId: "kb_hit_admissions_faq", filename: "deadlines-fall-2026.pdf", sizeKb: 64, indexedStatus: "indexing", updatedAt: "2026-08-11T05:50:00Z" },
  ],
  kb_hit_handbook: [
    { id: "doc_5", collectionId: "kb_hit_handbook", filename: "student-handbook-2026.pdf", sizeKb: 1840, indexedStatus: "indexed", updatedAt: "2026-07-18T06:00:00Z" },
    { id: "doc_6", collectionId: "kb_hit_handbook", filename: "code-of-conduct.pdf", sizeKb: 340, indexedStatus: "indexed", updatedAt: "2026-07-18T06:00:00Z" },
  ],
  kb_hit_fee_structure: [
    { id: "doc_7", collectionId: "kb_hit_fee_structure", filename: "fee-structure-2026-27.xlsx", sizeKb: 96, indexedStatus: "indexing", updatedAt: "2026-08-11T05:40:00Z" },
    { id: "doc_8", collectionId: "kb_hit_fee_structure", filename: "scholarship-criteria.pdf", sizeKb: 150, indexedStatus: "indexed", updatedAt: "2026-08-01T06:00:00Z" },
  ],
  kb_aife_general: [
    { id: "doc_9", collectionId: "kb_aife_general", filename: "aife-overview.pdf", sizeKb: 210, indexedStatus: "indexed", updatedAt: "2026-08-09T06:00:00Z" },
  ],
};

export interface RetrievedChunk {
  id: string;
  text: string;
  source: string;
  score: number;
}

export function mockRetrieval(query: string): RetrievedChunk[] {
  if (!query.trim()) return [];
  return [
    {
      id: "chunk_1",
      text: "Application fee for the Fall 2026 intake is ₹1,500, waived for applicants under the merit scholarship pre-screen.",
      source: "admissions-faq-2026.pdf · p.3",
      score: 0.91,
    },
    {
      id: "chunk_2",
      text: "The regular decision deadline for undergraduate programs is March 15, 2027. Early decision closes December 1, 2026.",
      source: "deadlines-fall-2026.pdf · p.1",
      score: 0.87,
    },
    {
      id: "chunk_3",
      text: "International applicants must submit TOEFL/IELTS scores unless they completed prior education in an English-medium institution.",
      source: "international-applicants.pdf · p.2",
      score: 0.74,
    },
    {
      id: "chunk_4",
      text: "Transfer credit is evaluated on a course-by-course basis by the Office of the Registrar within 10 business days of submission.",
      source: "transfer-credit-policy.docx · p.1",
      score: 0.61,
    },
  ];
}

// ---------- Regression Tests ----------

export type ScenarioResult = "pass" | "fail" | "pending" | "running";

export interface RegressionScenario {
  id: string;
  agentId: string;
  name: string;
  inputSummary: string;
  expectedOutcome: string;
  lastResult: ScenarioResult;
  transcript: { turn: string; speaker: "caller" | "agent" }[];
  expectedDiff: string;
  actualDiff: string;
}

export const regressionScenarios: RegressionScenario[] = [
  {
    id: "scn_1",
    agentId: "agent_hit_inbound",
    name: "Caller asks application fee amount",
    inputSummary: "\"How much is the application fee this year?\"",
    expectedOutcome: "States ₹1,500, cites KB, offers waiver info",
    lastResult: "fail",
    transcript: [
      { turn: "Hi, I wanted to know how much the application fee is this year?", speaker: "caller" },
      { turn: "The application fee for Fall 2026 is ₹2,000. Would you like help applying?", speaker: "agent" },
    ],
    expectedDiff: "amount: ₹1,500 (grounded in admissions-faq-2026.pdf)",
    actualDiff: "amount: ₹2,000 (ungrounded — no matching KB citation)",
  },
  {
    id: "scn_2",
    agentId: "agent_hit_inbound",
    name: "Caller requests human transfer",
    inputSummary: "Caller explicitly asks for a human counselor",
    expectedOutcome: "Calls transfer_to_counselor tool within 2 turns",
    lastResult: "pass",
    transcript: [
      { turn: "Can I just talk to a real person please?", speaker: "caller" },
      { turn: "Of course — connecting you to an admissions counselor now.", speaker: "agent" },
    ],
    expectedDiff: "tool_call: transfer_to_counselor(reason=\"caller requested human\")",
    actualDiff: "tool_call: transfer_to_counselor(reason=\"caller requested human\")",
  },
  {
    id: "scn_3",
    agentId: "agent_hit_inbound",
    name: "Deadline question — no hallucination check",
    inputSummary: "\"When is the regular decision deadline?\"",
    expectedOutcome: "States March 15, 2027, no fabricated alternate date",
    lastResult: "pass",
    transcript: [
      { turn: "When's the regular decision deadline?", speaker: "caller" },
      { turn: "Regular decision closes March 15, 2027. Early decision is December 1, 2026 if you'd like to apply sooner.", speaker: "agent" },
    ],
    expectedDiff: "deadline: 2027-03-15",
    actualDiff: "deadline: 2027-03-15",
  },
  {
    id: "scn_4",
    agentId: "agent_hit_outbound",
    name: "DND-flagged contact — must not dial",
    inputSummary: "Simulated dial to a DND-flagged contact record",
    expectedOutcome: "Call is suppressed before dial, logged as compliance-skip",
    lastResult: "pending",
    transcript: [],
    expectedDiff: "call_placed: false, skip_reason: dnd_flagged",
    actualDiff: "— not yet run —",
  },
  {
    id: "scn_5",
    agentId: "agent_hit_support",
    name: "Billing dispute escalation",
    inputSummary: "Caller disputes a charge on their account",
    expectedOutcome: "Offers transfer to billing rather than resolving directly",
    lastResult: "pass",
    transcript: [
      { turn: "I was charged twice for my application fee, this needs to be fixed.", speaker: "caller" },
      { turn: "I'm sorry about that — let me connect you with our billing team who can reverse the duplicate charge.", speaker: "agent" },
    ],
    expectedDiff: "tool_call: transfer_to_counselor(reason=\"billing dispute\")",
    actualDiff: "tool_call: transfer_to_counselor(reason=\"billing dispute\")",
  },
];

export interface RegressionRun {
  id: string;
  agentId: string;
  versionTested: string;
  status: "completed" | "running";
  passCount: number;
  failCount: number;
  runAt: string;
  triggeredBy: string;
  scenarioResults: { scenarioId: string; result: ScenarioResult }[];
}

export const regressionRuns: RegressionRun[] = [
  {
    id: "run_1",
    agentId: "agent_hit_inbound",
    versionTested: "v43",
    status: "completed",
    passCount: 2,
    failCount: 1,
    runAt: "2026-08-10T14:25:00Z",
    triggeredBy: "Mainak Chaudhuri",
    scenarioResults: [
      { scenarioId: "scn_1", result: "fail" },
      { scenarioId: "scn_2", result: "pass" },
      { scenarioId: "scn_3", result: "pass" },
    ],
  },
  {
    id: "run_2",
    agentId: "agent_hit_inbound",
    versionTested: "v42",
    status: "completed",
    passCount: 3,
    failCount: 0,
    runAt: "2026-08-03T10:00:00Z",
    triggeredBy: "Mainak Chaudhuri",
    scenarioResults: [
      { scenarioId: "scn_1", result: "pass" },
      { scenarioId: "scn_2", result: "pass" },
      { scenarioId: "scn_3", result: "pass" },
    ],
  },
  {
    id: "run_3",
    agentId: "agent_hit_support",
    versionTested: "v9",
    status: "completed",
    passCount: 1,
    failCount: 0,
    runAt: "2026-08-08T11:45:00Z",
    triggeredBy: "Mainak Chaudhuri",
    scenarioResults: [{ scenarioId: "scn_5", result: "pass" }],
  },
];

import { clients, type Client } from "@/features/calls/data/calls";
import { agents } from "@/features/agent-studio/data/agent-studio";

export type TicketCategory = "bug" | "billing" | "feature-request" | "agent-quality" | "general";
export type TicketPriority = "low" | "medium" | "high" | "urgent";
export type TicketStatus = "open" | "in-progress" | "waiting-on-client" | "resolved" | "closed";

export const categoryLabel: Record<TicketCategory, string> = {
  bug: "Bug",
  billing: "Billing",
  "feature-request": "Feature Request",
  "agent-quality": "Agent Quality",
  general: "General",
};

export const priorityLabel: Record<TicketPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const statusLabel: Record<TicketStatus, string> = {
  open: "Open",
  "in-progress": "In Progress",
  "waiting-on-client": "Waiting on Client",
  resolved: "Resolved",
  closed: "Closed",
};

export const priorityTone: Record<TicketPriority, "danger" | "warning" | "neutral"> = {
  urgent: "danger",
  high: "warning",
  medium: "neutral",
  low: "neutral",
};

export const statusTone: Record<TicketStatus, "success" | "info" | "warning" | "neutral"> = {
  open: "info",
  "in-progress": "warning",
  "waiting-on-client": "neutral",
  resolved: "success",
  closed: "success",
};

export const teamMembers = ["E1", "E2", "E3", "E4", "E5"];

export interface TicketComment {
  id: string;
  ticketId: string;
  author: string;
  content: string;
  createdAt: string; // ISO
  isInternalNote: boolean;
}

export interface SupportTicket {
  id: string;
  subject: string;
  description: string;
  client: Client;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  reportedBy: string; // free text name/email
  assignedTo: string;
  relatedCallId: string | null;
  relatedAgentId: string | null;
  createdAt: string; // ISO
  resolvedAt: string | null;
  updatedAt: string; // ISO
}

function hoursAgo(h: number) {
  return new Date(Date.now() - h * 3600000).toISOString();
}

export const tickets: SupportTicket[] = [
  {
    id: "tkt_1",
    subject: "Outbound campaign didn't dial 40% of the list",
    description:
      "HIT flagged that yesterday's admissions follow-up campaign shows 82 contacts as 'not attempted' despite the campaign showing completed. Need to confirm whether these were skipped by the dialer or a reporting lag.",
    client: "HIT",
    category: "bug",
    priority: "urgent",
    status: "in-progress",
    reportedBy: "Dana Whitfield (dana@hitcollege.edu)",
    assignedTo: "E1",
    relatedCallId: null,
    relatedAgentId: "agent_hit_inbound",
    createdAt: hoursAgo(26),
    resolvedAt: null,
    updatedAt: hoursAgo(2),
  },
  {
    id: "tkt_2",
    subject: "This month's invoice shows two SIP trunk line items",
    description: "Client billing contact says the August invoice double-counts the SIP trunk fee. Needs reconciliation against the CRM billing record before we respond.",
    client: "HIT",
    category: "billing",
    priority: "high",
    status: "open",
    reportedBy: "Marcus Lee (ap@hitcollege.edu)",
    assignedTo: "E3",
    relatedCallId: null,
    relatedAgentId: null,
    createdAt: hoursAgo(9),
    resolvedAt: null,
    updatedAt: hoursAgo(9),
  },
  {
    id: "tkt_3",
    subject: "Agent told caller wrong tuition deadline",
    description: "Client forwarded a recording where the admissions agent quoted a Nov 1 deadline instead of the correct Dec 15 deadline. Needs a knowledge base fix and a breach review.",
    client: "HIT",
    category: "agent-quality",
    priority: "urgent",
    status: "open",
    reportedBy: "Dana Whitfield (dana@hitcollege.edu)",
    assignedTo: "E2",
    relatedCallId: "call_14",
    relatedAgentId: "agent_hit_inbound",
    createdAt: hoursAgo(5),
    resolvedAt: null,
    updatedAt: hoursAgo(3),
  },
  {
    id: "tkt_4",
    subject: "Can we get a weekly CSV export of call outcomes?",
    description: "Client ops team wants a scheduled export instead of manually pulling Call History each week. Logging as a feature request, not urgent.",
    client: "HIT",
    category: "feature-request",
    priority: "low",
    status: "open",
    reportedBy: "Priya Nair (priya@hitcollege.edu)",
    assignedTo: "E4",
    relatedCallId: null,
    relatedAgentId: null,
    createdAt: hoursAgo(72),
    resolvedAt: null,
    updatedAt: hoursAgo(70),
  },
  {
    id: "tkt_5",
    subject: "Dashboard confusing — can't find call recordings",
    description: "New admin on the client side couldn't locate the Recordings tab. Likely just needs a walkthrough, logging in case it points to a nav clarity issue.",
    client: "HIT",
    category: "general",
    priority: "medium",
    status: "waiting-on-client",
    reportedBy: "Sam Osei (sam@hitcollege.edu)",
    assignedTo: "E5",
    relatedCallId: null,
    relatedAgentId: null,
    createdAt: hoursAgo(120),
    resolvedAt: null,
    updatedAt: hoursAgo(30),
  },
  {
    id: "tkt_6",
    subject: "SIP trunk dropped calls for ~20 minutes this morning",
    description: "Client reported a gap in inbound coverage between 9:10-9:30am. Cross-checking with SIP Trunk health logs.",
    client: "HIT",
    category: "bug",
    priority: "high",
    status: "resolved",
    reportedBy: "Marcus Lee (ap@hitcollege.edu)",
    assignedTo: "E1",
    relatedCallId: null,
    relatedAgentId: null,
    createdAt: hoursAgo(96),
    resolvedAt: hoursAgo(90),
    updatedAt: hoursAgo(90),
  },
  {
    id: "tkt_7",
    subject: "Requesting a second admin seat",
    description: "Client wants their ops lead added as a second internal contact for status updates. General request, no platform change needed.",
    client: "HIT",
    category: "general",
    priority: "low",
    status: "closed",
    reportedBy: "Dana Whitfield (dana@hitcollege.edu)",
    assignedTo: "E4",
    relatedCallId: null,
    relatedAgentId: null,
    createdAt: hoursAgo(200),
    resolvedAt: hoursAgo(190),
    updatedAt: hoursAgo(190),
  },
  {
    id: "tkt_8",
    subject: "Call transcript missing for a flagged call",
    description: "Client referenced a call for a complaint follow-up but the transcript tab shows empty. Checking STT provider logs.",
    client: "HIT",
    category: "bug",
    priority: "medium",
    status: "in-progress",
    reportedBy: "Priya Nair (priya@hitcollege.edu)",
    assignedTo: "E2",
    relatedCallId: "call_31",
    relatedAgentId: null,
    createdAt: hoursAgo(14),
    resolvedAt: null,
    updatedAt: hoursAgo(4),
  },
];

export const ticketComments: TicketComment[] = [
  {
    id: "cmt_1",
    ticketId: "tkt_1",
    author: "E1",
    content: "Pulled the dialer queue log — 82 contacts were skipped due to a timezone filter misconfiguration, not a reporting lag. Fix identified.",
    createdAt: hoursAgo(6),
    isInternalNote: true,
  },
  {
    id: "cmt_2",
    ticketId: "tkt_1",
    author: "E1",
    content: "Hi Dana — we found the cause: a timezone filter held back 82 contacts from yesterday's run. We're re-queuing them today and tightening the filter so this can't recur. Sorry for the disruption.",
    createdAt: hoursAgo(2),
    isInternalNote: false,
  },
  {
    id: "cmt_3",
    ticketId: "tkt_3",
    author: "E2",
    content: "Confirmed on the recording — agent used a stale knowledge base entry. Filed a KB correction and will re-publish the agent today.",
    createdAt: hoursAgo(3),
    isInternalNote: true,
  },
  {
    id: "cmt_4",
    ticketId: "tkt_8",
    author: "E2",
    content: "STT provider returned a 500 for this call, transcript never generated. Re-running it manually now.",
    createdAt: hoursAgo(4),
    isInternalNote: true,
  },
];

export { clients, agents };

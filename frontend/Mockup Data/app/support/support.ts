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

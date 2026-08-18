import { apiRequest } from "@/lib/api/client";

export interface ScheduleCallsInput {
  contactIds: string[];
  agentId?: string;
  immediate: boolean;
  scheduledAt?: string; // ISO datetime, required when immediate is false
}

export interface ScheduledCallResult {
  contactId: string;
  status: "placed" | "scheduled" | "failed";
  callId?: string;
  scheduledCallId?: string;
  error?: string;
}

export interface ScheduleCallsResponse {
  results: ScheduledCallResult[];
}

export function scheduleCalls(input: ScheduleCallsInput) {
  return apiRequest<ScheduleCallsResponse>("/api/scheduled-calls", { method: "POST", body: JSON.stringify(input) });
}

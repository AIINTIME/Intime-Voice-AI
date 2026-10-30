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

/** Rejects one still-queued call. `id` is the scheduled call's own id — for a Calls History row
 *  with disposition === "scheduled", that's the row's `id` itself (see
 *  backend/app/routers/calls.py::_scheduled_call_to_call_out). */
export function cancelScheduledCall(id: string) {
  return apiRequest<void>(`/api/scheduled-calls/${id}`, { method: "DELETE" });
}

/** Clears the entire queue of still-pending calls in one request. */
export function cancelAllScheduledCalls() {
  return apiRequest<{ cancelled: number }>("/api/scheduled-calls", { method: "DELETE" });
}

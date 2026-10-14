import { apiDownload, apiRequest } from "@/lib/api/client";

export type CallDirection = "inbound" | "outbound";

/** One entry in the Calls tab's multi-lane Recording timeline (Audio/Agent/Delay/User/Events),
 *  matching LiveKit Cloud's own session-observability page. "start"/"end" are seconds since call
 *  start; "end" is only present for lane "agent"/"user" (speaking-segment duration bars) — lanes
 *  "delay"/"events" are point-in-time markers. See backend app/models/call.py's own comment for
 *  the authoritative shape this mirrors. */
export interface CallSessionEvent {
  id: string;
  type: string;
  lane: "agent" | "user" | "delay" | "events";
  start: number;
  end?: number;
  data?: Record<string, unknown>;
}

export interface CallRecord {
  id: string;
  direction: CallDirection;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  disposition: string;
  breachTags: string[];
  recordingUrl: string | null;
  transcript: Record<string, unknown>[] | null;
  sessionEvents: CallSessionEvent[] | null;
  sttProvider: string | null;
  llmProvider: string | null;
  ttsProvider: string | null;
  extractedData: Record<string, unknown> | null;
  evaluationResult: {
    evaluatorId: string;
    evaluatorName: string;
    overallPass: boolean;
    passCount: number;
    failCount: number;
    criteria: { criterionId: string; name: string; passed: boolean; reason: string }[];
    gradedAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;

  contactId: string | null;
  contactName: string | null;
  contactPhone: string | null;
  client: string | null;

  agentId: string | null;
  agentName: string | null;

  hasRecording: boolean;
  hasTranscript: boolean;
}

export interface CallListParams {
  search?: string;
  direction?: CallDirection;
  disposition?: string[];
  agent?: string[];
  tag?: string[];
  sort?: "asc" | "desc";
  sinceDays?: number | null;
  limit?: number;
}

export function listCalls(params: CallListParams = {}): Promise<{ calls: CallRecord[]; total: number }> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.direction) query.set("direction", params.direction);
  if (params.disposition?.length) query.set("disposition", params.disposition.join(","));
  if (params.agent?.length) query.set("agent", params.agent.join(","));
  if (params.tag?.length) query.set("tag", params.tag.join(","));
  if (params.sort) query.set("sort", params.sort);
  if (params.sinceDays) query.set("since_days", String(params.sinceDays));
  if (params.limit) query.set("limit", String(params.limit));

  const qs = query.toString();
  return apiRequest(`/api/calls${qs ? `?${qs}` : ""}`);
}

export function getCall(id: string) {
  return apiRequest<CallRecord>(`/api/calls/${id}`);
}

export function updateCallBreach(id: string, input: { breachTags?: string[]; disposition?: string; reason?: string }) {
  return apiRequest<CallRecord>(`/api/calls/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

/** connectedOnly=true exports only calls with disposition "completed"; false exports every
 *  call regardless of outcome. Columns are the standard call fields plus every Post-Call
 *  Analysis field that has a value on at least one exported call. */
export function exportCallsCsv(connectedOnly: boolean, sinceDays?: number | null) {
  const query = new URLSearchParams();
  query.set("connected_only", String(connectedOnly));
  if (sinceDays) query.set("since_days", String(sinceDays));
  return apiDownload(`/api/calls/export?${query.toString()}`, connectedOnly ? "calls_connected.csv" : "calls_all.csv");
}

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
  /** This app's own backend path (`/api/calls/{id}/recording`), not an S3 link of any kind —
   *  2026-11-24, the real security decision behind this field never being a presigned URL any
   *  more. Needs the usual Authorization header, so it's fetched via apiBlobUrl/apiDownload, not
   *  a bare `<a href>`/`<audio src>`. */
  recordingUrl: string | null;
  transcript: Record<string, unknown>[] | null;
  /** Set when the data retention job cleaned this call's transcript or recording: the text it left, for example
   *  "deleted_under30days_rule". Shown instead of "No transcript" / "No recording". Null otherwise. */
  retentionNote?: string | null;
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
  /** Campaign calls that reached a person: hot / warm / cold, why, who decided, and whether it later became a sale. */
  leadTemperature: "hot" | "warm" | "cold" | null;
  leadReason: string | null;
  leadSource: "ai" | "manual" | null;
  leadConverted: boolean;
  campaignId: string | null;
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

  /** True only while this call is actively in progress right now. */
  isLive: boolean;
  /** True when an in_progress call is already older than the backend's own stale-call age
   *  threshold — the only signal available to distinguish a likely-stuck row from one that may
   *  still be a real, live call. Always false for any non-in_progress disposition. */
  isStale: boolean;
}

export interface CallListParams {
  search?: string;
  direction?: CallDirection;
  disposition?: string[];
  agent?: string[];
  tag?: string[];
  sort?: "asc" | "desc";
  sinceDays?: number | null;
  /** Custom range (IST calendar days, inclusive of endDate) — takes precedence over sinceDays
   *  when both are present; the two pages that call this only ever send one or the other. */
  startDate?: string;
  endDate?: string;
  limit?: number;
  /** Only calls placed by this outbound campaign (id). */
  campaign?: string;
}

export function listCalls(params: CallListParams = {}): Promise<{ calls: CallRecord[]; total: number }> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.direction) query.set("direction", params.direction);
  if (params.disposition?.length) query.set("disposition", params.disposition.join(","));
  if (params.agent?.length) query.set("agent", params.agent.join(","));
  if (params.tag?.length) query.set("tag", params.tag.join(","));
  if (params.sort) query.set("sort", params.sort);
  if (params.startDate && params.endDate) {
    query.set("start_date", params.startDate);
    query.set("end_date", params.endDate);
  } else if (params.sinceDays) {
    query.set("since_days", String(params.sinceDays));
  }
  if (params.limit) query.set("limit", String(params.limit));
  if (params.campaign) query.set("campaign", params.campaign);

  const qs = query.toString();
  return apiRequest(`/api/calls${qs ? `?${qs}` : ""}`);
}

/** Manually ends an in_progress call — real risk: this may hang up a genuinely live call with a
 *  real person on the line right now, not just a stuck/stale row. See `isStale` on `CallRecord`
 *  for the only signal this system has to distinguish the two (age vs. the same threshold the
 *  backend's own automatic stale-call cleanup already trusts). */
export function forceEndCall(id: string) {
  return apiRequest<{ ended: boolean; wasStale: boolean }>(`/api/calls/${id}/force-end`, { method: "POST" });
}

export function listDispositions() {
  return apiRequest<{ dispositions: string[] }>("/api/calls/dispositions");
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
export function exportCallsCsv(
  connectedOnly: boolean,
  dateFilter: { sinceDays?: number | null; startDate?: string; endDate?: string } = {}
) {
  const query = new URLSearchParams();
  query.set("connected_only", String(connectedOnly));
  if (dateFilter.startDate && dateFilter.endDate) {
    query.set("start_date", dateFilter.startDate);
    query.set("end_date", dateFilter.endDate);
  } else if (dateFilter.sinceDays) {
    query.set("since_days", String(dateFilter.sinceDays));
  }
  return apiDownload(`/api/calls/export?${query.toString()}`, connectedOnly ? "calls_connected.csv" : "calls_all.csv");
}

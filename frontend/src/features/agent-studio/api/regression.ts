import { apiRequest } from "@/lib/api/client";

export type ScenarioResult = "pass" | "fail";

export interface RegressionScenarioRecord {
  id: string;
  agentId: string;
  name: string;
  callerInput: string;
  expectedOutcome: string;
  sourceCallId: string | null;
  lastResult: ScenarioResult | null;
  lastActualReply: string | null;
  lastReason: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateScenarioInput {
  agentId: string;
  name: string;
  callerInput: string;
  expectedOutcome: string;
  sourceCallId?: string | null;
}

export function listScenarios(agentId: string) {
  return apiRequest<{ scenarios: RegressionScenarioRecord[] }>(`/api/regression/scenarios?agent_id=${encodeURIComponent(agentId)}`);
}

export function createScenario(input: CreateScenarioInput) {
  return apiRequest<RegressionScenarioRecord>("/api/regression/scenarios", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteScenario(id: string) {
  return apiRequest<void>(`/api/regression/scenarios/${id}`, { method: "DELETE" });
}

export function buildScenario(id: string) {
  return apiRequest<{ scenario: RegressionScenarioRecord; passed: boolean }>(
    `/api/regression/scenarios/${id}/build`,
    { method: "POST" }
  );
}

export interface RegressionRunResultRecord {
  scenarioId: string | null;
  scenarioName: string;
  result: ScenarioResult;
  actualReply: string;
  reason: string;
}

export interface RegressionRunRecord {
  id: string;
  agentId: string;
  versionTested: number | null;
  triggeredBy: string;
  passCount: number;
  failCount: number;
  createdAt: string;
}

export interface RegressionRunDetailRecord extends RegressionRunRecord {
  results: RegressionRunResultRecord[];
}

export function runAllScenarios(agentId: string) {
  return apiRequest<RegressionRunDetailRecord>(`/api/regression/agents/${agentId}/run`, { method: "POST" });
}

export function listRuns(agentId: string) {
  return apiRequest<{ runs: RegressionRunRecord[] }>(`/api/regression/agents/${agentId}/runs`);
}

export function getRun(id: string) {
  return apiRequest<RegressionRunDetailRecord>(`/api/regression/runs/${id}`);
}

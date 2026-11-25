import { apiRequest } from "@/lib/api/client";

export interface EvaluationCriterion {
  id: string;
  name: string;
  description: string;
}

export interface EvaluatorRecord {
  id: string;
  name: string;
  criteria: EvaluationCriterion[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateEvaluatorInput {
  name: string;
  criteria: EvaluationCriterion[];
}

export function listEvaluators() {
  return apiRequest<{ evaluators: EvaluatorRecord[] }>("/api/evaluators");
}

export function createEvaluator(input: CreateEvaluatorInput) {
  return apiRequest<EvaluatorRecord>("/api/evaluators", { method: "POST", body: JSON.stringify(input) });
}

export function updateEvaluator(id: string, input: Partial<CreateEvaluatorInput>) {
  return apiRequest<EvaluatorRecord>(`/api/evaluators/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deleteEvaluator(id: string) {
  return apiRequest<void>(`/api/evaluators/${id}`, { method: "DELETE" });
}

export interface EvaluationCriterionResult {
  criterionId: string;
  name: string;
  passed: boolean;
  reason: string;
}

export interface EvaluationResultRecord {
  evaluatorId: string;
  evaluatorName: string;
  overallPass: boolean;
  passCount: number;
  failCount: number;
  criteria: EvaluationCriterionResult[];
  gradedAt: string;
}

export function gradeCallNow(evaluatorId: string, callId: string) {
  return apiRequest<{ callId: string; result: EvaluationResultRecord }>(
    `/api/evaluators/${evaluatorId}/grade-call/${callId}`,
    { method: "POST" }
  );
}

export interface GradedCallSummary {
  callId: string;
  startedAt: string;
  contactName: string | null;
  overallPass: boolean;
  passCount: number;
  failCount: number;
  gradedAt: string;
}

export function listEvaluationResults(agentId: string) {
  return apiRequest<{ results: GradedCallSummary[] }>(`/api/evaluators/results?agent_id=${encodeURIComponent(agentId)}`);
}

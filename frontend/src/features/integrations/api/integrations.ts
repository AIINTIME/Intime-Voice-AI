import { apiRequest } from "@/lib/api/client";

export interface IntegrationHeader {
  key: string;
  value: string;
}

export interface IntegrationRecord {
  id: string;
  name: string;
  url: string;
  headers: IntegrationHeader[];
  agentIds: string[];
  agentNames: string[];
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationInput {
  name: string;
  url: string;
  headers: IntegrationHeader[];
  agentIds: string[];
}

export function listIntegrations() {
  return apiRequest<{ integrations: IntegrationRecord[] }>("/api/integrations");
}

export function createIntegration(input: IntegrationInput) {
  return apiRequest<IntegrationRecord>("/api/integrations", { method: "POST", body: JSON.stringify(input) });
}

export function updateIntegration(id: string, input: Partial<IntegrationInput>) {
  return apiRequest<IntegrationRecord>(`/api/integrations/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deleteIntegration(id: string) {
  return apiRequest<void>(`/api/integrations/${id}`, { method: "DELETE" });
}

export interface IntegrationTestResult {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  body: string;
  error: string | null;
}

export function testIntegration(id: string) {
  return apiRequest<IntegrationTestResult>(`/api/integrations/${id}/test`, { method: "POST" });
}

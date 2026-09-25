import { apiRequest } from "@/lib/api/client";
import type { KeyValuePair } from "./agents";

export type ToolHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ToolParameterType = "string" | "number" | "boolean";

export interface ToolParameter {
  name: string;
  type: ToolParameterType;
  description: string;
  required: boolean;
}

export interface ToolRecord {
  id: string;
  name: string;
  description: string;
  httpMethod: ToolHttpMethod;
  url: string;
  headers: KeyValuePair[];
  parameters: ToolParameter[];
  timeoutMs: number;
  createdAt: string;
  updatedAt: string;
}

export type ToolInput = Omit<ToolRecord, "id" | "createdAt" | "updatedAt">;

export function listTools() {
  return apiRequest<{ tools: ToolRecord[] }>("/api/tools").then((r) => r.tools);
}

export function createTool(input: ToolInput) {
  return apiRequest<ToolRecord>("/api/tools", { method: "POST", body: JSON.stringify(input) });
}

export function updateTool(id: string, input: Partial<ToolInput>) {
  return apiRequest<ToolRecord>(`/api/tools/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deleteTool(id: string) {
  return apiRequest<void>(`/api/tools/${id}`, { method: "DELETE" });
}

export interface ToolTestResult {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  body: string;
  error: string | null;
}

export function testTool(id: string, args: Record<string, unknown>) {
  return apiRequest<ToolTestResult>(`/api/tools/${id}/test`, {
    method: "POST",
    body: JSON.stringify({ arguments: args }),
  });
}

export function newToolInput(): ToolInput {
  return {
    name: "",
    description: "",
    httpMethod: "POST",
    url: "",
    headers: [],
    parameters: [],
    timeoutMs: 10000,
  };
}

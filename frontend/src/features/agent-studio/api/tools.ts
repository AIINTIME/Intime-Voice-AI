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
  /** Set only for a tool in the Deleted tools view: when it was moved there. */
  deletedAt?: string | null;
}

export type ToolInput = Omit<ToolRecord, "id" | "createdAt" | "updatedAt" | "deletedAt">;

/** "active": the tools in use. "deleted": the Deleted tools view. A removed tool is in neither (only the Super Admin can give it back). */
export type ToolView = "active" | "deleted";

export function listTools(view: ToolView = "active") {
  const query = view === "deleted" ? "?state=deleted" : "";
  return apiRequest<{ tools: ToolRecord[] }>(`/api/tools${query}`).then((r) => r.tools);
}

export function createTool(input: ToolInput) {
  return apiRequest<ToolRecord>("/api/tools", { method: "POST", body: JSON.stringify(input) });
}

export function updateTool(id: string, input: Partial<ToolInput>) {
  return apiRequest<ToolRecord>(`/api/tools/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

/** Delete on an active tool: it moves to Deleted tools (the row stays; its company can restore it). */
export function deleteTool(id: string) {
  return apiRequest<void>(`/api/tools/${id}`, { method: "DELETE" });
}

/** From Deleted tools back to the active tools. */
export function restoreTool(id: string) {
  return apiRequest<ToolRecord>(`/api/tools/${id}/restore`, { method: "POST" });
}

/** Delete in Deleted tools: gone from this company and its users. The row stays in the database; only the Super Admin can give it back. */
export function removeTool(id: string) {
  return apiRequest<void>(`/api/tools/${id}/remove`, { method: "POST" });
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

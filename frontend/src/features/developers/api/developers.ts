import { apiRequest } from "@/lib/api/client";

// ---- API keys -------------------------------------------------------------------------------

export type ApiKeyStatus = "active" | "revoked";

export interface ApiKey {
  id: string;
  name: string;
  /** The short visible part of the key ("vops_live_a1B2"); the full key is never stored. */
  keyPrefix: string;
  scopes: string[];
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  status: ApiKeyStatus;
}

export interface ApiScope {
  value: string;
  label: string;
  description: string;
  /** false = shown but can't be granted yet (no module behind it). */
  available: boolean;
}

export function listApiKeys() {
  return apiRequest<{ keys: ApiKey[]; scopes: ApiScope[] }>("/api/developer/api-keys");
}

/** The full key comes back exactly once, in `fullKey`. */
export function createApiKey(input: { name: string; scopes: string[]; createdBy: string }) {
  return apiRequest<{ key: ApiKey; fullKey: string }>("/api/developer/api-keys", { method: "POST", body: JSON.stringify(input) });
}

export function revokeApiKey(id: string) {
  return apiRequest<ApiKey>(`/api/developer/api-keys/${id}/revoke`, { method: "POST" });
}

// ---- audit log ------------------------------------------------------------------------------

export interface AuditEntry {
  id: string;
  ts: string;
  actorType: "api_key" | "mcp";
  actorLabel: string;
  action: string;
  status: "ok" | "denied" | "error";
  detail: string | null;
  ip: string | null;
}

export function getAuditLog(limit = 100, actorType?: "api_key" | "mcp") {
  const query = new URLSearchParams({ limit: String(limit) });
  if (actorType) query.set("actor_type", actorType);
  return apiRequest<{ entries: AuditEntry[] }>(`/api/developer/audit-log?${query.toString()}`);
}

// ---- MCP ------------------------------------------------------------------------------------

export interface McpGroup {
  key: string;
  label: string;
  description: string;
}

export interface McpConnection {
  id: string;
  name: string;
  /** Short visible part of the token ("vops_mcp_a1B2"); the full token is never stored. */
  tokenPrefix: string;
  /** Allowed tool-group keys. */
  groups: string[];
  status: "active" | "revoked";
  createdBy: string;
  createdAt: string;
  rotatedAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface McpClient {
  /** "<connection> · <client tool>" */
  label: string;
  lastConnectedAt: string;
  toolCalls7d: number;
}

export interface McpConfig {
  endpointUrl: string;
  groups: McpGroup[];
  connections: McpConnection[];
  clients: McpClient[];
}

export function getMcpConfig() {
  return apiRequest<McpConfig>("/api/developer/mcp");
}

/** The token comes back exactly once, in `token`. */
export function createMcpConnection(input: { name: string; groups: string[] }) {
  return apiRequest<{ connection: McpConnection; token: string }>("/api/developer/mcp/connections", { method: "POST", body: JSON.stringify(input) });
}

/** Rename and/or change allowed groups; applies on the connection's next tool call. */
export function updateMcpConnection(id: string, input: { name?: string; groups?: string[] }) {
  return apiRequest<McpConnection>(`/api/developer/mcp/connections/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

/** New token for this connection (old one dies at once); returned exactly once. */
export function rotateMcpConnection(id: string) {
  return apiRequest<{ connection: McpConnection; token: string }>(`/api/developer/mcp/connections/${id}/rotate`, { method: "POST" });
}

export function revokeMcpConnection(id: string) {
  return apiRequest<McpConnection>(`/api/developer/mcp/connections/${id}/revoke`, { method: "POST" });
}

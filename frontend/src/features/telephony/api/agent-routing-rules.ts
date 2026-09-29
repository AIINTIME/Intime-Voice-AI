import { apiRequest } from "@/lib/api/client";

export type RoutingDirection = "inbound" | "outbound";

export interface AgentRoutingRuleRecord {
  id: string;
  agentId: string;
  agentName: string | null;
  phoneNumberId: string;
  phoneNumber: string | null;
  direction: RoutingDirection;
  enabled: boolean;
  /** True once this rule has real LiveKit inbound resources behind it — only ever true for
   *  direction "inbound"; an "outbound" rule works the moment it's saved, nothing to provision. */
  provisioned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRoutingRuleCreateInput {
  agentId: string;
  phoneNumberId: string;
  direction: RoutingDirection;
  enabled?: boolean;
}

export interface AgentRoutingRuleUpdateInput {
  agentId?: string;
  phoneNumberId?: string;
  direction?: RoutingDirection;
  enabled?: boolean;
}

export function listAgentRoutingRules() {
  return apiRequest<{ rules: AgentRoutingRuleRecord[] }>("/api/agent-routing-rules").then((r) => r.rules);
}

export function createAgentRoutingRule(input: AgentRoutingRuleCreateInput) {
  return apiRequest<AgentRoutingRuleRecord>("/api/agent-routing-rules", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateAgentRoutingRule(id: string, input: AgentRoutingRuleUpdateInput) {
  return apiRequest<AgentRoutingRuleRecord>(`/api/agent-routing-rules/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteAgentRoutingRule(id: string) {
  return apiRequest<void>(`/api/agent-routing-rules/${id}`, { method: "DELETE" });
}

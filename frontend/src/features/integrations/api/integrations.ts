import { apiRequest } from "@/lib/api/client";

export interface IntegrationHeader {
  key: string;
  value: string;
}

/** Events an integration can subscribe to — mirrors backend integration_events.EVENT_TYPES. */
export const INTEGRATION_EVENT_TYPES = ["call.ended", "call.disposition_changed", "lead.qualified"] as const;
export type IntegrationEventType = (typeof INTEGRATION_EVENT_TYPES)[number];

/** Customer Support events. Webhook integrations only, and not ticked by default (a new integration is call-only). */
export const TICKET_EVENT_TYPES = ["ticket.created", "ticket.updated", "ticket.commented"] as const;

export interface ConnectorFieldSpec {
  name: string;
  label: string;
  type: "text" | "password" | "textarea" | "select" | "number";
  required: boolean;
  /** Stored encrypted and never returned: shown as "saved" when editing. */
  secret: boolean;
  placeholder: string;
  hint: string;
  options: { value: string; label: string }[];
  default: string;
}

export interface ConnectorKindSpec {
  kind: string;
  label: string;
  description: string;
  fields: ConnectorFieldSpec[];
}

export function listConnectorKinds() {
  return apiRequest<{ kinds: ConnectorKindSpec[] }>("/api/integrations/connector-kinds");
}

export interface IntegrationRecord {
  id: string;
  name: string;
  /** "webhook" (n8n / Make / Zapier / any URL) or a native connector key. */
  kind: string;
  url: string;
  headers: IntegrationHeader[];
  config: Record<string, string>;
  /** Names of the credential fields that are saved (their values are never sent to the browser). */
  secretFieldsSet: string[];
  agentIds: string[];
  agentNames: string[];
  enabled: boolean;
  events: string[];
  includeTranscript: boolean;
  includeRecording: boolean;
  /** Key for verifying the X-Omnibound-Signature header on received requests. */
  signingSecret: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationInput {
  name: string;
  kind: string;
  url: string;
  headers: IntegrationHeader[];
  config: Record<string, string>;
  /** Only the credential fields the user typed — omitted/blank ones keep their saved value. */
  secrets: Record<string, string>;
  agentIds: string[];
  enabled: boolean;
  events: string[];
  includeTranscript: boolean;
  includeRecording: boolean;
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

export type DeliveryStatus = "pending" | "success" | "failed";

export interface IntegrationDelivery {
  id: string;
  eventType: string;
  callId: string | null;
  status: DeliveryStatus;
  attempts: number;
  responseStatus: number | null;
  error: string | null;
  /** What a successful delivery did, e.g. "Task logged on Lead 00Q…". */
  detail: string | null;
  nextAttemptAt: string;
  createdAt: string;
  deliveredAt: string | null;
}

export function listDeliveries(integrationId: string) {
  return apiRequest<{ deliveries: IntegrationDelivery[] }>(`/api/integrations/${integrationId}/deliveries`);
}

export function retryDelivery(deliveryId: string) {
  return apiRequest<IntegrationDelivery>(`/api/integrations/deliveries/${deliveryId}/retry`, { method: "POST" });
}

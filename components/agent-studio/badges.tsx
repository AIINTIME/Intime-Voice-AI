import { StatusPill } from "@/components/ui/status-pill";
import type { AgentStatus, RegressionBadge, ScenarioResult, MCPAuthStatus, EmbeddingStatus, ToolTestStatus } from "@/lib/agent-studio-data";

export function RegressionResultPill({ result }: { result: RegressionBadge }) {
  if (result === "pass") return <StatusPill status="success">Pass</StatusPill>;
  if (result === "fail") return <StatusPill status="danger">Fail</StatusPill>;
  return <StatusPill status="neutral">Never run</StatusPill>;
}

export function ScenarioResultPill({ result }: { result: ScenarioResult }) {
  if (result === "pass") return <StatusPill status="success">Pass</StatusPill>;
  if (result === "fail") return <StatusPill status="danger">Fail</StatusPill>;
  if (result === "running") return <StatusPill status="info">Running…</StatusPill>;
  return <StatusPill status="neutral">Pending</StatusPill>;
}

export function AgentStatusPill({ status }: { status: AgentStatus }) {
  if (status === "active") return <StatusPill status="success">Active</StatusPill>;
  if (status === "paused") return <StatusPill status="warning">Paused</StatusPill>;
  return <StatusPill status="neutral">Draft</StatusPill>;
}

export function MCPAuthPill({ status }: { status: MCPAuthStatus }) {
  if (status === "connected") return <StatusPill status="success">Connected</StatusPill>;
  if (status === "expired") return <StatusPill status="warning">Expired</StatusPill>;
  return <StatusPill status="danger">Error</StatusPill>;
}

export function EmbeddingStatusPill({ status }: { status: EmbeddingStatus }) {
  if (status === "synced") return <StatusPill status="success">Synced</StatusPill>;
  if (status === "syncing") return <StatusPill status="info">Syncing…</StatusPill>;
  return <StatusPill status="warning">Stale</StatusPill>;
}

export function ToolTestPill({ status }: { status: ToolTestStatus }) {
  if (status === "passed") return <StatusPill status="success">Passed</StatusPill>;
  if (status === "failed") return <StatusPill status="danger">Failed</StatusPill>;
  return <StatusPill status="neutral">Never tested</StatusPill>;
}

"use client";

import { StatusPill } from "@/components/ui/status-pill";
import type { AgentStatus, RegressionBadge, ScenarioResult, MCPAuthStatus, EmbeddingStatus, ToolTestStatus } from "@/features/agent-studio/data/agent-studio";
import { useT } from "@/lib/i18n/language-provider";

export function RegressionResultPill({ result }: { result: RegressionBadge }) {
  const t = useT();
  if (result === "pass") return <StatusPill status="success">{t("agentStudio.badges.pass", "Pass")}</StatusPill>;
  if (result === "fail") return <StatusPill status="danger">{t("agentStudio.badges.fail", "Fail")}</StatusPill>;
  return <StatusPill status="neutral">{t("agentStudio.badges.neverRun", "Never run")}</StatusPill>;
}

export function ScenarioResultPill({ result }: { result: ScenarioResult }) {
  const t = useT();
  if (result === "pass") return <StatusPill status="success">{t("agentStudio.badges.pass", "Pass")}</StatusPill>;
  if (result === "fail") return <StatusPill status="danger">{t("agentStudio.badges.fail", "Fail")}</StatusPill>;
  if (result === "running") return <StatusPill status="info">{t("agentStudio.badges.running", "Running…")}</StatusPill>;
  return <StatusPill status="neutral">{t("agentStudio.badges.pending", "Pending")}</StatusPill>;
}

export function AgentStatusPill({ status }: { status: AgentStatus }) {
  const t = useT();
  if (status === "active") return <StatusPill status="success">{t("agentStudio.badges.active", "Active")}</StatusPill>;
  // "paused" is the stored value; to users it reads as Inactive (unpublished).
  if (status === "paused") return <StatusPill status="danger">{t("agentStudio.badges.inactive", "Inactive")}</StatusPill>;
  return <StatusPill status="neutral">{t("agentStudio.badges.draft", "Draft")}</StatusPill>;
}

const AGENT_STATUS_OPTIONS: AgentStatus[] = ["draft", "active", "paused"];
const AGENT_STATUS_LABELS: Record<AgentStatus, string> = { draft: "Draft", active: "Active", paused: "Inactive" };

/** Pill-styled status control — click anywhere on the pill to change status via a native (never-clipped) dropdown. */
export function AgentStatusDropdown({ status, onChange }: { status: AgentStatus; onChange: (status: AgentStatus) => void }) {
  const t = useT();
  return (
    <div className="relative inline-block">
      <AgentStatusPill status={status} />
      <select
        value={status}
        onChange={(e) => onChange(e.target.value as AgentStatus)}
        aria-label={t("agentStudio.badges.changeStatus", "Change status")}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
      >
        {AGENT_STATUS_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {t(`agentStudio.agents.list.statusLabel.${opt}`, AGENT_STATUS_LABELS[opt])}
          </option>
        ))}
      </select>
    </div>
  );
}

export function MCPAuthPill({ status }: { status: MCPAuthStatus }) {
  const t = useT();
  if (status === "connected") return <StatusPill status="success">{t("agentStudio.badges.connected", "Connected")}</StatusPill>;
  if (status === "expired") return <StatusPill status="warning">{t("agentStudio.badges.expired", "Expired")}</StatusPill>;
  return <StatusPill status="danger">{t("agentStudio.badges.error", "Error")}</StatusPill>;
}

export function EmbeddingStatusPill({ status }: { status: EmbeddingStatus }) {
  const t = useT();
  if (status === "synced") return <StatusPill status="success">{t("agentStudio.badges.synced", "Synced")}</StatusPill>;
  if (status === "syncing") return <StatusPill status="info">{t("agentStudio.badges.syncing", "Syncing…")}</StatusPill>;
  return <StatusPill status="warning">{t("agentStudio.badges.stale", "Stale")}</StatusPill>;
}

export function ToolTestPill({ status }: { status: ToolTestStatus }) {
  const t = useT();
  if (status === "passed") return <StatusPill status="success">{t("agentStudio.badges.passed", "Passed")}</StatusPill>;
  if (status === "failed") return <StatusPill status="danger">{t("agentStudio.badges.failed", "Failed")}</StatusPill>;
  return <StatusPill status="neutral">{t("agentStudio.badges.neverTested", "Never tested")}</StatusPill>;
}

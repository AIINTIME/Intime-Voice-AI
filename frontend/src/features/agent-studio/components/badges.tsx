"use client";

import { useRef } from "react";
import { Check, ChevronDown } from "lucide-react";
import { DropdownPanel, useDropdownPanel } from "@/components/ui/form-select";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import type { AgentStatus, RegressionBadge, ScenarioResult, MCPAuthStatus, EmbeddingStatus, ToolTestStatus } from "@mock/agent-studio/agent-studio";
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

const STATUS_DOT: Record<AgentStatus, string> = { draft: "bg-ink-muted/60", active: "bg-[#22c55e]", paused: "bg-[#ef4444]" };
const STATUS_PANEL_W = 176;

/** Pill-styled status control. Click the pill to open the same glass list the version selector uses. */
export function AgentStatusDropdown({ status, onChange }: { status: AgentStatus; onChange: (status: AgentStatus) => void }) {
  const t = useT();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panel = useDropdownPanel(triggerRef, AGENT_STATUS_OPTIONS.length * 40 + 12);
  const { mounted, shown, open, close } = panel;
  // The pill is narrower than the list, so the list gets its own width; it still opens under the pill's left edge.
  const listPanel = { ...panel, pos: { ...panel.pos, width: STATUS_PANEL_W } };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={t("agentStudio.badges.changeStatus", "Change status")}
        aria-haspopup="listbox"
        aria-expanded={shown}
        onClick={() => (mounted ? close() : open())}
        onKeyDown={(e) => {
          if (e.key === "Escape" && mounted) {
            e.stopPropagation();
            close();
          }
        }}
        className="inline-flex items-center gap-1 rounded-full outline-none transition-shadow focus-visible:shadow-[0_0_0_4px_rgba(41,123,85,0.15)]"
      >
        <AgentStatusPill status={status} />
        <ChevronDown size={13} className={cn("shrink-0 text-ink-muted transition-transform duration-200", shown && "rotate-180")} aria-hidden="true" />
      </button>

      {mounted && (
        <DropdownPanel panel={listPanel} className="scrollbar-thin overflow-y-auto p-1.5">
          <div role="listbox" aria-label={t("agentStudio.badges.changeStatus", "Change status")}>
            {AGENT_STATUS_OPTIONS.map((opt) => {
              const selected = opt === status;
              return (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (opt !== status) onChange(opt);
                    close();
                    triggerRef.current?.focus();
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-[9px] px-3 py-2 text-left text-sm transition-colors hover:bg-accent-violet-500/10 max-md:min-h-11",
                    selected ? "font-semibold text-accent-violet-600" : "text-ink"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", STATUS_DOT[opt])} />
                    {t(`agentStudio.agents.list.statusLabel.${opt}`, AGENT_STATUS_LABELS[opt])}
                  </span>
                  {selected && <Check size={14} className="shrink-0" />}
                </button>
              );
            })}
          </div>
        </DropdownPanel>
      )}
    </>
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

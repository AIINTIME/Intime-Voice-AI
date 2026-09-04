"use client";

import { PhoneCall, ShieldCheck, AlertTriangle } from "lucide-react";
import { Field, Select, TabPanel } from "./shared";
import { trunks } from "@/features/calls/data/calls";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import type { AgentRecord } from "@/features/agent-studio/api/agents";

export function CallTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const start = agent.callingHoursStart ?? "09:00";
  const end = agent.callingHoursEnd ?? "19:00";
  const dndScrub = agent.requireDndScrub;

  const withinTraiHours = start >= "08:00" && end <= "21:00";

  return (
    <TabPanel>
      <div className="flex items-center gap-2 border-b border-accent-blue-200/50 pb-2 text-accent-blue-700 dark:border-accent-blue-500/20 dark:text-accent-blue-300">
        <PhoneCall size={15} />
        <h3 className="text-sm font-bold">{t("agentStudio.builder.tabs.call.sectionTitle", "Telephony & Compliance")}</h3>
      </div>

      <Field label={t("agentStudio.builder.tabs.call.callingHoursWindow", "Calling Hours Window")}>
        <div className="flex items-center gap-2">
          <input
            type="time"
            value={start}
            onChange={(e) => onChange({ callingHoursStart: e.target.value })}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <span className="text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.call.to", "to")}</span>
          <input
            type="time"
            value={end}
            onChange={(e) => onChange({ callingHoursEnd: e.target.value })}
            className="rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </div>
        {!withinTraiHours && (
          <p className="mt-1 flex items-center gap-1 text-xs text-status-danger-text dark:text-status-danger">
            <AlertTriangle size={12} /> {t("agentStudio.builder.tabs.call.outsideTraiWindow", "Outside TRAI-permitted window (8:00 AM–9:00 PM)")}
          </p>
        )}
      </Field>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
        <input
          type="checkbox"
          checked={dndScrub}
          onChange={(e) => onChange({ requireDndScrub: e.target.checked })}
          className="mt-0.5 h-4 w-4 rounded accent-accent-blue-500"
        />
        <div>
          <p className="text-sm font-medium text-ink dark:text-ink-dark">{t("agentStudio.builder.tabs.call.requireDndScrub", "Require DND scrub before dialing")}</p>
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
            {t(
              "agentStudio.builder.tabs.call.requireDndScrubHint",
              "Same hard compliance gate used at the Campaign level — outbound calls to DND-flagged contacts are suppressed."
            )}
          </p>
        </div>
      </label>

      <Field
        label={t("agentStudio.builder.tabs.call.sipTrunk", "SIP Trunk")}
        hint={t("agentStudio.builder.tabs.call.sipTrunkHint", "Trunk provisioning is managed on the SIP Trunk page — Phase 2. Only the outbound Vobiz trunk is live today.")}
      >
        <Select value={trunks[0].label} onChange={() => {}} options={trunks.map((tr) => tr.label)} />
      </Field>

      <div
        className={cn(
          "flex items-start gap-2 rounded-xl px-4 py-3 text-sm",
          dndScrub && withinTraiHours
            ? "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
            : "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning"
        )}
      >
        {dndScrub && withinTraiHours ? (
          <ShieldCheck size={16} className="mt-0.5 shrink-0" />
        ) : (
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        )}
        <div>
          <p className="font-semibold">
            {dndScrub && withinTraiHours
              ? t("agentStudio.builder.tabs.call.complianceGatePassed", "Agent-level compliance gate passed")
              : t("agentStudio.builder.tabs.call.complianceGateNotSatisfied", "Compliance gate not yet satisfied")}
          </p>
        </div>
      </div>
    </TabPanel>
  );
}

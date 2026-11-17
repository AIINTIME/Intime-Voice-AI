"use client";

import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { EngineTab } from "./engine-tab";
import { OutboundHoursSection } from "./outbound-hours";

/** Advanced Settings tab. It fills the whole tab with the same 16px side gap as Basic Settings. The six engine sections sit in two columns once
 *  the panel is wide enough (the switch follows the panel's own width, see .cols-split in globals.css, so hiding the agents list matters) and
 *  stack below that; Outbound Working Hours gets its own full-width row underneath. */
export function AdvancedSettingsTab({
  agent,
  onChange,
}: {
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  return (
    <div className="cols-split flex w-full flex-col gap-8 px-4 pb-10 pt-[18px]">
      <EngineTab agent={agent} onChange={onChange} />
      <section className="border-t border-ink/10 pt-6 dark:border-white/10" aria-label="Outbound working hours">
        <OutboundHoursSection agent={agent} onChange={onChange} />
      </section>
    </div>
  );
}

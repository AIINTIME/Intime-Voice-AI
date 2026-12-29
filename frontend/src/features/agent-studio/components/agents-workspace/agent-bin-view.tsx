"use client";

import { useState } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import type { AgentLimits } from "@/features/agent-studio/api/agents";
import { BinIcon } from "@/features/agent-studio/components/agents-workspace/bin-icon";
import { AgentDeleteList } from "@/features/agent-studio/components/agents-workspace/agent-delete-list";
import { AgentRecycleBin } from "@/features/agent-studio/components/agents-workspace/agent-recycle-bin";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** What the list panel shows once its bin button is pressed: two tabs, "Delete agents" and "Recycle bin". */
export function AgentBinView({ limits, onClose }: { limits: AgentLimits | null; onClose: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<"delete" | "bin">("delete");
  const [switched, setSwitched] = useState(false); // the first tab arrives with the whole view; later ones slide on their own
  // Each tab has its own colour: red for deleting, blue for the Recycle bin.
  const tabs = [
    {
      key: "delete" as const,
      label: t("agentStudio.agents.bin.deleteTab", "Delete agents"),
      icon: <BinIcon />,
      on: "border-[#dc2626] bg-[#dc2626]/10 text-[#b91c1c] shadow-[0_4px_12px_rgba(220,38,38,0.16)]",
      off: "border-[#dc2626]/25 bg-white/80 text-[#b91c1c] hover:border-[#dc2626]/60 hover:bg-[#dc2626]/5",
    },
    {
      key: "bin" as const,
      label: t("agentStudio.agents.bin.title", "Recycle bin"),
      // turns a full circle, the way the arrow points, while the tab is hovered or has keyboard focus
      icon: <RotateCcw size={15} className="transition-transform duration-500 ease-out group-hover:-rotate-[360deg] group-focus-visible:-rotate-[360deg] motion-reduce:transition-none" />,
      on: "border-[#2563eb] bg-[#2563eb]/10 text-[#1d4ed8] shadow-[0_4px_12px_rgba(37,99,235,0.16)]",
      off: "border-[#2563eb]/25 bg-white/80 text-[#1d4ed8] hover:border-[#2563eb]/60 hover:bg-[#2563eb]/5",
    },
  ];

  return (
    <div className="view-slide-fwd flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <button type="button" onClick={onClose} className="flex items-center gap-2 rounded-lg text-[15px] font-bold text-accent-violet-600 max-md:min-h-10">
          <ArrowLeft size={17} /> {t("agentStudio.agents.bin.back", "Back to agents")}
        </button>
        {limits?.enforced && limits.maxAgents !== null && (
          <small
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold",
              limits.agentsUsed >= limits.maxAgents ? "bg-status-danger-bg text-status-danger-text" : "bg-accent-violet-500/10 text-accent-violet-600"
            )}
          >
            {limits.agentsUsed} {t("agentStudio.agents.list.limitOf", "of")} {limits.maxAgents} {t("agentStudio.agents.list.limitAgents", "agents")}
          </small>
        )}
      </div>

      <div className="flex gap-2 border-b border-accent-violet-500/10 pb-3">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              if (item.key === tab) return;
              setSwitched(true);
              setTab(item.key);
            }}
            aria-pressed={tab === item.key}
            className={cn(
              "group flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border text-[13px] font-semibold transition-colors max-md:h-11",
              tab === item.key ? item.on : item.off
            )}
          >
            <span className="flex shrink-0">{item.icon}</span>
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>

      <div key={tab} className={cn("flex min-h-0 flex-1 flex-col gap-3", switched && (tab === "bin" ? "view-slide-fwd" : "view-slide-back"))}>
        {tab === "delete" ? <AgentDeleteList /> : <AgentRecycleBin />}
      </div>
    </div>
  );
}

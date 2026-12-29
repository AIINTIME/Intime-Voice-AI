"use client";

import { useEffect, useId, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { getAgentLimits } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

/** Shown when Restore is refused because the company is at its agent limit: what happened and what to do, in plain words.
 *  `names`: the agents that were not restored. Mount it only while there is something to say. */
export function AgentLimitDialog({ names, onClose }: { names: string[]; onClose: () => void }) {
  const t = useT();
  const titleId = useId();
  const [max, setMax] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAgentLimits()
      .then((res) => !cancelled && setMax(res.maxAgents))
      .catch(() => {}); // the message reads well without the number
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Portal>
      {/* centred over the page content (to the right of the sidebar) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 lg:pl-[272px]">
        <div className="absolute inset-0" onClick={onClose} />
        <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} className="popup-panel relative flex max-h-[92dvh] w-full max-w-[380px] flex-col overflow-y-auto rounded-[24px] bg-white p-6 text-center shadow-glass-lg">
          <span className="mx-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#f59e0b]/15 text-[#b45309]">
            <TriangleAlert size={24} />
          </span>
          <h2 id={titleId} className="mt-3 text-[19px] font-bold text-ink">
            {t("agentStudio.agents.limit.title", "Agent limit is full")}
          </h2>
          <p className="mt-2 text-[14px] text-ink">
            {max === null
              ? t("agentStudio.agents.limit.full", "You cannot have any more agents.")
              : t("agentStudio.agents.limit.fullCount", "You can have only {max} agents, and all are in use.").replace("{max}", String(max))}
          </p>
          <p className="mt-3 text-[13px] text-ink-muted">
            {t("agentStudio.agents.limit.notRestored", "Not restored:")} <strong className="break-words text-ink">{names.join(", ")}</strong>
          </p>
          <div className="mt-4 rounded-2xl bg-ink/[0.04] p-3 text-left text-[13px] text-ink">
            <strong className="block">{t("agentStudio.agents.limit.todo", "What you can do:")}</strong>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              <li>{t("agentStudio.agents.limit.stepDelete", "Delete one agent you do not need, then press Restore again.")}</li>
              <li>{t("agentStudio.agents.limit.stepAsk", "Or ask Hi & Hello to give you more agents.")}</li>
            </ol>
          </div>
          <button type="button" autoFocus onClick={onClose} className="mt-5 h-11 w-full shrink-0 rounded-xl border border-white/35 bg-gradient-accent text-[14px] font-semibold text-white transition-all hover:brightness-105">
            {t("common.ok", "OK")}
          </button>
        </div>
      </div>
    </Portal>
  );
}

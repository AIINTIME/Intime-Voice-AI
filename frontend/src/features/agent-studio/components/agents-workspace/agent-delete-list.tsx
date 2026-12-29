"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteAgent, type AgentRecord } from "@/features/agent-studio/api/agents";
import { errorReason } from "@/features/agent-studio/api/knowledge";
import { AgentBinAvatar } from "@/features/agent-studio/components/agents-workspace/agent-bin-avatar";
import { BinIcon } from "@/features/agent-studio/components/agents-workspace/bin-icon";
import { AgentDeleteDialog } from "@/features/agent-studio/components/agents-workspace/agent-delete-dialog";
import { useAgents } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { ACTION_CAP, AGENTS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { PageLoader } from "@/components/ui/loader";
import { VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** The "Delete agents" tab of the Recycle bin view: the company's current agents, to delete one at a time or several
 *  (tick the boxes or "Select all"). A refused delete is reported by name and the rest still go through. */
export function AgentDeleteList() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { canEditItem } = useAccess();
  const allowed = canEditItem(AGENTS_SUB, ACTION_CAP.deleteAgent);
  const { agents, loading, error, removeAgent } = useAgents();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<AgentRecord[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const allBox = useRef<HTMLInputElement>(null);

  const chosen = agents.filter((a) => selected.has(a.id));
  const count = chosen.length;
  const everything = agents.length > 0 && count === agents.length;
  useEffect(() => {
    if (allBox.current) allBox.current.indeterminate = count > 0 && !everything;
  }, [count, everything]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () => setSelected(everything ? new Set() : new Set(agents.map((a) => a.id)));

  const nameOf = (a: AgentRecord) => a.name || t("agentStudio.agents.list.card.untitled", "Untitled Agent");

  const remove = async () => {
    const doomed = targets;
    setTargets([]);
    if (!allowed || busy || doomed.length === 0) return;
    setBusy(true);
    setMessage(null);
    const refused: string[] = [];
    for (const agent of doomed) {
      try {
        await deleteAgent(agent.id);
        removeAgent(agent.id);
        if (pathname?.startsWith(`/agent-studio/agents/${agent.id}`)) router.replace("/agent-studio/agents");
      } catch (err) {
        refused.push(`${nameOf(agent)}: ${errorReason(err) || t("agentStudio.agents.bin.deleteFailed", "Failed to delete the agent.")}`);
      }
    }
    setSelected(new Set());
    if (refused.length > 0) setMessage(refused.join("\n"));
    setBusy(false);
  };

  const deleteCls =
    "flex items-center gap-1 rounded-[9px] border border-status-danger-text/30 bg-white/70 px-2 py-1 text-[11.5px] font-semibold text-status-danger-text transition-colors hover:bg-status-danger-bg disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10";

  return (
    <>
      {agents.length > 0 && (
        <div className="-my-1.5 flex h-7 shrink-0 items-center gap-x-3 px-1 max-md:h-10">
          <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[12.5px] font-semibold text-ink max-md:min-h-10">
            <input ref={allBox} type="checkbox" checked={everything} onChange={toggleAll} disabled={!allowed || busy} className="h-4 w-4 accent-[#297b55]" />
            {t("agentStudio.agents.bin.selectAll", "Select all")}
            {count > 0 && <span className="[font-feature-settings:'liga'_0,'calt'_0] [font-variant-ligatures:none] text-[14px] font-bold text-accent-violet-600">({count})</span>}
          </label>
          {count > 0 && (
            <button type="button" disabled={!allowed || busy} title={allowed ? undefined : VIEW_ONLY_TIP} onClick={() => setTargets(chosen)} className={deleteCls}>
              <Trash2 size={12} /> {t("agentStudio.agents.bin.deleteSelected", "Delete selected")}
            </button>
          )}
        </div>
      )}

      {message && (
        <p role="alert" className="whitespace-pre-line rounded-xl bg-status-danger-bg px-3 py-2 text-xs text-status-danger-text">
          {message}
        </p>
      )}
      <ul className="scrollbar-thin -mx-1.5 min-h-0 flex-1 list-none overflow-y-auto px-1.5 pt-0.5">
        {loading && (
          <li>
            <PageLoader size="md" label={t("common.loading", "Loading…")} />
          </li>
        )}
        {!loading && error && (
          <li className="px-3 py-8 text-center text-sm text-status-danger-text">{t("agentStudio.agents.list.loadError", "Failed to load agents.")}</li>
        )}
        {!loading && !error && agents.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-ink-muted">{t("agentStudio.agents.bin.noAgents", "No agents to delete.")}</li>
        )}
        {agents.map((a, index) => (
          <li
            key={a.id}
            style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
            className={cn(
              "fade-in group/card transition-[translate,box-shadow,border-color] duration-200 hover:[translate:0_-2px] hover:shadow-[0_10px_22px_rgba(41,123,85,0.16)] motion-reduce:transition-none motion-reduce:hover:[translate:none] mb-2 flex items-center gap-2.5 rounded-[14px] border bg-white p-2.5",
              selected.has(a.id) ? "border-accent-violet-500/60" : "border-accent-violet-500/15 hover:border-accent-violet-500/50"
            )}
          >
            <input
              type="checkbox"
              checked={selected.has(a.id)}
              onChange={() => toggle(a.id)}
              disabled={!allowed || busy}
              aria-label={`${t("agentStudio.agents.bin.select", "Select")} ${nameOf(a)}`}
              className="h-4 w-4 shrink-0 accent-[#297b55]"
            />
            <AgentBinAvatar agent={a} />
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-[13.5px] text-ink">{nameOf(a)}</strong>
              <small className="block truncate text-[11.5px] text-ink-muted">
                {[a.client, a.industry].filter(Boolean).join(" · ") || t("agentStudio.agents.list.card.noIndustry", "No industry set")}
              </small>
            </div>
            <button
              type="button"
              disabled={!allowed || busy}
              aria-label={`${t("common.delete", "Delete")} ${nameOf(a)}`}
              title={allowed ? t("common.delete", "Delete") : VIEW_ONLY_TIP}
              onClick={() => setTargets([a])}
              className="group flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-status-danger-text/30 bg-white text-status-danger-text transition-colors enabled:hover:border-status-danger-text/60 enabled:hover:bg-status-danger-bg disabled:cursor-not-allowed disabled:opacity-50 max-md:h-11 max-md:w-11"
            >
              <BinIcon />
            </button>
          </li>
        ))}
      </ul>

      <AgentDeleteDialog agents={targets} onCancel={() => setTargets([])} onConfirm={remove} />
    </>
  );
}

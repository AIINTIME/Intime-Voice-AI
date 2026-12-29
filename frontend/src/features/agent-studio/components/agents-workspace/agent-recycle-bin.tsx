"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { deleteAgentPermanently, listAgents, restoreAgent, type AgentRecord } from "@/features/agent-studio/api/agents";
import { errorReason } from "@/features/agent-studio/api/knowledge";
import { AgentBinAvatar } from "@/features/agent-studio/components/agents-workspace/agent-bin-avatar";
import { AgentDeleteDialog } from "@/features/agent-studio/components/agents-workspace/agent-delete-dialog";
import { AgentLimitDialog } from "@/features/agent-studio/components/agents-workspace/agent-limit-dialog";
import { AGENTS_CHANGED_EVENT } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { ACTION_CAP, AGENTS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { PageLoader } from "@/components/ui/loader";
import { VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/** True for the server's "your organisation is at its agent limit" refusal (code `agent_limit_reached`). */
function isAgentLimit(err: unknown): boolean {
  try {
    return JSON.parse((err as Error).message)?.detail?.code === "agent_limit_reached";
  } catch {
    return false;
  }
}

/** The Recycle bin of the Agents page: agents that were deleted but not yet deleted permanently. Restore puts one back. Delete
 *  permanently removes it from the database for good; its calls, campaigns and test chats stay and show "Deleted agent".
 *  One agent at a time, or several: tick the boxes (or "Select all") and use the buttons above the list. A bulk action goes one agent at
 *  a time on the same routes, so every refusal (for example the agent limit on Restore) is reported by name and the rest still go through. */
export function AgentRecycleBin() {
  const t = useT();
  const { canEditItem } = useAccess();
  const allowed = canEditItem(AGENTS_SUB, ACTION_CAP.deleteAgent);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const allBox = useRef<HTMLInputElement>(null);
  const [overLimit, setOverLimit] = useState<string[]>([]); // agents a full agent limit kept from being restored
  const [purging, setPurging] = useState<AgentRecord[]>([]); // waiting for the person to confirm a permanent delete

  const load = useCallback(() => {
    listAgents({ trash: true, pageSize: 100 })
      .then((res) => {
        setAgents(res.agents);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const count = selected.size;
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

  /** Runs `action` on each agent in turn. Removes the ones that worked from the list; reports the ones that were refused. */
  const run = async (targets: AgentRecord[], action: (id: string) => Promise<unknown>, doneWord: string, failedText: string, notifyList: boolean) => {
    if (!allowed || busy || targets.length === 0) return;
    setBusy(true);
    setMessage(null);
    setNotice(null);
    const done = new Set<string>();
    const refused: string[] = [];
    const full: string[] = [];
    for (const agent of targets) {
      try {
        await action(agent.id);
        done.add(agent.id);
      } catch (err) {
        if (isAgentLimit(err)) full.push(nameOf(agent)); // said in a pop-up, not in the list
        else refused.push(`${nameOf(agent)}: ${errorReason(err) || failedText}`);
      }
    }
    setAgents((prev) => prev.filter((a) => !done.has(a.id)));
    setSelected((prev) => new Set([...prev].filter((id) => !done.has(id))));
    if (done.size > 0 && notifyList) window.dispatchEvent(new Event(AGENTS_CHANGED_EVENT)); // the working list gets them back
    if (targets.length > 1 && done.size > 0) setNotice(`${done.size} ${doneWord}`);
    if (refused.length > 0) setMessage(refused.join("\n"));
    setOverLimit(full);
    setBusy(false);
  };

  const restore = (targets: AgentRecord[]) =>
    run(targets, restoreAgent, t("agentStudio.agents.bin.restoredCount", "restored"), t("agentStudio.agents.bin.restoreFailed", "Failed to restore the agent."), true);

  const purge = (targets: AgentRecord[]) => {
    if (!allowed || busy || targets.length === 0) return;
    setPurging(targets);
  };
  const confirmPurge = () => {
    setPurging([]);
    return run(purging, deleteAgentPermanently, t("agentStudio.agents.bin.purgedCount", "deleted permanently"), t("agentStudio.agents.bin.purgeFailed", "Failed to delete the agent."), false);
  };

  const chosen = agents.filter((a) => selected.has(a.id));
  const small = "flex items-center gap-1 rounded-[9px] border px-2 py-1 text-[11.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-10";
  const restoreCls = cn(small, "border-accent-violet-500/30 bg-white/70 text-accent-violet-600 hover:bg-accent-violet-500/10");
  const purgeCls = cn(small, "border-status-danger-text/30 bg-white/70 text-status-danger-text hover:bg-status-danger-bg");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <p className="px-1 text-xs text-ink-muted">
        {t(
          "agentStudio.agents.bin.note",
          "Deleted agents wait here. Restore one to use it again, or delete it permanently. Calls and campaigns that used it stay."
        )}
      </p>

      {agents.length > 0 && (
        <div className="-my-1.5 flex h-7 shrink-0 items-center gap-x-3 px-1 max-md:h-10">
          <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[12.5px] font-semibold text-ink max-md:min-h-10">
            <input
              ref={allBox}
              type="checkbox"
              checked={everything}
              onChange={toggleAll}
              disabled={!allowed || busy}
              className="h-4 w-4 accent-[#297b55]"
            />
            {t("agentStudio.agents.bin.selectAll", "Select all")}
            {count > 0 && <span className="[font-feature-settings:'liga'_0,'calt'_0] [font-variant-ligatures:none] text-[14px] font-bold text-accent-violet-600">({count})</span>}
          </label>
          {count > 0 && (
            <div className="flex gap-1.5">
              <button type="button" disabled={!allowed || busy} title={allowed ? t("agentStudio.agents.bin.restoreSelected", "Restore selected") : VIEW_ONLY_TIP} onClick={() => restore(chosen)} className={restoreCls}>
                <RotateCcw size={12} /> {t("agentStudio.agents.bin.restore", "Restore")}
              </button>
              <button type="button" disabled={!allowed || busy} title={allowed ? t("agentStudio.agents.bin.purgeSelected", "Delete selected permanently") : VIEW_ONLY_TIP} onClick={() => purge(chosen)} className={purgeCls}>
                <Trash2 size={12} /> {t("common.delete", "Delete")}
              </button>
            </div>
          )}
        </div>
      )}

      {notice && (
        <p role="status" className="rounded-xl bg-accent-violet-500/10 px-3 py-2 text-xs text-accent-violet-600">
          {notice}
        </p>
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
        {!loading && failed && (
          <li className="px-3 py-8 text-center text-sm text-status-danger-text">{t("agentStudio.agents.bin.loadError", "Failed to load the Recycle bin.")}</li>
        )}
        {!loading && !failed && agents.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-ink-muted">{t("agentStudio.agents.bin.empty", "The Recycle bin is empty.")}</li>
        )}
        {agents.map((a, index) => (
          <li key={a.id}
            style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
            className={cn("fade-in group/card transition-[translate,box-shadow,border-color] duration-200 hover:[translate:0_-2px] hover:shadow-[0_10px_22px_rgba(41,123,85,0.16)] motion-reduce:transition-none motion-reduce:hover:[translate:none] mb-2 rounded-[14px] border bg-white p-2.5", selected.has(a.id) ? "border-accent-violet-500/60" : "border-accent-violet-500/15 hover:border-accent-violet-500/50")}>
            <div className="flex items-center gap-2.5">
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
                  {[a.client, a.industry].filter(Boolean).join(" · ")}
                  {a.deletedAt ? `${a.client || a.industry ? " · " : ""}${t("agentStudio.agents.bin.deletedOn", "Deleted")} ${new Date(a.deletedAt).toLocaleDateString()}` : ""}
                </small>
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button type="button" disabled={!allowed || busy} title={allowed ? undefined : VIEW_ONLY_TIP} onClick={() => restore([a])} className={cn(restoreCls, "h-8 justify-center whitespace-nowrap")}>
                <RotateCcw size={12} /> {t("agentStudio.agents.bin.restore", "Restore")}
              </button>
              <button type="button" disabled={!allowed || busy} title={allowed ? undefined : VIEW_ONLY_TIP} onClick={() => purge([a])} className={cn(purgeCls, "h-8 justify-center whitespace-nowrap")}>
                <Trash2 size={12} /> {t("agentStudio.agents.bin.purge", "Delete permanently")}
              </button>
            </div>
          </li>
        ))}
      </ul>

      {overLimit.length > 0 && <AgentLimitDialog names={overLimit} onClose={() => setOverLimit([])} />}

      {/* mounted only while asking, so the tick box and the typed word start empty every time */}
      {purging.length > 0 && <AgentDeleteDialog permanent agents={purging} onCancel={() => setPurging([])} onConfirm={confirmPurge} />}
    </div>
  );
}

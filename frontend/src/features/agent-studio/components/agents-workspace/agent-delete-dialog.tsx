"use client";

import { useEffect, useId, useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import type { AgentRecord } from "@/features/agent-studio/api/agents";
import { AgentBinAvatar } from "@/features/agent-studio/components/agents-workspace/agent-bin-avatar";
import { useRecycleBinEnabled } from "@/features/settings/components/recycle-bin/recycle-bin-notice";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const CONFIRM_WORD = "DELETE";

/** "Delete these agents?": names each one and says in plain words whether it can be brought back. Open while `agents` is not empty.
 *  `permanent`: the delete from the Recycle bin, which also needs a tick and the word DELETE typed. Mount it fresh for each ask. */
export function AgentDeleteDialog({
  agents,
  onCancel,
  onConfirm,
  permanent = false,
}: {
  agents: AgentRecord[];
  onCancel: () => void;
  onConfirm: () => void;
  permanent?: boolean;
}) {
  const t = useT();
  const titleId = useId();
  const toBin = useRecycleBinEnabled("agent");
  const open = agents.length > 0;
  const [understood, setUnderstood] = useState(false);
  const [typed, setTyped] = useState("");
  // split around {word}, so the word can be shown in red wherever a translation puts it
  const [typeBefore, typeAfter = ""] = t("agentStudio.agents.delete.typeWord", "Type {word} to confirm").split("{word}");
  const ready = !permanent || (understood && typed.trim() === CONFIRM_WORD);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const many = agents.length > 1;
  const button = "h-11 flex-1 rounded-xl text-[14px] font-semibold transition-colors";

  return (
    <Portal>
      {/* centred over the page content (to the right of the sidebar) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 lg:pl-[272px]">
        <div className="absolute inset-0" onClick={onCancel} />
        <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="popup-panel relative flex max-h-[92dvh] w-full max-w-[400px] flex-col overflow-y-auto rounded-[24px] bg-white p-6 shadow-glass-lg">
          <span className="mx-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#dc2626]/10 text-[#dc2626]">
            <Trash2 size={24} />
          </span>
          <h2 id={titleId} className="mt-3 text-center text-[19px] font-bold text-ink">
            {permanent
              ? many
                ? t("agentStudio.agents.delete.purgeTitleMany", "Permanently delete {count} agents?").replace("{count}", String(agents.length))
                : t("agentStudio.agents.delete.purgeTitleOne", "Permanently delete this agent?")
              : many
                ? t("agentStudio.agents.delete.titleMany", "Delete {count} agents?").replace("{count}", String(agents.length))
                : t("agentStudio.agents.delete.titleOne", "Delete this agent?")}
          </h2>

          <ul className="scrollbar-thin mt-4 max-h-[216px] min-h-[64px] shrink list-none overflow-y-auto rounded-2xl border border-ink/10">
            {agents.map((a) => (
              <li key={a.id} className="flex items-center gap-3 border-b border-ink/5 p-2.5 last:border-b-0">
                <AgentBinAvatar agent={a} />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-[13.5px] text-ink">{a.name || t("agentStudio.agents.list.card.untitled", "Untitled Agent")}</strong>
                  <small className="block truncate text-[11.5px] text-ink-muted">
                    {[a.client, a.industry].filter(Boolean).join(" · ") || t("agentStudio.agents.list.card.noIndustry", "No industry set")}
                  </small>
                </span>
              </li>
            ))}
          </ul>

          {permanent && (
            <>
              <div role="alert" className="mt-4 flex gap-2.5 rounded-2xl border border-[#dc2626]/30 bg-[#dc2626]/5 p-3 text-[#b91c1c]">
                <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                <p className="text-[12.5px] leading-relaxed">
                  <strong className="block text-[13px]">{t("agentStudio.agents.delete.warnTitle", "Permanent delete cannot be recovered.")}</strong>
                  {t("agentStudio.agents.delete.warnKept", "Calls, campaigns and test chats stay and show \"Deleted agent\".")}
                </p>
              </div>
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[13px] text-ink">
                <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#dc2626]" />
                {t("agentStudio.agents.delete.understand", "I understand this cannot be undone.")}
              </label>
              <label className="mt-3 block text-[13px] font-medium text-black">
                {typeBefore}
                <strong className="font-bold text-[#dc2626]">{CONFIRM_WORD}</strong>
                {typeAfter}
                <input
                  type="text"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={CONFIRM_WORD}
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-1.5 h-11 w-full rounded-xl border border-ink/15 bg-white px-3 text-[14px] text-ink outline-none placeholder:text-ink-muted/60 focus:border-[#dc2626]"
                />
              </label>
            </>
          )}

          {!permanent && toBin !== null && (
            <p className={cn("mt-4 text-center text-[13px]", toBin ? "text-ink-muted" : "font-semibold text-status-danger-text")}>
              {toBin
                ? t("agentStudio.agents.delete.toBin", "You can restore from the Recycle bin anytime.")
                : t("agentStudio.agents.delete.forever", "This cannot be undone.")}
            </p>
          )}

          {/* says why the button is still off, once the person has started on either step */}
          {permanent && !ready && (understood || typed) && (
            <p role="status" className="mt-3 text-center text-[12.5px] font-semibold text-[#b91c1c]">
              {!understood
                ? t("agentStudio.agents.delete.needTick", "Now tick the box above to continue.")
                : t("agentStudio.agents.delete.needWord", "Type {word} in capital letters to continue.").replace("{word}", CONFIRM_WORD)}
            </p>
          )}

          <div className="mt-5 flex gap-3">
            <button type="button" autoFocus onClick={onCancel} className={cn(button, "border border-ink/15 bg-white text-ink hover:bg-ink/[0.04]")}>
              {t("common.cancel", "Cancel")}
            </button>
            <button type="button" disabled={!ready} onClick={onConfirm} className={cn(button, "bg-[#dc2626] text-white enabled:hover:bg-[#b91c1c] disabled:cursor-not-allowed disabled:opacity-40")}>
              {permanent ? t("agentStudio.agents.bin.purge", "Delete permanently") : t("common.delete", "Delete")}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

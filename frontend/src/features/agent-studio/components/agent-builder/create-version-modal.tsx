"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import { Portal } from "@/components/ui/portal";

export function CreateVersionModal({
  onCancel,
  onCreate,
  submitting,
  error,
}: {
  onCancel: () => void;
  onCreate: (notes: string) => void;
  submitting: boolean;
  error: string | null;
}) {
  const t = useT();
  const [notes, setNotes] = useState("");

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 max-sm:items-end max-sm:p-0">
      <div className="w-full max-w-lg rounded-[22px] border border-white bg-white/95 p-6 shadow-glass-lg backdrop-blur-2xl max-sm:max-h-[92dvh] max-sm:overflow-y-auto max-sm:rounded-b-none max-sm:p-4">
        <div className="mb-1 flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink">
            {t("agentStudio.builder.createVersion.title", "Create New Version")}
          </h2>
          <button
            onClick={onCancel}
            className="shrink-0 text-ink-muted hover:text-ink max-sm:-m-2 max-sm:p-2.5"
          >
            <X size={18} />
          </button>
        </div>
        <p className="mb-5 text-xs text-ink-muted">
          {t(
            "agentStudio.builder.createVersion.description",
            "This snapshots the agent's current configuration and makes it the version real calls use. Nothing changes on live calls until you publish."
          )}
        </p>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
            {t("agentStudio.builder.createVersion.notesLabel", "Version Notes")}
          </label>
          <textarea
            autoFocus
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            placeholder={t(
              "agentStudio.builder.createVersion.notesPlaceholder",
              "What changed in this version? e.g. \"Updated prompt, added scholarship info\""
            )}
            className="resize-none px-3.5 py-2.5 text-sm text-ink outline-none rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
          />
        </div>

        {error && <p className="mt-3 text-xs text-status-danger-text">{error}</p>}

        <div className="mt-6 flex items-center justify-end gap-2 max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1">
          <button
            onClick={onCancel}
            disabled={submitting}
            className="rounded-xl bg-ink/5 px-4 py-2 text-sm font-medium text-ink hover:bg-ink/10 disabled:opacity-50"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            onClick={() => onCreate(notes)}
            disabled={submitting}
            className="rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? t("agentStudio.builder.createVersion.publishing", "Publishing…")
              : t("agentStudio.builder.createVersion.publish", "Publish")}
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

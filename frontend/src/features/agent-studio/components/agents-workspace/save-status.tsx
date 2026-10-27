"use client";

import { CircleAlert } from "lucide-react";
import { Spinner } from "@/components/ui/loader";
import { useAgents } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { useT } from "@/lib/i18n/language-provider";

/** Autosave feedback for the agent open in the builder — shown only while saving, unsaved or failed. */
export function SaveStatus() {
  const t = useT();
  const { saveState } = useAgents();
  if (!saveState) return null;

  const base = "mr-1.5 flex items-center gap-2 whitespace-nowrap text-[13px]";

  if (saveState.kind === "saving") {
    return (
      <span className={`${base} text-ink-muted dark:text-ink-dark-muted`} role="status">
        <Spinner size={14} /> {t("agentStudio.builder.saving", "Saving…")}
      </span>
    );
  }
  if (saveState.kind === "unsaved") {
    return (
      <span className={`${base} text-accent-amber-600 dark:text-accent-amber-300`} role="status">
        <span className="h-2 w-2 rounded-full bg-current" /> {t("agentStudio.builder.unsavedChanges", "Unsaved changes")}
      </span>
    );
  }
  if (saveState.kind === "error") {
    return (
      <span className={`${base} text-status-danger-text dark:text-status-danger`} role="alert">
        <CircleAlert size={16} /> {saveState.message}
      </span>
    );
  }
  // "Saved" is the normal resting state, so it is deliberately not announced.
  return null;
}

"use client";

import { useState } from "react";
import { Check, TriangleAlert, X } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import { Portal } from "@/components/ui/portal";
import type { AgentVersionSummary } from "@/features/agent-studio/api/agents";

/** The server refuses longer notes too (PublishVersionRequest). */
const NOTES_MAX = 300;

export type PublishStage = "saving" | "publishing" | "finishing" | "done";

const STAGE_ORDER: PublishStage[] = ["saving", "publishing", "finishing", "done"];
// How full the progress bar is at each stage. Each stage starts when the matching request starts.
const STAGE_PROGRESS: Record<PublishStage, number> = { saving: 0.3, publishing: 0.65, finishing: 0.9, done: 1 };

export function CreateVersionModal({
  onCancel,
  onCreate,
  checking,
  replacing,
  stage,
  error,
}: {
  onCancel: () => void;
  onCreate: (notes: string, replaceVersions?: number[]) => void;
  checking: boolean;
  replacing: AgentVersionSummary[] | null;
  stage: PublishStage | null;
  error: string | null;
}) {
  const t = useT();
  const [notes, setNotes] = useState("");
  // At the version limit: which deletion the person has confirmed. The note is asked for only after that.
  const [confirmed, setConfirmed] = useState("");
  const replaceKey = replacing?.map((v) => v.versionNumber).join() ?? "";
  const askDelete = Boolean(replacing) && confirmed !== replaceKey;
  const submitting = stage !== null;
  const done = stage === "done";
  const current = stage ? STAGE_ORDER.indexOf(stage) : 0;
  const steps = [
    t("agentStudio.builder.createVersion.stepSave", "Saving your changes"),
    t("agentStudio.builder.createVersion.stepPublish", "Publishing the new version"),
    t("agentStudio.builder.createVersion.stepRefresh", "Refreshing the agent"),
  ];

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 max-sm:items-end max-sm:p-0">
      <div
        role="dialog"
        aria-modal="true"
        aria-busy={submitting && !done}
        data-saving={submitting}
        className="publish-card relative grid w-full max-w-lg max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-[22px] border border-white bg-white/95 p-6 shadow-glass-lg backdrop-blur-2xl max-sm:rounded-b-none max-sm:p-4"
      >
        {/* The form and the progress view share one grid cell, so the card keeps its height while they cross-fade. */}
        <div className="publish-form min-w-0 [grid-area:1/1]" inert={submitting}>
        <div className="mb-1 flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink">
            {askDelete
              ? t("agentStudio.builder.createVersion.limitTitle", "Version limit reached")
              : t("agentStudio.builder.createVersion.title", "Create New Version")}
          </h2>
          <button
            onClick={onCancel}
            className="shrink-0 text-ink-muted hover:text-ink max-sm:-m-2 max-sm:p-2.5"
          >
            <X size={18} />
          </button>
        </div>
        {askDelete && replacing ? (
          <ConfirmReplace
            key={replaceKey}
            versions={replacing}
            error={error}
            onCancel={onCancel}
            onConfirm={() => setConfirmed(replaceKey)}
          />
        ) : (
          <>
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
            maxLength={NOTES_MAX}
            placeholder={t(
              "agentStudio.builder.createVersion.notesPlaceholder",
              "What changed in this version? e.g. \"Updated prompt, added scholarship info\""
            )}
            className="resize-none px-3.5 py-2.5 text-sm text-ink outline-none rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
          />
        </div>

        <p className={`mt-1.5 text-right text-xs ${notes.length >= NOTES_MAX ? "font-bold text-red-700" : "text-ink-muted"}`}>
          {notes.length}/{NOTES_MAX}
        </p>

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
            onClick={() => onCreate(notes, replacing?.map((v) => v.versionNumber))}
            disabled={submitting || checking}
            className="rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checking
              ? t("agentStudio.builder.createVersion.checking", "Checking…")
              : t("agentStudio.builder.createVersion.publish", "Publish")}
          </button>
        </div>
          </>
        )}
        </div>

        <div
          className="publish-progress flex min-w-0 flex-col items-center justify-center text-center [grid-area:1/1]"
          aria-hidden={!submitting}
        >
          <div className="publish-item relative mb-4 h-16 w-16" data-done={done}>
            <svg viewBox="0 0 64 64" className="h-full w-full" fill="none" aria-hidden="true">
              <circle cx="32" cy="32" r="28" strokeWidth="4" className="stroke-accent-violet-500/15" />
              <circle cx="32" cy="32" r="28" strokeWidth="4" strokeLinecap="round" pathLength="100" className="publish-ring stroke-accent-violet-500" />
              <path d="M21 33l8 8 15-17" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" pathLength="100" className="publish-tick stroke-accent-violet-500" />
            </svg>
          </div>

          <h2 className="publish-item font-display text-lg font-bold text-ink" role="status">
            {!submitting
              ? ""
              : done
                ? t("agentStudio.builder.createVersion.saved", "Agent saved")
                : t("agentStudio.builder.createVersion.savingAgent", "Saving agent…")}
          </h2>
          <p className="publish-item mt-1 text-xs text-ink-muted">
            {done
              ? t("agentStudio.builder.createVersion.savedHint", "The new version is now live.")
              : t("agentStudio.builder.createVersion.savingHint", "Please keep this window open.")}
          </p>

          <ul className="publish-item mt-5 flex flex-col gap-2 text-left text-sm">
            {steps.map((label, i) => (
              <li
                key={label}
                data-state={i < current ? "complete" : i === current ? "active" : "pending"}
                className="publish-step flex items-center gap-2.5"
              >
                <span className="publish-dot flex h-4 w-4 shrink-0 items-center justify-center rounded-full">
                  {i < current && <Check size={11} strokeWidth={3.5} />}
                </span>
                {label}
              </li>
            ))}
          </ul>

          <div className="publish-item mt-6 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-accent-violet-500/15" aria-hidden="true">
            <div
              className="publish-bar h-full w-full rounded-full bg-accent-violet-500"
              style={{ transform: `scaleX(${stage ? STAGE_PROGRESS[stage] : 0})` }}
            />
          </div>
        </div>
      </div>
    </div>
    </Portal>
  );
}

/** Shown at the version limit: nothing is saved or deleted until the box is ticked, DELETE is typed and the button is pressed. */
function ConfirmReplace({
  versions,
  error,
  onCancel,
  onConfirm,
}: {
  versions: AgentVersionSummary[];
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  const [accepted, setAccepted] = useState(false);
  const [typed, setTyped] = useState("");
  const names = versions.map((v) => `v${v.versionNumber}`).join(", ");
  const ready = accepted && typed === "DELETE";

  return (
    <>
      <div role="alert" className="mt-3 rounded-[14px] border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
        <p className="flex items-center gap-2 text-sm font-bold">
          <TriangleAlert size={16} className="shrink-0" />
          {t("agentStudio.builder.createVersion.permanentTitle", "Permanent deletion")}
        </p>
        <p className="mt-1.5">
          {t(
            "agentStudio.builder.createVersion.permanentText",
            "To save a new version, the oldest version below will be permanently deleted when you publish. You cannot get it back."
          )}
        </p>
        <ul className="mt-2.5 flex flex-col gap-1.5">
          {versions.map((v) => (
            <li key={v.id} className="rounded-lg border border-red-200 bg-white px-3 py-2">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                <dt className="font-bold">{t("agentStudio.builder.createVersion.detailVersion", "Version")}</dt>
                <dd className="text-ink">v{v.versionNumber}</dd>
                <dt className="font-bold">{t("agentStudio.builder.createVersion.detailPublished", "Published")}</dt>
                <dd className="text-ink">{new Date(v.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</dd>
                <dt className="font-bold">{t("agentStudio.builder.createVersion.detailNotes", "Notes")}</dt>
                <dd className="whitespace-pre-wrap break-words text-ink">{v.notes || t("agentStudio.builder.versionNoNotes", "No notes for this version.")}</dd>
              </dl>
            </li>
          ))}
        </ul>
      </div>

      <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs text-ink">
        <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-red-600" />
        <span>
          {t("agentStudio.builder.createVersion.accept", "I understand that these versions will be deleted for good:")} <b>{names}</b>
        </span>
      </label>

      <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink">
        <span className="text-base font-bold text-black">
          {t("agentStudio.builder.createVersion.typePrompt", "To confirm, type")} <b className="text-red-700">DELETE</b>
        </span>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="rounded-[14px] border border-red-200 bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-red-500"
        />
      </label>

      {error && <p className="mt-3 text-xs text-status-danger-text">{error}</p>}

      <div className="mt-6 flex items-center justify-end gap-2 max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1">
        <button onClick={onCancel} className="rounded-xl bg-ink/5 px-4 py-2 text-sm font-medium text-ink hover:bg-ink/10">
          {t("common.cancel", "Cancel")}
        </button>
        <button
          onClick={onConfirm}
          disabled={!ready}
          className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {`${t("agentStudio.builder.createVersion.confirmDelete", "Confirm deletion")} (${names})`}
        </button>
      </div>
    </>
  );
}

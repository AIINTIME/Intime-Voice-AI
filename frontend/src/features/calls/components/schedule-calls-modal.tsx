"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ToolbarButton } from "@/features/calls/components/form-controls";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { scheduleCalls, type ScheduledCallResult } from "@/features/calls/api/scheduled-calls";
import { useT } from "@/lib/i18n/language-provider";

const inputClass =
  "w-full rounded-lg bg-base px-3 py-2 text-sm text-ink outline-none dark:bg-white/5 dark:text-ink-dark";

export function ScheduleCallsModal({
  open,
  onClose,
  contactIds,
  onScheduled,
}: {
  open: boolean;
  onClose: () => void;
  contactIds: string[];
  onScheduled: () => void;
}) {
  const t = useT();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentId, setAgentId] = useState("");
  const [immediate, setImmediate] = useState(true);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ScheduledCallResult[] | null>(null);

  useEffect(() => {
    if (!open) return;
    listAgents({ pageSize: 100 })
      .then((res) => setAgents(res.agents))
      .catch(() => setAgents([]));
  }, [open]);

  const reset = () => {
    setAgentId("");
    setImmediate(true);
    setDate("");
    setTime("");
    setError(null);
    setResults(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = async () => {
    let scheduledAt: string | undefined;
    if (!immediate) {
      if (!date || !time) {
        setError(t("calls.scheduleCallsModal.pickDateTime", "Pick a date and time"));
        return;
      }
      const parsed = new Date(`${date}T${time}`);
      if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
        setError(t("calls.scheduleCallsModal.mustBeFuture", "Scheduled time must be in the future"));
        return;
      }
      scheduledAt = parsed.toISOString();
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await scheduleCalls({
        contactIds,
        agentId: agentId || undefined,
        immediate,
        scheduledAt,
      });
      setResults(res.results);
      onScheduled();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to schedule calls");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("calls.scheduleCallsModal.title", "Schedule Calls")}
      subtitle={t("calls.scheduleCallsModal.subtitle", `Schedule calls for ${contactIds.length} selected contact${contactIds.length === 1 ? "" : "s"}`)}
      width="max-w-md"
      footer={
        results ? (
          <ToolbarButton variant="primary" onClick={close}>
            {t("common.done", "Done")}
          </ToolbarButton>
        ) : (
          <>
            <ToolbarButton variant="secondary" onClick={close}>
              {t("common.cancel", "Cancel")}
            </ToolbarButton>
            <ToolbarButton variant="primary" disabled={submitting || contactIds.length === 0} onClick={submit}>
              {submitting
                ? t("common.saving", "Saving...")
                : immediate
                ? t("calls.scheduleCallsModal.callNow", "Call Now")
                : t("calls.scheduleCallsModal.schedule", "Schedule Calls")}
            </ToolbarButton>
          </>
        )
      }
    >
      {results ? (
        <div className="flex flex-col gap-2">
          {results.map((r) => (
            <div key={r.contactId} className="flex items-center gap-2 rounded-lg bg-base px-3 py-2 text-sm dark:bg-white/5">
              {r.status === "failed" ? (
                <XCircle size={15} className="shrink-0 text-status-danger" />
              ) : (
                <CheckCircle2 size={15} className="shrink-0 text-status-success" />
              )}
              <span className="text-ink dark:text-ink-dark">
                {r.status === "placed" && t("calls.scheduleCallsModal.callPlaced", "Call placed")}
                {r.status === "scheduled" && t("calls.scheduleCallsModal.callScheduled", "Call scheduled")}
                {r.status === "failed" && (r.error ?? t("calls.scheduleCallsModal.callFailed", "Failed"))}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
              {t("calls.scheduleCallsModal.selectedContacts", "Selected Contacts")} ({contactIds.length})
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
              {t("calls.scheduleCallsModal.selectAgent", "Select Agent")}
            </label>
            <select className={inputClass} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              <option value="">{t("calls.scheduleCallsModal.chooseAgent", "Choose an agent...")}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-base px-3 py-2.5 dark:bg-white/5">
            <span className="text-sm font-medium text-ink dark:text-ink-dark">
              {t("calls.scheduleCallsModal.scheduleImmediately", "Schedule calls immediately")}
            </span>
            <button
              onClick={() => setImmediate((v) => !v)}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${immediate ? "bg-accent-blue-500" : "bg-ink/15 dark:bg-white/15"}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${immediate ? "translate-x-4" : "translate-x-0.5"}`}
              />
            </button>
          </div>

          {!immediate && (
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
                  {t("calls.scheduleCallsModal.date", "Date")}
                </label>
                <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="flex-1">
                <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">
                  {t("calls.scheduleCallsModal.time", "Time")}
                </label>
                <input type="time" className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
            </div>
          )}

          {error && <p className="text-xs text-status-danger">{error}</p>}
        </div>
      )}
    </Modal>
  );
}

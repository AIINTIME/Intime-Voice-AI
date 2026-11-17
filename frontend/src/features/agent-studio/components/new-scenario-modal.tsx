"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ClipboardList, FileText, PhoneCall, X } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { listCalls, getCall, type CallRecord } from "@/features/calls/api/calls";
import { createScenario, type RegressionScenarioRecord } from "@/features/agent-studio/api/regression";
import { Spinner } from "@/components/ui/loader";

const inputClass =
  "w-full rounded-[14px] border border-accent-violet-500/25 bg-white/70 px-3.5 py-2.5 text-[14px] text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-ink-muted/70 focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:text-ink-dark dark:shadow-none dark:placeholder:text-ink-dark-muted dark:focus:bg-white/10";

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
      {children}
      {required && <span className="ml-1 text-status-danger-text dark:text-status-danger">*</span>}
    </label>
  );
}

/** Select with a leading icon and a visible chevron. */
function IconSelect({
  icon: Icon,
  value,
  onChange,
  children,
  label,
}: {
  icon: React.ElementType;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
  label: string;
}) {
  return (
    <div className="relative">
      <Icon size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-accent-violet-600 dark:text-accent-violet-300" />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(inputClass, "h-12 cursor-pointer appearance-none py-0 pl-10 pr-10")}
      >
        {children}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted" />
    </div>
  );
}

interface TranscriptTurn {
  role?: string;
  content?: string;
}

export function NewScenarioModal({
  open,
  onClose,
  defaultAgentId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  defaultAgentId: string;
  onCreated: (scenario: RegressionScenarioRecord) => void;
}) {
  const t = useT();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentId, setAgentId] = useState(defaultAgentId);
  const [name, setName] = useState("");
  const [callerInput, setCallerInput] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [sourceCallId, setSourceCallId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recentCalls, setRecentCalls] = useState<CallRecord[]>([]);
  const [selectedCall, setSelectedCall] = useState<CallRecord | null>(null);
  const [loadingTranscript, setLoadingTranscript] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAgentId(defaultAgentId);
    listAgents({ pageSize: 100 }).then((res) => setAgents(res.agents)).catch(() => setAgents([]));
  }, [open, defaultAgentId]);

  useEffect(() => {
    if (!open || !agentId) return;
    const agentName = agents.find((a) => a.id === agentId)?.name;
    if (!agentName) return;
    listCalls({ agent: [agentName], limit: 20, sort: "desc" })
      .then((res) => setRecentCalls(res.calls.filter((c) => !!c.transcript && c.transcript.length > 0)))
      .catch(() => setRecentCalls([]));
  }, [open, agentId, agents]);

  const reset = () => {
    setName("");
    setCallerInput("");
    setExpectedOutcome("");
    setSourceCallId(null);
    setSelectedCall(null);
    setError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  async function pickRealCall(callId: string) {
    if (!callId) {
      setSelectedCall(null);
      return;
    }
    setLoadingTranscript(true);
    try {
      const call = await getCall(callId);
      setSelectedCall(call);
      setSourceCallId(call.id);
    } catch {
      setSelectedCall(null);
    } finally {
      setLoadingTranscript(false);
    }
  }

  function pickMoment(index: number) {
    const turns = (selectedCall?.transcript ?? []) as TranscriptTurn[];
    const callerTurn = turns[index];
    if (!callerTurn?.content) return;
    const agentTurn = turns.slice(index + 1).find((t) => t.role === "assistant");
    setCallerInput(callerTurn.content);
    if (agentTurn?.content) setExpectedOutcome(agentTurn.content);
    if (!name.trim()) setName(callerTurn.content.slice(0, 60));
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const canSave = name.trim().length > 0 && callerInput.trim().length > 0 && expectedOutcome.trim().length > 0;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const scenario = await createScenario({
        agentId,
        name: name.trim(),
        callerInput: callerInput.trim(),
        expectedOutcome: expectedOutcome.trim(),
        sourceCallId,
      });
      onCreated(scenario);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create scenario");
    } finally {
      setSaving(false);
    }
  }

  const turns = (selectedCall?.transcript ?? []) as TranscriptTurn[];

  if (!open) return null;

  return (
    <Portal>
      {/* centred over the page content (to the right of the sidebar) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 sm:p-6 lg:pl-[272px]">
        <div className="absolute inset-0" onClick={close} />
        <div
          role="dialog"
          aria-modal="true"
          className="relative flex max-h-[92vh] w-full max-w-[680px] flex-col overflow-hidden rounded-[22px] border border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95"
        >
          {/* header */}
          <div className="flex shrink-0 items-center gap-4 border-b border-accent-violet-500/10 px-6 py-4 dark:border-white/10">
            <span className="glass-tile flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl shadow-[0_10px_24px_rgba(41,123,85,0.18),inset_0_1px_0_#fff] dark:shadow-none">
              <ClipboardList size={24} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-ink dark:text-ink-dark">
                {t("agentStudio.newScenarioModal.title", "New Scenario")}
              </h2>
              <p className="text-[13.5px] text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.newScenarioModal.subtitle", "Build it from a real past call, or write it from scratch.")}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label={t("common.close", "Close")}
              className="flex h-9 w-9 items-center justify-center rounded-[11px] text-[#345746] transition-colors hover:bg-white/70 dark:text-ink-dark-muted dark:hover:bg-white/10"
            >
              <X size={20} />
            </button>
          </div>

          {/* body */}
          <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel required>{t("agentStudio.newScenarioModal.agent", "Agent")}</FieldLabel>
                <IconSelect icon={PhoneCall} value={agentId} onChange={setAgentId} label="Agent">
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </IconSelect>
              </div>
              <div>
                <FieldLabel>{t("agentStudio.newScenarioModal.source", "Source")}</FieldLabel>
                <IconSelect icon={FileText} value={selectedCall?.id ?? ""} onChange={pickRealCall} label="Source">
                  <option value="">{t("agentStudio.newScenarioModal.noRealCall", "Write it manually instead")}</option>
                  {recentCalls.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.contactName ?? c.contactPhone ?? "Unknown caller"} · {new Date(c.startedAt).toLocaleDateString()}
                    </option>
                  ))}
                </IconSelect>
              </div>
            </div>

            {loadingTranscript && (
              <p className="flex items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                <Spinner size={12} /> {t("common.loading", "Loading…")}
              </p>
            )}
            {selectedCall && turns.length > 0 && (
              <div className="scrollbar-thin flex max-h-48 flex-col gap-1.5 overflow-y-auto rounded-2xl border border-white bg-white/60 p-2 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                <p className="px-1 text-xs text-ink-muted dark:text-ink-dark-muted">
                  {t("agentStudio.newScenarioModal.clickCallerTurn", "Click a caller line to use it as this scenario's question")}
                </p>
                {turns.map((turn, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={turn.role === "assistant"}
                    onClick={() => pickMoment(i)}
                    className={cn(
                      "rounded-[10px] px-3 py-1.5 text-left text-xs transition-all",
                      turn.role === "assistant"
                        ? "bg-accent-violet-500/10 text-ink-muted dark:text-ink-dark-muted"
                        : "bg-gradient-accent text-white hover:brightness-105"
                    )}
                  >
                    {turn.content}
                  </button>
                ))}
              </div>
            )}

            <div>
              <FieldLabel required>{t("agentStudio.newScenarioModal.name", "Scenario Name")}</FieldLabel>
              <input
                className={inputClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Caller asks about hostel fees"
                autoFocus
                autoComplete="off"
              />
            </div>
            <div>
              <FieldLabel required>{t("agentStudio.newScenarioModal.inputSummary", "Caller's Question")}</FieldLabel>
              <textarea
                className={cn(inputClass, "scrollbar-thin min-h-[84px] resize-y leading-relaxed")}
                value={callerInput}
                onChange={(e) => setCallerInput(e.target.value)}
                placeholder={'"How much is hostel accommodation per semester?"'}
              />
            </div>
            <div>
              <FieldLabel required>{t("agentStudio.newScenarioModal.expectedOutcome", "Expected Outcome")}</FieldLabel>
              <textarea
                className={cn(inputClass, "scrollbar-thin min-h-[84px] resize-y leading-relaxed")}
                value={expectedOutcome}
                onChange={(e) => setExpectedOutcome(e.target.value)}
                placeholder="States the correct hostel fee, cites KB, offers to transfer for payment plans"
              />
            </div>
          </div>

          {/* footer */}
          <div className="flex shrink-0 items-center gap-3 border-t border-accent-violet-500/10 px-6 py-3.5 dark:border-white/10">
            {error && <p className="min-w-0 flex-1 text-[13px] text-status-danger-text dark:text-status-danger">{error}</p>}
            <div className="ml-auto flex items-center gap-3">
              <button
                type="button"
                onClick={close}
                className="h-11 rounded-[14px] px-5 text-[13.5px] font-semibold text-[#345746] transition-colors hover:bg-white/70 dark:text-ink-dark-muted dark:hover:bg-white/10"
              >
                {t("common.cancel", "Cancel")}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!canSave || saving}
                className="flex h-11 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-6 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
              >
                {saving && <Spinner size={15} className="!border-white/30 !border-t-white" />}
                {saving ? t("common.saving", "Saving...") : t("agentStudio.newScenarioModal.create", "Create Scenario")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}

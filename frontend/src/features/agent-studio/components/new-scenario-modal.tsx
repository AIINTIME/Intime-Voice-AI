"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { listCalls, getCall, type CallRecord } from "@/features/calls/api/calls";
import { createScenario, type RegressionScenarioRecord } from "@/features/agent-studio/api/regression";

const inputClass =
  "w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
      {children}
    </label>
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

  return (
    <Modal
      open={open}
      onClose={close}
      width="max-w-2xl"
      title={t("agentStudio.newScenarioModal.title", "New Scenario")}
      subtitle={t(
        "agentStudio.newScenarioModal.subtitle",
        "Build it from a real past call, or write it from scratch."
      )}
      footer={
        <>
          <button
            onClick={close}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <BlueButton disabled={!canSave || saving} onClick={handleSave}>
            {saving ? t("common.saving", "Saving...") : t("agentStudio.newScenarioModal.create", "Create Scenario")}
          </BlueButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <FieldLabel>{t("agentStudio.newScenarioModal.agent", "Agent")}</FieldLabel>
          <select className={inputClass} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <FieldLabel>
            {t("agentStudio.newScenarioModal.pickFromCall", "Optional — pick a moment from a real call")}
          </FieldLabel>
          <select
            className={inputClass}
            value={selectedCall?.id ?? ""}
            onChange={(e) => pickRealCall(e.target.value)}
          >
            <option value="">{t("agentStudio.newScenarioModal.noRealCall", "— Write it manually instead —")}</option>
            {recentCalls.map((c) => (
              <option key={c.id} value={c.id}>
                {c.contactName ?? c.contactPhone ?? "Unknown caller"} · {new Date(c.startedAt).toLocaleDateString()}
              </option>
            ))}
          </select>
          {loadingTranscript && (
            <p className="mt-1 text-xs text-ink-muted dark:text-ink-dark-muted">{t("common.loading", "Loading…")}</p>
          )}
          {selectedCall && turns.length > 0 && (
            <div className="scrollbar-thin mt-2 flex max-h-48 flex-col gap-1.5 overflow-y-auto rounded-xl bg-base p-2 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="px-1 text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.newScenarioModal.clickCallerTurn", "Click a caller line to use it as this scenario's question")}
              </p>
              {turns.map((turn, i) => (
                <button
                  key={i}
                  disabled={turn.role === "assistant"}
                  onClick={() => pickMoment(i)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-left text-xs",
                    turn.role === "assistant"
                      ? "bg-gradient-orchestration text-white opacity-70"
                      : "bg-accent-blue-500 text-white hover:brightness-95"
                  )}
                >
                  {turn.content}
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <FieldLabel>{t("agentStudio.newScenarioModal.name", "Scenario Name")}</FieldLabel>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Caller asks about hostel fees"
            autoFocus
          />
        </div>
        <div>
          <FieldLabel>{t("agentStudio.newScenarioModal.inputSummary", "Caller's Question")}</FieldLabel>
          <textarea
            className={cn(inputClass, "min-h-16 resize-y")}
            value={callerInput}
            onChange={(e) => setCallerInput(e.target.value)}
            placeholder={'"How much is hostel accommodation per semester?"'}
          />
        </div>
        <div>
          <FieldLabel>{t("agentStudio.newScenarioModal.expectedOutcome", "Expected Outcome")}</FieldLabel>
          <textarea
            className={cn(inputClass, "min-h-16 resize-y")}
            value={expectedOutcome}
            onChange={(e) => setExpectedOutcome(e.target.value)}
            placeholder="States the correct hostel fee, cites KB, offers to transfer for payment plans"
          />
        </div>
        {error && <p className="text-xs text-status-danger">{error}</p>}
      </div>
    </Modal>
  );
}

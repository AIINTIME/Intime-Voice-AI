"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { agents, type Agent, type RegressionScenario } from "@/features/agent-studio/data/agent-studio";

export const REGRESSION_SCENARIOS_STORAGE_KEY = "voiceops_regression_scenarios";

export function loadStoredScenarios(): RegressionScenario[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(REGRESSION_SCENARIOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RegressionScenario[]) : [];
  } catch {
    return [];
  }
}

const inputClass =
  "w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
      {children}
    </label>
  );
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
  onCreated: (scenario: RegressionScenario) => void;
}) {
  const t = useT();
  const [agentId, setAgentId] = useState(defaultAgentId);
  const [name, setName] = useState("");
  const [inputSummary, setInputSummary] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");

  useEffect(() => {
    if (open) setAgentId(defaultAgentId);
  }, [open, defaultAgentId]);

  const reset = () => {
    setName("");
    setInputSummary("");
    setExpectedOutcome("");
  };

  const close = () => {
    reset();
    onClose();
  };

  const canSave = name.trim().length > 0 && inputSummary.trim().length > 0 && expectedOutcome.trim().length > 0;

  const handleSave = () => {
    const scenario: RegressionScenario = {
      id: `scn_${crypto.randomUUID().slice(0, 8)}`,
      agentId,
      name: name.trim(),
      inputSummary: inputSummary.trim(),
      expectedOutcome: expectedOutcome.trim(),
      lastResult: "pending",
      transcript: [],
      expectedDiff: "— not yet run —",
      actualDiff: "— not yet run —",
    };

    try {
      const existing = loadStoredScenarios();
      window.localStorage.setItem(REGRESSION_SCENARIOS_STORAGE_KEY, JSON.stringify([...existing, scenario]));
    } catch {
      window.localStorage.setItem(REGRESSION_SCENARIOS_STORAGE_KEY, JSON.stringify([scenario]));
    }

    onCreated(scenario);
    close();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      width="max-w-lg"
      title={t("agentStudio.newScenarioModal.title", "New Scenario")}
      subtitle={t("agentStudio.newScenarioModal.subtitle", "Add a regression scenario to test against future agent versions.")}
      footer={
        <>
          <button
            onClick={close}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <BlueButton disabled={!canSave} onClick={handleSave}>
            {t("agentStudio.newScenarioModal.create", "Create Scenario")}
          </BlueButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <FieldLabel>{t("agentStudio.newScenarioModal.agent", "Agent")}</FieldLabel>
          <select className={inputClass} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            {agents.map((a: Agent) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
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
          <FieldLabel>{t("agentStudio.newScenarioModal.inputSummary", "Input Summary")}</FieldLabel>
          <textarea
            className={cn(inputClass, "min-h-16 resize-y")}
            value={inputSummary}
            onChange={(e) => setInputSummary(e.target.value)}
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
      </div>
    </Modal>
  );
}

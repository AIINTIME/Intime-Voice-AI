"use client";

import { useMemo, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { WidgetsPageHeader, ContentRegion, OrangeButton } from "@/features/widgets/components/widgets-shell";
import { NumberField, OutputStat, OutputCard } from "@/features/widgets/components/calculator-shell";
import {
  leadCostScenarios as initialScenarios,
  type CalculatorScenario,
  type LeadCostInputs,
} from "@mock/widgets/widgets";
import { useT } from "@/lib/i18n/language-provider";
import { useAuth } from "@/lib/auth/auth-context";

const defaultInputs: LeadCostInputs = {
  monthlyLeadVolume: 500,
  currentCostPerLead: 40,
  voiceOpsCostPerMinute: 6,
  avgCallDurationMinutes: 3.5,
};

function fmtCurrency(v: number) {
  return `₹${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function LeadCostCalculatorPage() {
  const t = useT();
  const { user } = useAuth();
  const [scenarios, setScenarios] = useState<CalculatorScenario<"lead-cost">[]>(initialScenarios);
  const [inputs, setInputs] = useState<LeadCostInputs>(defaultInputs);
  const [scenarioName, setScenarioName] = useState("");

  const outputs = useMemo(() => {
    const voiceOpsCostPerLead = inputs.voiceOpsCostPerMinute * inputs.avgCallDurationMinutes;
    const current = inputs.currentCostPerLead;
    const savingsPercent = current > 0 ? Math.max(0, (current - voiceOpsCostPerLead) / current) : 0;
    return {
      currentCostPerLead: current,
      voiceOpsCostPerLead,
      savingsPercent,
    };
  }, [inputs]);

  const set = <K extends keyof LeadCostInputs>(key: K, value: number) =>
    setInputs((prev) => ({ ...prev, [key]: value }));

  const saveScenario = () => {
    if (!scenarioName.trim()) return;
    setScenarios((prev) => [
      {
        id: `sc_${Date.now()}`,
        calculatorType: "lead-cost",
        name: scenarioName.trim(),
        inputs: { ...inputs },
        outputs: { ...outputs },
        createdBy: user?.name ?? "",
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setScenarioName("");
  };

  const loadScenario = (s: CalculatorScenario<"lead-cost">) => setInputs(s.inputs);
  const deleteScenario = (id: string) => setScenarios((prev) => prev.filter((s) => s.id !== id));

  return (
    <>
      <WidgetsPageHeader title={t("widgets.leadCostCalculator.title", "Lead Cost Calculator")} subtitle={t("widgets.title", "Widgets")} />

      <ContentRegion className="px-6 py-5">
        <div className="mb-6 grid grid-cols-12 gap-5">
          {/* Input form — 6 span */}
          <div className="col-span-6 flex flex-col gap-4 rounded-2xl border border-ink/10 bg-white p-5 dark:border-white/10 dark:bg-white/[0.02]">
            <p className="text-sm font-semibold text-ink dark:text-ink-dark">{t("widgets.leadCostCalculator.inputs", "Inputs")}</p>
            <NumberField
              label={t("widgets.leadCostCalculator.monthlyLeadVolume", "Monthly lead volume")}
              value={inputs.monthlyLeadVolume}
              onChange={(v) => set("monthlyLeadVolume", v)}
              unit={t("widgets.leadCostCalculator.unit.leads", "leads")}
              min={0}
            />
            <NumberField
              label={t("widgets.leadCostCalculator.currentCostPerLead", "Current cost per lead (staff/vendor spend)")}
              value={inputs.currentCostPerLead}
              onChange={(v) => set("currentCostPerLead", v)}
              unit="₹"
              min={0}
            />
            <NumberField
              label={t("widgets.leadCostCalculator.voiceOpsCostPerMinute", "VoiceOps est. cost per minute")}
              value={inputs.voiceOpsCostPerMinute}
              onChange={(v) => set("voiceOpsCostPerMinute", v)}
              unit={t("widgets.leadCostCalculator.unit.perMin", "₹/min")}
              min={0}
              step={0.5}
            />
            <NumberField
              label={t("widgets.leadCostCalculator.avgCallDuration", "Average call duration")}
              value={inputs.avgCallDurationMinutes}
              onChange={(v) => set("avgCallDurationMinutes", v)}
              unit={t("widgets.leadCostCalculator.unit.min", "min")}
              min={0}
              step={0.1}
            />
          </div>

          {/* Output card — 6 span */}
          <div className="col-span-6">
            <OutputCard>
              <OutputStat label={t("widgets.leadCostCalculator.currentCostPerLeadOutput", "Current cost per lead")} value={fmtCurrency(outputs.currentCostPerLead)} />
              <OutputStat label={t("widgets.leadCostCalculator.voiceOpsCostPerLead", "VoiceOps cost per lead")} value={fmtCurrency(outputs.voiceOpsCostPerLead)} />
              <OutputStat label={t("widgets.leadCostCalculator.savings", "Savings")} value={`${Math.round(outputs.savingsPercent * 100)}%`} emphasis />
              <div className="flex items-center gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
                <input
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder={t("widgets.leadCostCalculator.scenarioNamePlaceholder", "Name this scenario, e.g. HIT Q3 Pitch")}
                  className="flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                />
                <OrangeButton onClick={saveScenario} disabled={!scenarioName.trim()}>
                  {t("widgets.leadCostCalculator.saveScenario", "Save Scenario")}
                </OrangeButton>
              </div>
            </OutputCard>
          </div>
        </div>

        {/* Saved scenarios table */}
        <p className="mb-3 text-sm font-semibold text-ink dark:text-ink-dark">{t("widgets.leadCostCalculator.savedScenarios", "Saved Scenarios")}</p>
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[45%]" />
            <col className="w-[25%]" />
            <col className="w-[15%]" />
            <col className="w-[15%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("widgets.leadCostCalculator.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.leadCostCalculator.table.created", "Created")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.leadCostCalculator.table.savingsPct", "Savings %")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {scenarios.map((s) => (
              <tr key={s.id} className="border-b border-ink/10 dark:border-white/10">
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={s.name}>
                  {s.name}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtDate(s.createdAt)}</td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                  {Math.round(s.outputs.savingsPercent * 100)}%
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => loadScenario(s)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-accent-orange-600 transition-colors hover:bg-accent-orange-50 dark:text-accent-orange-400 dark:hover:bg-accent-orange-500/15"
                    >
                      <Upload size={12} /> {t("widgets.leadCostCalculator.load", "Load")}
                    </button>
                    <button
                      onClick={() => deleteScenario(s.id)}
                      className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/15 dark:hover:text-status-danger"
                      title={t("common.delete", "Delete")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {scenarios.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  {t("widgets.leadCostCalculator.noSavedScenarios", "No saved scenarios yet.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>
    </>
  );
}

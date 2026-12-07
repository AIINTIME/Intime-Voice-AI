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

      <ContentRegion className="px-3.5 py-3 sm:px-6 sm:py-5">
        <div className="mb-5 grid grid-cols-1 gap-4 sm:mb-6 sm:gap-5 lg:grid-cols-12">
          {/* Input form — 6 span */}
          <div className="flex flex-col gap-4 rounded-2xl border border-ink/10 bg-white p-4 sm:p-5 lg:col-span-6">
            <p className="text-sm font-semibold text-ink">{t("widgets.leadCostCalculator.inputs", "Inputs")}</p>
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
          <div className="lg:col-span-6">
            <OutputCard>
              <OutputStat label={t("widgets.leadCostCalculator.currentCostPerLeadOutput", "Current cost per lead")} value={fmtCurrency(outputs.currentCostPerLead)} />
              <OutputStat label={t("widgets.leadCostCalculator.voiceOpsCostPerLead", "VoiceOps cost per lead")} value={fmtCurrency(outputs.voiceOpsCostPerLead)} />
              <OutputStat label={t("widgets.leadCostCalculator.savings", "Savings")} value={`${Math.round(outputs.savingsPercent * 100)}%`} emphasis />
              <div className="flex items-center gap-2 border-t border-ink/10 pt-4 max-sm:flex-col max-sm:items-stretch">
                <input
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder={t("widgets.leadCostCalculator.scenarioNamePlaceholder", "Name this scenario, e.g. HIT Q3 Pitch")}
                  className="min-w-0 flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted max-sm:min-h-11 max-sm:flex-none"
                />
                <OrangeButton onClick={saveScenario} disabled={!scenarioName.trim()}>
                  {t("widgets.leadCostCalculator.saveScenario", "Save Scenario")}
                </OrangeButton>
              </div>
            </OutputCard>
          </div>
        </div>

        {/* Saved scenarios table */}
        <p className="mb-3 text-sm font-semibold text-ink">{t("widgets.leadCostCalculator.savedScenarios", "Saved Scenarios")}</p>
        {/* Below md each saved scenario becomes a stacked card instead of a table row. */}
        <table className="w-full table-fixed border-collapse text-sm max-md:block">
          <colgroup>
            <col className="w-[45%]" />
            <col className="w-[25%]" />
            <col className="w-[15%]" />
            <col className="w-[15%]" />
          </colgroup>
          <thead className="max-md:hidden">
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted">
              <th className="px-3 py-3 font-medium">{t("widgets.leadCostCalculator.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.leadCostCalculator.table.created", "Created")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.leadCostCalculator.table.savingsPct", "Savings %")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="max-md:flex max-md:flex-col max-md:gap-2.5">
            {scenarios.map((s) => (
              <tr key={s.id} className="border-b border-ink/10 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-4 max-md:gap-y-1.5 max-md:rounded-2xl max-md:border max-md:border-ink/10 max-md:bg-white max-md:p-3">
                <td className="truncate px-3 py-2.5 font-medium text-ink max-md:w-full max-md:p-0" title={s.name}>
                  {s.name}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted max-md:p-0 max-md:text-[12.5px]">
                  <span className="md:hidden">{t("widgets.leadCostCalculator.table.created", "Created")}: </span>
                  {fmtDate(s.createdAt)}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted max-md:p-0 max-md:text-[12.5px]">
                  <span className="md:hidden">{t("widgets.leadCostCalculator.table.savingsPct", "Savings %")}: </span>
                  {Math.round(s.outputs.savingsPercent * 100)}%
                </td>
                <td className="px-3 py-2.5 text-right max-md:ml-auto max-md:p-0">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => loadScenario(s)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-accent-orange-600 transition-colors hover:bg-accent-orange-50 max-md:min-h-10 max-md:px-3"
                    >
                      <Upload size={12} /> {t("widgets.leadCostCalculator.load", "Load")}
                    </button>
                    <button
                      onClick={() => deleteScenario(s.id)}
                      className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text max-md:flex max-md:h-10 max-md:w-10 max-md:items-center max-md:justify-center"
                      title={t("common.delete", "Delete")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {scenarios.length === 0 && (
              <tr className="max-md:block">
                <td colSpan={4} className="px-3 py-10 text-center text-sm text-ink-muted">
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

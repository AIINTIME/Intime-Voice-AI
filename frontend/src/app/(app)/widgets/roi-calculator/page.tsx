"use client";

import { useMemo, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { WidgetsPageHeader, ContentRegion, OrangeButton } from "@/features/widgets/components/widgets-shell";
import { NumberField, OutputStat, OutputCard } from "@/features/widgets/components/calculator-shell";
import { cn } from "@/lib/utils";
import {
  roiScenarios as initialScenarios,
  type CalculatorScenario,
  type RoiInputs,
} from "@mock/widgets/widgets";
import { useT } from "@/lib/i18n/language-provider";
import { useAuth } from "@/lib/auth/auth-context";

const defaultInputs: RoiInputs = {
  currentConversionRate: 18,
  monthlyLeadVolume: 500,
  avgEnrollmentValue: 150000,
  projectedUpliftPercent: 15,
  period: "monthly",
};

const periodMultiplier: Record<RoiInputs["period"], number> = {
  monthly: 1,
  quarterly: 3,
  annual: 12,
};

const periodLabelMeta: Record<RoiInputs["period"], { key: string; fallback: string }> = {
  monthly: { key: "widgets.roiCalculator.period.monthly", fallback: "Monthly" },
  quarterly: { key: "widgets.roiCalculator.period.quarterly", fallback: "Quarterly" },
  annual: { key: "widgets.roiCalculator.period.annual", fallback: "Annual" },
};

function fmtCurrency(v: number) {
  return `₹${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function RoiCalculatorPage() {
  const t = useT();
  const { user } = useAuth();
  const [scenarios, setScenarios] = useState<CalculatorScenario<"roi">[]>(initialScenarios);
  const [inputs, setInputs] = useState<RoiInputs>(defaultInputs);
  const [scenarioName, setScenarioName] = useState("");

  const outputs = useMemo(() => {
    const months = periodMultiplier[inputs.period];
    const upliftEnrollments =
      inputs.monthlyLeadVolume * (inputs.currentConversionRate / 100) * (inputs.projectedUpliftPercent / 100) * months;
    const additionalEnrollments = Math.round(upliftEnrollments);
    const additionalRevenue = additionalEnrollments * inputs.avgEnrollmentValue;
    return { additionalEnrollments, additionalRevenue };
  }, [inputs]);

  const set = <K extends keyof RoiInputs>(key: K, value: RoiInputs[K]) =>
    setInputs((prev) => ({ ...prev, [key]: value }));

  const saveScenario = () => {
    if (!scenarioName.trim()) return;
    setScenarios((prev) => [
      {
        id: `sr_${Date.now()}`,
        calculatorType: "roi",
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

  const loadScenario = (s: CalculatorScenario<"roi">) => setInputs(s.inputs);
  const deleteScenario = (id: string) => setScenarios((prev) => prev.filter((s) => s.id !== id));

  return (
    <>
      <WidgetsPageHeader title={t("widgets.roiCalculator.title", "ROI Calculator")} subtitle={t("widgets.title", "Widgets")} />

      <ContentRegion className="px-6 py-5">
        <div className="mb-6 grid grid-cols-12 gap-5">
          {/* Input form — 6 span */}
          <div className="col-span-6 flex flex-col gap-4 rounded-2xl border border-ink/10 bg-white p-5 dark:border-white/10 dark:bg-white/[0.02]">
            <p className="text-sm font-semibold text-ink dark:text-ink-dark">{t("widgets.roiCalculator.inputs", "Inputs")}</p>
            <NumberField
              label={t("widgets.roiCalculator.currentConversionRate", "Current conversion rate")}
              value={inputs.currentConversionRate}
              onChange={(v) => set("currentConversionRate", v)}
              unit="%"
              min={0}
              max={100}
              step={1}
            />
            <NumberField
              label={t("widgets.roiCalculator.monthlyLeadVolume", "Monthly lead volume")}
              value={inputs.monthlyLeadVolume}
              onChange={(v) => set("monthlyLeadVolume", v)}
              unit={t("widgets.roiCalculator.unit.leads", "leads")}
              min={0}
            />
            <NumberField
              label={t("widgets.roiCalculator.avgEnrollmentValue", "Average enrollment value")}
              value={inputs.avgEnrollmentValue}
              onChange={(v) => set("avgEnrollmentValue", v)}
              unit="₹"
              min={0}
            />
            <NumberField
              label={t("widgets.roiCalculator.projectedUplift", "Projected conversion uplift")}
              value={inputs.projectedUpliftPercent}
              onChange={(v) => set("projectedUpliftPercent", v)}
              unit="%"
              min={0}
              max={100}
              step={1}
            />
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.roiCalculator.period", "Period")}</label>
              <div className="flex gap-1.5">
                {(["monthly", "quarterly", "annual"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => set("period", p)}
                    className={cn(
                      "flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-200 ease-soft",
                      inputs.period === p
                        ? "bg-gradient-widgets text-white shadow-neu-raised-sm"
                        : "bg-base text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
                    )}
                  >
                    {t(periodLabelMeta[p].key, periodLabelMeta[p].fallback)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Output card — 6 span */}
          <div className="col-span-6">
            <OutputCard>
              <OutputStat
                label={`${t("widgets.roiCalculator.projectedAdditionalEnrollments", "Projected additional enrollments")} (${t(periodLabelMeta[inputs.period].key, periodLabelMeta[inputs.period].fallback).toLowerCase()})`}
                value={outputs.additionalEnrollments.toLocaleString()}
              />
              <OutputStat
                label={`${t("widgets.roiCalculator.projectedAdditionalRevenue", "Projected additional revenue")} (${t(periodLabelMeta[inputs.period].key, periodLabelMeta[inputs.period].fallback).toLowerCase()})`}
                value={fmtCurrency(outputs.additionalRevenue)}
                emphasis
              />
              <div className="flex items-center gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
                <input
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder={t("widgets.roiCalculator.scenarioNamePlaceholder", "Name this scenario, e.g. HIT Dean Pitch")}
                  className="flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                />
                <OrangeButton onClick={saveScenario} disabled={!scenarioName.trim()}>
                  {t("widgets.roiCalculator.saveScenario", "Save Scenario")}
                </OrangeButton>
              </div>
            </OutputCard>
          </div>
        </div>

        {/* Saved scenarios table */}
        <p className="mb-3 text-sm font-semibold text-ink dark:text-ink-dark">{t("widgets.roiCalculator.savedScenarios", "Saved Scenarios")}</p>
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[40%]" />
            <col className="w-[20%]" />
            <col className="w-[25%]" />
            <col className="w-[15%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("widgets.roiCalculator.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.roiCalculator.table.created", "Created")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.roiCalculator.table.additionalRevenue", "Additional Revenue")}</th>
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
                  {fmtCurrency(s.outputs.additionalRevenue)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => loadScenario(s)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-accent-orange-600 transition-colors hover:bg-accent-orange-50 dark:text-accent-orange-400 dark:hover:bg-accent-orange-500/15"
                    >
                      <Upload size={12} /> {t("widgets.roiCalculator.load", "Load")}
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
                  {t("widgets.roiCalculator.noSavedScenarios", "No saved scenarios yet.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>
    </>
  );
}

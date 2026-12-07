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

      <ContentRegion className="px-3.5 py-3 sm:px-6 sm:py-5">
        <div className="mb-5 grid grid-cols-1 gap-4 sm:mb-6 sm:gap-5 lg:grid-cols-12">
          {/* Input form — 6 span */}
          <div className="flex flex-col gap-4 rounded-2xl border border-ink/10 bg-white p-4 sm:p-5 lg:col-span-6">
            <p className="text-sm font-semibold text-ink">{t("widgets.roiCalculator.inputs", "Inputs")}</p>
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
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">{t("widgets.roiCalculator.period", "Period")}</label>
              <div className="flex gap-1.5">
                {(["monthly", "quarterly", "annual"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => set("period", p)}
                    className={cn(
                      "flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-200 ease-soft max-sm:min-h-11",
                      inputs.period === p
                        ? "bg-gradient-widgets text-white shadow-neu-raised-sm"
                        : "bg-base text-ink-muted shadow-neu-raised-sm hover:text-ink"
                    )}
                  >
                    {t(periodLabelMeta[p].key, periodLabelMeta[p].fallback)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Output card — 6 span */}
          <div className="lg:col-span-6">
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
              <div className="flex items-center gap-2 border-t border-ink/10 pt-4 max-sm:flex-col max-sm:items-stretch">
                <input
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder={t("widgets.roiCalculator.scenarioNamePlaceholder", "Name this scenario, e.g. HIT Dean Pitch")}
                  className="min-w-0 flex-1 rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted max-sm:min-h-11 max-sm:flex-none"
                />
                <OrangeButton onClick={saveScenario} disabled={!scenarioName.trim()}>
                  {t("widgets.roiCalculator.saveScenario", "Save Scenario")}
                </OrangeButton>
              </div>
            </OutputCard>
          </div>
        </div>

        {/* Saved scenarios table */}
        <p className="mb-3 text-sm font-semibold text-ink">{t("widgets.roiCalculator.savedScenarios", "Saved Scenarios")}</p>
        {/* Below md each saved scenario becomes a stacked card instead of a table row. */}
        <table className="w-full table-fixed border-collapse text-sm max-md:block">
          <colgroup>
            <col className="w-[40%]" />
            <col className="w-[20%]" />
            <col className="w-[25%]" />
            <col className="w-[15%]" />
          </colgroup>
          <thead className="max-md:hidden">
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted">
              <th className="px-3 py-3 font-medium">{t("widgets.roiCalculator.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.roiCalculator.table.created", "Created")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.roiCalculator.table.additionalRevenue", "Additional Revenue")}</th>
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
                  <span className="md:hidden">{t("widgets.roiCalculator.table.created", "Created")}: </span>
                  {fmtDate(s.createdAt)}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted max-md:p-0 max-md:text-[12.5px]">
                  <span className="md:hidden">{t("widgets.roiCalculator.table.additionalRevenue", "Additional Revenue")}: </span>
                  {fmtCurrency(s.outputs.additionalRevenue)}
                </td>
                <td className="px-3 py-2.5 text-right max-md:ml-auto max-md:p-0">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => loadScenario(s)}
                      className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-accent-orange-600 transition-colors hover:bg-accent-orange-50 max-md:min-h-10 max-md:px-3"
                    >
                      <Upload size={12} /> {t("widgets.roiCalculator.load", "Load")}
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

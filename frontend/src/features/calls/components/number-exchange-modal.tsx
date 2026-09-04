"use client";

import { useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ToolbarButton, ToolbarSearch } from "@/features/calls/components/form-controls";
import { exchangeNumbers, type Trunk } from "@/features/calls/data/calls";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

const qualityTone: Record<string, string> = {
  premium: "bg-accent-blue-50 text-accent-blue-700 dark:bg-accent-blue-500/15 dark:text-accent-blue-300",
  standard: "bg-ink/5 text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted",
  economy: "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning",
};

export function NumberExchangeModal({
  trunk,
  onClose,
}: {
  trunk: Trunk | null;
  onClose: () => void;
}) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"priority" | "monthlyCost" | "perMinCost">("priority");
  const [added, setAdded] = useState<string[]>([]);

  const rows = useMemo(() => {
    return exchangeNumbers
      .filter((n) => !search || n.number.replace(/\s/g, "").includes(search.replace(/\s/g, "")) || n.region.toLowerCase().includes(search.toLowerCase()))
      .slice()
      .sort((a, b) => a[sortBy] - b[sortBy]);
  }, [search, sortBy]);

  if (!trunk) return null;

  return (
    <Modal
      open={!!trunk}
      onClose={onClose}
      title={t("calls.sipTrunk.exchangeModal.title", "Number Exchange")}
      subtitle={t("calls.sipTrunk.exchangeModal.subtitle", `Available numbers for ${trunk.label} — priced like a carrier marketplace, lowest priority routes first.`)}
      width="max-w-6xl"
      footer={
        <ToolbarButton variant="secondary" onClick={onClose}>
          {t("common.done", "Done")}
        </ToolbarButton>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <ToolbarSearch
            value={search}
            onChange={setSearch}
            placeholder={t("calls.sipTrunk.exchangeModal.searchPlaceholder", "Search number or region...")}
            className="w-64"
          />
          <div className="flex gap-1 rounded-xl bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
            {(
              [
                { key: "priority", label: t("calls.sipTrunk.exchangeModal.sortPriority", "Priority") },
                { key: "monthlyCost", label: t("calls.sipTrunk.exchangeModal.sortMonthly", "Monthly Cost") },
                { key: "perMinCost", label: t("calls.sipTrunk.exchangeModal.sortPerMin", "Per-Min Cost") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                onClick={() => setSortBy(opt.key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-soft",
                  sortBy === opt.key
                    ? "bg-gradient-accent text-white shadow-neu-raised-sm dark:shadow-none"
                    : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-ink/10 dark:border-white/10">
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[18%]" />
              <col className="w-[14%]" />
              <col className="w-[12%]" />
              <col className="w-[10%]" />
              <col className="w-[14%]" />
              <col className="w-[14%]" />
              <col className="w-[10%]" />
              <col className="w-[8%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-[#0D111C]/95">
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-4 py-2.5 font-medium">{t("calls.sipTrunk.exchangeModal.columns.number", "Number")}</th>
                <th className="px-3 py-2.5 font-medium">{t("calls.sipTrunk.exchangeModal.columns.region", "Region")}</th>
                <th className="px-3 py-2.5 font-medium">{t("calls.sipTrunk.exchangeModal.columns.carrier", "Carrier")}</th>
                <th className="px-3 py-2.5 font-medium">{t("calls.sipTrunk.exchangeModal.columns.priority", "Priority")}</th>
                <th className="px-3 py-2.5 font-medium">{t("calls.sipTrunk.exchangeModal.columns.monthly", "Monthly")}</th>
                <th className="px-3 py-2.5 font-medium">{t("calls.sipTrunk.exchangeModal.columns.perMin", "Per Min")}</th>
                <th className="px-3 py-2.5 font-medium">{t("calls.sipTrunk.exchangeModal.columns.tier", "Tier")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => {
                const isAdded = added.includes(n.id);
                return (
                  <tr
                    key={n.id}
                    className="border-b border-ink/10 last:border-b-0 dark:border-white/10"
                  >
                    <td className="truncate px-4 py-2.5 font-mono font-medium text-ink dark:text-ink-dark">{n.number}</td>
                    <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{n.region}</td>
                    <td className="truncate px-3 py-2.5 capitalize text-ink-muted dark:text-ink-dark-muted">{n.carrier}</td>
                    <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{n.priority}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-ink dark:text-ink-dark">₹{n.monthlyCost}/mo</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-ink dark:text-ink-dark">₹{n.perMinCost.toFixed(2)}/min</td>
                    <td className="px-3 py-2.5">
                      <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", qualityTone[n.quality])}>
                        {n.quality}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {!n.available ? (
                        <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
                          {t("calls.sipTrunk.exchangeModal.taken", "Taken")}
                        </span>
                      ) : isAdded ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-status-success-text dark:text-status-success">
                          <Check size={13} /> {t("calls.sipTrunk.exchangeModal.added", "Added")}
                        </span>
                      ) : (
                        <button
                          onClick={() => setAdded((prev) => [...prev, n.id])}
                          className="inline-flex items-center gap-1 rounded-lg bg-ink/5 px-2.5 py-1 text-xs font-medium text-ink-muted hover:bg-ink/10 hover:text-ink dark:bg-white/10 dark:text-ink-dark-muted dark:hover:bg-white/20 dark:hover:text-ink-dark"
                        >
                          <Plus size={12} /> {t("calls.sipTrunk.exchangeModal.add", "Add")}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

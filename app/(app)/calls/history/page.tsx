"use client";

import { useMemo, useState } from "react";
import { Bot, Calendar, Download, FileText, Mic, PhoneIncoming, PhoneOutgoing, X } from "lucide-react";
import { CallsPageHeader, ToolbarRow, ContentRegion } from "@/components/calls/calls-shell";
import { ToolbarButton, ToolbarSearch, MultiSelectPopover } from "@/components/calls/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { BreachTagRow } from "@/components/calls/breach-chip";
import { CallDetailDrawer } from "@/components/calls/call-detail-drawer";
import {
  calls,
  clients,
  dispositionStatus,
  fmtDuration,
  fmtDateTime,
  breachTypes,
  type CallRecord,
  type Disposition,
  type Direction,
} from "@/lib/calls-data";
import { useT } from "@/lib/i18n/language-provider";

const dispositions = Object.keys(dispositionStatus) as Disposition[];

export default function CallHistoryPage() {
  const t = useT();
  const [direction, setDirection] = useState<Direction | "all">("all");
  const [dispositionFilter, setDispositionFilter] = useState<string[]>([]);
  const [breachFilter, setBreachFilter] = useState<string[]>([]);
  const [client, setClient] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<CallRecord | null>(null);

  const filtered = useMemo(() => {
    return calls.filter((c) => {
      if (direction !== "all" && c.direction !== direction) return false;
      if (dispositionFilter.length && !dispositionFilter.includes(c.disposition)) return false;
      if (breachFilter.length && !c.breachTags.some((t) => breachFilter.includes(t))) return false;
      if (client !== "all" && c.client !== client) return false;
      if (search && !c.contactName.toLowerCase().includes(search.toLowerCase()) && !c.contactPhone.includes(search))
        return false;
      return true;
    });
  }, [direction, dispositionFilter, breachFilter, client, search]);

  const stats = useMemo(() => {
    const total = calls.length;
    const connected = calls.filter((c) => c.disposition !== "No Answer" && c.disposition !== "Call Dropped").length;
    const connectRate = total ? Math.round((connected / total) * 100) : 0;
    const avgHandle = Math.round(calls.reduce((s, c) => s + c.durationSec, 0) / total);
    const breachCount = calls.reduce((s, c) => s + c.breachTags.length, 0);
    const today = new Date().toDateString();
    const callsToday = calls.filter((c) => new Date(c.timestamp).toDateString() === today).length;
    return { connectRate, avgHandle, breachCount, callsToday };
  }, []);

  const clearFilters = () => {
    setDirection("all");
    setDispositionFilter([]);
    setBreachFilter([]);
    setClient("all");
    setSearch("");
  };

  const hasFilters =
    direction !== "all" || dispositionFilter.length > 0 || breachFilter.length > 0 || client !== "all" || search !== "";

  return (
    <>
      <CallsPageHeader title={t("calls.history.title", "Call History")} subtitle={t("calls.sectionLabel", "Calls")} />

      {/* Stat strip */}
      <ToolbarRow className="h-20 py-0">
        <div className="grid w-full grid-cols-4 gap-4">
          <Stat label={t("calls.history.stats.connectRate", "Connect Rate")} value={`${stats.connectRate}%`} />
          <Stat label={t("calls.history.stats.avgHandleTime", "Avg Handle Time")} value={fmtDuration(stats.avgHandle)} />
          <Stat label={t("calls.history.stats.breachCount", "Breach Count (period)")} value={String(stats.breachCount)} tone={stats.breachCount > 0 ? "danger" : undefined} />
          <Stat label={t("calls.history.stats.callsToday", "Calls Today")} value={String(stats.callsToday)} />
        </div>
      </ToolbarRow>

      {/* Filter/toolbar row */}
      <ToolbarRow>
        <div className="flex flex-wrap items-center gap-2">
          <button className="flex items-center gap-2 rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
            <Calendar size={14} />
            {t("calls.history.last7Days", "Last 7 days")}
          </button>

          <div className="flex gap-1 rounded-xl bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
            {(["all", "inbound", "outbound"] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDirection(d)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-all duration-200 ease-soft ${
                  direction === d
                    ? "bg-gradient-accent text-white shadow-neu-raised-sm"
                    : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
                }`}
              >
                {t(`calls.history.direction.${d}`, d)}
              </button>
            ))}
          </div>

          <MultiSelectPopover
            label={t("calls.history.filters.disposition", "Disposition")}
            selected={dispositionFilter}
            options={dispositions}
            onToggle={(v) => setDispositionFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
            onClear={() => setDispositionFilter([])}
          />

          <MultiSelectPopover
            label={t("calls.history.filters.breachType", "Breach Type")}
            selected={breachFilter}
            options={[...breachTypes]}
            onToggle={(v) => setBreachFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
            onClear={() => setBreachFilter([])}
          />

          <select
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
          >
            <option value="all">{t("calls.history.filters.allClients", "All Clients")}</option>
            {clients.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <ToolbarSearch value={search} onChange={setSearch} placeholder={t("calls.history.searchPlaceholder", "Search contact or phone...")} />

          {hasFilters && (
            <button
              onClick={clearFilters}
              className="flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
            >
              <X size={12} /> {t("calls.history.clear", "Clear")}
            </button>
          )}
        </div>

        <div className="ml-auto">
          <ToolbarButton variant="secondary">
            <Download size={14} /> {t("calls.history.export", "Export")}
          </ToolbarButton>
        </div>
      </ToolbarRow>

      <ContentRegion>
        {filtered.length === 0 ? (
          <EmptyState onClear={clearFilters} />
        ) : (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[13%]" />
              <col className="w-[15%]" />
              <col className="w-[7%]" />
              <col className="w-[9%]" />
              <col className="w-[12%]" />
              <col className="w-[22%]" />
              <col className="w-[14%]" />
              <col className="w-[8%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-[#0D111C]/95">
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-6 py-3 font-medium">{t("calls.history.columns.timestamp", "Timestamp")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.history.columns.contact", "Contact")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.history.columns.direction", "Direction")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.history.columns.duration", "Duration")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.history.columns.disposition", "Disposition")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.history.columns.breachTags", "Breach Tags")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.history.columns.agentPromptVersion", "Agent / Prompt v.")}</th>
                <th className="px-6 py-3 text-right font-medium">{t("calls.history.columns.media", "Media")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-blue-50/50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <td className="truncate px-6 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                    {fmtDateTime(c.timestamp)}
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="truncate font-medium text-ink dark:text-ink-dark">{c.contactName}</p>
                    <p className="truncate text-xs text-ink-muted dark:text-ink-dark-muted">{c.contactPhone}</p>
                  </td>
                  <td className="px-3 py-2.5">
                    {c.direction === "inbound" ? (
                      <PhoneIncoming size={15} className="text-status-success" />
                    ) : (
                      <PhoneOutgoing size={15} className="text-accent-blue-500" />
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtDuration(c.durationSec)}</td>
                  <td className="px-3 py-2.5">
                    <StatusPill status={dispositionStatus[c.disposition]}>{c.disposition}</StatusPill>
                  </td>
                  <td className="px-3 py-2.5">
                    <BreachTagRow tags={c.breachTags} />
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                    <span className="text-ink dark:text-ink-dark">{c.agent}</span> {c.promptVersion}
                  </td>
                  <td className="px-6 py-2.5">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        title={t("calls.history.recording", "Recording")}
                        onClick={(e) => e.stopPropagation()}
                        disabled={!c.hasRecording}
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink disabled:opacity-30 dark:text-ink-dark-muted dark:hover:bg-white/10"
                      >
                        <Mic size={14} />
                      </button>
                      <button
                        title={t("calls.history.transcript", "Transcript")}
                        onClick={(e) => e.stopPropagation()}
                        disabled={!c.hasTranscript}
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink disabled:opacity-30 dark:text-ink-dark-muted dark:hover:bg-white/10"
                      >
                        <FileText size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ContentRegion>

      <CallDetailDrawer call={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function Stat({ label, value, tone }: { label: React.ReactNode; value: string; tone?: "danger" }) {
  return (
    <div className="flex flex-col justify-center">
      <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{label}</p>
      <p className={`font-display text-xl font-bold ${tone === "danger" ? "text-status-danger-text dark:text-status-danger" : "text-ink dark:text-ink-dark"}`}>
        {value}
      </p>
    </div>
  );
}

function EmptyState({ onClear }: { onClear: () => void }) {
  const t = useT();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <Bot className="text-ink-muted dark:text-ink-dark-muted" size={32} />
      <div>
        <p className="font-medium text-ink dark:text-ink-dark">{t("calls.history.emptyState.title", "No calls match these filters")}</p>
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("calls.history.emptyState.subtitle", "Try widening your date range or clearing filters.")}</p>
      </div>
      <ToolbarButton onClick={onClear} variant="secondary">
        {t("calls.history.emptyState.clearFilters", "Clear filters")}
      </ToolbarButton>
    </div>
  );
}

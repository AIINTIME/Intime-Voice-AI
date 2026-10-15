"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  CornerLeftDown,
  Download,
  Pause,
  Play,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { ToolbarButton, ToolbarSearch, MultiSelectPopover } from "@/features/calls/components/form-controls";
import { ContentRegion } from "@/features/calls/components/calls-shell";
import { CallDetailDrawer } from "@/features/calls/components/call-detail-drawer";
import { BulkCallFromCsvModal } from "@/features/calls/components/bulk-call-from-csv-modal";
import { fmtTime, fmtOrdinalDate } from "@/features/calls/data/calls";
import { listCalls, exportCallsCsv, type CallRecord } from "@/features/calls/api/calls";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const dateRangePresets: { key: number | null; label: string }[] = [
  { key: 1, label: "Today" },
  { key: 7, label: "Last 7 days" },
  { key: 30, label: "Last 30 days" },
  { key: 90, label: "Last 90 days" },
  { key: null, label: "All Time" },
];

const PAGE_SIZE = 20;

// The real dispositions this app's backend ever writes to Call.disposition (app/livekit/call_finalizer.py,
// app/services/call_guard.py, app/routers/*.py) — "failed" and "no_answer" are the two terminal
// outcomes that mean the call didn't connect; everything else (completed, in_progress, or any
// other value a QA edit sets via the breach-tag drawer) reads as a normal/success pill.
const failureDispositions = new Set<string>(["failed", "no_answer"]);

function fmtClock(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function fmtRangeLabel(days: number | null) {
  if (days === null) return "All Time";
  const end = new Date();
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "Asia/Kolkata" });
  if (days === 1) return `Today · ${fmt(end)}`;
  const start = new Date();
  start.setDate(start.getDate() - days);
  return `Last ${days} days · ${fmt(start)} – ${fmt(end)}`;
}

const allColumns = [
  { key: "contact", label: "Contact" },
  { key: "agent", label: "Agent" },
  { key: "status", label: "Status" },
  { key: "tags", label: "Tags" },
  { key: "all", label: "All" },
  { key: "duration", label: "Duration" },
  { key: "analysis", label: "Analysis" },
] as const;

type ColumnKey = (typeof allColumns)[number]["key"];

function CallStatusPill({ disposition }: { disposition: string }) {
  const failed = failureDispositions.has(disposition);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
        failed
          ? "bg-status-danger-bg text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger"
          : "bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
      )}
    >
      {failed ? <XCircle size={13} /> : <CheckCircle2 size={13} />}
      {disposition}
    </span>
  );
}

export default function CallsPage() {
  const t = useT();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState<"all" | "inbound" | "outbound">("all");
  const [dispositionFilter, setDispositionFilter] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [selected, setSelected] = useState<CallRecord | null>(null);
  const [sortDesc, setSortDesc] = useState(true);
  const [paused, setPaused] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(allColumns.map((c) => c.key));
  const [agentFilter, setAgentFilter] = useState<string[]>([]);
  const [dateRange, setDateRange] = useState<(typeof dateRangePresets)[number]["key"]>(7);
  const [downloading, setDownloading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");

  async function handleExport(connectedOnly: boolean) {
    setDownloading(true);
    try {
      await exportCallsCsv(connectedOnly, dateRange);
    } catch {
      // Silent — the download simply won't start; nothing state-worthy to show for a failed export.
    } finally {
      setDownloading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    listCalls({ sinceDays: dateRange, sort: "desc" })
      .then((res) => setCalls(res.calls))
      .catch(() => setCalls([]))
      .finally(() => setLoading(false));
  }, [dateRange, refreshKey]);

  const agentNames = useMemo(
    () => Array.from(new Set(calls.map((c) => c.agentName).filter((n): n is string => !!n))),
    [calls]
  );

  // Both derived from the real fetched calls (not any fixed/sample list) so the filter options
  // always match whatever this account's actual data contains, and a brand-new disposition or
  // breach tag value shows up here automatically the next time it's seen on a real call.
  const statusOptions = useMemo(
    () => Array.from(new Set(calls.map((c) => c.disposition).filter(Boolean))),
    [calls]
  );
  const tagOptions = useMemo(
    () => Array.from(new Set(calls.flatMap((c) => c.breachTags))),
    [calls]
  );

  const isColVisible = (key: ColumnKey) => visibleColumns.includes(key);
  const toggleColumn = (key: ColumnKey) => {
    setVisibleColumns((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const filtered = useMemo(() => {
    return calls
      .filter((c) => {
        if (direction !== "all" && c.direction !== direction) return false;
        if (dispositionFilter.length && !dispositionFilter.includes(c.disposition)) return false;
        if (agentFilter.length && (!c.agentName || !agentFilter.includes(c.agentName))) return false;
        if (tagFilter.length && !c.breachTags.some((tag) => tagFilter.includes(tag))) return false;
        if (
          search &&
          !(c.contactName ?? "").toLowerCase().includes(search.toLowerCase()) &&
          !(c.contactPhone ?? "").includes(search)
        )
          return false;
        return true;
      })
      .sort((a, b) =>
        sortDesc
          ? new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
          : new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
      );
  }, [calls, search, direction, dispositionFilter, agentFilter, tagFilter, sortDesc]);

  const stats = useMemo(() => {
    const total = filtered.length;
    const connected = filtered.filter((c) => !failureDispositions.has(c.disposition)).length;
    const missed = filtered.filter((c) => c.disposition === "no_answer").length;
    return { total, connected, missed };
  }, [filtered]);

  // Filtering/sorting down to a smaller result set must never strand the user on a now-empty page.
  useEffect(() => {
    setPage(1);
  }, [search, direction, dispositionFilter, agentFilter, tagFilter, sortDesc, dateRange]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  function goToPage(next: number) {
    setPage(Math.min(Math.max(1, next), pageCount));
  }

  function pageNumbersToShow(): (number | "...")[] {
    const nums: number[] = [];
    const add = (n: number) => {
      if (!nums.includes(n)) nums.push(n);
    };
    add(1);
    for (let n = currentPage - 1; n <= currentPage + 1; n++) {
      if (n > 1 && n < pageCount) add(n);
    }
    if (pageCount > 1) add(pageCount);
    const withGaps: (number | "...")[] = [];
    let prev = 0;
    for (const n of nums) {
      if (prev && n - prev > 1) withGaps.push("...");
      withGaps.push(n);
      prev = n;
    }
    return withGaps;
  }

  return (
    <>
      <TopBar title={t("calls.page.title", "Calls")} />

      {/* Toolbar row */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink/10 bg-white px-6 py-3 dark:border-white/10 dark:bg-[#0D111C]">
        <div className="ml-auto flex items-center gap-2">
          <ToolbarButton variant="primary" onClick={() => setUploadOpen(true)}>
            <UploadCloud size={14} /> {t("calls.page.bulkCallCsv", "Bulk Call from CSV")}
          </ToolbarButton>
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
              <Download size={14} /> {downloading ? t("common.saving", "Saving…") : t("calls.page.download", "Download")}
            </summary>
            <div className="absolute right-0 top-full z-20 mt-2 w-56 rounded-xl border border-ink/10 bg-white p-2 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
              <button
                onClick={(e) => {
                  handleExport(true);
                  (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
                }}
                className="flex w-full items-center rounded-lg px-2 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
              >
                {t("calls.page.downloadConnectedOnly", "Connected calls only")}
              </button>
              <button
                onClick={(e) => {
                  handleExport(false);
                  (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
                }}
                className="flex w-full items-center rounded-lg px-2 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
              >
                {t("calls.page.downloadAll", "All calls")}
              </button>
            </div>
          </details>
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
              <Columns3 size={14} /> {t("calls.page.columns", `Columns (${visibleColumns.length}/${allColumns.length})`)}
            </summary>
            <div className="absolute right-0 top-full z-20 mt-2 w-52 rounded-xl border border-ink/10 bg-white p-2 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
              {allColumns.map((col) => (
                <label
                  key={col.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                >
                  <input
                    type="checkbox"
                    checked={isColVisible(col.key)}
                    onChange={() => toggleColumn(col.key)}
                    className="h-3.5 w-3.5 rounded accent-accent-blue-500"
                  />
                  {col.label}
                </label>
              ))}
            </div>
          </details>
          <ToolbarButton variant={paused ? "danger" : "secondary"} onClick={() => setPaused((p) => !p)}>
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? t("calls.page.resumeOutbound", "Resume Outbound") : t("calls.page.pauseOutbound", "Pause Outbound")}
          </ToolbarButton>
        </div>
      </div>

      {/* Search / direction / date / agents row */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink/10 bg-white px-6 py-3 dark:border-white/10 dark:bg-[#0D111C]">
        <ToolbarSearch
          value={search}
          onChange={setSearch}
          placeholder={t("calls.page.searchPlaceholder", "By contact name or phone.")}
          className="w-72"
        />
        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value as "all" | "inbound" | "outbound")}
          className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
        >
          <option value="all">{t("calls.page.all", "All")}</option>
          <option value="inbound">{t("calls.history.direction.inbound", "inbound")}</option>
          <option value="outbound">{t("calls.history.direction.outbound", "outbound")}</option>
        </select>
        <details className="relative">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
            <Calendar size={14} />
            {fmtRangeLabel(dateRange)}
          </summary>
          <div className="absolute left-0 top-full z-20 mt-2 w-64 rounded-xl border border-ink/10 bg-white p-2 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
            {dateRangePresets.map((preset) => (
              <button
                key={preset.key}
                onClick={(e) => {
                  setDateRange(preset.key);
                  (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink/5 dark:hover:bg-white/5",
                  dateRange === preset.key ? "font-semibold text-ink dark:text-ink-dark" : "text-ink-muted dark:text-ink-dark-muted"
                )}
              >
                {dateRange === preset.key && <Check size={13} className="text-accent-blue-500" />}
                {fmtRangeLabel(preset.key)}
              </button>
            ))}
          </div>
        </details>
        <MultiSelectPopover
          label={t("calls.page.agents", "Agents")}
          selected={agentFilter}
          options={agentNames}
          onToggle={(v) => setAgentFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
          onClear={() => setAgentFilter([])}
        />
      </div>

      {/* Sort / status / tags row */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink/10 bg-white px-6 py-3 dark:border-white/10 dark:bg-[#0D111C]">
        <ToolbarButton variant="secondary" onClick={() => setSortDesc((s) => !s)}>
          {sortDesc ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
          {sortDesc ? t("calls.page.allCallsNewest", "Newest First") : t("calls.page.allCallsOldest", "Oldest First")}
        </ToolbarButton>

        <MultiSelectPopover
          label={t("calls.page.status", "Status")}
          selected={dispositionFilter}
          options={statusOptions}
          onToggle={(v) => setDispositionFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
          onClear={() => setDispositionFilter([])}
        />

        <MultiSelectPopover
          label={t("calls.page.filterByTag", "Filter by tag...")}
          selected={tagFilter}
          options={tagOptions}
          onToggle={(v) => setTagFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
          onClear={() => setTagFilter([])}
        />

        {/* Stat strip */}
        <div className="ml-auto flex items-center gap-2 rounded-xl bg-ink/[0.03] px-4 py-2.5 text-sm font-medium text-ink dark:bg-white/[0.04] dark:text-ink-dark">
          <BarChart3 size={15} className="mr-1 text-ink-muted dark:text-ink-dark-muted" />
          <span>{stats.total} {t("calls.page.calls", "calls")}</span>
          <span className="flex items-center gap-1.5 text-ink-muted dark:text-ink-dark-muted">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {stats.connected} {t("calls.page.connected", "connected")}
          </span>
          <span className="flex items-center gap-1.5 text-ink-muted dark:text-ink-dark-muted">
            <span className="h-2 w-2 rounded-full bg-orange-500" />
            {stats.missed} {t("calls.page.missed", "missed")}
          </span>
        </div>
      </div>

      {paused && (
        <div className="flex shrink-0 items-center gap-2 bg-status-danger-bg px-6 py-2 text-sm font-medium text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger">
          <Pause size={14} /> {t("calls.page.pausedBanner", "Outbound dialing is paused — no new outbound calls will be placed.")}
        </div>
      )}

      <ContentRegion>
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("common.loading", "Loading…")}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <BarChart3 className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="font-medium text-ink dark:text-ink-dark">
              {calls.length === 0
                ? t("calls.page.noCallsYet", "No calls yet — real call history will appear here once outbound/inbound calling is live.")
                : t("calls.page.emptyState", "No calls match these filters.")}
            </p>
          </div>
        ) : (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              {isColVisible("contact") && <col className="w-[16%]" />}
              {isColVisible("agent") && <col className="w-[14%]" />}
              {isColVisible("status") && <col className="w-[10%]" />}
              {isColVisible("tags") && <col className="w-[7%]" />}
              {isColVisible("all") && <col className="w-[26%]" />}
              {isColVisible("duration") && <col className="w-[9%]" />}
              {isColVisible("analysis") && <col className="w-[10%]" />}
            </colgroup>
            <thead className="sticky top-0 z-10 bg-ink/[0.035] backdrop-blur dark:bg-white/[0.04]">
              <tr className="border-b border-ink/10 text-left text-sm font-semibold text-ink dark:border-white/10 dark:text-ink-dark">
                {isColVisible("contact") && <th className="px-6 py-3.5">{t("calls.page.columns.contact", "Contact")}</th>}
                {isColVisible("agent") && <th className="px-3 py-3.5">{t("calls.page.columns.agent", "Agent")}</th>}
                {isColVisible("status") && <th className="px-3 py-3.5">{t("calls.page.columns.status", "Status")}</th>}
                {isColVisible("tags") && <th className="px-3 py-3.5">{t("calls.page.columns.tags", "Tags")}</th>}
                {isColVisible("all") && (
                  <th className="px-3 py-3.5">
                    <button onClick={() => setSortDesc((s) => !s)} className="flex items-center gap-1.5 hover:text-accent-blue-600 dark:hover:text-accent-blue-400">
                      {t("calls.page.columns.all", "All")}
                      {sortDesc ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
                    </button>
                  </th>
                )}
                {isColVisible("duration") && <th className="px-3 py-3.5">{t("calls.page.columns.duration", "Duration")}</th>}
                {isColVisible("analysis") && <th className="px-6 py-3.5">{t("calls.page.columns.analysis", "Analysis")}</th>}
              </tr>
            </thead>
            <tbody>
              {pageItems.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-blue-50/50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  {isColVisible("contact") && (
                    <td className="truncate px-6 py-3.5">
                      <div className="flex items-start gap-2">
                        <CornerLeftDown size={15} className="mt-0.5 shrink-0 text-accent-blue-500" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink dark:text-ink-dark">{c.contactName ?? "—"}</p>
                          <p className="truncate text-sm text-accent-blue-600 dark:text-accent-blue-400">{c.contactPhone ?? ""}</p>
                        </div>
                      </div>
                    </td>
                  )}
                  {isColVisible("agent") && (
                    <td className="truncate px-3 py-3.5 text-ink-muted dark:text-ink-dark-muted">{c.agentName ?? "—"}</td>
                  )}
                  {isColVisible("status") && (
                    <td className="px-3 py-3.5">
                      <CallStatusPill disposition={c.disposition} />
                    </td>
                  )}
                  {isColVisible("tags") && (
                    <td className="px-3 py-3.5 text-ink-muted dark:text-ink-dark-muted">
                      {c.breachTags.length > 0 ? c.breachTags.length : ""}
                    </td>
                  )}
                  {isColVisible("all") && (
                    <td className="whitespace-nowrap px-3 py-3.5">
                      <span className="text-ink dark:text-ink-dark">{t("calls.page.started", "Started:")}</span>{" "}
                      <span className="font-semibold text-ink dark:text-ink-dark">{fmtTime(c.startedAt)}</span>{" "}
                      <span className="text-accent-blue-500">{fmtOrdinalDate(c.startedAt)}</span>
                    </td>
                  )}
                  {isColVisible("duration") && (
                    <td className="px-3 py-3.5 text-ink-muted dark:text-ink-dark-muted">{fmtClock(c.durationSec ?? 0)}</td>
                  )}
                  {isColVisible("analysis") && (
                    <td className="px-6 py-3.5" onClick={(e) => e.stopPropagation()}>
                      {c.hasTranscript ? (
                        <button
                          onClick={() => setSelected(c)}
                          className="rounded-lg bg-ink/5 px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink dark:bg-white/10 dark:text-ink-dark-muted dark:hover:text-ink-dark"
                        >
                          {t("calls.page.sessionSummary", "Session Summary")}
                        </button>
                      ) : null}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ContentRegion>

      {filtered.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-ink/10 bg-white px-6 py-3 text-sm dark:border-white/10 dark:bg-[#0D111C]">
          <p className="text-ink-muted dark:text-ink-dark-muted">
            {t(
              "calls.page.showingRange",
              `Showing ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filtered.length)} of ${filtered.length} calls`
            )}
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage === 1}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 dark:text-ink-dark-muted dark:hover:bg-white/5 dark:hover:text-ink-dark"
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </button>
            {pageNumbersToShow().map((n, i) =>
              n === "..." ? (
                <span key={`gap-${i}`} className="px-1.5 text-ink-muted dark:text-ink-dark-muted">
                  …
                </span>
              ) : (
                <button
                  key={n}
                  onClick={() => goToPage(n)}
                  className={cn(
                    "min-w-[28px] rounded-lg px-2 py-1 text-center font-medium",
                    n === currentPage
                      ? "bg-accent-blue-500 text-white"
                      : "text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/5 dark:hover:text-ink-dark"
                  )}
                >
                  {n}
                </button>
              )
            )}
            <button
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage === pageCount}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 dark:text-ink-dark-muted dark:hover:bg-white/5 dark:hover:text-ink-dark"
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="flex items-center gap-2 text-ink-muted dark:text-ink-dark-muted">
            <label htmlFor="calls-go-to-page">{t("calls.page.goToPage", "Go to page")}</label>
            <input
              id="calls-go-to-page"
              type="number"
              min={1}
              max={pageCount}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") goToPage(Number(pageInput) || 1);
              }}
              onBlur={() => goToPage(Number(pageInput) || 1)}
              className="w-16 rounded-lg bg-base px-2 py-1 text-center text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
            <span>{t("calls.page.ofPages", `of ${pageCount}`)}</span>
          </div>
        </div>
      )}

      <CallDetailDrawer call={selected} onClose={() => setSelected(null)} onUpdated={(next) => setCalls((prev) => prev.map((c) => (c.id === next.id ? next : c)))} />
      <BulkCallFromCsvModal
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setRefreshKey((k) => k + 1);
        }}
      />
    </>
  );
}

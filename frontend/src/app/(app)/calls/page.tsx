"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUp,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Download,
  EllipsisVertical,
  Eye,
  Filter,
  Pause,
  Phone,
  PhoneCall,
  PhoneMissed,
  Play,
  Search,
  UploadCloud,
  Ban,
  XCircle,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { CallDetailDrawer } from "@/features/calls/components/call-detail-drawer";
import { BulkCallFromCsvModal } from "@/features/calls/components/bulk-call-from-csv-modal";
import {
  GlassMultiSelect,
  MenuItem,
  PopoverMenu,
  StatCard,
  headerButtonCls,
  headerPrimaryButtonCls,
} from "@/features/calls/components/calls-glass";
import { GlassSelect } from "@/features/telephony/components/telephony-ui";
import { DateRangeFilter, dateFilterToParams, type DateFilterValue } from "@/components/ui/date-range-filter";
import { fmtTime, fmtOrdinalDate } from "@mock/calls/calls";
import { listCalls, exportCallsCsv, forceEndCall, type CallRecord } from "@/features/calls/api/calls";
import { cancelScheduledCall, cancelAllScheduledCalls } from "@/features/calls/api/scheduled-calls";
import { useT } from "@/lib/i18n/language-provider";
import { useAccess } from "@/lib/auth/use-access";
import { cn } from "@/lib/utils";
import { PageLoader } from "@/components/ui/loader";

const dateRangePresets: { key: number | null; label: string }[] = [
  { key: 1, label: "Today" },
  { key: 7, label: "Last 7 days" },
  { key: 30, label: "Last 30 days" },
  { key: 90, label: "Last 90 days" },
  { key: null, label: "All Time" },
];

const PAGE_SIZE = 20;
const SPARK_BUCKETS = 16;

// The real dispositions this app's backend ever writes to Call.disposition (app/livekit/call_finalizer.py,
// app/services/call_guard.py, app/routers/*.py) — "failed" and "no_answer" are the two terminal
// outcomes that mean the call didn't connect; everything else (completed, in_progress, or any
// other value a QA edit sets via the breach-tag drawer) reads as a normal/success pill.
const failureDispositions = new Set<string>(["failed", "no_answer"]);

function fmtClock(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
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

function initials(name: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const allColumns = [
  { key: "contact", label: "Contact", width: "minmax(0,1.7fr)" },
  { key: "agent", label: "Agent", width: "minmax(0,1.4fr)" },
  { key: "status", label: "Status", width: "minmax(0,1fr)" },
  { key: "tags", label: "Tags", width: "minmax(0,0.9fr)" },
  { key: "all", label: "Started At", width: "minmax(0,1fr)" },
  { key: "duration", label: "Duration", width: "minmax(0,0.8fr)" },
  { key: "analysis", label: "Analysis", width: "minmax(0,1.2fr)" },
] as const;

type ColumnKey = (typeof allColumns)[number]["key"];

function CallStatusPill({ disposition }: { disposition: string }) {
  const failed = failureDispositions.has(disposition);
  const scheduled = disposition === "scheduled";
  const Icon = scheduled ? Clock : failed ? XCircle : CheckCircle2;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold",
        scheduled
          ? "bg-ink/5 text-ink-muted"
          : failed
            ? "bg-[#ef4444]/10 text-[#dc2626]"
            : "bg-status-success-bg text-status-success-text"
      )}
    >
      <Icon size={13} />
      {disposition}
    </span>
  );
}

/** Calls bucketed over the span they cover, as the series behind each stat card's sparkline. */
function bucketSeries(calls: CallRecord[], valueOf: (bucket: CallRecord[]) => number): number[] {
  if (calls.length === 0) return Array(SPARK_BUCKETS).fill(0);
  const times = calls.map((c) => new Date(c.startedAt).getTime());
  const min = Math.min(...times);
  const span = Math.max(...times) - min || 1;
  const buckets: CallRecord[][] = Array.from({ length: SPARK_BUCKETS }, () => []);
  calls.forEach((c, i) => buckets[Math.min(SPARK_BUCKETS - 1, Math.floor(((times[i] - min) / span) * SPARK_BUCKETS))].push(c));
  return buckets.map((b) => (b.length ? valueOf(b) : 0));
}

export default function CallsPage() {
  const t = useT();
  const { canView, canEdit } = useAccess();
  // Ending a live call needs Edit on the call list; queueing, rejecting and cancelling scheduled calls needs Edit on bulk and scheduled.
  const canEndCalls = canEdit("call_history.calls");
  const canManageScheduled = canEdit("call_history.bulk_and_scheduled");
  const [paused, setPaused] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState("all");
  const [dispositionFilter, setDispositionFilter] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [agentFilter, setAgentFilter] = useState<string[]>([]);
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({ mode: "preset", days: 7 });
  const [sortDesc, setSortDesc] = useState(true);
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(allColumns.map((c) => c.key));
  const [selected, setSelected] = useState<CallRecord | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [confirmingCancelAll, setConfirmingCancelAll] = useState(false);
  const [cancellingAll, setCancellingAll] = useState(false);

  // Calls are tagged with the request they answer, so a stale response can never be shown as current
  // and "loading" is simply "we don't have this request's answer yet".
  const fetchKey = JSON.stringify([dateFilterToParams(dateFilter), refreshKey]);
  const [result, setResult] = useState<{ key: string; calls: CallRecord[] } | null>(null);
  const loading = result?.key !== fetchKey;
  const calls = useMemo(() => result?.calls ?? [], [result]);

  useEffect(() => {
    let cancelled = false;
    listCalls({ ...dateFilterToParams(dateFilter), sort: "desc" })
      .then((res) => !cancelled && setResult({ key: fetchKey, calls: res.calls }))
      .catch(() => !cancelled && setResult({ key: fetchKey, calls: [] }));
    return () => {
      cancelled = true;
    };
    // fetchKey already encodes dateFilter + refreshKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey]);

  async function handleExport(connectedOnly: boolean) {
    setDownloading(true);
    try {
      await exportCallsCsv(connectedOnly, dateFilterToParams(dateFilter));
    } catch {
      // Silent — the download simply won't start; nothing state-worthy to show for a failed export.
    } finally {
      setDownloading(false);
    }
  }

  const hasScheduledCalls = useMemo(() => calls.some((c) => c.disposition === "scheduled"), [calls]);

  // Checkbox selection for bulk Reject/Force-End — only "scheduled" (not yet dialed, safe to
  // reject) and "in_progress" (may be a real live call — see isStale) rows are ever selectable;
  // a completed/failed call already happened and has nothing to cancel.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmingBulk, setConfirmingBulk] = useState(false);
  const [bulkActing, setBulkActing] = useState(false);
  const isCancellable = (c: CallRecord) =>
    (c.disposition === "scheduled" && canManageScheduled) || (c.disposition === "in_progress" && canEndCalls);

  async function handleCancelAll() {
    setCancellingAll(true);
    try {
      await cancelAllScheduledCalls();
      setConfirmingCancelAll(false);
      setRefreshKey((k) => k + 1);
    } catch {
      // Left visible on failure so the user can retry rather than wondering if it worked.
    } finally {
      setCancellingAll(false);
    }
  }

  const agentNames = useMemo(() => Array.from(new Set(calls.map((c) => c.agentName).filter((n): n is string => !!n))), [calls]);
  // Both derived from the real fetched calls (not any fixed/sample list) so the filter options
  // always match whatever this account's actual data contains.
  const statusOptions = useMemo(() => Array.from(new Set(calls.map((c) => c.disposition).filter(Boolean))), [calls]);
  const tagOptions = useMemo(() => Array.from(new Set(calls.flatMap((c) => c.breachTags))), [calls]);

  const isColVisible = (key: ColumnKey) => visibleColumns.includes(key);
  const toggleColumn = (key: ColumnKey) =>
    setVisibleColumns((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const toggleIn = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (v: string) =>
    setter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return calls
      .filter((c) => {
        if (direction !== "all" && c.direction !== direction) return false;
        if (dispositionFilter.length && !dispositionFilter.includes(c.disposition)) return false;
        if (agentFilter.length && (!c.agentName || !agentFilter.includes(c.agentName))) return false;
        if (tagFilter.length && !c.breachTags.some((tag) => tagFilter.includes(tag))) return false;
        if (q && !(c.contactName ?? "").toLowerCase().includes(q) && !(c.contactPhone ?? "").includes(search.trim()) && !(c.agentName ?? "").toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (sortDesc ? 1 : -1) * (new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()));
  }, [calls, search, direction, dispositionFilter, agentFilter, tagFilter, sortDesc]);

  const stats = useMemo(() => {
    // "Queued/scheduled" rows aren't calls yet (nothing has been dialed) — excluded from these
    // counts, even though they still render as rows in the table below.
    const attempted = filtered.filter((c) => c.disposition !== "scheduled");
    const connectedCalls = attempted.filter((c) => !failureDispositions.has(c.disposition));
    const timed = connectedCalls.filter((c) => (c.durationSec ?? 0) > 0);
    const avgOf = (cs: CallRecord[]) => {
      const withTime = cs.filter((c) => (c.durationSec ?? 0) > 0);
      return withTime.length ? withTime.reduce((s, c) => s + (c.durationSec ?? 0), 0) / withTime.length : 0;
    };
    return {
      total: attempted.length,
      connected: connectedCalls.length,
      missed: attempted.filter((c) => c.disposition === "no_answer").length,
      avgDuration: avgOf(timed),
      totalSeries: bucketSeries(attempted, (b) => b.length),
      connectedSeries: bucketSeries(connectedCalls, (b) => b.length),
      missedSeries: bucketSeries(attempted.filter((c) => c.disposition === "no_answer"), (b) => b.length),
      durationSeries: bucketSeries(timed, avgOf),
    };
  }, [filtered]);

  // Pagination: the stored page belongs to the filter set it was chosen under; once any filter
  // changes we fall back to page 1 without needing an effect to reset it.
  const filterSig = JSON.stringify([search, direction, dispositionFilter, agentFilter, tagFilter, sortDesc, fetchKey]);
  const [pageState, setPageState] = useState({ sig: filterSig, page: 1 });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(pageState.sig === filterSig ? pageState.page : 1, pageCount);
  const goToPage = (next: number) => setPageState({ sig: filterSig, page: Math.min(Math.max(1, next), pageCount) });
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const cancellableOnPage = pageItems.filter(isCancellable);
  const allOnPageSelected = cancellableOnPage.length > 0 && cancellableOnPage.every((c) => selectedIds.has(c.id));

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllOnPage() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        cancellableOnPage.forEach((c) => next.delete(c.id));
      } else {
        cancellableOnPage.forEach((c) => next.add(c.id));
      }
      return next;
    });
  }

  async function handleBulkAction() {
    setBulkActing(true);
    const targets = calls.filter((c) => selectedIds.has(c.id));
    await Promise.allSettled(
      targets.map((c) => (c.disposition === "scheduled" ? cancelScheduledCall(c.id) : forceEndCall(c.id)))
    );
    setBulkActing(false);
    setConfirmingBulk(false);
    setSelectedIds(new Set());
    setRefreshKey((k) => k + 1);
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

  const gridCols = ["32px", ...allColumns.filter((c) => isColVisible(c.key)).map((c) => c.width), "44px"].join(" ");

  return (
    <div className="flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto">
      <TopBar
        title={t("calls.page.title", "Call History")}
        subtitle={t("calls.page.subtitle", "View, analyze, and manage all inbound and outbound calls across your agents.")}
        icon={<Phone size={24} />}
        actions={
          <>
            {canManageScheduled && (
              <button type="button" onClick={() => setUploadOpen(true)} className={headerPrimaryButtonCls}>
                <UploadCloud size={15} /> {t("calls.page.bulkCallCsv", "Bulk Call from CSV")}
              </button>
            )}
            {hasScheduledCalls && canManageScheduled && (
              <div className="relative max-sm:static">
                <button
                  type="button"
                  onClick={() => setConfirmingCancelAll(true)}
                  disabled={cancellingAll}
                  className={cn(headerButtonCls, "border-status-danger/40 text-status-danger-text")}
                >
                  <Ban size={15} /> {t("calls.page.cancelAllScheduled", "Cancel All Scheduled")}
                </button>
                {confirmingCancelAll && (
                  <div className="absolute right-0 top-full z-50 mt-1.5 w-72 rounded-[14px] max-sm:left-3 max-sm:right-3 max-sm:w-auto border border-white bg-white/95 p-3 shadow-glass-lg backdrop-blur-2xl">
                    <p className="text-[13px] text-ink">
                      {t(
                        "calls.page.cancelAllScheduledWarning",
                        "This cancels every currently queued call across the whole account, not just what's visible in this view. This cannot be undone."
                      )}
                    </p>
                    <div className="mt-2.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmingCancelAll(false)}
                        disabled={cancellingAll}
                        className="rounded-lg px-2.5 py-1.5 text-[12.5px] text-ink-muted hover:bg-ink/5 max-sm:min-h-10"
                      >
                        {t("common.cancel", "Cancel")}
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelAll}
                        disabled={cancellingAll}
                        className="rounded-lg bg-status-danger px-2.5 py-1.5 max-sm:min-h-10 text-[12.5px] font-medium text-white hover:opacity-90"
                      >
                        {cancellingAll ? t("common.saving", "Saving…") : t("calls.page.confirmCancelAll", "Cancel All")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {canView("call_history.export") && (
              <PopoverMenu
                align="right"
                panelClassName="w-56"
                trigger={({ toggle }) => (
                  <button type="button" onClick={toggle} disabled={downloading} className={headerButtonCls}>
                    <Download size={15} /> {downloading ? t("common.saving", "Saving…") : t("calls.page.download", "Download")}
                  </button>
                )}
              >
                {(close) => (
                  <>
                    <MenuItem
                      onClick={() => {
                        handleExport(true);
                        close();
                      }}
                    >
                      {t("calls.page.downloadConnectedOnly", "Connected calls only")}
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        handleExport(false);
                        close();
                      }}
                    >
                      {t("calls.page.downloadAll", "All calls")}
                    </MenuItem>
                  </>
                )}
              </PopoverMenu>
            )}
            <PopoverMenu
              align="right"
              panelClassName="w-52"
              trigger={({ toggle }) => (
                <button type="button" onClick={toggle} className={headerButtonCls}>
                  <Columns3 size={15} /> {t("calls.page.columnsLabel", "Columns")} ({visibleColumns.length}/{allColumns.length})
                </button>
              )}
            >
              {() =>
                allColumns.map((col) => (
                  <label
                    key={col.key}
                    className="flex cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13px] text-ink transition-colors hover:bg-accent-violet-500/10"
                  >
                    <input type="checkbox" checked={isColVisible(col.key)} onChange={() => toggleColumn(col.key)} className="h-3.5 w-3.5 rounded accent-accent-blue-500" />
                    {t(`calls.page.columns.${col.key}`, col.label)}
                  </label>
                ))
              }
            </PopoverMenu>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className={cn(
                headerButtonCls,
                paused && "border-[#ef4444]/55 text-[#dc2626]"
              )}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
              {paused ? t("calls.page.resumeOutbound", "Resume Outbound") : t("calls.page.pauseOutbound", "Pause Outbound")}
            </button>
          </>
        }
      />

      {paused && (
        <div className="mx-4 mt-4 flex shrink-0 items-center gap-2 rounded-[14px] border border-[#ef4444]/30 bg-[#ef4444]/10 px-4 py-2.5 text-[13.5px] font-medium text-[#dc2626]">
          <Pause size={15} className="shrink-0" /> {t("calls.page.pausedBanner", "Outbound dialing is paused — no new outbound calls will be placed.")}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 max-lg:flex-none max-sm:gap-3 max-sm:p-3">
        {/* ---- stat cards ---- */}
        <div className="grid shrink-0 grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard icon={PhoneCall} tone="blue" value={String(stats.total)} label={t("calls.page.totalCalls", "Total Calls")} series={stats.totalSeries} />
          <StatCard icon={Phone} tone="green" value={String(stats.connected)} label={t("calls.page.connectedLabel", "Connected")} series={stats.connectedSeries} />
          <StatCard icon={PhoneMissed} tone="red" value={String(stats.missed)} label={t("calls.page.missedLabel", "Missed")} series={stats.missedSeries} />
          <StatCard icon={Clock} tone="violet" value={fmtClock(stats.avgDuration)} label={t("calls.page.avgDuration", "Avg. Duration")} series={stats.durationSeries} />
        </div>

        {/* ---- filters ---- */}
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="glass-pill flex h-11 min-w-[260px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow max-sm:min-w-0 max-sm:basis-[calc(100%-3.5rem)] focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("calls.page.searchPlaceholder", "Search by contact name, phone number, or agent...")}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>
          <GlassMultiSelect
            iconOnly
            icon={Filter}
            label={t("calls.page.filterByTag", "Filter by tag")}
            selected={tagFilter}
            options={tagOptions}
            onToggle={toggleIn(setTagFilter)}
            onClear={() => setTagFilter([])}
          />
          <GlassSelect
            ariaLabel={t("calls.page.direction", "Direction")}
            value={direction}
            onChange={setDirection}
            className="w-[160px] max-sm:w-auto max-sm:flex-1 max-sm:basis-[calc(50%-0.375rem)]"
            options={[
              { value: "all", label: t("calls.page.allCalls", "All Calls") },
              { value: "inbound", label: t("calls.history.direction.inbound", "Inbound") },
              { value: "outbound", label: t("calls.history.direction.outbound", "Outbound") },
            ]}
          />
          <div className="max-sm:w-full">
            <DateRangeFilter glass presets={dateRangePresets} value={dateFilter} onChange={setDateFilter} formatPresetLabel={fmtRangeLabel} />
          </div>
          <GlassMultiSelect
            icon={Bot}
            className="w-[170px] max-sm:w-auto max-sm:flex-1 max-sm:basis-[calc(50%-0.375rem)]"
            label={t("calls.page.agents", "Agents")}
            allLabel={t("calls.page.allAgents", "All Agents")}
            selected={agentFilter}
            options={agentNames}
            onToggle={toggleIn(setAgentFilter)}
            onClear={() => setAgentFilter([])}
          />
          <GlassMultiSelect
            icon={CheckCircle2}
            className="w-[170px] max-sm:w-auto max-sm:flex-1 max-sm:basis-[calc(50%-0.375rem)]"
            label={t("calls.page.status", "Status")}
            allLabel={t("calls.page.allStatus", "All Status")}
            selected={dispositionFilter}
            options={statusOptions}
            onToggle={toggleIn(setDispositionFilter)}
            onClear={() => setDispositionFilter([])}
          />
        </div>

        {selectedIds.size > 0 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[14px] border border-status-danger/30 bg-status-danger-bg px-4 py-2.5">
            <span className="text-[13px] font-medium text-status-danger-text">
              {t("calls.page.selectedCount", "{n} selected").replace("{n}", String(selectedIds.size))}
            </span>
            <div className="flex items-center gap-2 max-sm:flex-wrap">
              {!confirmingBulk ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="rounded-lg px-2.5 py-1.5 text-[12.5px] text-ink-muted hover:bg-ink/5 max-sm:min-h-10"
                  >
                    {t("common.clear", "Clear")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingBulk(true)}
                    className="rounded-lg bg-status-danger px-3 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90 max-sm:min-h-10"
                  >
                    {t("calls.page.rejectSelected", "Reject / End Selected")}
                  </button>
                </>
              ) : (
                <>
                  <span className="text-[12.5px] text-status-danger-text">
                    {t(
                      "calls.page.rejectSelectedWarning",
                      "Any selected in-progress call may be real and live — this will really end it. Continue?"
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmingBulk(false)}
                    disabled={bulkActing}
                    className="rounded-lg px-2.5 py-1.5 text-[12.5px] text-ink-muted hover:bg-ink/5 max-sm:min-h-10"
                  >
                    {t("common.cancel", "Cancel")}
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkAction}
                    disabled={bulkActing}
                    className="rounded-lg bg-status-danger px-3 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90 max-sm:min-h-10"
                  >
                    {bulkActing ? t("common.saving", "Saving…") : t("calls.page.confirmRejectSelected", "Yes, Reject / End")}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* ---- table ---- */}
        <section className="glass-card flex min-h-0 flex-1 flex-col overflow-hidden max-lg:min-h-[220px]">
          {loading ? (
            <PageLoader label={t("common.loading", "Loading…")} />
          ) : filtered.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
              <PhoneCall className="text-ink-muted" size={28} />
              <p className="max-w-md font-medium text-ink">
                {calls.length === 0
                  ? t("calls.page.noCallsYet", "No calls yet — real call history will appear here once outbound/inbound calling is live.")
                  : t("calls.page.emptyState", "No calls match these filters.")}
              </p>
            </div>
          ) : (
            <>
              <div
                className="flex shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-4 py-1.5 text-[13px] font-bold text-[#345746] md:grid md:px-5 md:py-3.5 md:[grid-template-columns:var(--calls-cols)]"
                style={{ "--calls-cols": gridCols } as React.CSSProperties}
              >
                {canEndCalls || canManageScheduled ? (
                  <label className="flex h-10 w-8 shrink-0 items-center justify-center md:contents">
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      onChange={toggleAllOnPage}
                      disabled={cancellableOnPage.length === 0}
                      aria-label={t("calls.page.selectAll", "Select all cancellable calls on this page")}
                      className="h-3.5 w-3.5 rounded accent-accent-blue-500 disabled:opacity-30 max-md:h-5 max-md:w-5"
                      onClick={(e) => e.stopPropagation()}
                    />
                  </label>
                ) : (
                  <span className="max-md:hidden" />
                )}
                {allColumns
                  .filter((c) => isColVisible(c.key))
                  .map((c) =>
                    c.key === "all" ? (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => setSortDesc((s) => !s)}
                        className="flex items-center gap-1.5 text-left hover:text-accent-violet-600 max-md:ml-auto max-md:min-h-10"
                      >
                        {t("calls.page.columns.all", c.label)}
                        {sortDesc ? <ChevronDown size={15} /> : <ArrowUp size={15} />}
                      </button>
                    ) : (
                      <span key={c.key} className="max-md:hidden">{t(`calls.page.columns.${c.key}`, c.label)}</span>
                    )
                  )}
                <span className="text-right max-md:hidden">{t("calls.page.columns.actions", "Actions")}</span>
              </div>

              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
                {pageItems.map((c) => {
                  const inbound = c.direction === "inbound";
                  const DirIcon = inbound ? ArrowDownLeft : ArrowUpRight;
                  return (
                    <div
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelected(c)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          setSelected(c);
                        }
                      }}
                      className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 border-b border-accent-violet-500/[0.07] px-4 py-2.5 transition-colors last:border-b-0 hover:bg-white/55 md:grid md:gap-3 md:px-5 md:py-3 md:[grid-template-columns:var(--calls-cols)]"
                      style={{ "--calls-cols": gridCols } as React.CSSProperties}
                    >
                      {isCancellable(c) ? (
                        <label className="flex h-10 w-8 shrink-0 items-center justify-center md:contents" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selectedIds.has(c.id)}
                            onChange={() => toggleOne(c.id)}
                            aria-label={t("calls.page.selectRow", "Select this call")}
                            className="h-3.5 w-3.5 rounded accent-accent-blue-500 max-md:h-5 max-md:w-5"
                            onClick={(e) => e.stopPropagation()}
                          />
                        </label>
                      ) : (
                        <span className={cn("max-md:w-8 max-md:shrink-0", !(canEndCalls || canManageScheduled) && "max-md:hidden")} />
                      )}
                      {isColVisible("contact") && (
                        <div className="flex min-w-0 items-center gap-3 max-sm:gap-2 max-md:flex-1">
                          <span
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] max-sm:h-7 max-sm:w-7",
                              inbound
                                ? "bg-accent-blue-500/10 text-accent-blue-600"
                                : "bg-status-success-bg text-status-success-text"
                            )}
                            title={inbound ? t("calls.history.direction.inbound", "Inbound") : t("calls.history.direction.outbound", "Outbound")}
                          >
                            <DirIcon size={16} />
                          </span>
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-blue-500/10 text-[13px] font-bold text-accent-blue-600 max-sm:h-9 max-sm:w-9">
                            {initials(c.contactName) || <Phone size={15} />}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[14px] font-bold text-ink">{c.contactName ?? "—"}</p>
                            <p className="truncate text-[12.5px] text-ink-muted">{c.contactPhone ?? ""}</p>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-md:order-2 max-md:basis-full md:contents">
                      {isColVisible("agent") && (
                        <div className="flex min-w-0 max-w-full items-center gap-3">
                          <span className="glass-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-accent-violet-600 max-md:hidden">
                            <Bot size={17} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-semibold text-ink">{c.agentName ?? "—"}</p>
                            <p className="text-[12px] capitalize text-ink-muted">{c.direction}</p>
                          </div>
                        </div>
                      )}

                      {isColVisible("status") && (
                        <div className="flex items-center gap-1.5">
                          <CallStatusPill disposition={c.disposition} />
                          {c.isStale && (
                            <span
                              title={t(
                                "calls.page.staleHint",
                                "Past the system's stale-call threshold — likely safe to force-end."
                              )}
                              className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-medium text-ink-muted"
                            >
                              {t("calls.page.staleLabel", "Stale")}
                            </span>
                          )}
                        </div>
                      )}

                      {isColVisible("tags") && (
                        <div className="flex min-w-0 items-center gap-1.5">
                          {c.breachTags.length > 0 && (
                            <>
                              <span className="max-w-full truncate rounded-full border border-accent-violet-500/20 bg-accent-violet-500/10 px-2.5 py-1 text-[12px] font-medium text-ink-muted" title={c.breachTags.join(", ")}>
                                {c.breachTags[0]}
                              </span>
                              {c.breachTags.length > 1 && <span className="shrink-0 text-[12px] font-semibold text-ink-muted">+{c.breachTags.length - 1}</span>}
                            </>
                          )}
                        </div>
                      )}

                      {isColVisible("all") && (
                        <div className="whitespace-nowrap">
                          <p className="text-[14px] font-semibold text-ink">{fmtTime(c.startedAt)}</p>
                          <p className="text-[12.5px] text-ink-muted">
                            {c.disposition === "scheduled" && <span>{t("calls.page.queuedFor", "Queued for:")} </span>}
                            {fmtOrdinalDate(c.startedAt)}
                          </p>
                        </div>
                      )}

                      {isColVisible("duration") && (
                        <div className="flex items-center gap-2 text-[13.5px] text-ink-muted">
                          <Clock size={15} /> {fmtClock(c.durationSec ?? 0)}
                        </div>
                      )}

                      {isColVisible("analysis") && (
                        <div className="flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
                          {c.hasRecording && (
                            <button
                              type="button"
                              onClick={() => setSelected(c)}
                              aria-label={t("calls.page.playRecording", "Play recording")}
                              title={t("calls.page.playRecording", "Play recording")}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-accent-violet-500/25 bg-white/80 text-accent-violet-600 max-md:h-10 max-md:w-10 shadow-[0_4px_10px_rgba(41,123,85,0.1)] transition-colors hover:bg-white"
                            >
                              <Play size={14} className="ml-0.5" fill="currentColor" />
                            </button>
                          )}
                          {c.hasTranscript && (
                            <button
                              type="button"
                              onClick={() => setSelected(c)}
                              className="rounded-full border border-accent-violet-500/20 bg-accent-violet-500/10 px-3 py-1 text-[12px] font-semibold text-accent-violet-600 transition-colors hover:bg-accent-violet-500/20 max-md:min-h-10"
                            >
                              {t("calls.page.sessionSummary", "Session Summary")}
                            </button>
                          )}
                        </div>
                      )}

                      </div>

                      <div className="flex justify-end max-md:order-1 max-md:ml-auto" onClick={(e) => e.stopPropagation()}>
                        <PopoverMenu
                          align="right"
                          panelClassName="w-44"
                          trigger={({ toggle }) => (
                            <button
                              type="button"
                              onClick={toggle}
                              aria-label={t("calls.page.rowActions", "Row actions")}
                              className="flex h-9 w-9 items-center justify-center rounded-[11px] text-[#345746] transition-colors hover:bg-white/70 max-md:h-10 max-md:w-10"
                            >
                              <EllipsisVertical size={17} />
                            </button>
                          )}
                        >
                          {(close) => (
                            <>
                              <MenuItem
                                onClick={() => {
                                  close();
                                  setSelected(c);
                                }}
                              >
                                <span className="flex items-center gap-2">
                                  <Eye size={14} /> {t("calls.page.viewDetails", "View details")}
                                </span>
                              </MenuItem>
                              {c.disposition === "scheduled" && canManageScheduled && (
                                <MenuItem
                                  onClick={() => {
                                    close();
                                    cancelScheduledCall(c.id)
                                      .then(() => setRefreshKey((k) => k + 1))
                                      .catch(() => {});
                                  }}
                                >
                                  <span className="flex items-center gap-2 text-status-danger-text">
                                    <Ban size={14} /> {t("calls.page.reject", "Reject")}
                                  </span>
                                </MenuItem>
                              )}
                              {c.disposition === "in_progress" && canEndCalls && (
                                <MenuItem
                                  onClick={() => {
                                    close();
                                    const warning = c.isStale
                                      ? t(
                                          "calls.page.forceEndStaleWarning",
                                          "This call looks stuck (already past the system's own stale-call threshold) — ending it should be safe."
                                        )
                                      : t(
                                          "calls.page.forceEndLiveWarning",
                                          "This call is still within its normal duration — it may be a real, ongoing call with a real person on the line. Ending it will really hang up."
                                        );
                                    if (!window.confirm(`${warning}\n\n${t("calls.page.forceEndConfirm", "End this call now?")}`)) return;
                                    forceEndCall(c.id)
                                      .then(() => setRefreshKey((k) => k + 1))
                                      .catch(() => {});
                                  }}
                                >
                                  <span className="flex items-center gap-2 text-status-danger-text">
                                    <Ban size={14} /> {t("calls.page.forceEndCall", "Force End Call")}
                                  </span>
                                </MenuItem>
                              )}
                            </>
                          )}
                        </PopoverMenu>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-accent-violet-500/10 px-5 py-3 text-[13px] max-sm:justify-center max-sm:px-4">
                <p className="text-ink-muted max-sm:w-full max-sm:text-center">
                  {t("calls.page.showing", "Showing")} {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} {t("calls.page.of", "of")} {filtered.length}{" "}
                  {t("calls.page.callsLower", "calls")}
                </p>
                <div className="flex items-center gap-1.5 max-sm:flex-wrap max-sm:justify-center">
                  <button
                    type="button"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage === 1}
                    aria-label={t("common.previous", "Previous page")}
                    className="flex h-9 w-9 items-center justify-center rounded-[11px] text-ink-muted transition-colors hover:bg-white/70 disabled:opacity-40 max-sm:h-10 max-sm:w-10"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  {pageNumbersToShow().map((n, i) =>
                    n === "..." ? (
                      <span key={`gap-${i}`} className="px-1 text-ink-muted">
                        …
                      </span>
                    ) : (
                      <button
                        key={n}
                        type="button"
                        onClick={() => goToPage(n)}
                        aria-current={n === currentPage ? "page" : undefined}
                        className={cn(
                          "flex h-9 min-w-9 items-center justify-center rounded-[11px] px-2 text-[13.5px] font-semibold transition-colors max-sm:h-10 max-sm:min-w-10",
                          n === currentPage
                            ? "border border-accent-violet-500/30 bg-accent-violet-500/10 text-accent-violet-600"
                            : "text-ink-muted hover:bg-white/70"
                        )}
                      >
                        {n}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage === pageCount}
                    aria-label={t("common.next", "Next page")}
                    className="flex h-9 w-9 items-center justify-center rounded-[11px] text-ink-muted transition-colors hover:bg-white/70 disabled:opacity-40 max-sm:h-10 max-sm:w-10"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
                <div className="flex items-center gap-2 text-ink-muted">
                  <label htmlFor="calls-go-to-page">{t("calls.page.goToPage", "Go to page")}</label>
                  <input
                    id="calls-go-to-page"
                    key={currentPage}
                    type="number"
                    min={1}
                    max={pageCount}
                    defaultValue={currentPage}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") goToPage(Number(e.currentTarget.value) || 1);
                    }}
                    onBlur={(e) => goToPage(Number(e.currentTarget.value) || 1)}
                    className="glass-pill h-9 w-16 rounded-[11px] px-2 text-center text-[13.5px] text-ink outline-none max-sm:h-10"
                  />
                  <span>
                    {t("calls.page.of", "of")} {pageCount}
                  </span>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <CallDetailDrawer
        call={selected}
        onClose={() => setSelected(null)}
        onUpdated={(next) => setResult((r) => (r ? { ...r, calls: r.calls.map((c) => (c.id === next.id ? next : c)) } : r))}
      />
      {canManageScheduled && (
        <BulkCallFromCsvModal
          open={uploadOpen}
          onClose={() => {
            setUploadOpen(false);
            setRefreshKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}

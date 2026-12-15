"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, RefreshCw, ScrollText, Search, ShieldCheck, ShieldAlert, X } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { ContentRegion, NavyButton, ToolbarRow } from "@/features/evaluations/components/evaluations-shell";
import { PageLoader } from "@/components/ui/loader";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import {
  downloadAuditCsv,
  getAuditFilterOptions,
  listAuditLog,
  verifyAuditLog,
  type AuditEntry,
  type AuditFilterOptions,
  type AuditFilters,
  type AuditVerifyResult,
} from "@/features/audit-logs/api/audit-logs";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

const OUTCOME_STYLES: Record<string, string> = {
  success: "bg-status-success-bg text-status-success-text",
  refused: "bg-status-warning-bg text-status-warning-text",
  failure: "bg-status-danger-bg text-status-danger-text",
};

const PAGE_SIZE = 50;

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

/** The server stores the network, not the address: 203.0.0.0/16 reads "203.0.x.x". */
function fmtIp(ip: string | null): string {
  if (!ip) return "—";
  const v4 = /^(\d+)\.(\d+)\.0\.0\/16$/.exec(ip);
  return v4 ? `${v4[1]}.${v4[2]}.x.x` : ip;
}

/** A date from a date box, as the start or the end of that day in the browser's time zone. */
function dayBound(value: string, end: boolean): string | undefined {
  if (!value) return undefined;
  const d = new Date(`${value}T${end ? "23:59:59.999" : "00:00:00.000"}`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

const INPUT = "rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-raised-sm outline-none placeholder:text-ink-muted";

export default function AuditLogsPage() {
  const t = useT();
  const [options, setOptions] = useState<AuditFilterOptions | null>(null);
  const [search, setSearch] = useState("");
  const [actor, setActor] = useState("");
  const [category, setCategory] = useState("");
  const [outcome, setOutcome] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloads, setReloads] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState<AuditVerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  // The search box waits a moment after typing so each key press is not a request.
  const [searchSent, setSearchSent] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setSearchSent(search.trim()), 350);
    return () => clearTimeout(id);
  }, [search]);

  const filters: AuditFilters = useMemo(
    () => ({ search: searchSent, actor, category, outcome, from: dayBound(dateFrom, false), to: dayBound(dateTo, true) }),
    [searchSent, actor, category, outcome, dateFrom, dateTo]
  );
  const filtered = Boolean(searchSent || actor || category || outcome || dateFrom || dateTo);

  useEffect(() => {
    getAuditFilterOptions().then(setOptions).catch(() => setOptions({ categories: [], outcomes: ["success", "refused", "failure"], actors: [] }));
  }, [reloads]);

  // The list belongs to the filters it was loaded for: while the filters (or a refresh) differ from them it is loading.
  const requestKey = JSON.stringify([filters, reloads]);
  const [loaded, setLoaded] = useState<{ key: string; entries: AuditEntry[]; next: number | null; error: string | null } | null>(null);
  const current = loaded && loaded.key === requestKey ? loaded : null;
  const entries = current ? current.entries : null;
  const next = current ? current.next : null;
  const error = current ? current.error : null;

  useEffect(() => {
    let cancelled = false;
    listAuditLog(filters, undefined, PAGE_SIZE)
      .then((res) => {
        if (!cancelled) setLoaded({ key: requestKey, entries: res.entries, next: res.nextBeforeSeq, error: null });
      })
      .catch((e) => {
        if (!cancelled) setLoaded({ key: requestKey, entries: [], next: null, error: extractErrorDetail(e) ?? t("auditLogs.loadError", "Couldn't load the audit log.") });
      });
    return () => {
      cancelled = true;
    };
    // `t` is omitted on purpose: its identity changes when a locale loads, which would refetch for no reason.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const loadMore = useCallback(() => {
    if (next === null) return;
    setLoadingMore(true);
    listAuditLog(filters, next, PAGE_SIZE)
      .then((res) =>
        setLoaded((prev) => (prev && prev.key === requestKey ? { ...prev, entries: [...prev.entries, ...res.entries], next: res.nextBeforeSeq } : prev))
      )
      .catch((e) =>
        setLoaded((prev) => (prev && prev.key === requestKey ? { ...prev, error: extractErrorDetail(e) ?? t("auditLogs.loadError", "Couldn't load the audit log.") } : prev))
      )
      .finally(() => setLoadingMore(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, next, requestKey]);

  const clearFilters = () => {
    setSearch("");
    setSearchSent("");
    setActor("");
    setCategory("");
    setOutcome("");
    setDateFrom("");
    setDateTo("");
  };

  const runVerify = () => {
    setVerifying(true);
    setVerified(null);
    setVerifyError(null);
    verifyAuditLog()
      .then((res) => {
        setVerified(res);
        setReloads((n) => n + 1); // the check is itself logged: show its row
      })
      .catch((e) => setVerifyError(extractErrorDetail(e) ?? t("auditLogs.verifyError", "The check could not run.")))
      .finally(() => setVerifying(false));
  };

  const runExport = () => {
    setExporting(true);
    setExportNote(null);
    downloadAuditCsv(filters)
      .then((cut) => {
        setExportNote(cut ? t("auditLogs.exportCut", "The file holds the newest 10,000 rows. Narrow the filter to get the rest.") : null);
        setReloads((n) => n + 1); // the export is itself logged
      })
      .catch((e) => setExportNote(extractErrorDetail(e) ?? t("auditLogs.exportError", "The export failed.")))
      .finally(() => setExporting(false));
  };

  const person = (e: AuditEntry) => e.actorEmail ?? (e.actorType === "user" ? t("auditLogs.unknownPerson", "Not signed in") : e.actorType);

  const detailRows = (e: AuditEntry): [string, string][] => [
    [t("auditLogs.detail.action", "Action"), e.action],
    [t("auditLogs.detail.person", "Person"), `${person(e)}${e.actorRole ? ` (${e.actorRole})` : ""}`],
    [t("auditLogs.detail.entity", "Record"), e.entityType ? `${e.entityType}${e.entityId ? ` · ${e.entityId}` : ""}` : "—"],
    [t("auditLogs.detail.reason", "Reason"), e.reason ?? "—"],
    [t("auditLogs.detail.route", "Request"), e.route ?? "—"],
    [t("auditLogs.detail.ip", "Network"), fmtIp(e.sourceIp)],
    [t("auditLogs.detail.browser", "Browser"), e.userAgent ?? "—"],
    [t("auditLogs.detail.requestId", "Request id"), e.requestId ?? "—"],
    [t("auditLogs.detail.hash", "Row hash"), e.rowHash],
  ];

  return (
    <>
      <TopBar
        title={t("auditLogs.title", "Audit Logs")}
        subtitle={t("auditLogs.subtitle", "Who did what in your organisation, and when. Records cannot be changed or deleted.")}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runVerify}
              disabled={verifying}
              className="flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-105 active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck size={16} />
              {verifying ? t("auditLogs.verifying", "Checking…") : t("auditLogs.verify", "Verify integrity")}
            </button>
            <NavyButton onClick={runExport} disabled={exporting}>
              <Download size={16} />
              {exporting ? t("auditLogs.exporting", "Preparing…") : t("auditLogs.export", "Export CSV")}
            </NavyButton>
          </div>
        }
      />

      {(verified || verifyError || exportNote) && (
        <div className="flex shrink-0 flex-col gap-2 px-4 pt-3 sm:px-6">
          {verified && (
            <div
              role="status"
              className={cn(
                "flex items-start gap-3 rounded-2xl border p-3.5 text-sm",
                verified.ok ? "border-status-success-text/30 bg-status-success-bg text-status-success-text" : "border-status-danger-text/30 bg-status-danger-bg text-status-danger-text"
              )}
            >
              {verified.ok ? <ShieldCheck size={18} className="mt-0.5 shrink-0" /> : <ShieldAlert size={18} className="mt-0.5 shrink-0" />}
              <div className="min-w-0 flex-1">
                {verified.ok ? (
                  <>
                    <p className="font-semibold">{t("auditLogs.verifyOk", "The log is intact.")}</p>
                    <p className="mt-0.5 break-all text-xs">
                      {t("auditLogs.verifyChecked", "{n} records checked.").replace("{n}", String(verified.checked))}
                      {verified.headHash ? ` ${t("auditLogs.verifyHead", "Latest record")}: #${verified.headSeq} · ${verified.headHash}` : ""}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold">{t("auditLogs.verifyBad", "The log does not match its records.")}</p>
                    <p className="mt-0.5 text-xs">
                      {t("auditLogs.verifyBadAt", "First problem at record #{n}: {reason}.").replace("{n}", String(verified.firstBadSeq)).replace("{reason}", verified.reason ?? "")}{" "}
                      {t("auditLogs.verifyBadAdvice", "Tell your security contact now. Do not delete anything.")}
                    </p>
                  </>
                )}
              </div>
              <button type="button" aria-label={t("common.close", "Close")} onClick={() => setVerified(null)} className="shrink-0 rounded p-1 hover:bg-ink/10">
                <X size={14} />
              </button>
            </div>
          )}
          {verifyError && (
            <p role="alert" className="rounded-2xl border border-status-danger-text/30 bg-status-danger-bg p-3.5 text-sm text-status-danger-text">
              {verifyError}
            </p>
          )}
          {exportNote && (
            <p role="status" className="rounded-2xl border border-status-warning-text/30 bg-status-warning-bg p-3.5 text-sm text-status-warning-text">
              {exportNote}
            </p>
          )}
        </div>
      )}

      <ToolbarRow>
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={100}
            placeholder={t("auditLogs.search", "Search action, person or record")}
            aria-label={t("auditLogs.search", "Search action, person or record")}
            className={cn(INPUT, "w-full pl-8")}
          />
        </div>
        <ToolbarSelect
          value={actor}
          onChange={setActor}
          options={[
            { label: t("auditLogs.allPeople", "All people"), value: "" },
            ...(options?.actors ?? []).map((a) => ({ label: a.email ?? a.userId, value: a.userId })),
          ]}
        />
        <ToolbarSelect
          value={category}
          onChange={setCategory}
          options={[
            { label: t("auditLogs.allCategories", "All categories"), value: "" },
            ...(options?.categories ?? []).map((c) => ({ label: c, value: c })),
          ]}
        />
        <ToolbarSelect
          value={outcome}
          onChange={setOutcome}
          options={[
            { label: t("auditLogs.allOutcomes", "All results"), value: "" },
            { label: t("auditLogs.outcome.success", "Succeeded"), value: "success" },
            { label: t("auditLogs.outcome.refused", "Refused"), value: "refused" },
            { label: t("auditLogs.outcome.failure", "Failed"), value: "failure" },
          ]}
        />
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          {t("auditLogs.from", "From")}
          <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className={INPUT} />
        </label>
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          {t("auditLogs.to", "To")}
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className={INPUT} />
        </label>
        {filtered && (
          <button type="button" onClick={clearFilters} className="rounded-lg px-2 py-2 text-xs font-medium text-ink-muted underline hover:text-ink">
            {t("auditLogs.clear", "Clear filters")}
          </button>
        )}
        <button
          type="button"
          onClick={() => setReloads((n) => n + 1)}
          title={t("auditLogs.refresh", "Refresh")}
          aria-label={t("auditLogs.refresh", "Refresh")}
          className="ml-auto rounded-lg p-2 text-ink-muted hover:bg-ink/5 hover:text-ink max-sm:p-3"
        >
          <RefreshCw size={16} />
        </button>
      </ToolbarRow>

      <ContentRegion className="p-4 sm:p-6">
        {entries === null ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : error ? (
          <p role="alert" className="py-10 text-center text-sm text-status-danger-text">
            {error}
          </p>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <ScrollText className="text-ink-muted" size={28} />
            <p className="max-w-md text-sm text-ink-muted">
              {filtered
                ? t("auditLogs.noMatch", "No records match these filters.")
                : t("auditLogs.empty", "Nothing recorded yet. Sign-ins, changes and refused actions will show up here.")}
            </p>
          </div>
        ) : (
          <>
            <ul className="flex list-none flex-col gap-3 md:hidden">
              {entries.map((e) => (
                <li key={e.id} className="rounded-2xl border border-ink/10 bg-white/70 p-3.5 shadow-neu-raised-sm">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-all font-mono text-xs font-semibold text-ink">{e.action}</p>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", OUTCOME_STYLES[e.outcome])}>
                      {t(`auditLogs.outcome.${e.outcome}`, e.outcome)}
                    </span>
                  </div>
                  <p className="mt-1.5 break-words text-xs text-ink">{person(e)}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    #{e.seq} · {fmtTime(e.occurredAt)} · {fmtIp(e.sourceIp)}
                  </p>
                  {e.details && (
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-ink/5 p-2 text-[11px] text-ink">{JSON.stringify(e.details, null, 2)}</pre>
                  )}
                </li>
              ))}
            </ul>

            <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm max-md:hidden">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-ink-muted [&>th]:bg-[#F0F3F2] [&>th]:px-4 [&>th]:py-3">
                    <th className="w-[4%]" aria-label={t("auditLogs.columns.expand", "Details")} />
                    <th className="w-[7%]">#</th>
                    <th className="w-[17%]">{t("auditLogs.columns.time", "Time (IST)")}</th>
                    <th className="w-[22%]">{t("auditLogs.columns.person", "Person")}</th>
                    <th className="w-[22%]">{t("auditLogs.columns.action", "Action")}</th>
                    <th className="w-[10%]">{t("auditLogs.columns.result", "Result")}</th>
                    <th className="w-[18%]">{t("auditLogs.columns.network", "Network")}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => {
                    const expanded = open === e.id;
                    return (
                      <Fragment key={e.id}>
                        <tr className="cursor-pointer border-t border-ink/10 hover:bg-ink/[0.03]" onClick={() => setOpen(expanded ? null : e.id)}>
                          <td className="px-4 py-2.5 text-ink-muted">
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-label={t("auditLogs.columns.expand", "Details")}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setOpen(expanded ? null : e.id);
                              }}
                            >
                              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          </td>
                          <td className="px-4 py-2.5 text-ink-muted">{e.seq}</td>
                          <td className="px-4 py-2.5 text-ink-muted">{fmtTime(e.occurredAt)}</td>
                          <td className="truncate px-4 py-2.5 font-medium text-ink" title={person(e)}>
                            {person(e)}
                          </td>
                          <td className="truncate px-4 py-2.5 font-mono text-xs text-ink" title={e.action}>
                            {e.action}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={cn("rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", OUTCOME_STYLES[e.outcome])}>
                              {t(`auditLogs.outcome.${e.outcome}`, e.outcome)}
                            </span>
                          </td>
                          <td className="truncate px-4 py-2.5 text-xs text-ink-muted">{fmtIp(e.sourceIp)}</td>
                        </tr>
                        {expanded && (
                          <tr className="border-t border-ink/10 bg-ink/[0.025]">
                            <td />
                            <td colSpan={6} className="px-4 py-3">
                              <dl className="grid grid-cols-[120px_1fr] gap-x-4 gap-y-1.5 text-xs">
                                {detailRows(e).map(([label, value]) => (
                                  <Fragment key={label}>
                                    <dt className="font-semibold text-ink-muted">{label}</dt>
                                    <dd className="min-w-0 break-all text-ink">{value}</dd>
                                  </Fragment>
                                ))}
                              </dl>
                              {e.details && (
                                <pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-ink/5 p-3 text-[11.5px] text-ink">
                                  {JSON.stringify(e.details, null, 2)}
                                </pre>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {next !== null && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="rounded-xl bg-base px-5 py-2 text-sm font-medium text-ink shadow-neu-raised-sm hover:brightness-105 disabled:opacity-50"
                >
                  {loadingMore ? t("common.loading", "Loading…") : t("auditLogs.loadMore", "Load older records")}
                </button>
              </div>
            )}
          </>
        )}
      </ContentRegion>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ScrollText } from "lucide-react";
import { EvaluationsPageHeader, ToolbarRow, ContentRegion } from "@/features/evaluations/components/evaluations-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { PageLoader } from "@/components/ui/loader";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { fmtDateTime } from "@/features/developers/lib/format";
import { getAuditLog, type AuditEntry } from "@/features/developers/api/developers";

const STATUS_STYLES: Record<string, string> = {
  ok: "bg-status-success-bg text-status-success-text",
  denied: "bg-status-warning-bg text-status-warning-text",
  error: "bg-status-danger-bg text-status-danger-text",
};

export default function AuditLogsPage() {
  const t = useT();
  const [actor, setActor] = useState("");
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAuditLog(200, actor === "api_key" || actor === "mcp" ? actor : undefined)
      .then((res) => {
        if (cancelled) return;
        setEntries(res.entries);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setEntries([]);
        setError(extractErrorDetail(e) ?? t("evaluations.auditLogs.loadError", "Couldn't load the audit log."));
      });
    return () => {
      cancelled = true;
    };
    // `t` is omitted on purpose: its identity changes when a locale loads, which would refetch for no reason.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor, reloads]);

  return (
    <>
      <EvaluationsPageHeader
        title={t("evaluations.auditLogs.title", "Audit Logs")}
        subtitle={t("evaluations.auditLogs.subtitle", "Every authenticated API-key request and MCP tool call, newest first")}
      />

      <ToolbarRow>
        <ToolbarSelect
          value={actor}
          onChange={(v) => {
            setEntries(null);
            setActor(v);
          }}
          options={[
            { label: t("evaluations.auditLogs.all", "All activity"), value: "" },
            { label: t("evaluations.auditLogs.apiKeys", "API keys"), value: "api_key" },
            { label: t("evaluations.auditLogs.mcp", "MCP"), value: "mcp" },
          ]}
        />
        <button
          type="button"
          onClick={() => {
            setEntries(null);
            setReloads((n) => n + 1);
          }}
          title={t("evaluations.auditLogs.refresh", "Refresh")}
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
              {t("evaluations.auditLogs.empty", "Nothing yet. Requests made with an API key, and tool calls from MCP clients, will show up here.")}
            </p>
          </div>
        ) : (
          <>
          <ul className="flex list-none flex-col gap-3 md:hidden">
            {entries.map((e) => (
              <li key={e.id} className="rounded-2xl border border-ink/10 bg-white/70 p-3.5 shadow-neu-raised-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-sm font-semibold text-ink">{e.actorLabel}</p>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", STATUS_STYLES[e.status] ?? STATUS_STYLES.ok)}>{e.status}</span>
                </div>
                <p className="mt-1.5 break-all font-mono text-xs text-ink">{e.action}</p>
                <p className="mt-1.5 text-xs text-ink-muted">
                  {e.actorType === "mcp" ? "MCP" : "API key"} · {fmtDateTime(e.ts)}
                </p>
                {e.detail && <p className="mt-1 break-words text-xs text-ink-muted">{e.detail}</p>}
              </li>
            ))}
          </ul>
          <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm max-md:hidden">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-ink-muted [&>th]:bg-[#F0F3F2] [&>th]:px-4 [&>th]:py-3">
                  <th className="w-[16%]">{t("evaluations.auditLogs.columns.time", "Time (IST)")}</th>
                  <th className="w-[10%]">{t("evaluations.auditLogs.columns.source", "Source")}</th>
                  <th className="w-[22%]">{t("evaluations.auditLogs.columns.who", "Key / client")}</th>
                  <th className="w-[26%]">{t("evaluations.auditLogs.columns.action", "Action")}</th>
                  <th className="w-[10%]">{t("evaluations.auditLogs.columns.status", "Result")}</th>
                  <th className="w-[16%]">{t("evaluations.auditLogs.columns.detail", "Detail")}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-t border-ink/10">
                    <td className="px-4 py-2.5 text-ink-muted">{fmtDateTime(e.ts)}</td>
                    <td className="px-4 py-2.5 text-ink">{e.actorType === "mcp" ? "MCP" : "API key"}</td>
                    <td className="truncate px-4 py-2.5 font-medium text-ink" title={e.actorLabel}>
                      {e.actorLabel}
                    </td>
                    <td className="truncate px-4 py-2.5 font-mono text-xs text-ink" title={e.action}>
                      {e.action}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={cn("rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", STATUS_STYLES[e.status] ?? STATUS_STYLES.ok)}>{e.status}</span>
                    </td>
                    <td className="truncate px-4 py-2.5 text-xs text-ink-muted" title={e.detail ?? ""}>
                      {e.detail ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </ContentRegion>
    </>
  );
}

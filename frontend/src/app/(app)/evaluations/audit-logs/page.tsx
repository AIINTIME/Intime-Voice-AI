"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { EvaluationsPageHeader, ToolbarRow, ContentRegion } from "@/features/evaluations/components/evaluations-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { MultiSelectPopover } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { SyncedDiff } from "@/components/ui/synced-diff";
import { useT } from "@/lib/i18n/language-provider";
import {
  auditLogs,
  auditActionTone,
  fmtDateTime,
  type AuditLogEntry,
  type AuditAction,
  type AuditEntityType,
} from "@/features/evaluations/data/evaluations";

const actors = Array.from(new Set(auditLogs.map((a) => a.actorName)));
const entityTypes = Array.from(new Set(auditLogs.map((a) => a.entityType))) as AuditEntityType[];

function actionLabel(a: AuditAction) {
  return a.charAt(0).toUpperCase() + a.slice(1);
}

function stringifyState(state: Record<string, unknown> | null) {
  if (state === null) return "— none —";
  return Object.entries(state)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

export default function AuditLogsPage() {
  const t = useT();
  const [actor, setActor] = useState("all");
  const [entityFilter, setEntityFilter] = useState<string[]>([]);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const filtered = useMemo(() => {
    return auditLogs.filter((a) => {
      if (actor !== "all" && a.actorName !== actor) return false;
      if (entityFilter.length && !entityFilter.includes(a.entityType)) return false;
      return true;
    });
  }, [actor, entityFilter]);

  return (
    <>
      <EvaluationsPageHeader title={t("evaluations.auditLogs.title", "Audit Logs")} subtitle={t("evaluations.auditLogs.subtitle", "Evaluations")} />

      <ToolbarRow>
        <div className="flex flex-wrap items-center gap-2">
          <ToolbarSelect
            value={actor}
            onChange={setActor}
            options={[{ label: t("evaluations.auditLogs.filters.allActors", "All Actors"), value: "all" }, ...actors.map((a) => ({ label: a, value: a }))]}
          />

          <MultiSelectPopover
            label={t("evaluations.auditLogs.filters.entityType", "Entity Type")}
            selected={entityFilter}
            options={entityTypes}
            onToggle={(v) => setEntityFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
            onClear={() => setEntityFilter([])}
          />

          <button className="flex items-center gap-2 rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
            {t("evaluations.auditLogs.filters.last30Days", "Last 30 days")}
          </button>
        </div>
      </ToolbarRow>

      <ContentRegion>
        {filtered.length === 0 ? (
          <EmptyState />
        ) : (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[14%]" />
              <col className="w-[16%]" />
              <col className="w-[10%]" />
              <col className="w-[13%]" />
              <col className="w-[20%]" />
              <col className="w-[27%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-[#0D111C]/95">
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-6 py-3 font-medium">{t("evaluations.auditLogs.table.timestamp", "Timestamp")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.auditLogs.table.actor", "Actor")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.auditLogs.table.action", "Action")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.auditLogs.table.entityType", "Entity Type")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.auditLogs.table.entity", "Entity")}</th>
                <th className="px-6 py-3 font-medium">{t("evaluations.auditLogs.table.summary", "Summary")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr
                  key={a.id}
                  onClick={() => setSelected(a)}
                  className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-blue-50/50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <td className="truncate px-6 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtDateTime(a.timestamp)}</td>
                  <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark">{a.actorName}</td>
                  <td className="px-3 py-2.5">
                    <StatusPill status={auditActionTone[a.action]}>{actionLabel(a.action)}</StatusPill>
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{a.entityType}</td>
                  <td className="truncate px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                    {a.entityHref ? (
                      <Link
                        href={a.entityHref}
                        className="truncate text-accent-blue-600 hover:underline dark:text-accent-blue-400"
                        title={a.entityName}
                      >
                        {a.entityName}
                      </Link>
                    ) : (
                      <span className="text-ink dark:text-ink-dark" title={a.entityName}>
                        {a.entityName}
                      </span>
                    )}
                  </td>
                  <td className="truncate px-6 py-2.5 text-ink-muted dark:text-ink-dark-muted" title={a.summary}>
                    {a.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ContentRegion>

      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.summary ?? ""}
        subtitle={selected ? `${selected.actorName} · ${fmtDateTime(selected.timestamp)}` : ""}
        width="w-[640px]"
      >
        {selected && (
          <div className="flex flex-col gap-5 px-6 py-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={auditActionTone[selected.action]}>{actionLabel(selected.action)}</StatusPill>
              <StatusPill status="neutral">{selected.entityType}</StatusPill>
              <StatusPill status="neutral">{selected.client}</StatusPill>
            </div>
            <SyncedDiff
              expected={stringifyState(selected.beforeState)}
              actual={stringifyState(selected.afterState)}
              expectedLabel={t("evaluations.auditLogs.drawer.before", "Before")}
              actualLabel={t("evaluations.auditLogs.drawer.after", "After")}
            />
          </div>
        )}
      </Drawer>
    </>
  );
}

function EmptyState() {
  const t = useT();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <ScrollText className="text-ink-muted dark:text-ink-dark-muted" size={32} />
      <div>
        <p className="font-medium text-ink dark:text-ink-dark">{t("evaluations.auditLogs.emptyState.title", "No audit entries match these filters")}</p>
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("evaluations.auditLogs.emptyState.subtitle", "Try widening the date range or clearing filters.")}</p>
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Download, ShieldCheck } from "lucide-react";
import { EvaluationsPageHeader, ToolbarRow, ContentRegion, NavyButton } from "@/features/evaluations/components/evaluations-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Drawer } from "@/components/ui/drawer";
import { useT } from "@/lib/i18n/language-provider";
import { clients } from "@/features/calls/data/calls";
import {
  complianceSnapshots,
  complianceChecks,
  fmtDateTime,
  type ComplianceCheck,
  type ComplianceCheckStatus,
} from "@/features/evaluations/data/evaluations";

const checkStatusTone: Record<ComplianceCheckStatus, "success" | "danger" | "warning"> = {
  pass: "success",
  fail: "danger",
  warning: "warning",
};

export default function ComplianceAuditPage() {
  const t = useT();

  const checkStatusLabel: Record<ComplianceCheckStatus, string> = {
    pass: t("evaluations.complianceAudit.status.pass", "Pass"),
    fail: t("evaluations.complianceAudit.status.fail", "Fail"),
    warning: t("evaluations.complianceAudit.status.warning", "Warning"),
  };

  const periods = [
    t("evaluations.complianceAudit.period.thisWeek", "This week"),
    t("evaluations.complianceAudit.period.thisMonth", "This month"),
    t("evaluations.complianceAudit.period.thisQuarter", "This quarter"),
    t("evaluations.complianceAudit.period.custom", "Custom"),
  ];

  const [client, setClient] = useState(clients[0]);
  const [period, setPeriod] = useState(periods[1]);
  const [selectedCheck, setSelectedCheck] = useState<ComplianceCheck | null>(null);

  const snapshot = complianceSnapshots[client];
  const checks = useMemo(() => complianceChecks.filter((c) => c.client === client), [client]);

  return (
    <>
      <EvaluationsPageHeader title={t("evaluations.complianceAudit.title", "Compliance & Audit")} subtitle={t("evaluations.complianceAudit.subtitle", "Evaluations")} />

      <ToolbarRow>
        <div className="flex flex-wrap items-center gap-2">
          <ToolbarSelect value={client} onChange={(v) => setClient(v as typeof client)} options={clients.map((c) => ({ label: c, value: c }))} />
          <ToolbarSelect value={period} onChange={setPeriod} options={periods.map((p) => ({ label: p, value: p }))} />
        </div>
        <div className="ml-auto">
          <NavyButton>
            <Download size={14} /> {t("evaluations.complianceAudit.exportReport", "Export Compliance Report")}
          </NavyButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="flex flex-col">
        {/* Compliance snapshot strip */}
        <div className="grid h-24 shrink-0 grid-cols-4 gap-4 border-b border-ink/10 px-6 py-4 dark:border-white/10">
          <SnapshotTile label={t("evaluations.complianceAudit.snapshot.consentCaptureRate", "Consent Capture Rate")} value={`${snapshot.consentCaptureRate}%`} trend={snapshot.consentCaptureTrend} />
          <SnapshotTile label={t("evaluations.complianceAudit.snapshot.dndScrubCompliance", "DND Scrub Compliance")} value={`${snapshot.dndScrubComplianceRate}%`} trend={snapshot.dndScrubTrend} />
          <SnapshotTile
            label={t("evaluations.complianceAudit.snapshot.callingHoursViolations", "Calling-Hours Violations (period)")}
            value={String(snapshot.callingHoursViolationCount)}
            trend={snapshot.callingHoursTrend}
            invert
          />
          <SnapshotTile
            label={t("evaluations.complianceAudit.snapshot.retentionOverdue", "Retention Overdue (recordings)")}
            value={String(snapshot.retentionOverdueCount)}
            trend={snapshot.retentionTrend}
            invert
          />
        </div>

        {/* Compliance checks table */}
        <div className="px-6 py-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("evaluations.complianceAudit.checksHeading", "Compliance Checks")}
          </p>
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[16%]" />
              <col className="w-[12%]" />
              <col className="w-[18%]" />
              <col className="w-[20%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-3 py-3 font-medium">{t("evaluations.complianceAudit.table.check", "Check")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.complianceAudit.table.client", "Client")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.complianceAudit.table.status", "Status")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.complianceAudit.table.lastVerified", "Last Verified")}</th>
                <th className="px-3 py-3 font-medium">{t("evaluations.complianceAudit.table.owner", "Owner")}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedCheck(c)}
                  className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-blue-50/50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={c.name}>
                    {c.name}
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.client}</td>
                  <td className="px-3 py-2.5">
                    <StatusPill status={checkStatusTone[c.status]}>{checkStatusLabel[c.status]}</StatusPill>
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtDateTime(c.lastVerified)}</td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{c.owner}</td>
                </tr>
              ))}
              {checks.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                    {t("evaluations.complianceAudit.table.empty", "No compliance checks recorded for this client yet.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </ContentRegion>

      <Drawer
        open={!!selectedCheck}
        onClose={() => setSelectedCheck(null)}
        title={selectedCheck?.name ?? ""}
        subtitle={selectedCheck ? `${selectedCheck.client} · ${checkStatusLabel[selectedCheck.status]}` : ""}
      >
        {selectedCheck && (
          <div className="flex flex-col gap-4 px-6 py-5">
            <div className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{t("evaluations.complianceAudit.table.owner", "Owner")}</p>
              <p className="font-medium text-ink dark:text-ink-dark">{selectedCheck.owner}</p>
              <p className="mt-3 text-xs text-ink-muted dark:text-ink-dark-muted">{t("evaluations.complianceAudit.drawer.lastVerified", "Last verified")}</p>
              <p className="font-medium text-ink dark:text-ink-dark">{fmtDateTime(selectedCheck.lastVerified)}</p>
            </div>

            {selectedCheck.violatingCount > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-ink dark:text-ink-dark">
                  <span className="font-semibold text-status-danger-text dark:text-status-danger">
                    {selectedCheck.violatingCount}{" "}
                    {selectedCheck.violatingCount === 1
                      ? t("evaluations.complianceAudit.drawer.violatingCallSingular", "violating call")
                      : t("evaluations.complianceAudit.drawer.violatingCallPlural", "violating calls")}
                  </span>{" "}
                  {t("evaluations.complianceAudit.drawer.inThisPeriod", "in this period.")}
                </p>
                <Link
                  href={`/calls?${selectedCheck.violatingCallFilter}`}
                  className="flex w-fit items-center gap-2 rounded-xl bg-[#0F2A6B] px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110"
                >
                  <ShieldCheck size={14} /> {t("evaluations.complianceAudit.drawer.viewInCallHistory", "View in Call History")}
                </Link>
              </div>
            ) : (
              <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("evaluations.complianceAudit.drawer.noViolatingCalls", "No violating calls in this period.")}</p>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}

function SnapshotTile({
  label,
  value,
  trend,
  invert = false,
}: {
  label: string;
  value: string;
  trend: number;
  invert?: boolean;
}) {
  const isGood = invert ? trend <= 0 : trend >= 0;
  const Arrow = trend === 0 ? null : trend > 0 ? ArrowUp : ArrowDown;
  return (
    <div className="flex flex-col justify-center">
      <p className="text-[11px] text-ink-muted dark:text-ink-dark-muted">{label}</p>
      <div className="flex items-baseline gap-2">
        <p className="font-display text-xl font-bold text-ink dark:text-ink-dark">{value}</p>
        {trend !== 0 && Arrow && (
          <span
            className={
              isGood
                ? "flex items-center gap-0.5 text-xs font-medium text-status-success-text dark:text-status-success"
                : "flex items-center gap-0.5 text-xs font-medium text-status-danger-text dark:text-status-danger"
            }
          >
            <Arrow size={12} />
            {Math.abs(trend)}
          </span>
        )}
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EvaluationsPageHeader, ToolbarRow, ContentRegion } from "@/components/evaluations/evaluations-shell";
import { ToolbarSelect } from "@/components/calls/form-controls";
import { RegressionResultPill } from "@/components/agent-studio/badges";
import { clients } from "@/lib/calls-data";
import { agents } from "@/lib/agent-studio-data";
import { breachTrend, breachBreakdown, agentComparison, fmtDate } from "@/lib/evaluations-data";

export default function QualityAnalysisPage() {
  const [client, setClient] = useState("all");
  const [agentFilter, setAgentFilter] = useState("all");

  const chartData = useMemo(
    () => breachTrend.map((p) => ({ ...p, label: fmtDate(p.date) })),
    []
  );

  return (
    <>
      <EvaluationsPageHeader title="Quality & Analysis" subtitle="Evaluations" />

      <ToolbarRow>
        <ToolbarSelect
          value={client}
          onChange={setClient}
          options={[{ label: "All Clients", value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <ToolbarSelect
          value={agentFilter}
          onChange={setAgentFilter}
          options={[{ label: "All Agents", value: "all" }, ...agents.map((a) => ({ label: a.name, value: a.id }))]}
        />
        <button className="flex items-center gap-2 rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark">
          Last 14 days
        </button>
      </ToolbarRow>

      <ContentRegion className="flex flex-col gap-8 p-6">
        {/* Trend chart */}
        <section>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            Breach Rate &amp; Connect Rate
          </p>
          <div className="h-72 rounded-2xl border border-ink/10 bg-white/70 p-4 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 4, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-ink/10 dark:text-white/10" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="currentColor" className="text-ink-muted dark:text-ink-dark-muted" />
                <YAxis tick={{ fontSize: 11 }} unit="%" stroke="currentColor" className="text-ink-muted dark:text-ink-dark-muted" />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: "1px solid rgba(30,35,51,0.1)", fontSize: 12 }}
                  formatter={(value: number) => `${value}%`}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="breachRate" name="Breach Rate" stroke="#F87171" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="connectRate" name="Connect Rate" stroke="#3B9EFF" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Breach-type breakdown table */}
        <section>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            Breach-Type Breakdown
          </p>
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[28%]" />
              <col className="w-[12%]" />
              <col className="w-[15%]" />
              <col className="w-[15%]" />
              <col className="w-[30%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-3 py-3 font-medium">Breach Type</th>
                <th className="px-3 py-3 font-medium">Count</th>
                <th className="px-3 py-3 font-medium">% of Total Calls</th>
                <th className="px-3 py-3 font-medium">Trend</th>
                <th className="px-3 py-3 font-medium">Primary Agent Affected</th>
              </tr>
            </thead>
            <tbody>
              {breachBreakdown.map((b) => (
                <tr
                  key={b.breachType}
                  className="border-b border-ink/10 transition-colors duration-150 dark:border-white/10"
                >
                  <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={b.breachType}>
                    <Link href={`/calls/history?breach=${encodeURIComponent(b.breachType)}`} className="hover:underline">
                      {b.breachType}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{b.count}</td>
                  <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{b.pctOfTotal}%</td>
                  <td className="px-3 py-2.5">
                    <TrendBadge value={b.trend} />
                  </td>
                  <td className="truncate px-3 py-2.5" title={b.primaryAgent}>
                    <Link href="/agent-studio/agents" className="text-accent-blue-600 hover:underline dark:text-accent-blue-400">
                      {b.primaryAgent}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Agent comparison table */}
        <section>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            Agent Comparison
          </p>
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[28%]" />
              <col className="w-[16%]" />
              <col className="w-[14%]" />
              <col className="w-[20%]" />
              <col className="w-[22%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-3 py-3 font-medium">Agent</th>
                <th className="px-3 py-3 font-medium">Success Rate</th>
                <th className="px-3 py-3 font-medium">Breach Count</th>
                <th className="px-3 py-3 font-medium">Regression Status</th>
                <th className="px-3 py-3 font-medium">Last Published</th>
              </tr>
            </thead>
            <tbody>
              {agentComparison.map((a) => (
                <tr key={a.agentId} className="border-b border-ink/10 transition-colors duration-150 dark:border-white/10">
                  <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={a.agentName}>
                    <Link href="/agent-studio/agents" className="hover:underline">
                      {a.agentName}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{a.successRate}%</td>
                  <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{a.breachCount}</td>
                  <td className="px-3 py-2.5">
                    <RegressionResultPill result={a.regressionStatus} />
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                    {a.lastPublished ? fmtDate(a.lastPublished) : "— never —"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </ContentRegion>
    </>
  );
}

function TrendBadge({ value }: { value: number }) {
  if (value === 0) {
    return <span className="text-xs text-ink-muted dark:text-ink-dark-muted">— flat —</span>;
  }
  const up = value > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span
      className={
        up
          ? "flex w-fit items-center gap-0.5 text-xs font-medium text-status-danger-text dark:text-status-danger"
          : "flex w-fit items-center gap-0.5 text-xs font-medium text-status-success-text dark:text-status-success"
      }
    >
      <Icon size={12} />
      {Math.abs(value)}%
    </span>
  );
}

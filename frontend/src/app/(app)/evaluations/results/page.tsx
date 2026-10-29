"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, ClipboardList } from "lucide-react";
import { EvaluationsPageHeader, ToolbarRow, ContentRegion } from "@/features/evaluations/components/evaluations-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { GlassCard } from "@/components/ui/glass-card";
import { Drawer } from "@/components/ui/drawer";
import { useT } from "@/lib/i18n/language-provider";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import { listEvaluationResults, type GradedCallSummary } from "@/features/evaluations/api/evaluators";
import { getCall, type CallRecord } from "@/features/calls/api/calls";
import { PageLoader } from "@/components/ui/loader";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

export default function EvaluationResultsPage() {
  const t = useT();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentFilter, setAgentFilter] = useState("");
  const [results, setResults] = useState<GradedCallSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerCall, setDrawerCall] = useState<CallRecord | null>(null);

  useEffect(() => {
    listAgents({ pageSize: 100 }).then((res) => {
      setAgents(res.agents);
      if (res.agents.length > 0) setAgentFilter((prev) => prev || res.agents[0].id);
    });
  }, []);

  useEffect(() => {
    if (!agentFilter) return;
    setLoading(true);
    listEvaluationResults(agentFilter)
      .then((res) => setResults(res.results))
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [agentFilter]);

  const passRate = results.length > 0 ? Math.round((results.filter((r) => r.overallPass).length / results.length) * 100) : null;

  async function openCall(callId: string) {
    try {
      const call = await getCall(callId);
      setDrawerCall(call);
    } catch {
      setDrawerCall(null);
    }
  }

  return (
    <>
      <EvaluationsPageHeader
        title={t("evaluations.results.title", "Results")}
        subtitle={t("evaluations.results.subtitle", "Real calls, graded automatically against an attached Evaluator")}
      />

      <ToolbarRow>
        <ToolbarSelect
          value={agentFilter}
          onChange={setAgentFilter}
          options={agents.map((a) => ({ label: a.name, value: a.id }))}
        />
        {passRate !== null && (
          <span className="ml-auto text-sm font-medium text-ink-muted dark:text-ink-dark-muted">
            {t("evaluations.results.passRate", `${passRate}% pass rate over ${results.length} graded calls`)}
          </span>
        )}
      </ToolbarRow>

      <ContentRegion className="p-6">
        {loading ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : results.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <ClipboardList className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
              {t(
                "evaluations.results.emptyState",
                "No graded calls yet. Attach an Evaluator under this agent's Advanced Analytics tab and enable Auto-Evaluate Calls."
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((r) => (
              <GlassCard key={r.callId} className="flex cursor-pointer flex-col gap-3 p-5" onClick={() => openCall(r.callId)}>
                <div className="flex items-center gap-2">
                  {r.overallPass ? (
                    <CheckCircle2 size={16} className="text-status-success" />
                  ) : (
                    <XCircle size={16} className="text-status-danger" />
                  )}
                  <p className="truncate font-display text-base font-bold text-ink dark:text-ink-dark">
                    {r.contactName ?? t("evaluations.results.unknownCaller", "Unknown caller")}
                  </p>
                </div>
                <div className="text-sm">
                  <span className="text-status-success-text dark:text-status-success">{r.passCount} {t("agentStudio.regressionTests.history.pass", "pass")}</span>
                  {" · "}
                  <span className="text-status-danger-text dark:text-status-danger">{r.failCount} {t("agentStudio.regressionTests.history.fail", "fail")}</span>
                </div>
                <p className="mt-auto border-t border-ink/10 pt-3 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                  {fmtDate(r.startedAt)}
                </p>
              </GlassCard>
            ))}
          </div>
        )}
      </ContentRegion>

      <Drawer
        open={!!drawerCall}
        onClose={() => setDrawerCall(null)}
        title={drawerCall?.contactName ?? t("evaluations.results.unknownCaller", "Unknown caller")}
        subtitle={drawerCall?.evaluationResult?.evaluatorName}
        width="w-[560px]"
      >
        {drawerCall?.evaluationResult && (
          <div className="flex flex-col gap-4 px-6 py-5">
            {drawerCall.evaluationResult.criteria.map((c) => (
              <div key={c.criterionId} className="flex flex-col gap-1.5 border-b border-ink/10 pb-3 last:border-0 dark:border-white/10">
                <div className="flex items-center gap-2">
                  {c.passed ? (
                    <CheckCircle2 size={15} className="shrink-0 text-status-success" />
                  ) : (
                    <XCircle size={15} className="shrink-0 text-status-danger" />
                  )}
                  <p className="text-sm font-semibold text-ink dark:text-ink-dark">{c.name}</p>
                </div>
                <p className="pl-6 text-xs text-ink-muted dark:text-ink-dark-muted">{c.reason}</p>
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </>
  );
}

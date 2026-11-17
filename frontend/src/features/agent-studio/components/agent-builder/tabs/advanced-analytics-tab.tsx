"use client";

import { useEffect, useState } from "react";
import { BarChart3, PhoneCall, Gauge } from "lucide-react";
import { Field, NumberField, SectionHeading, SectionHint, TabPanel, Toggle } from "./shared";
import { getAgentAnalytics, type AgentAnalytics, type AgentRecord } from "@/features/agent-studio/api/agents";
import { listEvaluators, type EvaluatorRecord } from "@/features/evaluations/api/evaluators";
import { useT } from "@/lib/i18n/language-provider";
import { PageLoader } from "@/components/ui/loader";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AdvancedAnalyticsTab({
  agentId,
  agent,
  onChange,
}: {
  agentId: string;
  agent: AgentRecord;
  onChange: (patch: Partial<AgentRecord>) => void;
}) {
  const t = useT();
  const [data, setData] = useState<AgentAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluators, setEvaluators] = useState<EvaluatorRecord[]>([]);

  useEffect(() => {
    getAgentAnalytics(agentId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [agentId]);

  useEffect(() => {
    listEvaluators().then((res) => setEvaluators(res.evaluators)).catch(() => setEvaluators([]));
  }, []);

  const enabled = agent.advancedAnalyticsEnabled;

  return (
    <TabPanel>
      <SectionHeading icon={Gauge}>
        {t("agentStudio.builder.tabs.advancedAnalytics.configTitle", "Advanced analytics")}
      </SectionHeading>
      <SectionHint>
        {t(
          "agentStudio.builder.tabs.advancedAnalytics.configDescription",
          "Extra post-call signals computed inside the session-analysis run — one model call over the call audio and transcript. These power the Analytics page. Costs a little extra per call."
        )}
      </SectionHint>

      <Toggle
        label={t("agentStudio.builder.tabs.advancedAnalytics.enable", "Enable advanced analytics")}
        checked={enabled}
        onChange={(v) => onChange({ advancedAnalyticsEnabled: v })}
        description={t(
          "agentStudio.builder.tabs.advancedAnalytics.enableHint",
          "Master switch. When off, none of the signals below run."
        )}
      />

      {enabled && (
        <div className="flex flex-col gap-4 p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
          <div>
            <p className="text-sm font-semibold text-ink dark:text-ink-dark">
              {t("agentStudio.builder.tabs.advancedAnalytics.qualityAnalysis", "Quality Analysis")}
            </p>
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t(
                "agentStudio.builder.tabs.advancedAnalytics.qualityAnalysisHint",
                "Evaluator-based quality scoring. For structured per-call fields, use Post-Call Analysis instead."
              )}
            </p>
          </div>

          <Field
            label={t("agentStudio.builder.tabs.advancedAnalytics.defaultEvaluator", "Default Evaluator")}
            hint={t(
              "agentStudio.builder.tabs.advancedAnalytics.defaultEvaluatorHint",
              "Select an evaluator to analyze call quality for this agent."
            )}
          >
            {evaluators.length === 0 ? (
              <div className="px-3 py-2 text-sm text-ink-muted dark:text-ink-dark-muted rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                {t(
                  "agentStudio.builder.tabs.advancedAnalytics.noEvaluators",
                  "No evaluators configured — create one on the Evaluations page."
                )}
              </div>
            ) : (
              <select
                value={agent.defaultEvaluatorId ?? ""}
                onChange={(e) => onChange({ defaultEvaluatorId: e.target.value || null })}
                className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
              >
                <option value="">{t("agentStudio.builder.tabs.advancedAnalytics.noEvaluatorSelected", "— None —")}</option>
                {evaluators.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </select>
            )}
          </Field>

          {agent.defaultEvaluatorId && (
            <>
              <Toggle
                label={t("agentStudio.builder.tabs.advancedAnalytics.autoEvaluateCalls", "Auto-Evaluate Calls")}
                checked={agent.autoEvaluateCalls}
                onChange={(v) => onChange({ autoEvaluateCalls: v })}
                description={t(
                  "agentStudio.builder.tabs.advancedAnalytics.autoEvaluateCallsHint",
                  "Automatically grade real calls against the Default Evaluator after they end."
                )}
              />
              {agent.autoEvaluateCalls && (
                <div className="grid grid-cols-2 gap-3">
                  <NumberField
                    label={t("agentStudio.builder.tabs.advancedAnalytics.samplePercentage", "Sample Percentage")}
                    value={agent.evaluationSamplePercentage}
                    onChange={(v) => onChange({ evaluationSamplePercentage: Math.max(0, Math.min(100, v)) })}
                    min={0}
                    max={100}
                    hint={t("agentStudio.builder.tabs.advancedAnalytics.samplePercentageHint", "% of calls graded, to control cost.")}
                  />
                  <NumberField
                    label={t("agentStudio.builder.tabs.advancedAnalytics.minCallDuration", "Min Call Duration (sec)")}
                    value={agent.evaluationMinCallDurationSec}
                    onChange={(v) => onChange({ evaluationMinCallDurationSec: Math.max(0, v) })}
                    min={0}
                    hint={t("agentStudio.builder.tabs.advancedAnalytics.minCallDurationHint", "Skip grading calls shorter than this.")}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}

      <SectionHeading icon={BarChart3}>
        {t("agentStudio.builder.tabs.advancedAnalytics.sectionTitle", "Call Metrics")}
      </SectionHeading>

      {loading ? (
        <PageLoader size="md" label={t("common.loading", "Loading…")} />
      ) : !data || data.totalCalls === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center rounded-[18px] border border-white bg-white/50 shadow-[inset_0_2px_8px_rgba(41,123,85,0.05)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          <PhoneCall className="text-ink-muted dark:text-ink-dark-muted" size={24} />
          <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.builder.tabs.advancedAnalytics.noCalls", "No calls yet for this agent — analytics will populate once real calls start coming in.")}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.totalCalls", "Total Calls")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">{data.totalCalls}</p>
            </div>
            <div className="p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.answeredCalls", "Answered")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">{data.answeredCalls}</p>
            </div>
            <div className="p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.avgDuration", "Avg Duration")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">
                {data.avgDurationSec != null ? fmtDuration(data.avgDurationSec) : "—"}
              </p>
            </div>
          </div>

          {data.lastCallAt && (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.advancedAnalytics.lastCall", "Last call")}: {fmtDate(data.lastCallAt)}
            </p>
          )}

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.06em] text-[#345746] dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.advancedAnalytics.dispositionBreakdown", "Disposition Breakdown")}
            </p>
            <div className="flex flex-col divide-y divide-ink/5 dark:divide-white/5 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              {Object.entries(data.dispositionBreakdown).map(([disposition, count]) => (
                <div key={disposition} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-ink dark:text-ink-dark">{disposition}</span>
                  <span className="font-mono text-ink-muted dark:text-ink-dark-muted">{count}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </TabPanel>
  );
}

"use client";

import { useEffect, useState } from "react";
import { BarChart3, PhoneCall, Gauge } from "lucide-react";
import { Field, NumberField, SectionHeading, SectionHint, TabPanel, Toggle } from "./shared";
import { getAgentAnalytics, type AgentAnalytics, type AgentRecord } from "@/features/agent-studio/api/agents";
import { useT } from "@/lib/i18n/language-provider";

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

  useEffect(() => {
    getAgentAnalytics(agentId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [agentId]);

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
        <div className="flex flex-col gap-4 rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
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
            {/* There is no evaluator registry in the backend yet, so this deliberately renders
                an empty state rather than a dropdown of options that don't exist. The chosen id
                still persists once evaluators are introduced. */}
            <div className="rounded-xl bg-base px-3 py-2 text-sm text-ink-muted shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-pressed-dark">
              {t(
                "agentStudio.builder.tabs.advancedAnalytics.noEvaluators",
                "No evaluators configured — create one on the Evaluations page."
              )}
            </div>
          </Field>

          <Toggle
            label={t("agentStudio.builder.tabs.advancedAnalytics.autoEvaluate", "Auto-evaluate calls")}
            checked={agent.autoEvaluateCalls}
            onChange={(v) => onChange({ autoEvaluateCalls: v })}
            description={t(
              "agentStudio.builder.tabs.advancedAnalytics.autoEvaluateHint",
              "Automatically run quality analysis on all calls to this agent."
            )}
          />

          {agent.autoEvaluateCalls && (
            <div className="flex flex-col gap-4 rounded-xl bg-ink/[0.03] p-4 dark:bg-white/[0.03]">
              <div>
                <p className="text-sm font-semibold text-ink dark:text-ink-dark">
                  {t("agentStudio.builder.tabs.advancedAnalytics.sampling", "Evaluation sampling")}
                </p>
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                  {t(
                    "agentStudio.builder.tabs.advancedAnalytics.samplingHint",
                    "Reduce cost by evaluating only a subset of production calls. Does not affect playground sessions."
                  )}
                </p>
              </div>

              <NumberField
                label={t("agentStudio.builder.tabs.advancedAnalytics.samplePercentage", "Sample percentage")}
                value={agent.evaluationSamplePercentage}
                onChange={(v) => onChange({ evaluationSamplePercentage: v })}
                min={0}
                max={100}
                hint={t(
                  "agentStudio.builder.tabs.advancedAnalytics.samplePercentageHint",
                  "Percent of eligible production calls to evaluate (0–100). 100 = evaluate all."
                )}
              />

              <NumberField
                label={t("agentStudio.builder.tabs.advancedAnalytics.minDuration", "Minimum call duration (seconds)")}
                value={agent.evaluationMinCallDurationSec}
                onChange={(v) => onChange({ evaluationMinCallDurationSec: v })}
                min={0}
                hint={t(
                  "agentStudio.builder.tabs.advancedAnalytics.minDurationHint",
                  "Skip evaluation for calls shorter than this. 0 = no minimum."
                )}
              />
            </div>
          )}

          <Toggle
            label={t("agentStudio.builder.tabs.advancedAnalytics.autoEvaluatePlayground", "Auto-evaluate playground sessions")}
            checked={agent.autoEvaluatePlaygroundSessions}
            onChange={(v) => onChange({ autoEvaluatePlaygroundSessions: v })}
            description={t(
              "agentStudio.builder.tabs.advancedAnalytics.autoEvaluatePlaygroundHint",
              "Automatically run quality analysis on playground test sessions for this agent."
            )}
          />
        </div>
      )}

      <SectionHeading icon={BarChart3}>
        {t("agentStudio.builder.tabs.advancedAnalytics.sectionTitle", "Call Metrics")}
      </SectionHeading>

      {loading ? (
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("common.loading", "Loading…")}</p>
      ) : !data || data.totalCalls === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-base py-10 text-center shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          <PhoneCall className="text-ink-muted dark:text-ink-dark-muted" size={24} />
          <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.builder.tabs.advancedAnalytics.noCalls", "No calls yet for this agent — analytics will populate once real calls start coming in.")}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.totalCalls", "Total Calls")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">{data.totalCalls}</p>
            </div>
            <div className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.builder.tabs.advancedAnalytics.answeredCalls", "Answered")}</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink dark:text-ink-dark">{data.answeredCalls}</p>
            </div>
            <div className="rounded-xl bg-base p-4 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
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
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.builder.tabs.advancedAnalytics.dispositionBreakdown", "Disposition Breakdown")}
            </p>
            <div className="flex flex-col divide-y divide-ink/5 rounded-xl bg-base shadow-neu-pressed dark:divide-white/5 dark:bg-base-dark dark:shadow-neu-pressed-dark">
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

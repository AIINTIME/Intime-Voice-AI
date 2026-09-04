"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, FlaskConical, History } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { ScenarioResultPill } from "@/features/agent-studio/components/badges";
import { Drawer } from "@/components/ui/drawer";
import { GlassCard } from "@/components/ui/glass-card";
import { SyncedDiff } from "@/components/ui/synced-diff";
import { agents, regressionScenarios, regressionRuns, type RegressionScenario, type RegressionRun, type ScenarioResult } from "@/features/agent-studio/data/agent-studio";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { NewScenarioModal, loadStoredScenarios } from "@/features/agent-studio/components/new-scenario-modal";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

type View = "suite" | "history";

export default function RegressionTestsPage() {
  const t = useT();
  const [agentFilter, setAgentFilter] = useState(agents[0].id);
  const [view, setView] = useState<View>("suite");
  const [drawerScenario, setDrawerScenario] = useState<RegressionScenario | null>(null);
  const [drawerRun, setDrawerRun] = useState<RegressionRun | null>(null);
  const [newScenarioOpen, setNewScenarioOpen] = useState(false);
  const [storedScenarios, setStoredScenarios] = useState<RegressionScenario[]>([]);

  const [liveResults, setLiveResults] = useState<Record<string, ScenarioResult>>({});

  useEffect(() => {
    setStoredScenarios(loadStoredScenarios());
  }, []);

  const allScenarios = useMemo(() => [...regressionScenarios, ...storedScenarios], [storedScenarios]);
  const scenarios = allScenarios.filter((s) => s.agentId === agentFilter);
  const runs = regressionRuns.filter((r) => r.agentId === agentFilter);

  return (
    <>
      <AgentStudioPageHeader title={t("agentStudio.regressionTests.title", "Regression Tests")} />

      <ToolbarRow>
        <ToolbarSelect
          value={agentFilter}
          onChange={setAgentFilter}
          options={agents.map((a) => ({ label: a.name, value: a.id }))}
        />

        <div className="flex rounded-xl bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          {(["suite", "history"] as View[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ease-soft",
                view === v
                  ? "bg-accent-blue-500 text-white shadow-neu-raised-sm dark:shadow-none"
                  : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              )}
            >
              {v === "suite" ? t("agentStudio.regressionTests.suiteView", "Suite View") : t("agentStudio.regressionTests.runHistory", "Run History")}
            </button>
          ))}
        </div>

        <div className="ml-auto">
          <BlueButton onClick={() => setNewScenarioOpen(true)}>
            <Plus size={15} /> {t("agentStudio.regressionTests.newScenario", "New Scenario")}
          </BlueButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        {view === "suite" ? (
          <SuiteTable scenarios={scenarios} liveResults={liveResults} onRowClick={setDrawerScenario} />
        ) : (
          <HistoryTable runs={runs} onRowClick={setDrawerRun} />
        )}
      </ContentRegion>

      <Drawer
        open={!!drawerScenario}
        onClose={() => setDrawerScenario(null)}
        title={drawerScenario?.name ?? ""}
        subtitle={t("agentStudio.regressionTests.scenarioDetailSubtitle", "Scenario detail — expected vs. actual")}
        width="w-[640px]"
      >
        {drawerScenario && <ScenarioDiff scenario={drawerScenario} />}
      </Drawer>

      <Drawer
        open={!!drawerRun}
        onClose={() => setDrawerRun(null)}
        title={drawerRun ? `${t("agentStudio.regressionTests.run", "Run")} · ${drawerRun.versionTested}` : ""}
        subtitle={t("agentStudio.regressionTests.runDetailSubtitle", "Scoped to this run — synced-scroll transcript diff")}
        width="w-[640px]"
      >
        {drawerRun && <RunDiff run={drawerRun} />}
      </Drawer>

      <NewScenarioModal
        open={newScenarioOpen}
        onClose={() => setNewScenarioOpen(false)}
        defaultAgentId={agentFilter}
        onCreated={(scenario) => setStoredScenarios((prev) => [...prev, scenario])}
      />
    </>
  );
}

function SuiteTable({
  scenarios,
  liveResults,
  onRowClick,
}: {
  scenarios: RegressionScenario[];
  liveResults: Record<string, ScenarioResult>;
  onRowClick: (s: RegressionScenario) => void;
}) {
  const t = useT();
  if (scenarios.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
        <FlaskConical className="text-ink-muted dark:text-ink-dark-muted" size={28} />
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.regressionTests.suite.emptyState", "No scenarios for this agent yet.")}
        </p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {scenarios.map((s) => (
        <GlassCard key={s.id} className="flex cursor-pointer flex-col gap-3 p-5" onClick={() => onRowClick(s)}>
          <p className="truncate font-display text-base font-bold text-ink dark:text-ink-dark">{s.name}</p>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.regressionTests.suite.columns.inputSummary", "Input Summary")}
            </p>
            <p className="line-clamp-2 text-sm text-ink-muted dark:text-ink-dark-muted">{s.inputSummary}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.regressionTests.suite.columns.expectedOutcome", "Expected Outcome")}
            </p>
            <p className="line-clamp-2 text-sm text-ink-muted dark:text-ink-dark-muted">{s.expectedOutcome}</p>
          </div>
          <div className="mt-auto border-t border-ink/10 pt-3 dark:border-white/10">
            <ScenarioResultPill result={liveResults[s.id] ?? s.lastResult} />
          </div>
        </GlassCard>
      ))}
    </div>
  );
}

function HistoryTable({ runs, onRowClick }: { runs: RegressionRun[]; onRowClick: (r: RegressionRun) => void }) {
  const t = useT();
  if (runs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
        <History className="text-ink-muted dark:text-ink-dark-muted" size={28} />
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.regressionTests.history.emptyState", "No runs recorded for this agent yet.")}
        </p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {runs.map((r) => (
        <GlassCard key={r.id} className="flex cursor-pointer flex-col gap-3 p-5" onClick={() => onRowClick(r)}>
          <p className="truncate font-mono text-sm font-bold text-ink dark:text-ink-dark">{r.versionTested}</p>
          <div className="text-sm">
            <span className="text-status-success-text dark:text-status-success">{r.passCount} {t("agentStudio.regressionTests.history.pass", "pass")}</span>
            {" · "}
            <span className="text-status-danger-text dark:text-status-danger">{r.failCount} {t("agentStudio.regressionTests.history.fail", "fail")}</span>
          </div>
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{r.triggeredBy}</p>
          <p className="mt-auto border-t border-ink/10 pt-3 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
            {fmtDate(r.runAt)}
          </p>
        </GlassCard>
      ))}
    </div>
  );
}

function ScenarioDiff({ scenario }: { scenario: RegressionScenario }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5 px-6 py-5">
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.regressionTests.drawer.transcript", "Transcript")}</p>
        <div className="flex flex-col gap-2 rounded-xl bg-base p-3 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          {scenario.transcript.length === 0 && (
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{t("agentStudio.regressionTests.drawer.notYetRun", "Not yet run.")}</p>
          )}
          {scenario.transcript.map((t, i) => (
            <div key={i} className={cn("flex", t.speaker === "caller" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm",
                  t.speaker === "caller" ? "rounded-tr-sm bg-accent-blue-500 text-white" : "rounded-tl-sm bg-gradient-orchestration text-white"
                )}
              >
                {t.turn}
              </div>
            </div>
          ))}
        </div>
      </div>

      <SyncedDiff expected={scenario.expectedDiff} actual={scenario.actualDiff} />
    </div>
  );
}

function RunDiff({ run }: { run: RegressionRun }) {
  const scenarios = regressionScenarios.filter((s) => run.scenarioResults.some((r) => r.scenarioId === s.id));
  return (
    <div className="flex flex-col gap-5 px-6 py-5">
      {scenarios.map((s) => {
        const result = run.scenarioResults.find((r) => r.scenarioId === s.id)!;
        return (
          <div key={s.id} className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-ink dark:text-ink-dark">{s.name}</p>
              <ScenarioResultPill result={result.result} />
            </div>
            <SyncedDiff expected={s.expectedDiff} actual={s.actualDiff} />
          </div>
        );
      })}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { ToolbarSelect } from "@/components/calls/form-controls";
import { ScenarioResultPill } from "@/components/agent-studio/badges";
import { Drawer } from "@/components/ui/drawer";
import { SyncedDiff } from "@/components/ui/synced-diff";
import { agents, regressionScenarios, regressionRuns, type RegressionScenario, type RegressionRun, type ScenarioResult } from "@/lib/agent-studio-data";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { NewScenarioModal, loadStoredScenarios } from "@/components/agent-studio/new-scenario-modal";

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
                  ? "bg-gradient-orchestration text-white shadow-neu-raised-sm"
                  : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              )}
            >
              {v === "suite" ? t("agentStudio.regressionTests.suiteView", "Suite View") : t("agentStudio.regressionTests.runHistory", "Run History")}
            </button>
          ))}
        </div>

        <div className="ml-auto">
          <PurpleButton onClick={() => setNewScenarioOpen(true)}>
            <Plus size={15} /> {t("agentStudio.regressionTests.newScenario", "New Scenario")}
          </PurpleButton>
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
  return (
    <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-ink/10 bg-ink/[0.03] text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-dark-muted">
            <th className="w-[25%] px-4 py-3">{t("agentStudio.regressionTests.suite.columns.scenarioName", "Scenario Name")}</th>
            <th className="w-[30%] px-4 py-3">{t("agentStudio.regressionTests.suite.columns.inputSummary", "Input Summary")}</th>
            <th className="w-[30%] px-4 py-3">{t("agentStudio.regressionTests.suite.columns.expectedOutcome", "Expected Outcome")}</th>
            <th className="w-[15%] px-4 py-3">{t("agentStudio.regressionTests.suite.columns.lastResult", "Last Result")}</th>
          </tr>
        </thead>
        <tbody>
          {scenarios.map((s) => (
            <tr
              key={s.id}
              onClick={() => onRowClick(s)}
              className="cursor-pointer border-b border-ink/10 transition-colors hover:bg-accent-purple-50/40 dark:border-white/10 dark:hover:bg-accent-purple-500/[0.06]"
            >
              <td className="truncate px-4 py-3 font-medium text-ink dark:text-ink-dark">{s.name}</td>
              <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{s.inputSummary}</td>
              <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{s.expectedOutcome}</td>
              <td className="px-4 py-3">
                <ScenarioResultPill result={liveResults[s.id] ?? s.lastResult} />
              </td>
            </tr>
          ))}
          {scenarios.length === 0 && (
            <tr>
              <td colSpan={4} className="px-4 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.regressionTests.suite.emptyState", "No scenarios for this agent yet.")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function HistoryTable({ runs, onRowClick }: { runs: RegressionRun[]; onRowClick: (r: RegressionRun) => void }) {
  const t = useT();
  return (
    <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-ink/10 bg-ink/[0.03] text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-dark-muted">
            <th className="w-[20%] px-4 py-3">{t("agentStudio.regressionTests.history.columns.versionTested", "Version Tested")}</th>
            <th className="w-[20%] px-4 py-3">{t("agentStudio.regressionTests.history.columns.passFail", "Pass / Fail")}</th>
            <th className="w-[30%] px-4 py-3">{t("agentStudio.regressionTests.history.columns.runAt", "Run At")}</th>
            <th className="w-[30%] px-4 py-3">{t("agentStudio.regressionTests.history.columns.triggeredBy", "Triggered By")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr
              key={r.id}
              onClick={() => onRowClick(r)}
              className="cursor-pointer border-b border-ink/10 transition-colors hover:bg-accent-purple-50/40 dark:border-white/10 dark:hover:bg-accent-purple-500/[0.06]"
            >
              <td className="px-4 py-3 font-mono text-xs text-ink dark:text-ink-dark">{r.versionTested}</td>
              <td className="px-4 py-3">
                <span className="text-status-success-text dark:text-status-success">{r.passCount} {t("agentStudio.regressionTests.history.pass", "pass")}</span>
                {" · "}
                <span className="text-status-danger-text dark:text-status-danger">{r.failCount} {t("agentStudio.regressionTests.history.fail", "fail")}</span>
              </td>
              <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{fmtDate(r.runAt)}</td>
              <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">{r.triggeredBy}</td>
            </tr>
          ))}
          {runs.length === 0 && (
            <tr>
              <td colSpan={4} className="px-4 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.regressionTests.history.emptyState", "No runs recorded for this agent yet.")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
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

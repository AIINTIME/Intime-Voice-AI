"use client";

import { useEffect, useState } from "react";
import { Plus, FlaskConical, History, Play, Trash2, RefreshCw } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { ScenarioResultPill } from "@/features/agent-studio/components/badges";
import { Drawer } from "@/components/ui/drawer";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { NewScenarioModal } from "@/features/agent-studio/components/new-scenario-modal";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";
import {
  listScenarios,
  deleteScenario,
  buildScenario,
  runAllScenarios,
  listRuns,
  getRun,
  type RegressionScenarioRecord,
  type RegressionRunRecord,
  type RegressionRunDetailRecord,
} from "@/features/agent-studio/api/regression";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

function apiErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) return "Something went wrong";
  try {
    const parsed = JSON.parse(err.message);
    return parsed.detail?.message ?? parsed.detail ?? err.message;
  } catch {
    return err.message;
  }
}

type View = "suite" | "history";

export default function RegressionTestsPage() {
  const t = useT();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentFilter, setAgentFilter] = useState("");
  const [view, setView] = useState<View>("suite");
  const [scenarios, setScenarios] = useState<RegressionScenarioRecord[]>([]);
  const [runs, setRuns] = useState<RegressionRunRecord[]>([]);
  const [drawerScenario, setDrawerScenario] = useState<RegressionScenarioRecord | null>(null);
  const [drawerRun, setDrawerRun] = useState<RegressionRunDetailRecord | null>(null);
  const [newScenarioOpen, setNewScenarioOpen] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listAgents({ pageSize: 100 }).then((res) => {
      setAgents(res.agents);
      if (res.agents.length > 0) setAgentFilter((prev) => prev || res.agents[0].id);
    });
  }, []);

  function refreshScenarios() {
    if (!agentFilter) return;
    listScenarios(agentFilter).then((res) => setScenarios(res.scenarios)).catch(() => setScenarios([]));
  }

  function refreshRuns() {
    if (!agentFilter) return;
    listRuns(agentFilter).then((res) => setRuns(res.runs)).catch(() => setRuns([]));
  }

  useEffect(() => {
    refreshScenarios();
    refreshRuns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentFilter]);

  async function handleRunAll() {
    if (!agentFilter) return;
    setRunningAll(true);
    setError(null);
    try {
      await runAllScenarios(agentFilter);
      refreshScenarios();
      refreshRuns();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setRunningAll(false);
    }
  }

  async function handleBuildOne(id: string) {
    setBuildingId(id);
    setError(null);
    try {
      const res = await buildScenario(id);
      setScenarios((prev) => prev.map((s) => (s.id === id ? res.scenario : s)));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBuildingId(null);
    }
  }

  function handleDelete(id: string) {
    setScenarios((prev) => prev.filter((s) => s.id !== id));
    deleteScenario(id).catch(() => refreshScenarios());
  }

  async function openRun(run: RegressionRunRecord) {
    try {
      const detail = await getRun(run.id);
      setDrawerRun(detail);
    } catch {
      setError("Failed to load this run's details");
    }
  }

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

        <div className="ml-auto flex items-center gap-2">
          {view === "suite" && scenarios.length > 0 && (
            <BlueButton disabled={runningAll} onClick={handleRunAll}>
              <Play size={15} /> {runningAll ? t("agentStudio.regressionTests.running", "Running…") : t("agentStudio.regressionTests.runAll", "Run All")}
            </BlueButton>
          )}
          <BlueButton onClick={() => setNewScenarioOpen(true)}>
            <Plus size={15} /> {t("agentStudio.regressionTests.newScenario", "New Scenario")}
          </BlueButton>
        </div>
      </ToolbarRow>

      {error && (
        <p className="px-6 pt-3 text-xs text-status-danger-text dark:text-status-danger">{error}</p>
      )}

      <ContentRegion className="p-6">
        {view === "suite" ? (
          <SuiteTable
            scenarios={scenarios}
            buildingId={buildingId}
            onBuild={handleBuildOne}
            onDelete={handleDelete}
            onRowClick={setDrawerScenario}
          />
        ) : (
          <HistoryTable runs={runs} onRowClick={openRun} />
        )}
      </ContentRegion>

      <Drawer
        open={!!drawerScenario}
        onClose={() => setDrawerScenario(null)}
        title={drawerScenario?.name ?? ""}
        subtitle={t("agentStudio.regressionTests.scenarioDetailSubtitle", "Scenario detail — expected vs. actual")}
        width="w-[640px]"
      >
        {drawerScenario && <ScenarioDetail scenario={drawerScenario} />}
      </Drawer>

      <Drawer
        open={!!drawerRun}
        onClose={() => setDrawerRun(null)}
        title={drawerRun ? `${t("agentStudio.regressionTests.run", "Run")} · ${drawerRun.versionTested ? `v${drawerRun.versionTested}` : "Draft"}` : ""}
        subtitle={t("agentStudio.regressionTests.runDetailSubtitle", "Every scenario tested in this run")}
        width="w-[640px]"
      >
        {drawerRun && <RunDetail run={drawerRun} />}
      </Drawer>

      <NewScenarioModal
        open={newScenarioOpen}
        onClose={() => setNewScenarioOpen(false)}
        defaultAgentId={agentFilter}
        onCreated={() => {
          setNewScenarioOpen(false);
          refreshScenarios();
        }}
      />
    </>
  );
}

function SuiteTable({
  scenarios,
  buildingId,
  onBuild,
  onDelete,
  onRowClick,
}: {
  scenarios: RegressionScenarioRecord[];
  buildingId: string | null;
  onBuild: (id: string) => void;
  onDelete: (id: string) => void;
  onRowClick: (s: RegressionScenarioRecord) => void;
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
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-display text-base font-bold text-ink dark:text-ink-dark">{s.name}</p>
            <div className="flex shrink-0 items-center gap-1">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onBuild(s.id);
                }}
                disabled={buildingId === s.id}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-accent-blue-500/10 hover:text-accent-blue-600 dark:text-ink-dark-muted"
                aria-label="Run this scenario"
                title="Run this scenario"
              >
                <RefreshCw size={13} className={cn(buildingId === s.id && "animate-spin")} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(s.id);
                }}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/15"
                aria-label="Delete scenario"
                title="Delete scenario"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.regressionTests.suite.columns.inputSummary", "Caller's Question")}
            </p>
            <p className="line-clamp-2 text-sm text-ink-muted dark:text-ink-dark-muted">{s.callerInput}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.regressionTests.suite.columns.expectedOutcome", "Expected Outcome")}
            </p>
            <p className="line-clamp-2 text-sm text-ink-muted dark:text-ink-dark-muted">{s.expectedOutcome}</p>
          </div>
          <div className="mt-auto border-t border-ink/10 pt-3 dark:border-white/10">
            <ScenarioResultPill result={s.lastResult ?? "pending"} />
          </div>
        </GlassCard>
      ))}
    </div>
  );
}

function HistoryTable({ runs, onRowClick }: { runs: RegressionRunRecord[]; onRowClick: (r: RegressionRunRecord) => void }) {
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
          <p className="truncate font-mono text-sm font-bold text-ink dark:text-ink-dark">
            {r.versionTested ? `v${r.versionTested}` : "Draft"}
          </p>
          <div className="text-sm">
            <span className="text-status-success-text dark:text-status-success">{r.passCount} {t("agentStudio.regressionTests.history.pass", "pass")}</span>
            {" · "}
            <span className="text-status-danger-text dark:text-status-danger">{r.failCount} {t("agentStudio.regressionTests.history.fail", "fail")}</span>
          </div>
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{r.triggeredBy}</p>
          <p className="mt-auto border-t border-ink/10 pt-3 text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
            {fmtDate(r.createdAt)}
          </p>
        </GlassCard>
      ))}
    </div>
  );
}

function ScenarioDetail({ scenario }: { scenario: RegressionScenarioRecord }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5 px-6 py-5">
      <div className="flex items-center gap-2">
        <ScenarioResultPill result={scenario.lastResult ?? "pending"} />
        {scenario.lastRunAt && (
          <span className="text-xs text-ink-muted dark:text-ink-dark-muted">{fmtDate(scenario.lastRunAt)}</span>
        )}
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.regressionTests.drawer.callerInput", "Caller's Question")}
        </p>
        <p className="rounded-xl bg-base p-3 text-sm text-ink shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark">
          {scenario.callerInput}
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.regressionTests.drawer.expectedOutcome", "Expected Outcome")}
        </p>
        <p className="rounded-xl bg-accent-teal-50 p-3 text-sm text-ink dark:bg-accent-teal-500/10 dark:text-ink-dark">
          {scenario.expectedOutcome}
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.regressionTests.drawer.actualReply", "Agent's Actual Reply")}
        </p>
        <p className="rounded-xl bg-base p-3 text-sm text-ink shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark">
          {scenario.lastActualReply ?? t("agentStudio.regressionTests.drawer.notYetRun", "Not yet run.")}
        </p>
      </div>
      {scenario.lastReason && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.regressionTests.drawer.judgeReason", "Judge's Reason")}
          </p>
          <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{scenario.lastReason}</p>
        </div>
      )}
    </div>
  );
}

function RunDetail({ run }: { run: RegressionRunDetailRecord }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5 px-6 py-5">
      {run.results.map((r, i) => (
        <div key={i} className="flex flex-col gap-2 border-b border-ink/10 pb-4 last:border-0 dark:border-white/10">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-ink dark:text-ink-dark">{r.scenarioName}</p>
            <ScenarioResultPill result={r.result} />
          </div>
          <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{r.actualReply}</p>
          <p className="text-xs italic text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.regressionTests.drawer.judgeReason", "Judge's Reason")}: {r.reason}
          </p>
        </div>
      ))}
    </div>
  );
}

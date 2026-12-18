"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BarChart3, CalendarClock, ClipboardList, History, PhoneIncoming, PhoneOutgoing, Play, Plus, RefreshCw, Search, Sparkle, Trash2 } from "lucide-react";
import { AgentStudioPageHeader } from "@/features/agent-studio/components/agent-studio-shell";
import { AgentStatusPill, ScenarioResultPill } from "@/features/agent-studio/components/badges";
import { findCategory, tintStyles } from "@mock/agent-studio/categories";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { Drawer } from "@/components/ui/drawer";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { ItemGate } from "@/lib/auth/use-access";
import { ACTION_CAP, REGRESSION_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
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

type View = "scenarios" | "history";

export default function RegressionTestsPage() {
  const t = useT();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentFilter, setAgentFilter] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>("scenarios");
  const [scenarios, setScenarios] = useState<RegressionScenarioRecord[]>([]);
  const [runs, setRuns] = useState<RegressionRunRecord[]>([]);
  const [drawerScenario, setDrawerScenario] = useState<RegressionScenarioRecord | null>(null);
  const [drawerRun, setDrawerRun] = useState<RegressionRunDetailRecord | null>(null);
  const [newScenarioOpen, setNewScenarioOpen] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Phones show the suite list or the open suite, one at a time.
  const [mobileDetail, setMobileDetail] = useState(false);

  useEffect(() => {
    listAgents({ pageSize: 100 })
      .then((res) => {
        setAgents(res.agents);
        if (res.agents.length > 0) setAgentFilter((prev) => prev || res.agents[0].id);
      })
      .catch(() => setAgents([]))
      .finally(() => setAgentsLoading(false));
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

  const visibleAgents = useMemo(
    () => agents.filter((a) => !search || a.name.toLowerCase().includes(search.toLowerCase())),
    [agents, search]
  );
  const agent = agents.find((a) => a.id === agentFilter) ?? null;
  const category = findCategory(agent?.industry);
  const HeaderIcon = category?.icon ?? (agent?.type === "inbound" ? PhoneIncoming : PhoneOutgoing);

  const showDetail = mobileDetail && !!agent;

  const tabs: { key: View; label: string }[] = [
    { key: "scenarios", label: t("agentStudio.regressionTests.tabScenarios", "Test Scenarios") },
    { key: "history", label: t("agentStudio.regressionTests.runHistory", "Run History") },
  ];

  return (
    <>
      <AgentStudioPageHeader
        title={t("agentStudio.header.regressionTests.title", "Regression Tests")}
        subtitle={t("agentStudio.header.regressionTests.subtitle", "Run automated test suites to make sure agent changes don't break expected behaviour.")}
        icon={<BarChart3 size={24} />}
      />

      <div className="flex min-h-0 flex-1 gap-4 p-4 max-lg:flex-col max-lg:gap-3 max-sm:p-3">
        {/* ---- test suites (one per agent) ---- */}
        <aside className={cn("glass-card flex w-full flex-col gap-3.5 p-4 min-h-0 max-lg:flex-1 lg:max-h-full lg:w-[350px] lg:shrink-0 xl:w-[420px]", showDetail && "max-lg:hidden")}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[20px] font-bold tracking-[-0.02em] text-ink">
                {t("agentStudio.regressionTests.testSuites", "Test Suites")}
              </h2>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">
                {t("agentStudio.regressionTests.testSuitesHint", "Manage and run regression test scenarios")}
              </p>
            </div>
            <ItemGate sub={REGRESSION_SUB} item={ACTION_CAP.newScenario}>
              <button
                type="button"
                onClick={() => setNewScenarioOpen(true)}
                disabled={!agentFilter}
                className="flex h-11 shrink-0 items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
              >
                <Plus size={16} /> {t("agentStudio.regressionTests.newScenario", "New Scenario")}
              </button>
            </ItemGate>
          </div>

          <label className="glass-pill flex h-11 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("agentStudio.regressionTests.searchSuites", "Search test suites...")}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>

          <ul className="scrollbar-thin -mx-1 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto overscroll-contain px-1 py-1 [-webkit-overflow-scrolling:touch]">
            {agentsLoading && (
              <li className="shrink-0">
                <PageLoader size="md" label={t("common.loading", "Loading…")} />
              </li>
            )}
            {!agentsLoading && visibleAgents.length === 0 && (
              <li className="flex flex-1 items-center justify-center px-3 py-10 text-center text-sm text-ink-muted">
                {agents.length === 0
                  ? t("agentStudio.regressionTests.noAgents", "Create an agent first to add regression scenarios.")
                  : t("agentStudio.agents.list.emptyState", "No agents match these filters.")}
              </li>
            )}
            {visibleAgents.map((a) => {
              const selected = a.id === agentFilter;
              const cat = findCategory(a.industry);
              const Icon = cat?.icon ?? (a.type === "inbound" ? PhoneIncoming : PhoneOutgoing);
              return (
                <li key={a.id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    onClick={() => {
                      setAgentFilter(a.id);
                      setMobileDetail(true);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3.5 rounded-2xl border p-3 text-left transition-all duration-200",
                      selected
                        ? "border-accent-violet-500/45 bg-[linear-gradient(90deg,rgba(41,123,85,0.14),rgba(45,180,110,0.06))] shadow-[0_6px_18px_rgba(41,123,85,0.12)]"
                        : "border-white/80 bg-white/55 hover:-translate-y-px hover:bg-white/80"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]",
                        cat ? tintStyles[cat.tint].soft : "bg-ink/[0.06] text-ink-muted"
                      )}
                    >
                      <Icon size={22} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold text-ink">{a.name || "Untitled Agent"}</span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-ink-muted">
                        {[a.client, a.industry].filter(Boolean).join(" · ") || t("agentStudio.agents.list.card.noIndustry", "No industry set")}
                      </span>
                    </span>
                    <AgentStatusPill status={a.status} />
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* ---- selected suite ---- */}
        {/* Phones show one pane at a time: the list of suites until one is picked, then that suite (with a back button).
            So this pane stays hidden on a phone while none is open, and the list takes the full height. */}
        <section className={cn("glass-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", !showDetail && "max-lg:hidden")}>
          {agent ? (
            <>
              <button
                type="button"
                onClick={() => setMobileDetail(false)}
                className="flex h-12 shrink-0 items-center gap-2 bg-[linear-gradient(90deg,#14583a,#1d7a52)] px-4 text-[14px] font-semibold text-white transition-[filter] hover:brightness-110 active:brightness-95 lg:hidden"
              >
                <ArrowLeft size={18} /> {t("agentStudio.regressionTests.backToSuites", "Back to Test Suites")}
              </button>
              <header className="flex shrink-0 flex-wrap items-center gap-4 px-6 pb-3 pt-5 max-sm:items-start max-sm:gap-3 max-sm:px-4">
                <span
                  className={cn(
                    "flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[18px] max-sm:h-12 max-sm:w-12 border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]",
                    category ? tintStyles[category.tint].soft : "glass-tile"
                  )}
                >
                  <HeaderIcon size={28} />
                </span>
                <div className="min-w-0 flex-1 basis-[220px] max-sm:basis-[calc(100%-3.75rem)]">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="truncate font-display text-[24px] max-sm:text-[20px] font-bold tracking-[-0.02em] text-ink">{agent.name}</h2>
                    <AgentStatusPill status={agent.status} />
                  </div>
                  <p className="mt-1 text-[13.5px] text-ink-muted">
                    {[agent.client, agent.industry].filter(Boolean).join(" · ") || t("agentStudio.agents.list.card.noIndustry", "No industry set")}
                    {" · "}
                    {scenarios.length} {scenarios.length === 1 ? t("agentStudio.regressionTests.scenario", "scenario") : t("agentStudio.regressionTests.scenarios", "scenarios")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 max-sm:w-full max-sm:[&>*]:flex-1 max-sm:[&>button]:justify-center">
                  <button
                    type="button"
                    onClick={() => setView("history")}
                    className="flex h-11 items-center gap-2.5 rounded-[14px] border border-white bg-white/80 px-3 sm:px-5 text-[13.5px] font-semibold text-accent-violet-600 shadow-[0_4px_12px_rgba(41,123,85,0.08)] transition-colors hover:bg-white"
                  >
                    <CalendarClock size={17} /> {t("agentStudio.regressionTests.runHistory", "Run History")}
                  </button>
                  <ItemGate sub={REGRESSION_SUB} item={ACTION_CAP.runSuite}>
                    <button
                      type="button"
                      onClick={handleRunAll}
                      disabled={runningAll || scenarios.length === 0}
                      title={scenarios.length === 0 ? t("agentStudio.regressionTests.addFirst", "Add a scenario first") : undefined}
                      className="flex h-11 items-center gap-2.5 rounded-[14px] border border-white/35 bg-gradient-accent px-3 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50 sm:px-5"
                    >
                      {runningAll ? <Spinner size={16} className="!border-white/30 !border-t-white" /> : <Play size={16} />}
                      {runningAll ? t("agentStudio.regressionTests.running", "Running…") : t("agentStudio.regressionTests.runSuite", "Run Suite")}
                    </button>
                  </ItemGate>
                </div>
              </header>

              <div className="scrollbar-thin flex shrink-0 gap-[26px] overflow-x-auto border-b border-accent-violet-500/15 px-6 max-sm:gap-5 max-sm:px-4">
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setView(tab.key)}
                    className={cn(
                      "-mb-px whitespace-nowrap border-b-2 pb-3 pt-2.5 text-[14px] transition-colors max-sm:pb-3.5 max-sm:pt-3",
                      view === tab.key
                        ? "border-accent-violet-500 font-semibold text-accent-violet-500"
                        : "border-transparent text-ink-muted hover:text-ink"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {error && <p className="shrink-0 break-words px-6 pt-3 text-[13px] text-status-danger-text max-sm:px-4">{error}</p>}

              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-5 max-sm:p-3">
                {view === "scenarios" ? (
                  <ScenarioList
                    scenarios={scenarios}
                    buildingId={buildingId}
                    onBuild={handleBuildOne}
                    onDelete={handleDelete}
                    onOpen={setDrawerScenario}
                    onAdd={() => setNewScenarioOpen(true)}
                  />
                ) : (
                  <HistoryList runs={runs} onOpen={openRun} />
                )}
              </div>
            </>
          ) : agentsLoading ? (
            <PageLoader label={t("common.loading", "Loading…")} />
          ) : (
            <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-ink-muted">
              {t("agentStudio.regressionTests.noAgents", "Create an agent first to add regression scenarios.")}
            </div>
          )}
        </section>
      </div>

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

/** Soft illustration for "nothing here yet": a checklist card with a play badge on a glass blob. */
function EmptyIllustration({ icon: Icon }: { icon?: React.ElementType }) {
  return (
    <div className="relative mb-4 flex h-[190px] w-[250px] items-center justify-center">
      <div className="absolute inset-x-4 bottom-4 top-6 rounded-[46%] border border-white/70 bg-white/40 shadow-[0_8px_32px_rgba(41,123,85,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl" />
      <div className="relative flex h-[118px] w-[104px] flex-col justify-center gap-3.5 rounded-[18px] border border-white bg-white/90 px-4 shadow-[0_18px_40px_rgba(41,123,85,0.2)]">
        {Icon ? (
          <Icon size={38} className="mx-auto text-accent-violet-500" />
        ) : (
          [0, 1, 2].map((i) => (
            <span key={i} className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded-[4px] border-2 border-accent-violet-500" />
              <span className={cn("h-1.5 rounded-full bg-accent-violet-500/70", i === 1 ? "w-8" : "w-10")} />
            </span>
          ))
        )}
        <span className="absolute -bottom-3 -right-3 flex h-11 w-11 items-center justify-center rounded-full bg-gradient-accent text-white shadow-[0_8px_18px_rgba(41,123,85,0.4)]">
          <Play size={18} fill="currentColor" />
        </span>
      </div>
      <Sparkle size={16} fill="currentColor" className="star-twinkle absolute left-6 top-[88px] text-accent-blue-300" />
      <Sparkle size={20} fill="currentColor" className="star-twinkle star-twinkle-b absolute right-5 top-10 text-accent-violet-400" />
    </div>
  );
}

function ScenarioList({
  scenarios,
  buildingId,
  onBuild,
  onDelete,
  onOpen,
  onAdd,
}: {
  scenarios: RegressionScenarioRecord[];
  buildingId: string | null;
  onBuild: (id: string) => void;
  onDelete: (id: string) => void;
  onOpen: (s: RegressionScenarioRecord) => void;
  onAdd: () => void;
}) {
  const t = useT();
  if (scenarios.length === 0) {
    return (
      <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
        <EmptyIllustration />
        <h3 className="font-display text-[24px] font-bold tracking-[-0.02em] text-ink">
          {t("agentStudio.regressionTests.emptyTitle", "No scenarios added yet")}
        </h3>
        <p className="mt-2 max-w-[460px] text-[14.5px] leading-relaxed text-ink-muted">
          {t("agentStudio.regressionTests.emptyBody", "Create test scenarios to validate agent behaviour. Each scenario can simulate user inputs and verify the expected responses.")}
        </p>
        <ItemGate sub={REGRESSION_SUB} item={ACTION_CAP.newScenario}>
          <button
            type="button"
            onClick={onAdd}
            className="mt-6 flex h-12 items-center gap-2.5 rounded-2xl border border-white/35 bg-gradient-accent px-7 text-[14.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105"
          >
            <Plus size={17} /> {t("agentStudio.regressionTests.addScenario", "Add Scenario")}
          </button>
        </ItemGate>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
      {scenarios.map((s) => (
        <GlassCard key={s.id} className="flex cursor-pointer flex-col gap-3 p-5 hover:-translate-y-0.5 hover:shadow-glass-lg max-sm:p-4" onClick={() => onOpen(s)}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px]">
                <ClipboardList size={18} />
              </span>
              <p className="truncate font-display text-base font-bold text-ink">{s.name}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <ItemGate sub={REGRESSION_SUB} item={ACTION_CAP.buildScenario}>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onBuild(s.id);
                  }}
                  disabled={buildingId === s.id}
                  className="flex h-8 w-8 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-600 max-sm:h-10 max-sm:w-10"
                  aria-label="Run this scenario"
                  title="Run this scenario"
                >
                  <RefreshCw size={14} className={cn(buildingId === s.id && "animate-spin")} />
                </button>
              </ItemGate>
              <ItemGate sub={REGRESSION_SUB} item={ACTION_CAP.deleteScenario}>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(s.id);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text max-sm:h-10 max-sm:w-10"
                  aria-label="Delete scenario"
                  title="Delete scenario"
                >
                  <Trash2 size={14} />
                </button>
              </ItemGate>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#345746]">
              {t("agentStudio.regressionTests.suite.columns.inputSummary", "Caller's Question")}
            </p>
            <p className="mt-0.5 line-clamp-2 break-words text-[13.5px] text-ink-muted">{s.callerInput}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#345746]">
              {t("agentStudio.regressionTests.suite.columns.expectedOutcome", "Expected Outcome")}
            </p>
            <p className="mt-0.5 line-clamp-2 break-words text-[13.5px] text-ink-muted">{s.expectedOutcome}</p>
          </div>
          <div className="mt-auto border-t border-accent-violet-500/10 pt-3">
            <ScenarioResultPill result={s.lastResult ?? "pending"} />
          </div>
        </GlassCard>
      ))}
    </div>
  );
}

function HistoryList({ runs, onOpen }: { runs: RegressionRunRecord[]; onOpen: (r: RegressionRunRecord) => void }) {
  const t = useT();
  if (runs.length === 0) {
    return (
      <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
        <EmptyIllustration icon={History} />
        <h3 className="font-display text-[24px] font-bold tracking-[-0.02em] text-ink">
          {t("agentStudio.regressionTests.history.emptyTitle", "No runs yet")}
        </h3>
        <p className="mt-2 max-w-[420px] text-[14.5px] leading-relaxed text-ink-muted">
          {t("agentStudio.regressionTests.history.emptyState", "No runs recorded for this agent yet.")}
        </p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
      {runs.map((r) => (
        <GlassCard key={r.id} className="flex cursor-pointer flex-col gap-3 p-5 hover:-translate-y-0.5 hover:shadow-glass-lg max-sm:p-4" onClick={() => onOpen(r)}>
          <div className="flex items-center justify-between gap-3">
            <p className="truncate font-mono text-[15px] font-bold text-ink">{r.versionTested ? `v${r.versionTested}` : "Draft"}</p>
            <span className="shrink-0 text-[12.5px] text-ink-muted">{fmtDate(r.createdAt)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-status-success-bg px-3 py-1 text-xs font-semibold text-status-success-text">
              {r.passCount} {t("agentStudio.regressionTests.history.pass", "pass")}
            </span>
            <span className="rounded-full bg-status-danger-bg px-3 py-1 text-xs font-semibold text-status-danger-text">
              {r.failCount} {t("agentStudio.regressionTests.history.fail", "fail")}
            </span>
          </div>
          <p className="break-words border-t border-accent-violet-500/10 pt-3 text-xs text-ink-muted">{r.triggeredBy}</p>
        </GlassCard>
      ))}
    </div>
  );
}

function ScenarioDetail({ scenario }: { scenario: RegressionScenarioRecord }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5 px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <ScenarioResultPill result={scenario.lastResult ?? "pending"} />
        {scenario.lastRunAt && (
          <span className="text-xs text-ink-muted">{fmtDate(scenario.lastRunAt)}</span>
        )}
      </div>
      <div>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
          {t("agentStudio.regressionTests.drawer.callerInput", "Caller's Question")}
        </p>
        <p className="break-words p-3 text-sm text-ink rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)]">
          {scenario.callerInput}
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
          {t("agentStudio.regressionTests.drawer.expectedOutcome", "Expected Outcome")}
        </p>
        <p className="break-words rounded-xl bg-accent-violet-50 p-3 text-sm text-ink">
          {scenario.expectedOutcome}
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
          {t("agentStudio.regressionTests.drawer.actualReply", "Agent's Actual Reply")}
        </p>
        <p className="break-words p-3 text-sm text-ink rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)]">
          {scenario.lastActualReply ?? t("agentStudio.regressionTests.drawer.notYetRun", "Not yet run.")}
        </p>
      </div>
      {scenario.lastReason && (
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
            {t("agentStudio.regressionTests.drawer.judgeReason", "Judge's Reason")}
          </p>
          <p className="break-words text-sm text-ink-muted">{scenario.lastReason}</p>
        </div>
      )}
    </div>
  );
}

function RunDetail({ run }: { run: RegressionRunDetailRecord }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5 px-4 py-5 sm:px-6">
      {run.results.map((r, i) => (
        <div key={i} className="flex flex-col gap-2 border-b border-ink/10 pb-4 last:border-0">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 break-words text-sm font-semibold text-ink">{r.scenarioName}</p>
            <ScenarioResultPill result={r.result} />
          </div>
          <p className="break-words text-xs text-ink-muted">{r.actualReply}</p>
          <p className="break-words text-xs italic text-ink-muted">
            {t("agentStudio.regressionTests.drawer.judgeReason", "Judge's Reason")}: {r.reason}
          </p>
        </div>
      ))}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, FlaskConical, Rocket, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Agent, AgentStatus, AgentVersion } from "@/lib/agent-studio-data";
import { agentVersions, regressionScenarios } from "@/lib/agent-studio-data";
import { AgentStatusDropdown, RegressionResultPill } from "@/components/agent-studio/badges";
import { PurpleButton, TealButton } from "@/components/agent-studio/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";

import { PromptTab } from "./tabs/prompt-tab";
import { FlowTab } from "./tabs/flow-tab";
import { LlmTab } from "./tabs/llm-tab";
import { SttTab } from "./tabs/stt-tab";
import { TtsTab } from "./tabs/tts-tab";
import { EngineTab } from "./tabs/engine-tab";
import { CallTab } from "./tabs/call-tab";
import { ToolsKbTab } from "./tabs/tools-tab";
import { KnowledgeTab } from "./tabs/knowledge-tab";
import { ExtractionsTab } from "./tabs/extractions-tab";
import { RoutingTab } from "./tabs/routing-tab";

const internalTabs = [
  "Prompt",
  "Conversation Flow",
  "LLM",
  "Audio (STT)",
  "Audio (TTS)",
  "Engine",
  "Call",
  "Tools & Integrations",
  "Knowledge Base",
  "Extractions",
  "Inbound Routing",
] as const;
type InternalTab = (typeof internalTabs)[number];

const internalTabKeys: Record<InternalTab, string> = {
  "Prompt": "agentStudio.builder.tabs.prompt.tabLabel",
  "Conversation Flow": "agentStudio.builder.tabs.flow.tabLabel",
  "LLM": "agentStudio.builder.tabs.llm.tabLabel",
  "Audio (STT)": "agentStudio.builder.tabs.stt.tabLabel",
  "Audio (TTS)": "agentStudio.builder.tabs.tts.tabLabel",
  "Engine": "agentStudio.builder.tabs.engine.tabLabel",
  "Call": "agentStudio.builder.tabs.call.tabLabel",
  "Tools & Integrations": "agentStudio.builder.tabs.tools.tabLabel",
  "Knowledge Base": "agentStudio.builder.tabs.knowledge.tabLabel",
  "Extractions": "agentStudio.builder.tabs.extractions.tabLabel",
  "Inbound Routing": "agentStudio.builder.tabs.routing.tabLabel",
};

function fallbackVersions(agent: Agent): AgentVersion[] {
  return [
    {
      id: `${agent.id}_${agent.latestDraftVersion}`,
      agentId: agent.id,
      versionNumber: agent.latestDraftVersion,
      isPublished: false,
      createdBy: "You",
      createdAt: agent.createdAt ?? agent.lastEditedAt,
      regressionResult: agent.latestRegressionResult,
      promptText: "",
    },
  ];
}

export function AgentBuilder({ agent, onStatusChange }: { agent: Agent; onStatusChange?: (status: AgentStatus) => void }) {
  const t = useT();
  const [versions, setVersions] = useState<AgentVersion[]>(agentVersions[agent.id] ?? fallbackVersions(agent));
  const [selectedVersion, setSelectedVersion] = useState(versions[0]?.versionNumber ?? agent.latestDraftVersion);
  const [activeTab, setActiveTab] = useState<InternalTab>("Prompt");
  const [nameEditing, setNameEditing] = useState(false);
  const [name, setName] = useState(agent.name);
  const [saveStatus] = useState<"saved" | "saving">("saved");

  // Live regression-run progress persists across tab switches — simulated in-memory here.
  const [runInProgress, setRunInProgress] = useState(false);
  const [runProgress, setRunProgress] = useState(0);

  const currentVersion = versions.find((v) => v.versionNumber === selectedVersion) ?? versions[0];
  const agentScenarios = regressionScenarios.filter((s) => s.agentId === agent.id);

  const regressionPassed = currentVersion?.regressionResult === "pass";
  const publishBlockedReason = !regressionPassed
    ? `${t("agentStudio.builder.publishBlockedReasonPrefix", "Blocked: regression suite has not passed for")} ${selectedVersion}`
    : undefined;

  function runSuite() {
    if (runInProgress || !currentVersion) return;
    setRunInProgress(true);
    setRunProgress(0);
    const total = agentScenarios.length || 1;
    let done = 0;
    const interval = setInterval(() => {
      done += 1;
      setRunProgress(Math.round((done / total) * 100));
      if (done >= total) {
        clearInterval(interval);
        setRunInProgress(false);
        // No scenarios defined for this agent yet — nothing to fail against, so the run passes.
        const result = agentScenarios.length > 0 ? currentVersion.regressionResult : "pass";
        setVersions((prev) =>
          prev.map((v) => (v.versionNumber === currentVersion.versionNumber ? { ...v, regressionResult: result } : v))
        );
      }
    }, 700);
  }

  function publishVersion() {
    if (!currentVersion || !regressionPassed) return;
    setVersions((prev) =>
      prev.map((v) =>
        v.versionNumber === currentVersion.versionNumber
          ? { ...v, isPublished: true }
          : { ...v, isPublished: false }
      )
    );
    onStatusChange?.("active");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-ink/10 dark:border-white/10">
      {/* Builder header — h-14 */}
      <div className="flex h-14 shrink-0 items-center gap-4 border-b border-ink/10 bg-white/70 px-6 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex min-w-0 items-center gap-2">
          {nameEditing ? (
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setNameEditing(false)}
              onKeyDown={(e) => e.key === "Enter" && setNameEditing(false)}
              className="rounded-lg bg-base px-2 py-1 text-sm font-bold text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          ) : (
            <button
              onClick={() => setNameEditing(true)}
              className="flex items-center gap-1.5 truncate font-display text-sm font-bold text-ink hover:text-accent-purple-600 dark:text-ink-dark dark:hover:text-accent-purple-300"
              title={t("agentStudio.builder.clickToRename", "Click to rename")}
            >
              {name}
              <Pencil size={12} className="shrink-0 text-ink-muted dark:text-ink-dark-muted" />
            </button>
          )}
        </div>

        <VersionSelector
          versions={versions.map((v) => ({ version: v.versionNumber, result: v.regressionResult, published: v.isPublished }))}
          selected={selectedVersion}
          onSelect={setSelectedVersion}
        />

        {onStatusChange && <AgentStatusDropdown status={agent.status} onChange={onStatusChange} />}

        <span className="text-xs text-ink-muted dark:text-ink-dark-muted">
          {saveStatus === "saved"
            ? t("agentStudio.builder.allChangesSaved", "All changes saved")
            : t("agentStudio.builder.saving", "Saving…")}
        </span>

        <div className="ml-auto flex items-center gap-2">
          {runInProgress && (
            <span className="flex items-center gap-2 rounded-full bg-accent-teal-50 px-3 py-1.5 text-xs font-medium text-accent-teal-700 dark:bg-accent-teal-500/15 dark:text-accent-teal-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-teal-500" />
              {t("agentStudio.builder.runningSuite", "Running suite —")} {runProgress}%
            </span>
          )}
          <TealButton onClick={runSuite} disabled={runInProgress}>
            <FlaskConical size={14} /> {t("agentStudio.builder.runRegressionSuite", "Run Regression Suite")}
          </TealButton>
          <PurpleButton onClick={publishVersion} disabled={!regressionPassed} title={publishBlockedReason}>
            <Rocket size={14} /> {currentVersion?.isPublished ? t("agentStudio.builder.published", "Published") : t("agentStudio.builder.publishVersion", "Publish Version")}
          </PurpleButton>
        </div>
      </div>

      {/* Internal tab bar — h-12 */}
      <div className="scrollbar-none flex h-12 shrink-0 items-stretch gap-1 overflow-x-auto border-b border-ink/10 bg-base px-4 dark:border-white/10 dark:bg-base-dark">
        {internalTabs.map((tab) => {
          if (tab === "Inbound Routing" && agent.type !== "inbound") return null;
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "relative flex shrink-0 items-center px-3 text-sm font-medium transition-colors",
                activeTab === tab
                  ? "text-accent-purple-600 dark:text-accent-purple-300"
                  : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              )}
            >
              {t(internalTabKeys[tab], tab)}
              {activeTab === tab && (
                <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent-purple-500" />
              )}
            </button>
          );
        })}
      </div>

      {/* Inner content region — the only scroll region while inside the builder (Conversation Flow and Prompt manage their own internal scrolling instead) */}
      <div
        className={cn(
          activeTab === "Conversation Flow" || activeTab === "Prompt"
            ? "min-h-0 flex-1 overflow-hidden"
            : "scrollbar-thin min-h-0 flex-1 overflow-y-auto"
        )}
      >
        {activeTab === "Prompt" && <PromptTab promptText={currentVersion?.promptText ?? ""} />}
        {activeTab === "Conversation Flow" && <FlowTab />}
        {activeTab === "LLM" && <LlmTab />}
        {activeTab === "Audio (STT)" && <SttTab />}
        {activeTab === "Audio (TTS)" && <TtsTab />}
        {activeTab === "Engine" && <EngineTab />}
        {activeTab === "Call" && <CallTab />}
        {activeTab === "Tools & Integrations" && <ToolsKbTab agentId={agent.id} />}
        {activeTab === "Knowledge Base" && <KnowledgeTab agentId={agent.id} />}
        {activeTab === "Extractions" && <ExtractionsTab />}
        {activeTab === "Inbound Routing" && agent.type === "inbound" && <RoutingTab agentId={agent.id} />}
      </div>
    </div>
  );
}

function VersionSelector({
  versions,
  selected,
  onSelect,
}: {
  versions: { version: string; result: "pass" | "fail" | "never-run"; published: boolean }[];
  selected: string;
  onSelect: (v: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const current = versions.find((v) => v.version === selected);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-xl bg-base px-3 py-1.5 text-sm font-medium text-ink shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
      >
        <span className="font-mono">{selected}</span>
        {current?.published && (
          <span className="rounded-full bg-accent-purple-500 px-1.5 py-0.5 text-[9px] font-semibold text-white">{t("agentStudio.builder.liveBadge", "LIVE")}</span>
        )}
        <ChevronDown size={13} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full z-20 mt-1 w-64 overflow-hidden rounded-xl border border-ink/10 bg-white py-1 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
            {versions.map((v) => (
              <button
                key={v.version}
                onClick={() => {
                  onSelect(v.version);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
              >
                <span className="flex items-center gap-2 font-mono">
                  {v.version === selected && <Check size={13} className="text-accent-purple-600 dark:text-accent-purple-300" />}
                  {v.version}
                  {v.published && (
                    <span className="rounded-full bg-accent-purple-500 px-1.5 py-0.5 text-[9px] font-semibold text-white">{t("agentStudio.builder.liveBadge", "LIVE")}</span>
                  )}
                </span>
                <RegressionResultPill result={v.result} />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

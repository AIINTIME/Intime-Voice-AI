"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, FlaskConical, Rocket, Pencil, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  createAgent,
  updateAgent,
  getAgent,
  hasUnsavedChanges,
  toWritablePayload,
  listAgentVersions,
  publishAgentVersion,
  revertAgentVersion,
  type AgentRecord as Agent,
  type AgentStatus,
  type AgentVersionSummary,
} from "@/features/agent-studio/api/agents";
import { AgentStatusDropdown } from "@/features/agent-studio/components/badges";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { useT } from "@/lib/i18n/language-provider";
import { CreateVersionModal } from "./create-version-modal";
import { TestAgentModal } from "./test-agent-modal";

import { BasicSettingsTab } from "./tabs/basic-settings-tab";
import { VoiceModelsTab } from "./tabs/voice-models-tab";
import { FlowTab } from "./tabs/flow-tab";
import { ToolsCombinedTab } from "./tabs/tools-combined-tab";
import { TransfersTab } from "./tabs/transfers-tab";
import { AdvancedSettingsTab } from "./tabs/advanced-settings-tab";
import { BackgroundAudioTab } from "./tabs/background-audio-tab";
import { PostCallAnalysisTab } from "./tabs/post-call-analysis-tab";
import { AdvancedAnalyticsTab } from "./tabs/advanced-analytics-tab";

const internalTabs = [
  "Basic Settings",
  "Voice & Models",
  "Conversation Flow",
  "Tools",
  "Transfers",
  "Advanced Settings",
  "Background Audio",
  "Post-Call Analysis",
  "Advanced Analytics",
] as const;
type InternalTab = (typeof internalTabs)[number];

const internalTabKeys: Record<InternalTab, string> = {
  "Basic Settings": "agentStudio.builder.tabs.basicSettings.tabLabel",
  "Voice & Models": "agentStudio.builder.tabs.voiceModels.tabLabel",
  "Conversation Flow": "agentStudio.builder.tabs.flow.tabLabel",
  "Tools": "agentStudio.builder.tabs.tools.tabLabel",
  "Transfers": "agentStudio.builder.tabs.transfers.tabLabel",
  "Advanced Settings": "agentStudio.builder.tabs.advancedSettings.tabLabel",
  "Background Audio": "agentStudio.builder.tabs.backgroundAudio.tabLabel",
  "Post-Call Analysis": "agentStudio.builder.tabs.postCallAnalysis.tabLabel",
  "Advanced Analytics": "agentStudio.builder.tabs.advancedAnalytics.tabLabel",
};

/** "draft" selects the live-editable row itself; a number selects a past immutable snapshot. */
type SelectedVersion = "draft" | number;

export function AgentBuilder({
  agent: initialAgent,
  onStatusChange,
  mode = "edit",
}: {
  agent: Agent;
  onStatusChange?: (status: AgentStatus) => void;
  mode?: "create" | "edit";
}) {
  const t = useT();
  const router = useRouter();
  const isCreate = mode === "create";
  const [agent, setAgent] = useState<Agent>(initialAgent);
  // Last state the server confirmed. In create mode this starts as the pristine draft, so an
  // untouched builder is not considered dirty.
  const [savedAgent, setSavedAgent] = useState<Agent>(initialAgent);
  const [activeTab, setActiveTab] = useState<InternalTab>("Basic Settings");
  const [nameEditing, setNameEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [versions, setVersions] = useState<AgentVersionSummary[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<SelectedVersion>("draft");
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [reverting, setReverting] = useState(false);
  const [showTestAgent, setShowTestAgent] = useState(false);

  // Nothing reaches the API until the debounced autosave below runs — every tab edits local
  // state only, same as before, just without a manual Save button to trigger it.
  function patchAgent(patch: Partial<Agent>) {
    setAgent((prev) => ({ ...prev, ...patch }));
  }

  const dirty = hasUnsavedChanges(agent, savedAgent);
  // Name is the only hard requirement — `client` became optional when Basic Settings was
  // reduced to the prompt editor and stopped offering anywhere to enter one.
  const missingField = !agent.name.trim()
    ? t("agentStudio.builder.nameRequired", "Name is required")
    : undefined;

  async function loadVersions(agentId: string) {
    try {
      const res = await listAgentVersions(agentId);
      setVersions(res.versions);
    } catch {
      // Non-fatal — the version dropdown just stays empty; the builder itself still works.
    }
  }

  useEffect(() => {
    if (!isCreate && agent.id) loadVersions(agent.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCreate, initialAgent.id]);

  // Debounced autosave: creates the draft on first edit (create mode) or PATCHes it (edit mode).
  // Replaces the old explicit "Save" button — builder edits always persist to the draft row,
  // but never affect a live call until Publish snapshots them into a new version.
  useEffect(() => {
    if (!dirty || missingField) return;
    const timeout = setTimeout(async () => {
      setSaving(true);
      setSaveError(null);
      try {
        if (isCreate) {
          const created = await createAgent(toWritablePayload(agent));
          setSavedAgent(created);
          setAgent(created);
          // replace, not push, so Back doesn't land on the now-stale draft route.
          router.replace(`/agent-studio/agents/${created.id}`);
        } else {
          const updated = await updateAgent(agent.id, toWritablePayload(agent));
          setSavedAgent(updated);
        }
      } catch {
        setSaveError(t("agentStudio.builder.saveFailed", "Failed to save — check the connection and try again."));
      } finally {
        setSaving(false);
      }
    }, 700);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent, dirty, missingField, isCreate]);

  // Catches reloads and tab closes. Next's App Router has no supported hook for blocking soft
  // in-app navigation, so the header's "Unsaved changes" indicator covers that case.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ""; // Safari/Firefox still need the legacy form to show the prompt.
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  async function handlePublish(notes: string) {
    setPublishing(true);
    setPublishError(null);
    try {
      await publishAgentVersion(agent.id, notes.trim() || null);
      const updated = await getAgent(agent.id);
      setAgent(updated);
      setSavedAgent(updated);
      onStatusChange?.("active");
      await loadVersions(agent.id);
      setSelectedVersion(updated.liveVersion);
      setShowPublishModal(false);
    } catch {
      setPublishError(t("agentStudio.builder.createVersion.failed", "Failed to publish — check the connection and try again."));
    } finally {
      setPublishing(false);
    }
  }

  async function handleRevert(versionNumber: number) {
    if (reverting) return;
    setReverting(true);
    try {
      const reverted = await revertAgentVersion(agent.id, versionNumber);
      setAgent(reverted);
      setSavedAgent(reverted);
      await loadVersions(agent.id);
      setSelectedVersion(versionNumber);
    } catch {
      setSaveError(t("agentStudio.builder.revertFailed", "Failed to revert — check the connection and try again."));
    } finally {
      setReverting(false);
    }
  }

  const selectedVersionSummary =
    selectedVersion === "draft" ? undefined : versions.find((v) => v.versionNumber === selectedVersion);

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-ink/10 dark:border-white/10">
      {/* Builder header — h-14 */}
      <div className="flex h-14 shrink-0 items-center gap-4 border-b border-ink/10 bg-white/70 px-6 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex min-w-0 items-center gap-2">
          {nameEditing ? (
            <input
              autoFocus
              value={agent.name}
              onChange={(e) => patchAgent({ name: e.target.value })}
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
              {agent.name || t("agentStudio.builder.untitledAgent", "Untitled Agent")}
              <Pencil size={12} className="shrink-0 text-ink-muted dark:text-ink-dark-muted" />
            </button>
          )}
        </div>

        {!isCreate && (
          <VersionSelector
            versions={versions}
            liveVersion={agent.liveVersion}
            selected={selectedVersion}
            onSelect={setSelectedVersion}
          />
        )}

        {/* Status is a server-side field, so it only applies once the agent exists. */}
        {onStatusChange && !isCreate && <AgentStatusDropdown status={agent.status} onChange={onStatusChange} />}

        <span
          className={cn(
            "flex items-center gap-1.5 text-xs",
            saveError
              ? "text-status-danger-text dark:text-status-danger"
              : dirty
                ? "text-accent-amber-600 dark:text-accent-amber-300"
                : "text-ink-muted dark:text-ink-dark-muted"
          )}
        >
          {saving ? (
            t("agentStudio.builder.saving", "Saving…")
          ) : saveError ? (
            saveError
          ) : dirty ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {t("agentStudio.builder.unsavedChanges", "Unsaved changes")}
            </>
          ) : isCreate ? (
            t("agentStudio.builder.notSavedYet", "Not saved yet")
          ) : (
            t("agentStudio.builder.allChangesSaved", "All changes saved")
          )}
        </span>

        <div className="ml-auto flex items-center gap-2">
          <BlueButton
            onClick={() => setShowTestAgent(true)}
            disabled={isCreate || !agent.currentPublishedVersion}
            title={
              isCreate
                ? t("agentStudio.builder.publishBlockedUnsaved", "Save the agent before publishing")
                : !agent.currentPublishedVersion
                  ? t("agentStudio.builder.testAgent.needsPublish", "Publish a version before testing")
                  : undefined
            }
          >
            <FlaskConical size={14} /> {t("agentStudio.builder.testAgent.button", "Test Agent")}
          </BlueButton>
          <BlueButton
            onClick={() => setShowPublishModal(true)}
            disabled={isCreate || dirty}
            title={
              isCreate
                ? t("agentStudio.builder.publishBlockedUnsaved", "Save the agent before publishing")
                : dirty
                  ? t("agentStudio.builder.publishBlockedDirty", "Waiting for autosave to finish…")
                  : undefined
            }
          >
            <Rocket size={14} /> {t("agentStudio.builder.publishVersion", "Publish")}
          </BlueButton>
        </div>
      </div>

      {selectedVersionSummary && (
        <div className="flex items-start justify-between gap-4 border-b border-ink/10 bg-accent-purple-50/60 px-6 py-2.5 dark:border-white/10 dark:bg-accent-purple-500/10">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink dark:text-ink-dark">
              v{selectedVersionSummary.versionNumber} {t("agentStudio.builder.versionNotesLabel", "Notes")}
            </p>
            <p className="truncate text-xs text-ink-muted dark:text-ink-dark-muted">
              {selectedVersionSummary.notes || t("agentStudio.builder.versionNoNotes", "No notes for this version.")}
            </p>
          </div>
          {!selectedVersionSummary.isLive && (
            <button
              onClick={() => handleRevert(selectedVersionSummary.versionNumber)}
              disabled={reverting}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent-purple-500 px-3 py-1.5 text-xs font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw size={12} />
              {reverting
                ? t("agentStudio.builder.reverting", "Reverting…")
                : t("agentStudio.builder.revertToVersion", "Revert to this version")}
            </button>
          )}
        </div>
      )}

      {/* Internal tab bar — h-12 */}
      <div className="scrollbar-none flex h-12 shrink-0 items-stretch gap-1 overflow-x-auto border-b border-ink/10 bg-base px-4 dark:border-white/10 dark:bg-base-dark">
        {internalTabs.map((tab) => (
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
        ))}
      </div>

      {/* Inner content region — the only scroll region while inside the builder (Conversation Flow and Basic Settings manage their own internal scrolling instead) */}
      <div
        className={cn(
          activeTab === "Conversation Flow" || activeTab === "Basic Settings"
            ? "min-h-0 flex-1 overflow-hidden"
            : "scrollbar-thin min-h-0 flex-1 overflow-y-auto"
        )}
      >
        {activeTab === "Basic Settings" && <BasicSettingsTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Voice & Models" && <VoiceModelsTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Conversation Flow" && <FlowTab />}
        {activeTab === "Tools" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.tools", "Save this agent first to attach tools and knowledge bases.")} />
          ) : (
            <ToolsCombinedTab agentId={agent.id} agent={agent} onChange={patchAgent} />
          ))}
        {activeTab === "Transfers" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.transfers", "Save this agent first to configure transfers.")} />
          ) : (
            <TransfersTab agent={agent} onChange={patchAgent} />
          ))}
        {activeTab === "Advanced Settings" && <AdvancedSettingsTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Background Audio" && <BackgroundAudioTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Post-Call Analysis" && <PostCallAnalysisTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Advanced Analytics" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.analytics", "Save this agent first to see its call analytics.")} />
          ) : (
            <AdvancedAnalyticsTab agentId={agent.id} agent={agent} onChange={patchAgent} />
          ))}
      </div>

      {showPublishModal && (
        <CreateVersionModal
          onCancel={() => {
            setShowPublishModal(false);
            setPublishError(null);
          }}
          onCreate={handlePublish}
          submitting={publishing}
          error={publishError}
        />
      )}

      {showTestAgent && <TestAgentModal agentId={agent.id} onClose={() => setShowTestAgent(false)} />}
    </div>
  );
}

/** These tabs talk to the API keyed by agent id, which a draft doesn't have yet. */
function SaveFirstNotice({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <Pencil className="text-ink-muted dark:text-ink-dark-muted" size={26} />
      <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{message}</p>
    </div>
  );
}

function VersionSelector({
  versions,
  liveVersion,
  selected,
  onSelect,
}: {
  versions: AgentVersionSummary[];
  liveVersion: number;
  selected: SelectedVersion;
  onSelect: (v: SelectedVersion) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const selectedLabel = selected === "draft" ? t("agentStudio.builder.draftLabel", "Draft") : `v${selected}`;
  const selectedIsLive = selected !== "draft" && selected === liveVersion;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-xl bg-base px-3 py-1.5 text-sm font-medium text-ink shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
      >
        <span className="font-mono">{selectedLabel}</span>
        {selectedIsLive && (
          <span className="rounded-full bg-accent-purple-500 px-1.5 py-0.5 text-[9px] font-semibold text-white">{t("agentStudio.builder.liveBadge", "LIVE")}</span>
        )}
        <ChevronDown size={13} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full z-20 mt-1 w-64 overflow-hidden rounded-xl border border-ink/10 bg-white py-1 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
            <button
              onClick={() => {
                onSelect("draft");
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
            >
              {selected === "draft" && <Check size={13} className="text-accent-purple-600 dark:text-accent-purple-300" />}
              <span className="font-mono">{t("agentStudio.builder.draftLabel", "Draft")}</span>
            </button>
            {versions.length === 0 && (
              <p className="px-3 py-2 text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("agentStudio.builder.noVersionsYet", "No versions published yet")}
              </p>
            )}
            {versions.map((v) => (
              <button
                key={v.id}
                onClick={() => {
                  onSelect(v.versionNumber);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
              >
                <span className="flex items-center gap-2 font-mono">
                  {selected === v.versionNumber && <Check size={13} className="text-accent-purple-600 dark:text-accent-purple-300" />}
                  v{v.versionNumber}
                  {v.isLive && (
                    <span className="rounded-full bg-accent-purple-500 px-1.5 py-0.5 text-[9px] font-semibold text-white">{t("agentStudio.builder.liveBadge", "LIVE")}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

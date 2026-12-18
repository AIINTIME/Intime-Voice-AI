"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, EllipsisVertical, ChevronsLeft, ChevronsRight, PhoneIncoming, PhoneOutgoing, Pencil, Play, Rocket, RotateCcw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  createAgent,
  deleteAgent,
  deleteAgentVersion,
  getAgentLimits,
  updateAgent,
  getAgent,
  hasUnsavedChanges,
  differsFromSnapshot,
  getAgentVersion,
  toWritablePayload,
  listAgentVersions,
  publishAgentVersion,
  revertAgentVersion,
  type AgentLimits,
  type AgentRecord as Agent,
  type AgentStatus,
  type AgentVersionSummary,
} from "@/features/agent-studio/api/agents";
import { AgentStatusDropdown, AgentStatusPill } from "@/features/agent-studio/components/badges";
import { ReadOnlyScope, VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { useShowTestAdminLocked } from "@/lib/auth/test-admin-gate";
import { ACTION_CAP, AGENTS_SUB, TAB_CAP, cappedTabs, viewOnlyReason, withoutCappedFields } from "./tab-caps";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { CategoryBadge, CategorySelect } from "@/features/agent-studio/components/category-picker";
import { findCategory, tintStyles } from "@mock/agent-studio/categories";
import { useAgentListToggle, useSaveStateReporter } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { BotOffCircleIcon } from "@/components/ui/bot-off-icon";
import { useT } from "@/lib/i18n/language-provider";
import { CreateVersionModal } from "./create-version-modal";
import { limitReason } from "./limit-reason";
import { TestAgentModal } from "./test-agent-modal";

import { BasicSettingsTab } from "./tabs/basic-settings-tab";
import { VoiceModelsTab } from "./tabs/voice-models-tab";
import { ToolsCombinedTab } from "./tabs/tools-combined-tab";
import { TransfersTab } from "./tabs/transfers-tab";
import { AdvancedSettingsTab } from "./tabs/advanced-settings-tab";
import { BackgroundAudioTab } from "./tabs/background-audio-tab";
import { PostCallAnalysisTab } from "./tabs/post-call-analysis-tab";
import { AdvancedAnalyticsTab } from "./tabs/advanced-analytics-tab";

const internalTabs = [
  "Basic Settings",
  "Voice & Models",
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
  const agentList = useAgentListToggle();
  const isCreate = mode === "create";
  // View access: the agent is shown read-only and nothing may write, run or publish.
  const access = useAccess();
  const canEdit = access.canEdit(AGENTS_SUB);
  // A test account sees every tab and button here exactly as an Admin would: nothing is hidden. Only Basic Settings
  // actually works — every other tab, Test Agent, Publish/Unpublish, the version selector, Revert, Delete version and
  // the Edit/Delete menu pop up "not available" instead of acting (see guardTestAdmin below).
  const testAdmin = access.isTestAdmin;
  const showLocked = useShowTestAdminLocked();
  /** Wraps a handler so a test_admin account sees the popup instead of the real action; everyone else is unaffected. */
  function guardTestAdmin<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
    return (...args) => {
      if (testAdmin) {
        showLocked();
        return;
      }
      fn(...args);
    };
  }
  // The platform can lower single tabs and buttons to View for the whole company (the Admin included). The server refuses the
  // change too; this only decides what is shown and what is sent.
  const lockedTabs = cappedTabs(access.caps);
  const canTest = access.canEditItem(AGENTS_SUB, ACTION_CAP.test);
  const canPublish = access.canEditItem(AGENTS_SUB, ACTION_CAP.publish);
  // A revert rewrites every tab from the old version, so it is off while any tab is View only.
  const canRevert = access.canEditItem(AGENTS_SUB, ACTION_CAP.revert) && lockedTabs.length === 0;
  // Changing the name, category or client, and deleting the agent, are two more buttons the platform can lower to View.
  const canEditDetails = access.canEditItem(AGENTS_SUB, ACTION_CAP.editDetails);
  const canDelete = access.canEditItem(AGENTS_SUB, ACTION_CAP.deleteAgent);
  const [agent, setAgent] = useState<Agent>(initialAgent);
  // Last state the server confirmed. In create mode this starts as the pristine draft, so an
  // untouched builder is not considered dirty.
  const [savedAgent, setSavedAgent] = useState<Agent>(initialAgent);
  // Status is changed from outside the builder (Unpublish, the status dropdown, Publish) and arrives
  // as a new prop. The builder keeps its own editable copy, so carry the new status across —
  // otherwise the header keeps showing the old status and the Publish/Unpublish button never flips.
  const [seenStatus, setSeenStatus] = useState(initialAgent.status);
  if (initialAgent.status !== seenStatus) {
    setSeenStatus(initialAgent.status);
    setAgent((prev) => ({ ...prev, status: initialAgent.status }));
    setSavedAgent((prev) => ({ ...prev, status: initialAgent.status }));
  }
  const [activeTab, setActiveTab] = useState<InternalTab>("Basic Settings");
  const tabBarRef = useRef<HTMLDivElement>(null);
  // Phones: the tab strip scrolls sideways, so keep the chosen tab in view.
  useEffect(() => {
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    tabBarRef.current?.querySelector<HTMLElement>("[data-active=true]")?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [activeTab]);
  // A brand-new agent opens with the name + category editor showing; existing ones via the pencil.
  const [nameEditing, setNameEditing] = useState(isCreate);
  // What the name/category were when editing began, so Cancel can put them back.
  const editSnapshot = useRef<{ name: string; industry: string | null }>({ name: initialAgent.name, industry: initialAgent.industry });

  function startEditing() {
    if (!canEditDetails && !isCreate) return;
    editSnapshot.current = { name: agent.name, industry: agent.industry };
    setNameEditing(true);
  }

  function cancelEditing() {
    // A draft nobody has saved yet: cancelling abandons it. Otherwise undo this edit session's changes.
    if (isCreate) {
      router.push("/agent-studio/agents");
      return;
    }
    patchAgent(editSnapshot.current);
    setNameEditing(false);
  }
  const [saveError, setSaveError] = useState<string | null>(null);
  // The id of an agent this builder created during a Publish that then failed, so a retry updates it instead of creating a second one.
  const createdId = useRef<string | null>(null);

  const [versions, setVersions] = useState<AgentVersionSummary[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<SelectedVersion>("draft");
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [reverting, setReverting] = useState(false);
  const [deletingVersion, setDeletingVersion] = useState(false);
  const [limits, setLimits] = useState<AgentLimits | null>(null);
  const [showTestAgent, setShowTestAgent] = useState(false);

  // Nothing reaches the API while the person edits: every tab changes this local copy only. Publish Agent saves it and publishes it in one go,
  // and Undo Changes throws the unsaved edits away. There is no autosave.
  function patchAgent(patch: Partial<Agent>) {
    setAgent((prev) => ({ ...prev, ...patch }));
  }

  const dirty = canEdit && hasUnsavedChanges(agent, savedAgent);

  // Surface progress in the page header (beside the section tabs). "Unsaved changes" is shown next to the buttons instead, so it is not repeated here.
  const reportSaveState = useSaveStateReporter();
  useEffect(() => {
    if (publishing) reportSaveState({ kind: "saving" });
    else if (saveError) reportSaveState({ kind: "error", message: saveError });
    else if (dirty || isCreate) reportSaveState(null);
    else reportSaveState({ kind: "saved", at: savedAgent.updatedAt });
    return () => reportSaveState(null);
  }, [publishing, saveError, dirty, isCreate, savedAgent.updatedAt, reportSaveState]);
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

  // What the live (published) version holds, to tell whether anything has changed since it was published. Publish stays off until it has.
  // `data: null` = it could not be read; then Publish is left on rather than blocking a real change.
  const [liveSnapshot, setLiveSnapshot] = useState<{ version: number; data: Record<string, unknown> | null } | null>(null);
  const hasPublished = !isCreate && Boolean(agent.currentPublishedVersion);
  useEffect(() => {
    if (!hasPublished || !agent.id) return;
    let cancelled = false;
    const version = agent.liveVersion;
    getAgentVersion(agent.id, version)
      .then((v) => !cancelled && setLiveSnapshot({ version, data: v.snapshot }))
      .catch(() => !cancelled && setLiveSnapshot({ version, data: null }));
    return () => {
      cancelled = true;
    };
  }, [hasPublished, agent.id, agent.liveVersion]);
  const liveReady = hasPublished && liveSnapshot?.version === agent.liveVersion;
  const snapshotLoading = hasPublished && !liveReady;
  // Publish and Undo Changes stay off until the person changes something on screen. Once published, the saved version is the new starting point.
  const hasPendingChanges = dirty;
  const canPublishNow = canEdit && !missingField && hasPendingChanges && !publishing;

  // The company's versions-per-agent limit, shown in the version list. Non-fatal: without it the list simply shows no "n of max" line.
  useEffect(() => {
    let cancelled = false;
    getAgentLimits()
      .then((res) => !cancelled && setLimits(res))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Saves what is on screen: creates the agent (a new one) or updates it. Called by Publish only. Returns the agent's id.
  async function persistDraft(): Promise<string> {
    if (isCreate && !createdId.current) {
      const created = await createAgent(withoutCappedFields(toWritablePayload(agent), access.caps));
      createdId.current = created.id;
      setSavedAgent(created);
      setAgent(created);
      return created.id;
    }
    const id = createdId.current ?? agent.id;
    if (dirty) {
      const payload = withoutCappedFields(toWritablePayload(agent), access.caps);
      // "Edit name and category" at View: the name, category and client are not sent at all, so a save of another setting cannot trip the lock.
      if (!canEditDetails) for (const field of ["name", "client", "industry"] as const) delete (payload as Record<string, unknown>)[field];
      const updated = await updateAgent(id, payload);
      setSavedAgent(updated);
    }
    return id;
  }

  // Throws away every unsaved edit and shows what was last saved (a new agent goes back to its blank form).
  function restoreDefault() {
    setAgent(savedAgent);
    setSaveError(null);
    if (!isCreate) setNameEditing(false);
  }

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
      const id = await persistDraft();
      await publishAgentVersion(id, notes.trim() || null);
      const updated = await getAgent(id);
      setAgent(updated);
      setSavedAgent(updated);
      onStatusChange?.("active");
      window.dispatchEvent(new Event("agents:changed"));
      await loadVersions(id);
      setSelectedVersion(updated.liveVersion);
      setShowPublishModal(false);
      // replace, not push, so Back doesn't land on the now-stale new-agent route.
      if (isCreate) router.replace(`/agent-studio/agents/${id}`);
    } catch (err) {
      setPublishError(viewOnlyReason(err) ?? limitReason(err) ?? t("agentStudio.builder.createVersion.failed", "Failed to publish — check the connection and try again."));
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
    } catch (err) {
      setSaveError(viewOnlyReason(err) ?? t("agentStudio.builder.revertFailed", "Failed to revert — check the connection and try again."));
    } finally {
      setReverting(false);
    }
  }

  async function handleDeleteVersion(versionNumber: number) {
    if (deletingVersion) return;
    if (!window.confirm(t("agentStudio.builder.deleteVersionConfirm", `Delete version v${versionNumber} for good? This cannot be undone.`))) return;
    setDeletingVersion(true);
    try {
      await deleteAgentVersion(agent.id, versionNumber);
      await loadVersions(agent.id);
      setSelectedVersion("draft");
    } catch (err) {
      setSaveError(viewOnlyReason(err) ?? limitReason(err) ?? t("agentStudio.builder.deleteVersionFailed", "Failed to delete the version — check the connection and try again."));
    } finally {
      setDeletingVersion(false);
    }
  }

  const selectedVersionSummary =
    selectedVersion === "draft" ? undefined : versions.find((v) => v.versionNumber === selectedVersion);

  const TypeIcon = agent.type === "inbound" ? PhoneIncoming : PhoneOutgoing;
  const category = findCategory(agent.industry);
  // Live = status active. Unpublishing sets it to "paused", which the UI calls Inactive.
  const isPublished = !isCreate && Boolean(onStatusChange) && agent.status === "active";

  // The ⋮ menu is built once and shown in one of two places (beside Publish on desktop, top right of the header on phones).
  const moreMenu = canEdit ? (
    <MoreMenu
      label={t("agentStudio.builder.moreOptions", "More options")}
      editLabel={t("agentStudio.builder.editDetails", "Edit")}
      onEdit={guardTestAdmin(startEditing)}
      editDisabled={!isCreate && !canEditDetails}
      deleteDisabled={!canDelete}
      deleteLabel={t("agentStudio.agents.list.rowActions.delete", "Delete agent")}
      onDelete={
        isCreate
          ? undefined
          : guardTestAdmin(async () => {
              if (!window.confirm(`${t("agentStudio.agents.list.rowActions.delete", "Delete agent")}: ${agent.name || t("agentStudio.builder.untitledAgent", "Untitled Agent")}?`)) return;
              try {
                await deleteAgent(agent.id);
                window.dispatchEvent(new Event("agents:changed"));
                router.replace("/agent-studio/agents");
              } catch {
                setSaveError(t("agentStudio.builder.deleteFailed", "Failed to delete — check the connection and try again."));
              }
            })
      }
    />
  ) : null;

  return (
    // Phones: the whole card scrolls (header, then tabs pinned at the top, then the tab content), so the form gets the full screen height.
    <div className="glass-card flex min-h-0 flex-1 flex-col max-md:overflow-y-auto max-md:overscroll-contain">
      {/* Builder header */}
      {/* 18px on top, like the All Agents header beside it, so the "+" button and this row start on the same line. */}
      <div className="flex shrink-0 flex-wrap items-start gap-x-3 gap-y-4 px-[22px] pb-4 pt-[18px] max-md:gap-y-3 max-md:px-4">
        {/* Phones show one pane at a time, so this is the way back to the agent list. */}
        {agentList && (
          <Link
            href="/agent-studio/agents"
            className="-ml-2 hidden min-h-10 w-full items-center gap-1.5 rounded-lg px-2 text-[13.5px] font-semibold text-accent-violet-600 max-md:flex"
          >
            <ArrowLeft size={16} /> {t("agentStudio.builder.notFound.backLink", "Back to Agents")}
          </Link>
        )}
        {/* Hides or shows the All Agents list: a plain blue double arrow, pointing the way the list will move. */}
        {agentList && (
          <button
            type="button"
            onClick={() => agentList.setCollapsed(!agentList.collapsed)}
            aria-controls="agents-list-panel"
            aria-expanded={!agentList.collapsed}
            aria-label={agentList.collapsed ? t("agentStudio.builder.showAgentList", "Show agents list") : t("agentStudio.builder.hideAgentList", "Hide agents list")}
            title={agentList.collapsed ? t("agentStudio.builder.showAgentList", "Show agents list") : t("agentStudio.builder.hideAgentList", "Hide agents list")}
            className={cn(
              // Just an arrow: no box, fill or shadow. The click area stays as tall as the agent icon so the header lines up as before.
              "flex h-[60px] w-8 shrink-0 items-center justify-center self-center rounded-lg text-accent-violet-500 transition-[color,transform] max-md:hidden duration-200 hover:text-accent-violet-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500/60",
              agentList.collapsed ? "hover:translate-x-0.5" : "hover:-translate-x-0.5"
            )}
          >
            {agentList.collapsed ? <ChevronsRight size={28} strokeWidth={2.4} /> : <ChevronsLeft size={28} strokeWidth={2.4} />}
          </button>
        )}
        <span
          className={cn(
            "flex h-[60px] w-[60px] shrink-0 items-center justify-center self-center rounded-[18px] text-white transition-all duration-300 max-md:h-12 max-md:w-12",
            category
              ? tintStyles[category.tint].solid
              : "bg-[linear-gradient(145deg,#2caf6f,#297b55)] shadow-[0_12px_24px_rgba(41,123,85,0.32),inset_0_1px_0_rgba(255,255,255,0.5)]"
          )}
        >
          {category ? <category.icon size={28} /> : <TypeIcon size={28} />}
        </span>

        {/* basis-4: the name column keeps a small minimum, so the action buttons wrap below it instead of squeezing the name to nothing.
            The arrow, the icon and this column are all centred on the same line, so the left part sits exactly in the middle of this one. */}
        <div className="flex min-w-0 grow basis-4 flex-col gap-1.5 self-center">
          {/* Name + edit/done */}
          <div className="flex min-h-9 flex-wrap items-center gap-2.5">
            {nameEditing ? (
              <input
                autoFocus
                value={agent.name}
                onChange={(e) => patchAgent({ name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setNameEditing(false);
                  else if (e.key === "Escape") cancelEditing();
                }}
                placeholder={t("agentStudio.builder.untitledAgent", "Untitled Agent")}
                style={{ width: `${Math.max(agent.name.length, 14) + 2}ch` }}
                className="-ml-[11px] h-9 min-w-0 max-w-full max-md:!w-auto max-md:flex-1 rounded-[10px] border border-accent-violet-500/40 bg-white/80 px-2.5 py-0 font-display text-[20px] leading-none font-bold tracking-[-0.02em] text-ink outline-none placeholder:font-semibold placeholder:text-ink-muted/60 focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
              />
            ) : (
              <h2 className="min-w-0 max-w-full truncate font-display text-[21px] font-bold leading-9 tracking-[-0.02em] text-ink">
                {agent.name || t("agentStudio.builder.untitledAgent", "Untitled Agent")}
              </h2>
            )}
            {/* Done / Cancel sit right after the name while editing; Edit lives in the ⋮ menu */}
            {nameEditing && (
              <button
                type="button"
                onClick={() => setNameEditing(false)}
                aria-label={t("agentStudio.builder.doneEditing", "Done")}
                title={t("agentStudio.builder.doneEditing", "Done")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] max-md:h-10 max-md:w-10 bg-[linear-gradient(145deg,#4ade80,#16a34a)] text-white shadow-[0_6px_14px_rgba(22,163,74,0.35)] transition-all duration-200 hover:brightness-105 active:scale-95"
              >
                <Check size={16} strokeWidth={2.6} />
              </button>
            )}
            {nameEditing && (
              <button
                type="button"
                onClick={cancelEditing}
                aria-label={t("agentStudio.builder.cancelEditing", "Cancel")}
                title={t("agentStudio.builder.cancelEditing", "Cancel")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] max-md:h-10 max-md:w-10 bg-[linear-gradient(145deg,#ff8a8a,#ef4444)] text-white shadow-[0_6px_14px_rgba(239,68,68,0.35)] transition-all duration-200 hover:brightness-105 active:scale-95"
              >
                <X size={16} strokeWidth={2.6} />
              </button>
            )}
            {/* Status is a server-side field, so it only applies once the agent exists. */}
            {onStatusChange && !isCreate &&
              (canEdit && canPublish ? <AgentStatusDropdown status={agent.status} onChange={onStatusChange} /> : <AgentStatusPill status={agent.status} />)}
          </div>

          {/* Category — a dropdown while editing, a coloured badge otherwise */}
          {nameEditing ? (
            <CategorySelect value={agent.industry} onChange={(label) => patchAgent({ industry: label })} />
          ) : (
            agent.industry && <CategoryBadge label={agent.industry} className="self-start" />
          )}
        </div>

        {/* Phones: the ⋮ menu stays up here, at the right end of the name row, so the buttons below keep the full width. */}
        {moreMenu && <div className="-mr-2 hidden shrink-0 self-start max-md:block">{moreMenu}</div>}

        <div className="flex shrink-0 flex-col items-end gap-1.5 self-start max-md:w-full max-md:items-stretch">
        <div className="flex shrink-0 items-center gap-2.5 max-md:w-full max-md:flex-wrap max-md:gap-2">
          {!isCreate && (
            <VersionSelector
              versions={versions}
              liveVersion={agent.liveVersion}
              maxVersions={limits?.maxVersionsPerAgent ?? null}
              selected={selectedVersion}
              onSelect={guardTestAdmin(setSelectedVersion)}
            />
          )}
          {canTest && (
          <BlueButton
            variant="outline"
            className="h-[42px] !rounded-[14px] !px-5 !py-0 !text-[14px] max-md:flex-1 max-md:justify-center max-md:whitespace-nowrap max-md:!px-3 max-md:!text-[13px]"
            onClick={() => guardTestAdmin(setShowTestAgent)(true)}
            disabled={isCreate || !agent.currentPublishedVersion}
            title={
              isCreate
                ? t("agentStudio.builder.testNeedsPublish", "Publish the agent before testing")
                : !agent.currentPublishedVersion
                  ? t("agentStudio.builder.testAgent.needsPublish", "Publish a version before testing")
                  : undefined
            }
          >
            <Play size={15} /> {t("agentStudio.builder.testAgent.button", "Test Agent")}
          </BlueButton>
          )}
          {canEdit && (
            <BlueButton
              variant="outline"
              className="h-[42px] !rounded-[14px] !px-5 !py-0 !text-[14px] max-md:flex-1 max-md:justify-center max-md:whitespace-nowrap max-md:!px-3 max-md:!text-[13px]"
              onClick={restoreDefault}
              disabled={!dirty || publishing}
              title={dirty ? t("agentStudio.builder.restoreDefaultHint", "Throw away your unsaved changes") : t("agentStudio.builder.restoreDefaultNone", "No unsaved changes")}
            >
              <RotateCcw size={15} /> {t("agentStudio.builder.undoChanges", "Undo Changes")}
            </BlueButton>
          )}
          {canPublish && (isPublished && !hasPendingChanges ? (
            <BlueButton
              variant="danger"
              className="h-[42px] !rounded-[14px] !px-5 !py-0 !text-[14px] max-md:flex-1 max-md:justify-center max-md:whitespace-nowrap max-md:!px-3 max-md:!text-[13px]"
              onClick={() => guardTestAdmin(() => onStatusChange?.("paused"))()}
              title={t("agentStudio.builder.unpublishHint", "Take this agent offline — its status becomes Inactive")}
            >
              <BotOffCircleIcon size={21} /> {t("agentStudio.builder.unpublishAgent", "Unpublish")}
            </BlueButton>
          ) : (
            <BlueButton
              className="h-[42px] !rounded-[14px] !px-5 !py-0 !text-[14px] max-md:flex-1 max-md:justify-center max-md:whitespace-nowrap max-md:!px-3 max-md:!text-[13px]"
              onClick={() => guardTestAdmin(setShowPublishModal)(true)}
              disabled={!canPublishNow}
              title={
                !hasPendingChanges
                  ? t("agentStudio.builder.publishBlockedNoChanges", "Make a change to publish")
                  : missingField
                    ? missingField
                    : undefined
              }
            >
              <Rocket size={16} /> {t("agentStudio.builder.publishVersion", "Publish Agent")}
            </BlueButton>
          ))}
          {/* Desktop: the ⋮ menu sits beside Publish. Phones show it at the top right of the header instead (see above). */}
          {moreMenu && <div className="max-md:hidden">{moreMenu}</div>}
        </div>
        {dirty && (
          <p role="status" aria-live="polite" className="flex items-center justify-center gap-2 self-center text-[13px] font-medium text-accent-amber-600">
            <span className="h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />
            {t("agentStudio.builder.unsavedMessage", "You have unsaved changes")}
          </p>
        )}
        </div>
      </div>

      {selectedVersionSummary && (
        <div className="flex items-start justify-between gap-4 border-y border-white/70 bg-accent-violet-50/70 px-[22px] py-2.5 max-md:px-4 max-sm:flex-col max-sm:gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink">
              v{selectedVersionSummary.versionNumber} {t("agentStudio.builder.versionNotesLabel", "Notes")}
            </p>
            <p className="truncate text-xs text-ink-muted">
              {selectedVersionSummary.notes || t("agentStudio.builder.versionNoNotes", "No notes for this version.")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canRevert && !selectedVersionSummary.isLive && (
              <button
                onClick={guardTestAdmin(() => handleRevert(selectedVersionSummary.versionNumber))}
                disabled={reverting}
                className="flex shrink-0 items-center gap-1.5 rounded-[10px] bg-gradient-accent px-3 py-1.5 text-xs font-semibold text-white hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-10"
              >
                <RotateCcw size={12} />
                {reverting
                  ? t("agentStudio.builder.reverting", "Reverting…")
                  : t("agentStudio.builder.revertToVersion", "Revert to this version")}
              </button>
            )}
            {/* The live version cannot be deleted: the server refuses it, so the button is not offered. */}
            {canPublish && !selectedVersionSummary.isLive && (
              <button
                onClick={guardTestAdmin(() => handleDeleteVersion(selectedVersionSummary.versionNumber))}
                disabled={deletingVersion}
                title={t("agentStudio.builder.deleteVersionHint", "Frees a place under your organisation's versions limit")}
                className="flex shrink-0 items-center gap-1.5 rounded-[10px] border border-status-danger-text/30 bg-white/70 px-3 py-1.5 text-xs font-semibold text-status-danger-text hover:bg-status-danger-bg disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-10"
              >
                <Trash2 size={12} />
                {t("agentStudio.builder.deleteVersion", "Delete this version")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Internal tab bar — underline tabs */}
      <div
        ref={tabBarRef}
        role="tablist"
        className="scrollbar-none flex shrink-0 items-stretch gap-[22px] overflow-x-auto overscroll-x-contain border-b border-accent-violet-500/15 px-[22px] max-md:sticky max-md:top-0 max-md:z-10 max-md:gap-5 max-md:bg-white/90 max-md:px-4 max-md:backdrop-blur-md"
      >
        {internalTabs.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={activeTab === tab}
            data-active={activeTab === tab}
            onClick={() => {
              if (testAdmin && tab !== "Basic Settings") {
                showLocked();
                return;
              }
              setActiveTab(tab);
            }}
            className={cn(
              "relative -mb-px shrink-0 whitespace-nowrap border-b-2 pb-[13px] pt-2.5 text-[13.5px] transition-colors",
              activeTab === tab
                ? "border-accent-violet-500 font-semibold text-accent-violet-500"
                : "border-transparent text-ink-muted hover:text-ink"
            )}
          >
            {t(internalTabKeys[tab], tab)}
            {lockedTabs.includes(tab) && (
              <span className="ml-1.5 rounded-full bg-ink/10 px-1.5 py-0.5 align-middle text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
                {t("agentStudio.builder.viewOnlyMark", "View only")}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Inner content region — the scroll region for every tab, Basic Settings included (its prompt box keeps its own scrollbar for very long prompts) */}
      <div className="builder-scope scrollbar-thin min-h-0 flex-1 overflow-y-auto max-md:flex-none max-md:overflow-visible">
        {/* A tab the platform lowered to View is shown but every control in it is off (the server refuses a change as well). */}
        <ReadOnlyScope sub={AGENTS_SUB} item={TAB_CAP[activeTab]}>
        {activeTab === "Basic Settings" && <BasicSettingsTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Voice & Models" && <VoiceModelsTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Tools" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.tools", "Publish this agent first to attach tools and knowledge bases.")} />
          ) : (
            <ToolsCombinedTab agentId={agent.id} agent={agent} onChange={patchAgent} />
          ))}
        {activeTab === "Transfers" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.transfers", "Publish this agent first to configure transfers.")} />
          ) : (
            <TransfersTab agent={agent} onChange={patchAgent} />
          ))}
        {activeTab === "Advanced Settings" && <AdvancedSettingsTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Background Audio" && <BackgroundAudioTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Post-Call Analysis" && <PostCallAnalysisTab agent={agent} onChange={patchAgent} />}
        {activeTab === "Advanced Analytics" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.analytics", "Publish this agent first to see its call analytics.")} />
          ) : (
            <AdvancedAnalyticsTab agentId={agent.id} agent={agent} onChange={patchAgent} />
          ))}
        </ReadOnlyScope>
      </div>

      {canPublish && showPublishModal && (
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

      {canTest && showTestAgent && <TestAgentModal agentId={agent.id} onClose={() => setShowTestAgent(false)} />}
    </div>
  );
}

/** These tabs talk to the API keyed by agent id, which a draft doesn't have yet. */
function SaveFirstNotice({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <Pencil className="text-ink-muted" size={26} />
      <p className="text-sm text-ink-muted">{message}</p>
    </div>
  );
}

function VersionSelector({
  versions,
  liveVersion,
  maxVersions,
  selected,
  onSelect,
}: {
  versions: AgentVersionSummary[];
  liveVersion: number;
  /** The company's versions-per-agent limit, or null when none applies (shown as "n of max"). */
  maxVersions: number | null;
  selected: SelectedVersion;
  onSelect: (v: SelectedVersion) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const selectedLabel = selected === "draft" ? t("agentStudio.builder.draftLabel", "Draft") : `v${selected}`;
  const selectedIsLive = selected !== "draft" && selected === liveVersion;
  const listRef = useRef<HTMLDivElement>(null);

  // On opening, scroll the list so the version being viewed is in sight.
  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>("[data-selected='true']")?.scrollIntoView({ block: "center" });
  }, [open]);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-[42px] items-center gap-2.5 rounded-[14px] border border-white bg-white/90 px-4 text-[14px] font-bold leading-none text-ink shadow-[0_4px_12px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] transition-all hover:bg-white hover:shadow-[0_8px_20px_rgba(41,123,85,0.14)]"
      >
        <span>{selectedLabel}</span>
        {selectedIsLive && (
          <span className="rounded-full bg-accent-violet-500 px-1.5 py-0.5 text-[9px] font-semibold text-white">{t("agentStudio.builder.liveBadge", "LIVE")}</span>
        )}
        <ChevronDown size={13} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            ref={listRef}
            className="scrollbar-thin absolute right-0 top-full z-20 mt-1.5 max-h-[264px] w-64 overflow-y-auto overscroll-contain rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl max-md:left-0 max-md:right-auto max-md:max-w-[calc(100vw-3rem)]"
          >
            <button
              onClick={() => {
                onSelect("draft");
                setOpen(false);
              }}
              data-selected={selected === "draft"}
              className="flex w-full items-center gap-2 rounded-[9px] px-3 py-2 text-left text-sm text-ink hover:bg-accent-violet-500/10 max-md:min-h-11"
            >
              {selected === "draft" && <Check size={13} className="text-accent-violet-600" />}
              <span className="font-mono">{t("agentStudio.builder.draftLabel", "Draft")}</span>
            </button>
            {versions.length === 0 && (
              <p className="px-3 py-2 text-xs text-ink-muted">
                {t("agentStudio.builder.noVersionsYet", "No versions published yet")}
              </p>
            )}
            {maxVersions !== null && versions.length > 0 && (
              <p className="px-3 pb-1 pt-0.5 text-[11px] text-ink-muted">
                {versions.length} {t("agentStudio.builder.versionsOf", "of")} {maxVersions} {t("agentStudio.builder.versionsWord", "versions")}
              </p>
            )}
            {versions.map((v) => (
              <button
                key={v.id}
                onClick={() => {
                  onSelect(v.versionNumber);
                  setOpen(false);
                }}
                data-selected={selected === v.versionNumber}
                className="flex w-full items-center justify-between rounded-[9px] px-3 py-2 text-left text-sm text-ink hover:bg-accent-violet-500/10 max-md:min-h-11"
              >
                <span className="flex items-center gap-2 font-mono">
                  {selected === v.versionNumber && <Check size={13} className="text-accent-violet-600" />}
                  v{v.versionNumber}
                  {v.isLive && (
                    <span className="rounded-full bg-accent-violet-500 px-1.5 py-0.5 text-[9px] font-semibold text-white">{t("agentStudio.builder.liveBadge", "LIVE")}</span>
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

/** The ⋮ overflow menu beside Publish. */
function MoreMenu({
  label,
  editLabel,
  onEdit,
  editDisabled = false,
  deleteLabel,
  onDelete,
  deleteDisabled = false,
}: {
  label: string;
  editLabel: string;
  onEdit: () => void;
  /** The platform lowered "Edit name and category" to View for the company: the entry stays, switched off, with a tooltip. */
  editDisabled?: boolean;
  deleteLabel: string;
  onDelete?: () => void;
  deleteDisabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const itemCls =
    "flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] transition-colors max-md:min-h-11";

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-[42px] w-9 items-center justify-center rounded-[12px] max-md:w-8 text-[#345746] transition-colors hover:bg-white/70"
      >
        <EllipsisVertical size={18} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <ul
            role="menu"
            className="absolute right-0 top-full z-20 mt-1.5 min-w-[170px] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl"
          >
            <li role="none">
              <button
                type="button"
                role="menuitem"
                disabled={editDisabled}
                title={editDisabled ? VIEW_ONLY_TIP : undefined}
                onClick={() => {
                  setOpen(false);
                  onEdit();
                }}
                className={cn(itemCls, "text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600", editDisabled && "cursor-not-allowed opacity-50")}
              >
                <Pencil size={14} />
                {editLabel}
              </button>
            </li>
            {onDelete && (
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  disabled={deleteDisabled}
                  title={deleteDisabled ? VIEW_ONLY_TIP : undefined}
                  onClick={() => {
                    setOpen(false);
                    onDelete();
                  }}
                  className={cn(itemCls, "text-status-danger-text hover:bg-status-danger-bg", deleteDisabled && "cursor-not-allowed opacity-50")}
                >
                  <Trash2 size={14} />
                  {deleteLabel}
                </button>
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}

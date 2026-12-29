"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, EllipsisVertical, ChevronsLeft, ChevronsRight, PhoneIncoming, PhoneOutgoing, Pencil, Play, Rocket, RotateCcw, StickyNote, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  createAgent,
  deleteAgent,
  getAgentLimits,
  updateAgent,
  getAgent,
  hasUnsavedChanges,
  differsFromSnapshot,
  applySnapshot,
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
import { AgentStatusPill } from "@/features/agent-studio/components/badges";
import { ReadOnlyScope, VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { useShowTestAdminLocked } from "@/lib/auth/test-admin-gate";
import { ACTION_CAP, AGENTS_SUB, TAB_CAP, cappedTabs, viewOnlyReason, withoutCappedFields } from "./tab-caps";
import { BlueButton } from "@/features/agent-studio/components/agent-studio-shell";
import { CategoryBadge, CategorySelect } from "@/features/agent-studio/components/category-picker";
import { findCategory, tintStyles } from "@mock/agent-studio/categories";
import { useAgentListToggle, useSaveStateReporter } from "@/features/agent-studio/components/agents-workspace/agents-context";
import { BotOffCircleIcon } from "@/components/ui/bot-off-icon";
import { useT } from "@/lib/i18n/language-provider";
import { PageLoader } from "@/components/ui/loader";
import { Portal } from "@/components/ui/portal";
import { DialogFooter, GlassDialog } from "@/features/telephony/components/telephony-ui";
import { CreateVersionModal, type PublishStage } from "./create-version-modal";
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
    editSnapshot.current = { name: view.name, industry: view.industry };
    setNameEditing(true);
  }

  function cancelEditing() {
    // A draft nobody has saved yet: cancelling abandons it. Otherwise undo this edit session's changes.
    if (isCreate) {
      router.push("/agent-studio/agents");
      return;
    }
    // Nothing to put back while a version is only being looked at.
    if (selectedVersion === "draft") patchAgent(editSnapshot.current);
    setNameEditing(false);
  }
  const [saveError, setSaveError] = useState<string | null>(null);
  // The id of an agent this builder created during a Publish that then failed, so a retry updates it instead of creating a second one.
  const createdId = useRef<string | null>(null);

  const [versions, setVersions] = useState<AgentVersionSummary[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<SelectedVersion>("draft");
  const [showPublishModal, setShowPublishModal] = useState(false);
  // Which part of Publish is running; the dialog shows it. null = not publishing.
  const [publishStage, setPublishStage] = useState<PublishStage | null>(null);
  const publishing = publishStage !== null;
  const [publishError, setPublishError] = useState<string | null>(null);
  const [checkingLimit, setCheckingLimit] = useState(false);
  // Set when the agent is at its version limit: the oldest version(s) the person must confirm before anything is saved.
  const [replacing, setReplacing] = useState<AgentVersionSummary[] | null>(null);
  const [reverting, setReverting] = useState(false);
  // The picked version's settings, read from the server each time a version is picked. `agent: null` = it could not be read.
  const [versionView, setVersionView] = useState<{ number: number; agent: Agent | null } | null>(null);
  // The picked version the unsaved draft was started from; null = started from the live one.
  const [editBase, setEditBase] = useState<number | null>(null);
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
    // While publishing, the dialog shows the progress, so the header stays empty.
    if (publishing) reportSaveState(null);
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

  useEffect(() => {
    if (selectedVersion === "draft" || !agent.id) return;
    let cancelled = false;
    getAgentVersion(agent.id, selectedVersion)
      .then((v) => !cancelled && setVersionView({ number: selectedVersion, agent: applySnapshot(savedAgent, v.snapshot) }))
      .catch(() => !cancelled && setVersionView({ number: selectedVersion, agent: null }));
    return () => {
      cancelled = true;
    };
    // Only a new pick reads again: a version never changes once published.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVersion, agent.id]);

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
  // Unpublished (or never published) agents can be published with nothing edited: there is no other way to make them Active.
  const canReactivate = Boolean(onStatusChange) && hasPublished && agent.status !== "active" && !dirty;
  const neverPublished = !isCreate && !agent.currentPublishedVersion;
  const canPublishNow = canEdit && !missingField && (hasPendingChanges || canReactivate || neverPublished) && !publishing;

  // Status is automatic, never picked by hand. Unsaved edits show as Draft; a version that is not live shows as Inactive.
  // Draft is display only: it is not stored, so the live version keeps taking calls until the edits are published.
  const shownStatus: AgentStatus =
    selectedVersion === "draft"
      ? dirty ? "draft" : agent.status
      : selectedVersion === agent.liveVersion && agent.status === "active" ? "active" : "paused";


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
    setEditBase(null);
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

  // The oldest version(s) a new one would push out at the company's limit; empty when there is room.
  async function findVersionsToReplace(agentId: string): Promise<AgentVersionSummary[]> {
    const [list, freshLimits] = await Promise.all([listAgentVersions(agentId), getAgentLimits()]);
    setVersions(list.versions);
    setLimits(freshLimits);
    const max = freshLimits.maxVersionsPerAgent;
    const excess = max === null ? 0 : list.versions.length - max + 1;
    return excess > 0 ? [...list.versions].sort((a, b) => a.versionNumber - b.versionNumber).slice(0, excess) : [];
  }

  const checkFailed = () => t("agentStudio.builder.createVersion.checkFailed", "Could not check the version limit, so nothing was saved. Try again.");

  // The limit is checked before the dialog opens: at the limit it asks about the deletion first, then for the version note.
  async function openPublish() {
    if (checkingLimit) return;
    setPublishError(null);
    setReplacing(null);
    const existingId = createdId.current ?? (isCreate ? null : agent.id);
    if (existingId) {
      setCheckingLimit(true);
      try {
        const oldest = await findVersionsToReplace(existingId);
        setReplacing(oldest.length ? oldest : null);
      } catch {
        setPublishError(checkFailed());
      } finally {
        setCheckingLimit(false);
      }
    }
    setShowPublishModal(true);
  }

  async function handlePublish(notes: string, replaceVersions?: number[]) {
    setPublishError(null);
    // Check the version limit before anything is saved. A brand-new agent has no versions yet.
    const existingId = createdId.current ?? (isCreate ? null : agent.id);
    let toReplace: number[] | undefined;
    if (existingId) {
      setCheckingLimit(true);
      try {
        // Checked again: the list may have changed while the dialog was open.
        const oldest = await findVersionsToReplace(existingId);
        if (oldest.length) {
          const numbers = oldest.map((v) => v.versionNumber);
          if (replaceVersions?.join() !== numbers.join()) {
            setReplacing(oldest);
            return;
          }
          toReplace = numbers;
        }
      } catch {
        setPublishError(checkFailed());
        return;
      } finally {
        setCheckingLimit(false);
      }
    }
    setPublishStage("saving");
    try {
      const id = await persistDraft();
      setPublishStage("publishing");
      await publishAgentVersion(id, notes.trim() || null, toReplace);
      setPublishStage("finishing");
      const updated = await getAgent(id);
      setAgent(updated);
      setSavedAgent(updated);
      onStatusChange?.("active");
      window.dispatchEvent(new Event("agents:changed"));
      await loadVersions(id);
      setEditBase(null);
      // Back to the editable copy, which now matches the new live version. Picked versions are read-only.
      setSelectedVersion("draft");
      // Hold the success state long enough to be read, then close.
      setPublishStage("done");
      await new Promise((resolve) => setTimeout(resolve, 1100));
      setShowPublishModal(false);
      setReplacing(null);
      // replace, not push, so Back doesn't land on the now-stale new-agent route.
      if (isCreate) router.replace(`/agent-studio/agents/${id}`);
    } catch (err) {
      setReplacing(null);
      setPublishError(viewOnlyReason(err) ?? limitReason(err) ?? t("agentStudio.builder.createVersion.failed", "Failed to publish — check the connection and try again."));
    } finally {
      setPublishStage(null);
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
      setSelectedVersion("draft");
      setEditBase(null);
      // The version is live again, so the agent is Active. The page and the list are told the same way as after Publish.
      if (reverted.status === "active") onStatusChange?.("active");
      window.dispatchEvent(new Event("agents:changed"));
    } catch (err) {
      setSaveError(viewOnlyReason(err) ?? t("agentStudio.builder.revertFailed", "Failed to revert — check the connection and try again."));
    } finally {
      setReverting(false);
    }
  }

  // A picked version is shown as it was published. `view` is what the screen shows; `agent` is the draft. The first edit of a picked
  // version makes its settings the draft and moves the selector to Draft.
  const viewing = selectedVersion !== "draft";
  const loadedView = viewing && versionView?.number === selectedVersion ? versionView.agent : null;
  const view = loadedView ?? agent;
  const viewLoading = viewing && versionView?.number !== selectedVersion;
  const viewFailed = viewing && versionView?.number === selectedVersion && !versionView.agent;
  const olderPicked = viewing && selectedVersion !== agent.liveVersion;
  // Bumped by each pick, so the tabs start fresh. The automatic move to Draft does not bump it, so typing is not interrupted.
  const [pickCount, setPickCount] = useState(0);

  // The version picked while there are unsaved changes, waiting for the person to answer the popup. null = no popup.
  const [pendingVersion, setPendingVersion] = useState<SelectedVersion | null>(null);

  function showVersion(next: SelectedVersion) {
    setNameEditing(false);
    setEditBase(null);
    setSelectedVersion(next);
    setPickCount((n) => n + 1);
  }

  function selectVersion(next: SelectedVersion) {
    if (next === selectedVersion) return;
    if (dirty) setPendingVersion(next);
    else showVersion(next);
  }

  function discardAndSwitch() {
    if (pendingVersion === null) return;
    restoreDefault();
    showVersion(pendingVersion);
    setPendingVersion(null);
  }

  function tabChange(patch: Partial<Agent>) {
    if (!viewing) {
      patchAgent(patch);
      return;
    }
    if (!canEdit || !loadedView) return;
    // Only the settings come from the version; status and the other server fields stay as they are now.
    const settings = withoutCappedFields(toWritablePayload(loadedView), access.caps) as Partial<Agent>;
    setAgent((prev) => ({ ...prev, ...settings, ...patch }));
    setEditBase(selectedVersion);
    setSelectedVersion("draft");
  }

  // Publish on an older version makes that version live again; no new version is created.
  function publishPickedVersion() {
    if (selectedVersion === "draft") return;
    handleRevert(selectedVersion);
  }

  const TypeIcon = view.type === "inbound" ? PhoneIncoming : PhoneOutgoing;
  const category = findCategory(view.industry);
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
        <div className={cn("flex min-w-0 grow basis-4 flex-col self-center", nameEditing ? "gap-2" : "gap-1.5")}>
          {/* Name + edit/done */}
          <div className="flex min-h-9 flex-wrap items-center gap-2.5">
            {nameEditing ? (
              <input
                autoFocus
                value={view.name}
                onChange={(e) => tabChange({ name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setNameEditing(false);
                  else if (e.key === "Escape") cancelEditing();
                }}
                placeholder={t("agentStudio.builder.untitledAgent", "Untitled Agent")}
                style={{ width: `${Math.max(view.name.length, 14) + 2}ch` }}
                className="h-9 min-w-0 max-w-full max-md:!w-auto max-md:flex-1 rounded-[10px] border border-accent-violet-500/40 bg-white/80 px-2.5 py-0 font-display text-[20px] leading-none font-bold tracking-[-0.02em] text-ink outline-none placeholder:font-semibold placeholder:text-ink-muted/60 focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
              />
            ) : (
              <h2 className="min-w-0 max-w-full truncate font-display text-[21px] font-bold leading-9 tracking-[-0.02em] text-ink">
                {view.name || t("agentStudio.builder.untitledAgent", "Untitled Agent")}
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
            {/* Only what is live on calls: nothing while unpublished. The version button shows the status of what is on screen. */}
            {onStatusChange && hasPublished && agent.status === "active" && <AgentStatusPill status="active" version={agent.liveVersion} />}
          </div>

          {/* Category — a dropdown while editing, a coloured badge otherwise */}
          {nameEditing ? (
            <CategorySelect value={view.industry} onChange={(label) => tabChange({ industry: label })} />
          ) : (
            view.industry && <CategoryBadge label={view.industry} className="self-start" />
          )}
        </div>

        {/* Phones: the ⋮ menu stays up here, at the right end of the name row, so the buttons below keep the full width. */}
        {moreMenu && <div className="-mr-2 hidden shrink-0 self-start max-md:block">{moreMenu}</div>}

        <div className="flex shrink-0 flex-col items-end gap-1.5 self-start max-md:w-full max-md:items-stretch">
        <div className={cn("flex shrink-0 items-center gap-2.5 max-md:w-full max-md:flex-wrap max-md:gap-2", dirty && "mb-6")}>
          {!isCreate && (
            <VersionSelector
              versions={versions}
              liveVersion={agent.liveVersion}
              online={agent.status === "active"}
              maxVersions={limits?.maxVersionsPerAgent ?? null}
              // Draft is never picked: it shows by itself once something is edited. The button keeps the version it was started from.
              selected={selectedVersion === "draft" && hasPublished ? (dirty ? editBase ?? agent.liveVersion : agent.liveVersion) : selectedVersion}
              status={shownStatus}
              onSelect={guardTestAdmin(selectVersion)}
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
              disabled={!dirty || publishing || viewing}
              title={dirty ? t("agentStudio.builder.restoreDefaultHint", "Throw away your unsaved changes") : t("agentStudio.builder.restoreDefaultNone", "No unsaved changes")}
            >
              <RotateCcw size={15} /> {t("agentStudio.builder.undoChanges", "Undo Changes")}
            </BlueButton>
          )}
          {canPublish && (
          // The unsaved message hangs centred under this button, without widening or moving the row.
          <div className="relative flex max-md:flex-1">
          {olderPicked ? (
            <BlueButton
              className="h-[42px] !rounded-[14px] !px-5 !py-0 !text-[14px] max-md:flex-1 max-md:justify-center max-md:whitespace-nowrap max-md:!px-3 max-md:!text-[13px]"
              onClick={() => guardTestAdmin(publishPickedVersion)()}
              disabled={!canRevert || !loadedView || reverting || publishing}
              title={canRevert ? t("agentStudio.builder.publishPickedHint", "Make this version the live one") : VIEW_ONLY_TIP}
            >
              <Rocket size={16} /> {t("agentStudio.builder.publishVersion", "Publish Agent")}
            </BlueButton>
          ) : isPublished && !hasPendingChanges ? (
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
              onClick={() =>
                // Nothing edited: put the last published version back online, without creating a new version.
                canReactivate ? guardTestAdmin(() => onStatusChange?.("active"))() : guardTestAdmin(openPublish)()
              }
              disabled={!canPublishNow || checkingLimit}
              title={
                missingField
                  ? missingField
                  : canReactivate
                    ? t("agentStudio.builder.republishHint", "Put the live version back online. Its status becomes Active")
                    : !hasPendingChanges && !neverPublished
                      ? t("agentStudio.builder.publishBlockedNoChanges", "Make a change to publish")
                      : undefined
              }
            >
              <Rocket size={16} /> {t("agentStudio.builder.publishVersion", "Publish Agent")}
            </BlueButton>
          )}
          {dirty && (
            <p role="status" aria-live="polite" className="absolute left-1/2 top-full mt-1.5 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap text-[13px] font-medium text-accent-amber-600">
              <span className="h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />
              {t("agentStudio.builder.unsavedMessage", "You have unsaved changes")}
            </p>
          )}
          </div>
          )}
          {/* Desktop: the ⋮ menu sits beside Publish. Phones show it at the top right of the header instead (see above). */}
          {moreMenu && <div className="max-md:hidden">{moreMenu}</div>}
        </div>
        </div>
      </div>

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
        {viewLoading ? (
          <PageLoader label={t("common.loading", "Loading…")} />
        ) : viewFailed ? (
          <SaveFirstNotice message={t("agentStudio.builder.versionLoadFailed", "Could not load this version. Pick it again to retry.")} />
        ) : (
        <ReadOnlyScope key={pickCount} sub={AGENTS_SUB} item={TAB_CAP[activeTab]}>
        {activeTab === "Basic Settings" && <BasicSettingsTab agent={view} onChange={tabChange} />}
        {activeTab === "Voice & Models" && <VoiceModelsTab agent={view} onChange={tabChange} />}
        {activeTab === "Tools" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.tools", "Publish this agent first to attach tools and knowledge bases.")} />
          ) : (
            <ToolsCombinedTab agentId={agent.id} agent={view} onChange={tabChange} />
          ))}
        {activeTab === "Transfers" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.transfers", "Publish this agent first to configure transfers.")} />
          ) : (
            <TransfersTab agent={view} onChange={tabChange} />
          ))}
        {activeTab === "Advanced Settings" && <AdvancedSettingsTab agent={view} onChange={tabChange} />}
        {activeTab === "Background Audio" && <BackgroundAudioTab agent={view} onChange={tabChange} />}
        {activeTab === "Post-Call Analysis" && <PostCallAnalysisTab agent={view} onChange={tabChange} />}
        {activeTab === "Advanced Analytics" &&
          (isCreate ? (
            <SaveFirstNotice message={t("agentStudio.builder.saveFirst.analytics", "Publish this agent first to see its call analytics.")} />
          ) : (
            <AdvancedAnalyticsTab agentId={agent.id} agent={view} onChange={tabChange} />
          ))}
        </ReadOnlyScope>
        )}
      </div>

      {canPublish && showPublishModal && (
        <CreateVersionModal
          onCancel={() => {
            setShowPublishModal(false);
            setPublishError(null);
            setReplacing(null);
          }}
          onCreate={handlePublish}
          checking={checkingLimit}
          replacing={replacing}
          stage={publishStage}
          error={publishError}
        />
      )}

      <GlassDialog
        open={pendingVersion !== null}
        onClose={() => setPendingVersion(null)}
        icon={Pencil}
        width="max-w-[460px]"
        title={t("agentStudio.builder.switchVersionTitle", "Unsaved changes")}
        subtitle={agent.name}
        footer={
          <DialogFooter
            danger
            onCancel={() => setPendingVersion(null)}
            onConfirm={discardAndSwitch}
            confirmLabel={t("agentStudio.builder.switchVersionConfirm", "Discard and switch")}
          />
        }
      >
        <p className="text-[14px] text-ink">
          {t("agentStudio.builder.switchVersionMessage", "Your draft changes are not saved. If you switch version, they will be lost. To keep them, cancel or click Publish Agent.")}
        </p>
      </GlassDialog>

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
  online,
  maxVersions,
  selected,
  status,
  onSelect,
}: {
  versions: AgentVersionSummary[];
  liveVersion: number;
  /** False while the agent is unpublished: then no version is Active. */
  online: boolean;
  /** The company's versions-per-agent limit, or null when none applies (shown as "n of max"). */
  maxVersions: number | null;
  selected: SelectedVersion;
  /** Shown beside the version number on the button: Active, Inactive or Draft. */
  status: AgentStatus;
  onSelect: (v: SelectedVersion) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // The note window beside the list, shown while the pointer is on a note icon. null = none.
  const [note, setNote] = useState<{ version: number; text: string; top: number; left: number } | null>(null);
  const selectedLabel = selected === "draft" ? t("agentStudio.builder.draftLabel", "Draft") : `v${selected}`;
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // A click anywhere else on the page, or Escape, closes the list.
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      setNote(null);
    };
    const away = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // To the right of the list; to its left when the screen has no room there.
  function showNote(v: AgentVersionSummary, icon: HTMLElement) {
    const list = listRef.current?.getBoundingClientRect();
    if (!list) return;
    const width = 240;
    const right = list.right + 8;
    setNote({
      version: v.versionNumber,
      text: v.notes || t("agentStudio.builder.versionNoNotes", "No notes for this version."),
      top: Math.min(icon.getBoundingClientRect().top, window.innerHeight - 180),
      left: right + width <= window.innerWidth ? right : Math.max(8, list.left - width - 8),
    });
  }

  // On opening, scroll the list so the version being viewed is in sight.
  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>("[data-selected='true']")?.scrollIntoView({ block: "center" });
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        onClick={() => {
          setNote(null);
          setOpen((o) => !o);
        }}
        className="flex h-[42px] items-center gap-2.5 rounded-[14px] border border-white bg-white/90 px-4 text-[14px] font-bold leading-none text-ink shadow-[0_4px_12px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] transition-all hover:bg-white hover:shadow-[0_8px_20px_rgba(41,123,85,0.14)]"
      >
        <span>{selectedLabel}</span>
        {/* An agent never published has no number to sit beside: its label already says Draft. */}
        {selected !== "draft" && <AgentStatusPill status={status} />}
        <ChevronDown size={13} />
      </button>
      {open && (
        <>
          <div
            ref={listRef}
            onScroll={() => setNote(null)}
            className="scrollbar-thin absolute right-0 top-full z-20 mt-1.5 max-h-[264px] w-64 overflow-y-auto overscroll-contain rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl max-md:left-0 max-md:right-auto max-md:max-w-[calc(100vw-3rem)]"
          >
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
              <div key={v.id}>
                <div
                  data-selected={selected === v.versionNumber}
                  className={cn(
                    "flex items-center gap-1 rounded-[9px] pr-1.5 text-sm text-ink",
                    selected === v.versionNumber ? "bg-accent-violet-500/20 font-bold" : "hover:bg-accent-violet-500/10"
                  )}
                >
                  <button
                    onClick={() => {
                      onSelect(v.versionNumber);
                      setOpen(false);
                    }}
                    aria-current={selected === v.versionNumber}
                    className="flex min-w-0 flex-1 items-center justify-between py-2 pl-3 pr-1 text-left max-md:min-h-11"
                  >
                    <span className="flex items-center gap-2 font-mono">
                      v{v.versionNumber}
                      {v.isLive && online && (
                        <span className="rounded-full bg-accent-violet-500 px-1.5 py-0.5 text-[9px] font-semibold text-white">{t("agentStudio.builder.liveBadge", "LIVE")}</span>
                      )}
                    </span>
                    <AgentStatusPill status={v.isLive && online ? "active" : "paused"} />
                  </button>
                  {/* A button of its own, so only this icon opens the note window. */}
                  <button
                    type="button"
                    onMouseEnter={(e) => showNote(v, e.currentTarget)}
                    onMouseLeave={() => setNote(null)}
                    onFocus={(e) => showNote(v, e.currentTarget)}
                    onBlur={() => setNote(null)}
                    // Hover reads the note; a click picks the version, like the rest of the row.
                    onClick={() => {
                      setNote(null);
                      onSelect(v.versionNumber);
                      setOpen(false);
                    }}
                    aria-label={`${t("agentStudio.builder.versionNotesLabel", "Notes")} v${v.versionNumber}`}
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white max-md:h-10 max-md:w-10",
                      note?.version === v.versionNumber ? "bg-white text-accent-violet-600" : "text-ink-muted"
                    )}
                  >
                    <StickyNote size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {note && (
            // Outside the scrolling list, so the list does not clip it.
            <Portal>
              <div
                role="tooltip"
                style={{ top: note.top, left: note.left, width: 240 }}
                className="pointer-events-none fixed z-50 max-h-[170px] overflow-hidden rounded-[14px] border border-white bg-white p-3 shadow-glass-lg"
              >
                <p className="text-xs font-bold text-ink">
                  v{note.version} {t("agentStudio.builder.versionNotesLabel", "Notes")}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-xs text-ink-muted">{note.text}</p>
              </div>
            </Portal>
          )}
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

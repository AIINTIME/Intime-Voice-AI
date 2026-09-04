"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, MoreVertical, Play, Plus, Send } from "lucide-react";
import {
  SecondBrainPageHeader,
  ToolbarRow,
  ContentRegion,
  FuchsiaButton,
  TypeBadge,
  UsedByChip,
} from "@/features/second-brain/components/second-brain-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { Modal } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { agents } from "@/features/agent-studio/data/agent-studio";
import {
  promptComponents as initialComponents,
  promptComponentTypes,
  clientScopeOptions,
  fmtRelative,
  type PromptComponent,
  type PromptComponentType,
} from "@/features/second-brain/data/second-brain";
import { useT } from "@/lib/i18n/language-provider";

const typeLabelMeta: Record<PromptComponentType, { key: string; fallback: string }> = {
  "persona-block": { key: "secondBrain.promptBuilder.type.personaBlock", fallback: "Persona Block" },
  guardrail: { key: "secondBrain.promptBuilder.type.guardrail", fallback: "Guardrail" },
  "example-dialogue": { key: "secondBrain.promptBuilder.type.exampleDialogue", fallback: "Example Dialogue" },
  "full-template": { key: "secondBrain.promptBuilder.type.fullTemplate", fallback: "Full Template" },
};

export default function PromptBuilderPage() {
  const t = useT();
  const [components, setComponents] = useState<PromptComponent[]>(initialComponents);
  const [typeFilter, setTypeFilter] = useState<PromptComponentType | "all">("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "global" | string>("all");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [usedByTarget, setUsedByTarget] = useState<PromptComponent | null>(null);

  // Editor view state
  const [editing, setEditing] = useState<PromptComponent | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftType, setDraftType] = useState<PromptComponentType>("guardrail");
  const [draftContent, setDraftContent] = useState("");
  const [testInput, setTestInput] = useState("");
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  // Push to agent
  const [pushTarget, setPushTarget] = useState<PromptComponent | null>(null);
  const [pushSearch, setPushSearch] = useState("");
  const [pushConfirmedAgent, setPushConfirmedAgent] = useState<string | null>(null);

  // Receives a hand-off draft from Widgets → Call Script Builder's "Export to Prompt Builder"
  // action. No shared store/backend exists, so the draft is parked in sessionStorage across
  // the navigation and consumed once here.
  useEffect(() => {
    const raw = sessionStorage.getItem("widgets:scriptExportDraft");
    if (!raw) return;
    sessionStorage.removeItem("widgets:scriptExportDraft");
    try {
      const draft = JSON.parse(raw) as { name: string; type: PromptComponentType; content: string; clientLabel: string };
      setEditing(null);
      setIsNew(true);
      setDraftName(draft.name);
      setDraftType(draft.type);
      setDraftContent(draft.content);
      setTestInput("");
      setTestOutput(null);
    } catch {
      // malformed draft — ignore, editor just doesn't pre-fill
    }
  }, []);

  const filtered = useMemo(
    () =>
      components.filter((c) => {
        if (typeFilter !== "all" && c.type !== typeFilter) return false;
        if (scopeFilter === "global" && c.clientId !== null) return false;
        if (scopeFilter !== "all" && scopeFilter !== "global" && c.clientId !== scopeFilter) return false;
        return true;
      }),
    [components, typeFilter, scopeFilter]
  );

  const openEditor = (c: PromptComponent | null) => {
    setOpenMenuId(null);
    if (c) {
      setEditing(c);
      setIsNew(false);
      setDraftName(c.name);
      setDraftType(c.type);
      setDraftContent(c.content);
    } else {
      setEditing(null);
      setIsNew(true);
      setDraftName("");
      setDraftType("guardrail");
      setDraftContent("");
    }
    setTestInput("");
    setTestOutput(null);
  };

  const closeEditor = () => {
    setEditing(null);
    setIsNew(false);
  };

  const handleSave = () => {
    if (!draftName.trim() || !draftContent.trim()) return;
    if (editing) {
      setComponents((prev) =>
        prev.map((c) =>
          c.id === editing.id
            ? { ...c, name: draftName.trim(), type: draftType, content: draftContent.trim(), updatedAt: new Date().toISOString() }
            : c
        )
      );
    } else {
      const newComponent: PromptComponent = {
        id: `pc_${Date.now()}`,
        name: draftName.trim(),
        type: draftType,
        content: draftContent.trim(),
        clientId: null,
        clientLabel: null,
        usedByAgentIds: [],
        createdBy: "Mainak Chaudhuri",
        updatedAt: new Date().toISOString(),
      };
      setComponents((prev) => [newComponent, ...prev]);
    }
    closeEditor();
  };

  const runTest = () => {
    if (!testInput.trim()) return;
    setTesting(true);
    setTestOutput(null);
    setTimeout(() => {
      setTesting(false);
      setTestOutput(
        `Simulated response applying "${draftName || "this component"}":\n\n"${testInput.trim()}" is acknowledged, then handled per the block's instructions above — this is an isolated sanity check, not a full conversation.`
      );
    }, 900);
  };

  const openPush = (c: PromptComponent) => {
    setOpenMenuId(null);
    setPushTarget(c);
    setPushSearch("");
    setPushConfirmedAgent(null);
  };

  const filteredAgents = useMemo(
    () => agents.filter((a) => a.name.toLowerCase().includes(pushSearch.toLowerCase())),
    [pushSearch]
  );

  const handlePush = (agentId: string, agentName: string) => {
    if (!pushTarget) return;
    setComponents((prev) =>
      prev.map((c) =>
        c.id === pushTarget.id && !c.usedByAgentIds.includes(agentId)
          ? { ...c, usedByAgentIds: [...c.usedByAgentIds, agentId] }
          : c
      )
    );
    setPushConfirmedAgent(agentName);
  };

  const usedByAgentNames = (ids: string[]) =>
    ids.map((id) => agents.find((a) => a.id === id)?.name ?? id);

  // --- Editor view ---
  if (editing || isNew) {
    return (
      <>
        <SecondBrainPageHeader title={isNew ? t("secondBrain.promptBuilder.newComponent", "New Component") : editing!.name} subtitle={t("secondBrain.promptBuilder.editorSubtitle", "Second Brain · Prompt Builder")} />
        <ToolbarRow>
          <button
            onClick={closeEditor}
            className="flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <ArrowLeft size={15} /> {t("secondBrain.promptBuilder.backToList", "Back to Prompt Builder")}
          </button>
          <div className="ml-auto flex items-center gap-2">
            {editing && (
              <FuchsiaButton onClick={() => openPush(editing)} className="bg-base text-ink-muted shadow-neu-raised-sm hover:brightness-100 dark:bg-base-dark dark:text-ink-dark-muted">
                <Send size={14} /> {t("secondBrain.promptBuilder.pushToAgent", "Push to Agent")}
              </FuchsiaButton>
            )}
            <FuchsiaButton onClick={handleSave} disabled={!draftName.trim() || !draftContent.trim()}>
              {t("secondBrain.promptBuilder.saveComponent", "Save Component")}
            </FuchsiaButton>
          </div>
        </ToolbarRow>

        <ContentRegion className="px-6 py-5">
          <div className="grid grid-cols-12 gap-5">
            {/* Editor — 8 span */}
            <div className="col-span-8 flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("secondBrain.promptBuilder.name", "Name")}</label>
                  <input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={t("secondBrain.promptBuilder.namePlaceholder", "e.g. Confirm Program Before Fees")}
                    className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("secondBrain.promptBuilder.type", "Type")}</label>
                  <ToolbarSelect
                    value={draftType}
                    onChange={(v) => setDraftType(v as PromptComponentType)}
                    options={promptComponentTypes.map((pt) => ({ label: pt.label, value: pt.value }))}
                    className="w-full [&>select]:w-full"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("secondBrain.promptBuilder.content", "Content")}</label>
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  rows={16}
                  placeholder={t("secondBrain.promptBuilder.contentPlaceholder", "Write the reusable instruction block…")}
                  className="w-full resize-none rounded-xl bg-base px-3 py-2.5 font-mono text-sm leading-relaxed text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                />
              </div>
              {editing && editing.usedByAgentIds.length > 0 && (
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                  {t("secondBrain.promptBuilder.usedByPrefix", "Used by:")} {usedByAgentNames(editing.usedByAgentIds).join(", ")}
                </p>
              )}
            </div>

            {/* Test panel — 4 span */}
            <div className="col-span-4 flex flex-col gap-3 rounded-2xl border border-ink/10 bg-white p-4 dark:border-white/10 dark:bg-white/[0.02]">
              <p className="text-sm font-semibold text-ink dark:text-ink-dark">{t("secondBrain.promptBuilder.testComponent", "Test This Component")}</p>
              <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
                {t("secondBrain.promptBuilder.testComponentHint", "Sends a sample turn through just this block — not a full agent conversation.")}
              </p>
              <textarea
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                rows={3}
                placeholder={t("secondBrain.promptBuilder.testInputPlaceholder", "e.g. How much does the MBA program cost?")}
                className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
              <FuchsiaButton onClick={runTest} disabled={!testInput.trim() || testing} className="self-start">
                <Play size={13} /> {testing ? t("secondBrain.promptBuilder.running", "Running…") : t("secondBrain.promptBuilder.runTestTurn", "Run Test Turn")}
              </FuchsiaButton>
              {testOutput && (
                <div className="whitespace-pre-wrap rounded-xl bg-accent-fuchsia-50 p-3 text-xs leading-relaxed text-accent-fuchsia-900 dark:bg-accent-fuchsia-500/10 dark:text-accent-fuchsia-200">
                  {testOutput}
                </div>
              )}
            </div>
          </div>
        </ContentRegion>

        {pushTarget && (
          <PushToAgentModal
            component={pushTarget}
            search={pushSearch}
            onSearch={setPushSearch}
            filteredAgents={filteredAgents}
            confirmedAgent={pushConfirmedAgent}
            onPush={handlePush}
            onClose={() => setPushTarget(null)}
          />
        )}
      </>
    );
  }

  // --- List view ---
  return (
    <>
      <SecondBrainPageHeader title={t("secondBrain.promptBuilder.title", "Prompt Builder")} subtitle={t("secondBrain.title", "Second Brain")} />

      <ToolbarRow>
        <ToolbarSelect
          value={typeFilter}
          onChange={(v) => setTypeFilter(v as PromptComponentType | "all")}
          options={[{ label: t("secondBrain.promptBuilder.allTypes", "All types"), value: "all" }, ...promptComponentTypes.map((pt) => ({ label: pt.label, value: pt.value }))]}
        />
        <ToolbarSelect
          value={scopeFilter}
          onChange={setScopeFilter}
          options={[
            { label: t("secondBrain.promptBuilder.allScopes", "All scopes"), value: "all" },
            { label: t("secondBrain.promptBuilder.global", "Global"), value: "global" },
            ...clientScopeOptions,
          ]}
        />
        <div className="ml-auto">
          <FuchsiaButton onClick={() => openEditor(null)}>
            <Plus size={14} /> {t("secondBrain.promptBuilder.newComponent", "New Component")}
          </FuchsiaButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[28%]" />
            <col className="w-[16%]" />
            <col className="w-[14%]" />
            <col className="w-[16%]" />
            <col className="w-[16%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("secondBrain.promptBuilder.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("secondBrain.promptBuilder.table.type", "Type")}</th>
              <th className="px-3 py-3 font-medium">{t("secondBrain.promptBuilder.table.scope", "Scope")}</th>
              <th className="px-3 py-3 font-medium">{t("secondBrain.promptBuilder.table.usedBy", "Used By")}</th>
              <th className="px-3 py-3 font-medium">{t("secondBrain.promptBuilder.table.lastEdited", "Last Edited")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr
                key={c.id}
                onClick={() => openEditor(c)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-fuchsia-50/40 dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={c.name}>
                  {c.name}
                </td>
                <td className="px-3 py-2.5">
                  <TypeBadge>{t(typeLabelMeta[c.type].key, typeLabelMeta[c.type].fallback)}</TypeBadge>
                </td>
                <td className="px-3 py-2.5">
                  <StatusPill status={c.clientId ? "info" : "neutral"}>{c.clientLabel ?? t("secondBrain.promptBuilder.global", "Global")}</StatusPill>
                </td>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <UsedByChip count={c.usedByAgentIds.length} onClick={() => setUsedByTarget(c)} />
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">
                  {fmtRelative(c.updatedAt)}
                </td>
                <td className="relative px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setOpenMenuId(openMenuId === c.id ? null : c.id)}
                    className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
                  >
                    <MoreVertical size={15} />
                  </button>
                  {openMenuId === c.id && (
                    <div className="absolute right-3 top-10 z-20 w-40 rounded-xl border border-ink/10 bg-white p-1 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
                      <button
                        onClick={() => openEditor(c)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                      >
                        {t("common.edit", "Edit")}
                      </button>
                      <button
                        onClick={() => openPush(c)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                      >
                        {t("secondBrain.promptBuilder.pushToAgent", "Push to Agent")}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  {t("secondBrain.promptBuilder.noResults", "No components match this filter.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>

      {/* Used By drawer */}
      <Drawer open={!!usedByTarget} onClose={() => setUsedByTarget(null)} title={t("secondBrain.promptBuilder.usedByTitle", "Used By")} subtitle={usedByTarget?.name} width="w-[420px]">
        {usedByTarget && (
          <div className="flex flex-col gap-2 px-6 py-5">
            {usedByAgentNames(usedByTarget.usedByAgentIds).length === 0 ? (
              <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("secondBrain.promptBuilder.noAgentsAttached", "Not yet attached to any agent.")}</p>
            ) : (
              usedByAgentNames(usedByTarget.usedByAgentIds).map((name) => (
                <div key={name} className="rounded-xl border border-ink/10 px-3 py-2.5 text-sm text-ink dark:border-white/10 dark:text-ink-dark">
                  {name}
                </div>
              ))
            )}
          </div>
        )}
      </Drawer>

      {pushTarget && (
        <PushToAgentModal
          component={pushTarget}
          search={pushSearch}
          onSearch={setPushSearch}
          filteredAgents={filteredAgents}
          confirmedAgent={pushConfirmedAgent}
          onPush={handlePush}
          onClose={() => setPushTarget(null)}
        />
      )}
    </>
  );
}

function PushToAgentModal({
  component,
  search,
  onSearch,
  filteredAgents,
  confirmedAgent,
  onPush,
  onClose,
}: {
  component: PromptComponent;
  search: string;
  onSearch: (v: string) => void;
  filteredAgents: { id: string; name: string }[];
  confirmedAgent: string | null;
  onPush: (agentId: string, agentName: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Modal
      open={true}
      onClose={onClose}
      title={confirmedAgent ? t("secondBrain.promptBuilder.addedToDraft", "Added to Draft") : t("secondBrain.promptBuilder.pushToAgent", "Push to Agent")}
      subtitle={component.name}
      width="max-w-md"
      footer={
        <button
          onClick={onClose}
          className="rounded-xl bg-accent-fuchsia-600 px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft hover:brightness-110"
        >
          {t("secondBrain.promptBuilder.done", "Done")}
        </button>
      }
    >
      {confirmedAgent ? (
        <p className="text-sm text-ink dark:text-ink-dark">
          {t("secondBrain.promptBuilder.addedToPrefix", "Added to")} <span className="font-semibold">{confirmedAgent}</span> {t("secondBrain.promptBuilder.addedToSuffix", "draft — this still needs to pass regression before it's live.")}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={t("secondBrain.promptBuilder.searchAgentsPlaceholder", "Search agents…")}
            autoFocus
            className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
          />
          <div className="scrollbar-thin flex max-h-72 flex-col gap-1 overflow-y-auto">
            {filteredAgents.map((a) => (
              <button
                key={a.id}
                onClick={() => onPush(a.id, a.name)}
                className="flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
              >
                {a.name}
              </button>
            ))}
            {filteredAgents.length === 0 && (
              <p className="px-3 py-4 text-center text-sm text-ink-muted dark:text-ink-dark-muted">{t("secondBrain.promptBuilder.noAgentsMatch", "No agents match.")}</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

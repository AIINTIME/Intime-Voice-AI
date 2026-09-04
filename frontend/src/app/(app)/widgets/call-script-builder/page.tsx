"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, MoreVertical, Plus, Send, Trash2 } from "lucide-react";
import {
  WidgetsPageHeader,
  ToolbarRow,
  ContentRegion,
  OrangeButton,
} from "@/features/widgets/components/widgets-shell";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import {
  callScripts as initialScripts,
  scriptCategories,
  clients,
  fmtRelative,
  type CallScript,
  type ScriptCategory,
  type ScriptTurn,
  type Client,
} from "@/features/widgets/data/widgets";
import { useT } from "@/lib/i18n/language-provider";

const statusPillStatus: Record<CallScript["status"], "success" | "warning" | "neutral"> = {
  draft: "warning",
  approved: "success",
  exported: "neutral",
};

const categoryLabelMeta: Record<ScriptCategory, { key: string; fallback: string }> = {
  "inbound-admissions": { key: "widgets.callScriptBuilder.category.inboundAdmissions", fallback: "Inbound Admissions" },
  "outbound-admissions": { key: "widgets.callScriptBuilder.category.outboundAdmissions", fallback: "Outbound Admissions" },
  "fee-reminder": { key: "widgets.callScriptBuilder.category.feeReminder", fallback: "Fee Reminder" },
  support: { key: "widgets.callScriptBuilder.category.support", fallback: "Support" },
};

const statusLabelMeta: Record<CallScript["status"], { key: string; fallback: string }> = {
  draft: { key: "widgets.callScriptBuilder.status.draft", fallback: "draft" },
  approved: { key: "widgets.callScriptBuilder.status.approved", fallback: "approved" },
  exported: { key: "widgets.callScriptBuilder.status.exported", fallback: "exported" },
};

let turnSeq = 1000;

function emptyTurn(): ScriptTurn {
  turnSeq += 1;
  return { id: `t_new_${turnSeq}`, agentLine: "", expectedCallerResponse: "", agentFollowup: "" };
}

export default function CallScriptBuilderPage() {
  const t = useT();
  const [scripts, setScripts] = useState<CallScript[]>(initialScripts);
  const [categoryFilter, setCategoryFilter] = useState<ScriptCategory | "all">("all");
  const [clientFilter, setClientFilter] = useState<Client | "all">("all");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const [editing, setEditing] = useState<CallScript | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftCategory, setDraftCategory] = useState<ScriptCategory>("inbound-admissions");
  const [draftClient, setDraftClient] = useState<Client>(clients[0]);
  const [draftTurns, setDraftTurns] = useState<ScriptTurn[]>([emptyTurn()]);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      scripts.filter((s) => {
        if (categoryFilter !== "all" && s.category !== categoryFilter) return false;
        if (clientFilter !== "all" && s.client !== clientFilter) return false;
        return true;
      }),
    [scripts, categoryFilter, clientFilter]
  );

  const openEditor = (s: CallScript | null) => {
    setOpenMenuId(null);
    setExportNotice(null);
    if (s) {
      setEditing(s);
      setIsNew(false);
      setDraftName(s.name);
      setDraftCategory(s.category);
      setDraftClient(s.client);
      setDraftTurns(s.turns.length ? s.turns : [emptyTurn()]);
    } else {
      setEditing(null);
      setIsNew(true);
      setDraftName("");
      setDraftCategory("inbound-admissions");
      setDraftClient(clients[0]);
      setDraftTurns([emptyTurn()]);
    }
  };

  const closeEditor = () => {
    setEditing(null);
    setIsNew(false);
  };

  const validTurns = draftTurns.filter((t) => t.agentLine.trim());

  const handleSave = () => {
    if (!draftName.trim() || validTurns.length === 0) return;
    if (editing) {
      setScripts((prev) =>
        prev.map((s) =>
          s.id === editing.id
            ? { ...s, name: draftName.trim(), category: draftCategory, client: draftClient, turns: validTurns, updatedAt: new Date().toISOString() }
            : s
        )
      );
    } else {
      const newScript: CallScript = {
        id: `cs_${Date.now()}`,
        name: draftName.trim(),
        category: draftCategory,
        client: draftClient,
        status: "draft",
        turns: validTurns,
        exportedPromptComponentId: null,
        updatedAt: new Date().toISOString(),
      };
      setScripts((prev) => [newScript, ...prev]);
    }
    closeEditor();
  };

  const updateTurn = (id: string, field: keyof Omit<ScriptTurn, "id">, value: string) => {
    setDraftTurns((prev) => prev.map((t) => (t.id === id ? { ...t, [field]: value } : t)));
  };

  const addTurn = () => setDraftTurns((prev) => [...prev, emptyTurn()]);
  const removeTurn = (id: string) => setDraftTurns((prev) => (prev.length > 1 ? prev.filter((t) => t.id !== id) : prev));

  const exportToPromptBuilder = (s: CallScript) => {
    setOpenMenuId(null);
    const content = s.turns
      .map((t) => `Agent: ${t.agentLine}\nCaller might say: ${t.expectedCallerResponse}\nAgent: ${t.agentFollowup}`)
      .join("\n\n");
    const draft = {
      name: s.name,
      type: "full-template" as const,
      content,
      clientLabel: s.client,
    };
    sessionStorage.setItem("widgets:scriptExportDraft", JSON.stringify(draft));
    setScripts((prev) =>
      prev.map((sc) => (sc.id === s.id ? { ...sc, status: "exported", exportedPromptComponentId: sc.exportedPromptComponentId ?? `pc_pending_${sc.id}` } : sc))
    );
    setExportNotice(
      t("widgets.callScriptBuilder.exportNotice", "Sent to Prompt Builder — an engineer still needs to wire this into an agent and pass regression before it's live.")
    );
  };

  // --- Editor view ---
  if (editing || isNew) {
    return (
      <>
        <WidgetsPageHeader title={isNew ? t("widgets.callScriptBuilder.newScript", "New Script") : editing!.name} subtitle={t("widgets.callScriptBuilder.editorSubtitle", "Widgets · Call Script Builder")} />
        <ToolbarRow>
          <button
            onClick={closeEditor}
            className="flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <ArrowLeft size={15} /> {t("widgets.callScriptBuilder.backToList", "Back to Call Script Builder")}
          </button>
          <div className="ml-auto flex items-center gap-2">
            {editing && (
              <button
                onClick={() => exportToPromptBuilder(editing)}
                className="flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark dark:hover:text-ink-dark"
              >
                <Send size={14} /> {t("widgets.callScriptBuilder.exportToPromptBuilder", "Export to Prompt Builder")}
              </button>
            )}
            <OrangeButton onClick={handleSave} disabled={!draftName.trim() || validTurns.length === 0}>
              {t("widgets.callScriptBuilder.saveScript", "Save Script")}
            </OrangeButton>
          </div>
        </ToolbarRow>

        <ContentRegion className="px-6 py-5">
          {exportNotice && (
            <div className="mb-4 rounded-xl bg-accent-orange-50 px-4 py-3 text-sm text-accent-orange-700 dark:bg-accent-orange-500/10 dark:text-accent-orange-300">
              {exportNotice}
            </div>
          )}

          <div className="mb-5 grid grid-cols-3 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.callScriptBuilder.name", "Name")}</label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder={t("widgets.callScriptBuilder.namePlaceholder", "e.g. HIT Admissions — Warm Opener")}
                className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.callScriptBuilder.category", "Category")}</label>
              <ToolbarSelect
                value={draftCategory}
                onChange={(v) => setDraftCategory(v as ScriptCategory)}
                options={scriptCategories.map((c) => ({ label: c.label, value: c.value }))}
                className="w-full [&>select]:w-full"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.callScriptBuilder.client", "Client")}</label>
              <ToolbarSelect
                value={draftClient}
                onChange={(v) => setDraftClient(v as Client)}
                options={clients.map((c) => ({ label: c, value: c }))}
                className="w-full [&>select]:w-full"
              />
            </div>
          </div>

          <p className="mb-3 text-xs text-ink-muted dark:text-ink-dark-muted">
            {t("widgets.callScriptBuilder.turnsHint", "Structured turn-by-turn blocks — for a stakeholder reviewing what the agent will actually say, not a prompt engineer. Add or remove blocks freely.")}
          </p>

          <div className="flex flex-col gap-4">
            {draftTurns.map((turn, i) => (
              <div
                key={turn.id}
                className="rounded-2xl border border-ink/10 bg-white p-4 dark:border-white/10 dark:bg-white/[0.02]"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-accent-orange-600 dark:text-accent-orange-400">
                    {t("widgets.callScriptBuilder.turn", "Turn")} {i + 1}
                  </span>
                  <button
                    onClick={() => removeTurn(turn.id)}
                    disabled={draftTurns.length === 1}
                    className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text disabled:cursor-not-allowed disabled:opacity-30 dark:text-ink-dark-muted dark:hover:bg-status-danger/15 dark:hover:text-status-danger"
                    title={t("widgets.callScriptBuilder.removeBlock", "Remove block")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.callScriptBuilder.agentSays", "Agent says")}</label>
                    <textarea
                      value={turn.agentLine}
                      onChange={(e) => updateTurn(turn.id, "agentLine", e.target.value)}
                      rows={2}
                      placeholder={t("widgets.callScriptBuilder.agentSaysPlaceholder", "What the agent says at this point in the call…")}
                      className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.callScriptBuilder.callerMightSay", "Caller might say")}</label>
                    <textarea
                      value={turn.expectedCallerResponse}
                      onChange={(e) => updateTurn(turn.id, "expectedCallerResponse", e.target.value)}
                      rows={2}
                      placeholder={t("widgets.callScriptBuilder.callerMightSayPlaceholder", "How the caller is likely to respond…")}
                      className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted">{t("widgets.callScriptBuilder.agentResponds", "Agent responds")}</label>
                    <textarea
                      value={turn.agentFollowup}
                      onChange={(e) => updateTurn(turn.id, "agentFollowup", e.target.value)}
                      rows={2}
                      placeholder={t("widgets.callScriptBuilder.agentRespondsPlaceholder", "How the agent follows up…")}
                      className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
                    />
                  </div>
                </div>
              </div>
            ))}
            <button
              onClick={addTurn}
              className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-ink/20 py-3 text-sm font-medium text-ink-muted transition-colors hover:border-accent-orange-400 hover:text-accent-orange-600 dark:border-white/15 dark:text-ink-dark-muted dark:hover:text-accent-orange-400"
            >
              <Plus size={14} /> {t("widgets.callScriptBuilder.addBlock", "Add Block")}
            </button>
          </div>
        </ContentRegion>
      </>
    );
  }

  // --- List view ---
  return (
    <>
      <WidgetsPageHeader title={t("widgets.callScriptBuilder.title", "Call Script Builder")} subtitle={t("widgets.title", "Widgets")} />

      <ToolbarRow>
        <ToolbarSelect
          value={categoryFilter}
          onChange={(v) => setCategoryFilter(v as ScriptCategory | "all")}
          options={[{ label: t("widgets.callScriptBuilder.allCategories", "All categories"), value: "all" }, ...scriptCategories.map((c) => ({ label: c.label, value: c.value }))]}
        />
        <ToolbarSelect
          value={clientFilter}
          onChange={(v) => setClientFilter(v as Client | "all")}
          options={[{ label: t("widgets.callScriptBuilder.allClients", "All clients"), value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <div className="ml-auto">
          <OrangeButton onClick={() => openEditor(null)}>
            <Plus size={14} /> {t("widgets.callScriptBuilder.newScript", "New Script")}
          </OrangeButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-6 py-4">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[30%]" />
            <col className="w-[20%]" />
            <col className="w-[16%]" />
            <col className="w-[14%]" />
            <col className="w-[14%]" />
            <col className="w-[6%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.category", "Category")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.client", "Client")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.status", "Status")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.lastEdited", "Last Edited")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr
                key={s.id}
                onClick={() => openEditor(s)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-orange-50/40 dark:border-white/10 dark:hover:bg-white/5"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" title={s.name}>
                  {s.name}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{t(categoryLabelMeta[s.category].key, categoryLabelMeta[s.category].fallback)}</td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{s.client}</td>
                <td className="px-3 py-2.5">
                  <StatusPill status={statusPillStatus[s.status]}>{t(statusLabelMeta[s.status].key, statusLabelMeta[s.status].fallback)}</StatusPill>
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtRelative(s.updatedAt)}</td>
                <td className="relative px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setOpenMenuId(openMenuId === s.id ? null : s.id)}
                    className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
                  >
                    <MoreVertical size={15} />
                  </button>
                  {openMenuId === s.id && (
                    <div className="absolute right-3 top-10 z-20 w-48 rounded-xl border border-ink/10 bg-white p-1 shadow-2xl dark:border-white/10 dark:bg-[#161B2E]">
                      <button
                        onClick={() => openEditor(s)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                      >
                        {t("common.edit", "Edit")}
                      </button>
                      <button
                        onClick={() => exportToPromptBuilder(s)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 dark:text-ink-dark dark:hover:bg-white/5"
                      >
                        {t("widgets.callScriptBuilder.exportToPromptBuilder", "Export to Prompt Builder")}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                  {t("widgets.callScriptBuilder.noResults", "No scripts match this filter.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ContentRegion>
    </>
  );
}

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
} from "@mock/widgets/widgets";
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
            className="flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink max-sm:min-h-10"
          >
            <ArrowLeft size={15} /> {t("widgets.callScriptBuilder.backToList", "Back to Call Script Builder")}
          </button>
          <div className="ml-auto flex items-center gap-2 max-sm:ml-0 max-sm:w-full max-sm:flex-wrap">
            {editing && (
              <button
                onClick={() => exportToPromptBuilder(editing)}
                className="flex items-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink active:shadow-neu-pressed max-sm:min-h-10 max-sm:flex-1 max-sm:justify-center"
              >
                <Send size={14} /> {t("widgets.callScriptBuilder.exportToPromptBuilder", "Export to Prompt Builder")}
              </button>
            )}
            <OrangeButton onClick={handleSave} disabled={!draftName.trim() || validTurns.length === 0} className="max-sm:flex-1">
              {t("widgets.callScriptBuilder.saveScript", "Save Script")}
            </OrangeButton>
          </div>
        </ToolbarRow>

        <ContentRegion className="px-3.5 py-3 sm:px-6 sm:py-5">
          {exportNotice && (
            <div className="mb-4 rounded-xl bg-accent-orange-50 px-4 py-3 text-sm text-accent-orange-700">
              {exportNotice}
            </div>
          )}

          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">{t("widgets.callScriptBuilder.name", "Name")}</label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder={t("widgets.callScriptBuilder.namePlaceholder", "e.g. HIT Admissions — Warm Opener")}
                className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted max-sm:min-h-10"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">{t("widgets.callScriptBuilder.category", "Category")}</label>
              <ToolbarSelect
                value={draftCategory}
                onChange={(v) => setDraftCategory(v as ScriptCategory)}
                options={scriptCategories.map((c) => ({ label: c.label, value: c.value }))}
                className="w-full [&>select]:w-full max-sm:[&>select]:min-h-10"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-muted">{t("widgets.callScriptBuilder.client", "Client")}</label>
              <ToolbarSelect
                value={draftClient}
                onChange={(v) => setDraftClient(v as Client)}
                options={clients.map((c) => ({ label: c, value: c }))}
                className="w-full [&>select]:w-full max-sm:[&>select]:min-h-10"
              />
            </div>
          </div>

          <p className="mb-3 text-xs text-ink-muted">
            {t("widgets.callScriptBuilder.turnsHint", "Structured turn-by-turn blocks — for a stakeholder reviewing what the agent will actually say, not a prompt engineer. Add or remove blocks freely.")}
          </p>

          <div className="flex flex-col gap-4">
            {draftTurns.map((turn, i) => (
              <div
                key={turn.id}
                className="rounded-2xl border border-ink/10 bg-white p-3.5 sm:p-4"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-accent-orange-600">
                    {t("widgets.callScriptBuilder.turn", "Turn")} {i + 1}
                  </span>
                  <button
                    onClick={() => removeTurn(turn.id)}
                    disabled={draftTurns.length === 1}
                    className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text disabled:cursor-not-allowed disabled:opacity-30 max-sm:-my-2 max-sm:-mr-2 max-sm:flex max-sm:h-10 max-sm:w-10 max-sm:items-center max-sm:justify-center"
                    title={t("widgets.callScriptBuilder.removeBlock", "Remove block")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-muted">{t("widgets.callScriptBuilder.agentSays", "Agent says")}</label>
                    <textarea
                      value={turn.agentLine}
                      onChange={(e) => updateTurn(turn.id, "agentLine", e.target.value)}
                      rows={2}
                      placeholder={t("widgets.callScriptBuilder.agentSaysPlaceholder", "What the agent says at this point in the call…")}
                      className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-muted">{t("widgets.callScriptBuilder.callerMightSay", "Caller might say")}</label>
                    <textarea
                      value={turn.expectedCallerResponse}
                      onChange={(e) => updateTurn(turn.id, "expectedCallerResponse", e.target.value)}
                      rows={2}
                      placeholder={t("widgets.callScriptBuilder.callerMightSayPlaceholder", "How the caller is likely to respond…")}
                      className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-muted">{t("widgets.callScriptBuilder.agentResponds", "Agent responds")}</label>
                    <textarea
                      value={turn.agentFollowup}
                      onChange={(e) => updateTurn(turn.id, "agentFollowup", e.target.value)}
                      rows={2}
                      placeholder={t("widgets.callScriptBuilder.agentRespondsPlaceholder", "How the agent follows up…")}
                      className="w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted"
                    />
                  </div>
                </div>
              </div>
            ))}
            <button
              onClick={addTurn}
              className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-ink/20 py-3 text-sm font-medium text-ink-muted transition-colors hover:border-accent-orange-400 hover:text-accent-orange-600"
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
          className="max-sm:min-w-[40%] max-sm:flex-1 max-sm:[&>select]:min-h-10 max-sm:[&>select]:w-full"
          options={[{ label: t("widgets.callScriptBuilder.allCategories", "All categories"), value: "all" }, ...scriptCategories.map((c) => ({ label: c.label, value: c.value }))]}
        />
        <ToolbarSelect
          value={clientFilter}
          onChange={(v) => setClientFilter(v as Client | "all")}
          className="max-sm:min-w-[40%] max-sm:flex-1 max-sm:[&>select]:min-h-10 max-sm:[&>select]:w-full"
          options={[{ label: t("widgets.callScriptBuilder.allClients", "All clients"), value: "all" }, ...clients.map((c) => ({ label: c, value: c }))]}
        />
        <div className="ml-auto max-sm:ml-0 max-sm:w-full">
          <OrangeButton onClick={() => openEditor(null)} className="max-sm:w-full">
            <Plus size={14} /> {t("widgets.callScriptBuilder.newScript", "New Script")}
          </OrangeButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="px-3.5 py-3 sm:px-6 sm:py-4">
        {/* Below md each script becomes a stacked card instead of a table row. */}
        <table className="w-full table-fixed border-collapse text-sm max-md:block">
          <colgroup>
            <col className="w-[30%]" />
            <col className="w-[20%]" />
            <col className="w-[16%]" />
            <col className="w-[14%]" />
            <col className="w-[14%]" />
            <col className="w-[6%]" />
          </colgroup>
          <thead className="max-md:hidden">
            <tr className="border-b border-ink/10 text-left text-xs text-ink-muted">
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.name", "Name")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.category", "Category")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.client", "Client")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.status", "Status")}</th>
              <th className="px-3 py-3 font-medium">{t("widgets.callScriptBuilder.table.lastEdited", "Last Edited")}</th>
              <th className="px-3 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="max-md:flex max-md:flex-col max-md:gap-2.5">
            {filtered.map((s) => (
              <tr
                key={s.id}
                onClick={() => openEditor(s)}
                className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-orange-50/40 max-md:relative max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1.5 max-md:rounded-2xl max-md:border max-md:border-ink/10 max-md:bg-white max-md:p-3"
              >
                <td className="truncate px-3 py-2.5 font-medium text-ink max-md:w-full max-md:p-0 max-md:pr-10" title={s.name}>
                  {s.name}
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted max-md:max-w-full max-md:p-0 max-md:text-[12.5px]">{t(categoryLabelMeta[s.category].key, categoryLabelMeta[s.category].fallback)}</td>
                <td className="truncate px-3 py-2.5 text-ink-muted max-md:max-w-full max-md:p-0 max-md:text-[12.5px]">{s.client}</td>
                <td className="px-3 py-2.5 max-md:p-0">
                  <StatusPill status={statusPillStatus[s.status]}>{t(statusLabelMeta[s.status].key, statusLabelMeta[s.status].fallback)}</StatusPill>
                </td>
                <td className="truncate px-3 py-2.5 text-ink-muted max-md:p-0 max-md:text-[12.5px]">{fmtRelative(s.updatedAt)}</td>
                <td className="relative px-3 py-2.5 text-right max-md:absolute max-md:right-1.5 max-md:top-1.5 max-md:p-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setOpenMenuId(openMenuId === s.id ? null : s.id)}
                    className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink max-md:flex max-md:h-10 max-md:w-10 max-md:items-center max-md:justify-center"
                  >
                    <MoreVertical size={15} />
                  </button>
                  {openMenuId === s.id && (
                    <div className="absolute right-3 top-10 max-md:right-0 max-md:top-11 z-20 w-48 rounded-xl border border-ink/10 bg-white p-1 shadow-2xl">
                      <button
                        onClick={() => openEditor(s)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 max-md:py-2.5"
                      >
                        {t("common.edit", "Edit")}
                      </button>
                      <button
                        onClick={() => exportToPromptBuilder(s)}
                        className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 max-md:py-2.5"
                      >
                        {t("widgets.callScriptBuilder.exportToPromptBuilder", "Export to Prompt Builder")}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr className="max-md:block">
                <td colSpan={6} className="px-3 py-10 text-center text-sm text-ink-muted">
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

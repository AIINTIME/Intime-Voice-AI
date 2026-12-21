"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Wrench, X } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { createTool, testTool, updateTool, type ToolInput, type ToolParameter, type ToolRecord } from "@/features/agent-studio/api/tools";
import { useT } from "@/lib/i18n/language-provider";
import { VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { ACTION_CAP, TOOLS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { EMPTY_TOOL, ToolFormFields, sampleArgument } from "@/features/agent-studio/components/tool-form-fields";

// ---- dialog ------------------------------------------------------------------------------------

/** Create / edit a webhook Tool. The "Test" button fires the exact request a live call would make
 *  (see the backend's app/services/tool_webhook.py), not a fabricated response. */
export function ToolEditorDrawer({
  open,
  tool,
  onClose,
  onSaved,
}: {
  open: boolean;
  tool: ToolRecord | null;
  onClose: () => void;
  onSaved: (tool: ToolRecord) => void;
}) {
  const t = useT();
  const { canEdit: canEditSub, canEditItem } = useAccess();
  const canEdit = canEditSub(TOOLS_SUB);
  // Saving is "New tool" for a new one and "Edit tool" for an existing one; Run test is "Test tool". The platform can lower each to View.
  const canSave = canEditItem(TOOLS_SUB, tool ? ACTION_CAP.editTool : ACTION_CAP.newTool);
  const canTest = canEditItem(TOOLS_SUB, ACTION_CAP.testTool);
  const [form, setForm] = useState<ToolInput>(tool ?? EMPTY_TOOL);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(tool ?? EMPTY_TOOL);
      setError(null);
      setTestResult(null);
    }
  }, [open, tool]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function update(patch: Partial<ToolInput>) {
    setForm((p) => ({ ...p, ...patch }));
  }
  const setHeader = (i: number, patch: Partial<ToolInput["headers"][number]>) =>
    update({ headers: form.headers.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  const setParam = (i: number, patch: Partial<ToolParameter>) =>
    update({ parameters: form.parameters.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  async function handleSave() {
    if (!canSave) return;
    if (!form.name.trim() || !form.url.trim()) {
      setError(t("agentStudio.tools.editor.requiredError", "Name and URL are required."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = tool ? await updateTool(tool.id, form) : await createTool(form);
      onSaved(saved);
      onClose();
    } catch {
      setError(t("agentStudio.tools.editor.saveError", "Couldn't save this tool. Check the URL and try again."));
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    if (!tool) return;
    setTesting(true);
    setTestResult(null);
    try {
      const sampleArgs = Object.fromEntries(form.parameters.filter((p) => p.name).map((p) => [p.name, sampleArgument(p)]));
      const result = await testTool(tool.id, sampleArgs);
      setTestResult(JSON.stringify(result, null, 2));
    } catch {
      setTestResult(t("agentStudio.tools.editor.testFailed", "Test request failed to send."));
    } finally {
      setTesting(false);
    }
  }

  const isEdit = Boolean(tool);

  return (
    <Portal>
      {/* centred over the page content (to the right of the sidebar), not the whole window */}
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-6 lg:pl-[272px]">
        <div className="absolute inset-0" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          className="relative flex max-h-[92dvh] w-full max-w-[1180px] flex-col overflow-hidden rounded-[22px] border border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl max-sm:rounded-b-none sm:max-h-[92vh]"
        >
          {/* header */}
          <div className="flex shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-4 py-3 sm:gap-4 sm:px-6">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:h-[46px] sm:w-[46px] bg-[linear-gradient(145deg,#2caf6f,#297b55)] text-white shadow-[0_12px_24px_rgba(41,123,85,0.32),inset_0_1px_0_rgba(255,255,255,0.5)]">
              <Wrench size={24} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-display text-[22px] font-bold tracking-[-0.02em] text-ink">
                {isEdit ? tool!.name : t("agentStudio.tools.editor.createTitle", "Create New Tool")}
              </h2>
              <p className="text-[13.5px] text-ink-muted">
                {isEdit
                  ? t("agentStudio.tools.editor.editSubtitle", "Update how your agents call this external API or service.")
                  : t("agentStudio.tools.editor.createSubtitle", "Create a new tool to let your agents call external APIs or services.")}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close", "Close")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] text-[#345746] sm:h-9 sm:w-9 transition-colors hover:bg-white/70"
            >
              <X size={20} />
            </button>
          </div>

          {/* body */}
          <ToolFormFields
            form={form}
            update={update}
            setHeader={setHeader}
            setParam={setParam}
            isEdit={isEdit}
            canEdit={canEdit}
            canTest={canTest}
            testing={testing}
            testResult={testResult}
            onTest={handleTest}
          />

          {/* footer */}
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-accent-violet-500/10 px-4 py-3 sm:px-6">
            {error && <p className="min-w-0 flex-1 break-words text-[13px] text-status-danger-text max-sm:basis-full">{error}</p>}
            <div className="ml-auto flex items-center gap-3 max-sm:w-full max-sm:[&>button]:flex-1 max-sm:[&>button]:justify-center">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-[13px] border border-white bg-white/80 px-6 text-[13.5px] font-semibold text-ink shadow-[0_4px_12px_rgba(41,123,85,0.08)] transition-colors hover:bg-white"
              >
                {t("common.cancel", "Cancel")}
              </button>
              {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !canSave}
                title={canSave ? undefined : VIEW_ONLY_TIP}
                className="flex h-10 items-center gap-2 rounded-[13px] border border-white/35 bg-gradient-accent px-6 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 disabled:opacity-50"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {saving
                  ? t("common.saving", "Saving…")
                  : isEdit
                    ? t("agentStudio.tools.editor.saveChanges", "Save Changes")
                    : t("agentStudio.tools.editor.createTool", "Create Tool")}
              </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}

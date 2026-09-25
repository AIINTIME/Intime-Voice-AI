"use client";

import { useEffect, useState } from "react";
import { PlayCircle, Wrench } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import {
  Field,
  KeyValueRows,
  LabeledSelect,
  NumberField,
  RepeatableList,
  Toggle,
} from "@/features/agent-studio/components/agent-builder/tabs/shared";
import { createTool, testTool, updateTool, type ToolInput, type ToolParameter, type ToolRecord } from "@/features/agent-studio/api/tools";
import { useT } from "@/lib/i18n/language-provider";

const METHOD_OPTIONS = [
  { value: "GET", label: "GET" },
  { value: "POST", label: "POST" },
  { value: "PUT", label: "PUT" },
  { value: "PATCH", label: "PATCH" },
  { value: "DELETE", label: "DELETE" },
];

const PARAM_TYPE_OPTIONS = [
  { value: "string", label: "String" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Boolean" },
];

function newParameter(): ToolParameter {
  return { name: "", type: "string", description: "", required: true };
}

function sampleArgument(p: ToolParameter): unknown {
  if (p.type === "number") return 1;
  if (p.type === "boolean") return true;
  return "sample";
}

/** Real webhook Tool create/edit — the request this drawer's "Test" button fires is the exact
 *  same one a live call would make (see backend's app/services/tool_webhook.py), not a
 *  fabricated response. */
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
  const [form, setForm] = useState<ToolInput>(
    tool ?? { name: "", description: "", httpMethod: "POST", url: "", headers: [], parameters: [], timeoutMs: 10000 }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(tool ?? { name: "", description: "", httpMethod: "POST", url: "", headers: [], parameters: [], timeoutMs: 10000 });
      setError(null);
      setTestResult(null);
    }
  }, [open, tool]);

  function update(patch: Partial<ToolInput>) {
    setForm((p) => ({ ...p, ...patch }));
  }

  async function handleSave() {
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

  return (
    <Drawer open={open} onClose={onClose} title={tool ? tool.name : t("agentStudio.tools.editor.newTool", "New Tool")} width="w-[600px]">
      <div className="flex h-full flex-col gap-4 overflow-y-auto p-6">
        <Field label={t("agentStudio.tools.editor.name", "Name")}>
          <input
            value={form.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="check_application_status"
            className="rounded-xl bg-base px-3 py-2 font-mono text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </Field>

        <Field
          label={t("agentStudio.tools.editor.description", "Description")}
          hint={t("agentStudio.tools.editor.descriptionHint", "Tells the LLM what this tool does and when to call it.")}
        >
          <textarea
            value={form.description}
            onChange={(e) => update({ description: e.target.value })}
            rows={2}
            className="scrollbar-thin w-full resize-none rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
        </Field>

        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label={t("agentStudio.tools.editor.method", "Method")}>
            <LabeledSelect value={form.httpMethod} onChange={(v) => update({ httpMethod: v as ToolInput["httpMethod"] })} options={METHOD_OPTIONS} />
          </Field>
          <Field label={t("agentStudio.tools.editor.url", "URL")}>
            <input
              value={form.url}
              onChange={(e) => update({ url: e.target.value })}
              placeholder="https://api.example.com/webhook"
              className="w-full rounded-xl bg-base px-3 py-2 font-mono text-xs text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
            />
          </Field>
        </div>

        <NumberField
          label={t("agentStudio.tools.editor.timeout", "Timeout (ms)")}
          value={form.timeoutMs}
          onChange={(v) => update({ timeoutMs: v })}
          min={1000}
          step={1000}
        />

        <KeyValueRows
          label={t("agentStudio.tools.editor.headers", "HTTP Headers")}
          rows={form.headers}
          onChange={(rows) => update({ headers: rows })}
          emptyLabel={t("agentStudio.tools.editor.noHeaders", "No headers configured")}
          addLabel={t("agentStudio.tools.editor.addHeader", "Add Header")}
        />

        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
            {t("agentStudio.tools.editor.parameters", "Parameters")}
          </p>
          <RepeatableList<ToolParameter>
            items={form.parameters}
            onChange={(next) => update({ parameters: next })}
            makeNew={newParameter}
            addLabel={t("agentStudio.tools.editor.addParameter", "Add Parameter")}
            emptyIcon={Wrench}
            emptyBody={t("agentStudio.tools.editor.noParameters", "No parameters — the agent will call this tool with no arguments.")}
            itemTitle={(p) => p.name || t("agentStudio.tools.editor.unnamedParameter", "Unnamed parameter")}
            renderItem={(p, updateParam) => (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={p.name}
                    onChange={(e) => updateParam({ name: e.target.value })}
                    placeholder={t("agentStudio.tools.editor.parameterName", "parameter_name")}
                    className="rounded-lg bg-base px-2.5 py-1.5 font-mono text-xs text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                  />
                  <LabeledSelect value={p.type} onChange={(v) => updateParam({ type: v as ToolParameter["type"] })} options={PARAM_TYPE_OPTIONS} />
                </div>
                <input
                  value={p.description}
                  onChange={(e) => updateParam({ description: e.target.value })}
                  placeholder={t("agentStudio.tools.editor.parameterDescription", "What this parameter means (helps the LLM fill it in)")}
                  className="rounded-lg bg-base px-2.5 py-1.5 text-xs text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
                />
                <Toggle
                  label={t("agentStudio.tools.editor.required", "Required")}
                  checked={p.required}
                  onChange={(v) => updateParam({ required: v })}
                />
              </>
            )}
          />
        </div>

        {tool && (
          <div className="flex flex-col gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
            <button
              onClick={handleTest}
              disabled={testing || !form.url}
              className="flex items-center justify-center gap-2 rounded-xl bg-accent-teal-50 px-4 py-2 text-sm font-medium text-accent-teal-700 hover:brightness-95 disabled:opacity-50 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
            >
              <PlayCircle size={15} />
              {testing ? t("agentStudio.tools.editor.testing", "Testing…") : t("agentStudio.tools.editor.test", "Test with sample arguments")}
            </button>
            {testResult && (
              <pre className="scrollbar-thin overflow-x-auto rounded-xl bg-[#0F1220] px-4 py-3 font-mono text-xs text-accent-teal-300">{testResult}</pre>
            )}
          </div>
        )}

        {error && <p className="text-xs text-status-danger-text dark:text-status-danger">{error}</p>}

        <div className="mt-auto flex justify-end gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 dark:text-ink-dark-muted dark:hover:bg-white/10"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl bg-accent-blue-500 px-4 py-2 text-sm font-medium text-white hover:brightness-95 disabled:opacity-50"
          >
            {saving ? t("common.saving", "Saving…") : t("common.save", "Save")}
          </button>
        </div>
      </div>
    </Drawer>
  );
}

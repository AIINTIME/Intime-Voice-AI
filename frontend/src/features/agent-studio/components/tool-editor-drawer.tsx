"use client";

import { useEffect, useState } from "react";
import { Braces, ChevronDown, Database, FileText, Link2, Loader2, PlayCircle, Plus, Save, Trash2, Wrench, X } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { createTool, testTool, updateTool, type ToolInput, type ToolParameter, type ToolRecord } from "@/features/agent-studio/api/tools";
import { useT } from "@/lib/i18n/language-provider";
import { ReadOnlyScope, VIEW_ONLY_TIP, useAccess } from "@/lib/auth/use-access";
import { ACTION_CAP, TOOLS_SUB } from "@/features/agent-studio/components/agent-builder/tab-caps";
import { cn } from "@/lib/utils";

const METHOD_OPTIONS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const PARAM_TYPE_OPTIONS = [
  { value: "string", label: "string" },
  { value: "number", label: "number" },
  { value: "boolean", label: "boolean" },
] as const;

const EMPTY_TOOL: ToolInput = { name: "", description: "", httpMethod: "POST", url: "", headers: [], parameters: [], timeoutMs: 10000 };
const NAME_MAX = 50;

/** What the server saves a Tool name as (the AI model rejects spaces and most punctuation in a tool name, and the agent then
 *  goes silent): lowercase, anything else becomes "_". Mirrors backend app/services/tool_names.py. "" when nothing is left. */
function savedName(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/_+/g, "_").replace(/^[_-]+|[_-]+$/g, "").slice(0, NAME_MAX);
  if (!s) return "";
  return /^[0-9]/.test(s) ? `tool_${s}`.slice(0, NAME_MAX) : s;
}

/** Parameter names keep their case; spaces and punctuation become "_". */
function savedParamName(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);
}
const DESC_MAX = 500;

function newParameter(): ToolParameter {
  return { name: "", type: "string", description: "", required: true };
}

function sampleArgument(p: ToolParameter): unknown {
  if (p.type === "number") return 1;
  if (p.type === "boolean") return true;
  return "sample";
}

// ---- building blocks ---------------------------------------------------------------------------

const inputCls =
  "w-full rounded-[12px] border border-accent-violet-500/25 bg-white/70 px-3.5 py-2 text-[13.5px] text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-ink-muted/70 focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]";

const selectCls = cn(inputCls, "cursor-pointer appearance-none pr-9");

/** Native <select> with a visible chevron (browsers hide it once appearance is reset). */
function SelectBox({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...props} className={cn(selectCls, className)}>
        {children}
      </select>
      <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted" />
    </div>
  );
}

function SectionCard({
  icon: Icon,
  title,
  hint,
  action,
  grow,
  children,
}: {
  icon: React.ElementType;
  title: string;
  hint: string;
  action?: React.ReactNode;
  /** Stretch to fill the rest of its column so both columns end on the same line. */
  grow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex flex-col rounded-[18px] border border-white bg-white/55 shadow-[0_6px_16px_rgba(41,123,85,0.07)]", grow && "flex-1")}>
      <header className="flex flex-wrap items-center gap-3 border-b border-accent-violet-500/10 px-3.5 py-2.5 sm:flex-nowrap">
        <span className="glass-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[13px]">
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-3rem)]">
          <h3 className="text-[15px] font-bold tracking-[-0.01em] text-ink">{title}</h3>
          <p className="text-[12.5px] leading-snug text-ink-muted">{hint}</p>
        </div>
        {action && <div className="max-sm:w-full max-sm:[&>button]:w-full sm:contents">{action}</div>}
      </header>
      <div className="flex flex-1 flex-col gap-3 p-3.5">{children}</div>
    </section>
  );
}

function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1 block text-[13px] font-semibold text-ink">
      {children}
      {required && <span className="ml-1 text-status-danger-text">*</span>}
    </label>
  );
}

function OutlineAddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[11px] border border-accent-violet-500/45 bg-white/70 px-3 text-[12.5px] font-semibold text-accent-violet-600 transition-colors hover:bg-white sm:h-9"
    >
      <Plus size={14} /> {children}
    </button>
  );
}

function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#ef4444]/25 sm:h-9 sm:w-9 bg-[#ef4444]/10 text-[#dc2626] transition-colors hover:bg-[#ef4444]/20"
    >
      <Trash2 size={15} />
    </button>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-[46px] shrink-0 overflow-hidden rounded-full border transition-colors duration-200",
        checked ? "border-transparent bg-gradient-accent" : "border-accent-violet-500/20 bg-ink/10"
      )}
    >
      <span
        className={cn(
          "absolute top-1/2 h-[18px] w-[18px] -translate-y-1/2 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-[left] duration-200",
          checked ? "left-[24px]" : "left-0.5"
        )}
      />
    </button>
  );
}

function TableShell({ heads, cols, children }: { heads: string[]; cols: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[14px] border border-white bg-white/50">
      <div className={cn("grid items-center gap-2 bg-accent-violet-500/[0.07] px-3 py-2.5 text-[12.5px] max-sm:hidden font-bold text-[#345746]", cols)}>
        {heads.map((h, i) => (
          <span key={`${h}-${i}`}>{h}</span>
        ))}
      </div>
      <div className="flex flex-col gap-3 p-3 sm:gap-2">{children}</div>
    </div>
  );
}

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
          <ReadOnlyScope sub="agent_studio.tools">
          <div className="scrollbar-thin grid min-h-0 flex-1 grid-cols-1 content-start gap-3.5 overflow-y-auto p-3 sm:p-5 lg:grid-cols-2 lg:items-stretch">
            <div className="flex flex-col gap-3.5">
              <SectionCard
                icon={FileText}
                title={t("agentStudio.tools.editor.basicInfo", "Basic Information")}
                hint={t("agentStudio.tools.editor.basicInfoHint", "Provide a name and description for your tool.")}
              >
                <div className="flex flex-col gap-3">
                  <div>
                    <Label required>{t("agentStudio.tools.editor.name", "Name")}</Label>
                    <input
                      value={form.name}
                      maxLength={NAME_MAX}
                      onChange={(e) => update({ name: e.target.value })}
                      placeholder="check_application_status"
                      className={inputCls}
                    />
                    <p className="mt-1 flex justify-between gap-2 text-[12px] text-ink-muted">
                      <span>{t("agentStudio.tools.editor.nameHint", "Use lowercase letters, numbers and underscores.")}</span>
                      <span className="shrink-0">
                        {form.name.length}/{NAME_MAX}
                      </span>
                    </p>
                    {savedName(form.name) && savedName(form.name) !== form.name.trim() && (
                      <p className="mt-1 break-words text-[12px] font-semibold text-accent-violet-600">
                        {t("agentStudio.tools.editor.savedAs", "Will be saved as")} <code>{savedName(form.name)}</code>
                        {" — "}
                        {t("agentStudio.tools.editor.savedAsHint", "use exactly this name in the agent prompt.")}
                      </p>
                    )}
                  </div>
                  <div>
                    <Label required>{t("agentStudio.tools.editor.description", "Description")}</Label>
                    <textarea
                      value={form.description}
                      maxLength={DESC_MAX}
                      rows={4}
                      onChange={(e) => update({ description: e.target.value })}
                      placeholder={t("agentStudio.tools.editor.descriptionPlaceholder", "Describe what this tool does and when the agent should call it…")}
                      className={cn(inputCls, "scrollbar-thin min-h-[110px] resize-y leading-relaxed")}
                    />
                    <p className="mt-1 text-right text-[12px] text-ink-muted">
                      {form.description.length}/{DESC_MAX}
                    </p>
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                grow
                icon={Database}
                title={t("agentStudio.tools.editor.headersTitle", "HTTP Headers (Optional)")}
                hint={t("agentStudio.tools.editor.headersHint", "Add custom headers to be sent with the request.")}
                action={
                  <OutlineAddButton onClick={() => update({ headers: [...form.headers, { key: "", value: "" }] })}>
                    {t("agentStudio.tools.editor.addHeader", "Add Header")}
                  </OutlineAddButton>
                }
              >
                {form.headers.length === 0 ? (
                  <p className="flex flex-1 items-center justify-center rounded-[14px] border border-dashed border-accent-violet-500/25 bg-white/40 px-4 py-5 text-center text-[13px] text-ink-muted">
                    {t("agentStudio.tools.editor.noHeaders", "No headers configured")}
                  </p>
                ) : (
                  <TableShell heads={["Key", "Value", ""]} cols="grid-cols-[1fr_1.3fr_36px]">
                    {form.headers.map((h, i) => (
                      <div key={i} className="grid grid-cols-[minmax(0,1fr)_40px] items-center gap-2 sm:grid-cols-[1fr_1.3fr_36px] max-sm:[&>*:nth-child(3)]:col-start-2 max-sm:[&>*:nth-child(3)]:row-span-2 max-sm:[&>*:nth-child(3)]:row-start-1">
                        <input value={h.key} onChange={(e) => setHeader(i, { key: e.target.value })} placeholder="Authorization" className={cn(inputCls, "py-2")} />
                        <input value={h.value} onChange={(e) => setHeader(i, { value: e.target.value })} placeholder="Bearer your-token" className={cn(inputCls, "py-2")} />
                        <RemoveButton label={t("common.delete", "Delete")} onClick={() => update({ headers: form.headers.filter((_, j) => j !== i) })} />
                      </div>
                    ))}
                  </TableShell>
                )}
              </SectionCard>
            </div>

            <div className="flex flex-col gap-3.5">
              <SectionCard
                icon={Link2}
                title={t("agentStudio.tools.editor.apiConfig", "API Configuration")}
                hint={t("agentStudio.tools.editor.apiConfigHint", "Set the endpoint and request configuration.")}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[150px_1fr]">
                  <div>
                    <Label required>{t("agentStudio.tools.editor.method", "HTTP Method")}</Label>
                    <SelectBox
                      value={form.httpMethod}
                      onChange={(e) => update({ httpMethod: e.target.value as ToolInput["httpMethod"] })}
                    >
                      {METHOD_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </SelectBox>
                  </div>
                  <div>
                    <Label required>{t("agentStudio.tools.editor.url", "URL")}</Label>
                    <input
                      value={form.url}
                      onChange={(e) => update({ url: e.target.value })}
                      placeholder="https://api.example.com/webhook"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div>
                  <Label required>{t("agentStudio.tools.editor.timeout", "Timeout (ms)")}</Label>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={form.timeoutMs}
                    onChange={(e) => update({ timeoutMs: Number(e.target.value) })}
                    className={inputCls}
                  />
                  <p className="mt-1 text-[12px] text-ink-muted">
                    {t("agentStudio.tools.editor.timeoutHint", "Maximum time to wait for a response from the API.")}
                  </p>
                </div>
              </SectionCard>
              <SectionCard
                grow
                icon={Braces}
                title={t("agentStudio.tools.editor.parametersTitle", "Parameters (Optional)")}
                hint={t("agentStudio.tools.editor.parametersHint", "Define the input parameters that the agent will provide when calling this tool.")}
                action={
                  <OutlineAddButton onClick={() => update({ parameters: [...form.parameters, newParameter()] })}>
                    {t("agentStudio.tools.editor.addParameter", "Add Parameter")}
                  </OutlineAddButton>
                }
              >
                {form.parameters.length === 0 ? (
                  <p className="flex flex-1 items-center justify-center rounded-[14px] border border-dashed border-accent-violet-500/25 bg-white/40 px-4 py-5 text-center text-[13px] text-ink-muted">
                    {t("agentStudio.tools.editor.noParameters", "No parameters — the agent will call this tool with no arguments.")}
                  </p>
                ) : (
                  <TableShell heads={["Name", "Type", "Description", "Required", ""]} cols="grid-cols-[1.1fr_0.95fr_1.4fr_58px_36px]">
                    {form.parameters.map((p, i) => (
                      <div key={i} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[1.1fr_0.95fr_1.4fr_58px_36px] max-sm:[&>*:nth-child(-n+3)]:col-span-2 max-sm:[&>*:nth-child(5)]:justify-self-end max-sm:border-b max-sm:border-ink/10 max-sm:pb-3 max-sm:last:border-0 max-sm:last:pb-0">
                        <input
                          value={p.name}
                          onChange={(e) => setParam(i, { name: e.target.value })}
                          placeholder="application_id"
                          title={
                            savedParamName(p.name) && savedParamName(p.name) !== p.name.trim()
                              ? `${t("agentStudio.tools.editor.savedAs", "Will be saved as")} ${savedParamName(p.name)}`
                              : undefined
                          }
                          className={cn(inputCls, "py-2")}
                        />
                        <SelectBox value={p.type} onChange={(e) => setParam(i, { type: e.target.value as ToolParameter["type"] })} className="py-2">
                          {PARAM_TYPE_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </SelectBox>
                        <input value={p.description} onChange={(e) => setParam(i, { description: e.target.value })} placeholder="e.g. Unique application ID" className={cn(inputCls, "py-2")} />
                        <label className="flex cursor-pointer items-center gap-2.5 max-sm:min-h-10 sm:contents">
                          <Switch checked={p.required} onChange={(v) => setParam(i, { required: v })} label={t("agentStudio.tools.editor.required", "Required")} />
                          <span className="text-[13px] text-ink-muted sm:hidden">{t("agentStudio.tools.editor.required", "Required")}</span>
                        </label>
                        <RemoveButton label={t("common.delete", "Delete")} onClick={() => update({ parameters: form.parameters.filter((_, j) => j !== i) })} />
                      </div>
                    ))}
                  </TableShell>
                )}
              </SectionCard>

              {isEdit && canEdit && (
                <SectionCard
                  icon={PlayCircle}
                  title={t("agentStudio.tools.editor.testTitle", "Test Tool")}
                  hint={t("agentStudio.tools.editor.testHint", "Send a real request using sample arguments.")}
                  action={
                    <button
                      type="button"
                      onClick={handleTest}
                      disabled={testing || !form.url || !canTest}
                      title={canTest ? undefined : VIEW_ONLY_TIP}
                      className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[11px] border border-accent-violet-500/45 bg-white/70 px-3 text-[12.5px] font-semibold text-accent-violet-600 transition-colors hover:bg-white disabled:opacity-50 sm:h-9"
                    >
                      {testing ? <Loader2 size={14} className="animate-spin" /> : <PlayCircle size={14} />}
                      {testing ? t("agentStudio.tools.editor.testing", "Testing…") : t("agentStudio.tools.editor.test", "Run test")}
                    </button>
                  }
                >
                  {testResult ? (
                    <pre className="scrollbar-thin max-h-56 overflow-auto rounded-[12px] bg-[#0F1220] px-4 py-3 font-mono text-xs text-accent-violet-300">{testResult}</pre>
                  ) : (
                    <p className="text-[12.5px] text-ink-muted">
                      {t("agentStudio.tools.editor.testEmpty", "The response will appear here.")}
                    </p>
                  )}
                </SectionCard>
              )}
            </div>
          </div>
          </ReadOnlyScope>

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

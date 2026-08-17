"use client";

import { useEffect, useMemo, useState } from "react";
import * as Icons from "lucide-react";
import { ArrowLeft, Check, Plug, Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import {
  CATEGORIES,
  CATEGORY_COLORS,
  TOOL_CATALOG,
  categoryCounts,
  getToolsByCategory,
  type CatalogTool,
  type ConfigFieldSpec,
  type ToolCategory,
} from "@/lib/tool-catalog-data";

export const TOOLS_STORAGE_KEY = "voiceops_tools";

export interface StoredTool {
  id: string;
  name: string;
  category: ToolCategory;
  isComplianceGate: boolean;
  config: Record<string, unknown>;
  createdAt: string;
}

export function loadStoredTools(): StoredTool[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TOOLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredTool[]) : [];
  } catch {
    return [];
  }
}

function saveStoredTools(tools: StoredTool[]) {
  window.localStorage.setItem(TOOLS_STORAGE_KEY, JSON.stringify(tools));
}

function CategoryIcon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  const Cmp = (Icons as unknown as Record<string, React.ComponentType<{ size?: number; className?: string }>>)[name];
  if (!Cmp) return <Plug size={size} className={className} />;
  return <Cmp size={size} className={className} />;
}

// ---------- Toast ----------

function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [message]);
  return {
    message,
    show: (msg: string) => setMessage(msg),
    node: message ? (
      <div className="fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white shadow-2xl dark:bg-white dark:text-ink">
        <span className="flex items-center gap-2">
          <Check size={15} className="text-accent-teal-400 dark:text-accent-teal-600" />
          {message}
        </span>
      </div>
    ) : null,
  };
}

// ---------- Main "New Tool" modal ----------

type ModalView = { step: "browse" } | { step: "configure"; tool: CatalogTool } | { step: "customFunction" };

export function NewToolModal({
  open,
  onClose,
  onToolSaved,
}: {
  open: boolean;
  onClose: () => void;
  onToolSaved: (tool: StoredTool) => void;
}) {
  const t = useT();
  const [category, setCategory] = useState<ToolCategory | "All">("All");
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [view, setView] = useState<ModalView>({ step: "browse" });
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    setAddedIds(loadStoredTools().map((tool) => tool.id));
    setView({ step: "browse" });
  }, [open]);

  const counts = useMemo(() => categoryCounts(), []);
  const visibleTools = useMemo(() => getToolsByCategory(category), [category]);

  const persistTool = (tool: StoredTool) => {
    const existing = loadStoredTools();
    saveStoredTools([...existing, tool]);
    setAddedIds((prev) => [...prev, tool.id]);
    onToolSaved(tool);
    toast.show(t("agentStudio.newToolModal.toastAdded", `${tool.name} added to Tools`));
  };

  const close = () => {
    setView({ step: "browse" });
    onClose();
  };

  const isConfigure = view.step === "configure";
  const isCustomFunction = view.step === "customFunction";

  return (
    <>
      <Modal
        open={open}
        onClose={close}
        width={isCustomFunction ? "max-w-2xl" : "max-w-5xl"}
        title={
          isConfigure
            ? view.tool.name
            : isCustomFunction
              ? t("agentStudio.newToolModal.customFunction.title", "Custom Function / Generic API Connector")
              : t("agentStudio.newToolModal.title", "New Tool")
        }
        subtitle={
          isConfigure
            ? view.tool.description
            : isCustomFunction
              ? t("agentStudio.newToolModal.customFunction.subtitle", "Write the tool schema manually, or generate it from a cURL command.")
              : t("agentStudio.newToolModal.subtitle", "Add a built-in tool from the catalog or connect a custom API.")
        }
      >
        {view.step === "browse" && (
          <div className="flex h-[60vh] min-h-0 gap-0">
            {/* Left sidebar — category filters */}
            <div className="w-52 shrink-0 border-r border-ink/10 pr-4 dark:border-white/10">
              <nav className="flex flex-col gap-1">
                <CategoryFilterButton
                  label={t("agentStudio.newToolModal.categories.all", "All")}
                  active={category === "All"}
                  count={counts.All}
                  onClick={() => setCategory("All")}
                />
                {CATEGORIES.map((cat) => (
                  <CategoryFilterButton
                    key={cat}
                    label={cat}
                    active={category === cat}
                    count={counts[cat]}
                    onClick={() => setCategory(cat)}
                  />
                ))}
              </nav>
            </div>

            {/* Right pane — scrollable tool grid */}
            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pl-5">
              <div className="grid grid-cols-1 gap-3 pb-2 sm:grid-cols-2 lg:grid-cols-3">
                {visibleTools.map((tool) => (
                  <ToolCard
                    key={tool.id}
                    tool={tool}
                    added={addedIds.includes(tool.id)}
                    onAdd={() => {
                      if (tool.id === "cat_custom_function_generic_api_connector") {
                        setView({ step: "customFunction" });
                      } else {
                        setView({ step: "configure", tool });
                      }
                    }}
                  />
                ))}
                {visibleTools.length === 0 && (
                  <p className="col-span-full py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                    {t("agentStudio.newToolModal.empty", "No tools in this category.")}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {isConfigure && (
          <ToolConfigureStep
            tool={view.tool}
            onBack={() => setView({ step: "browse" })}
            onSave={(storedTool) => {
              persistTool(storedTool);
              setView({ step: "browse" });
            }}
          />
        )}
        {isCustomFunction && (
          <CustomFunctionStep
            onBack={() => setView({ step: "browse" })}
            onSave={(storedTool) => {
              persistTool(storedTool);
              setView({ step: "browse" });
            }}
          />
        )}
      </Modal>

      {toast.node}
    </>
  );
}

function CategoryFilterButton({
  label,
  active,
  count,
  onClick,
}: {
  label: string;
  active: boolean;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium transition-all",
        active
          ? "bg-gradient-orchestration text-white shadow-neu-raised-sm dark:shadow-none"
          : "text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/5 dark:hover:text-ink-dark"
      )}
    >
      <span className="truncate">{label}</span>
      <span
        className={cn(
          "ml-2 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
          active ? "bg-white/25 text-white" : "bg-ink/10 text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted"
        )}
      >
        {count}
      </span>
    </button>
  );
}

function ToolCard({ tool, added, onAdd }: { tool: CatalogTool; added: boolean; onAdd: () => void }) {
  const t = useT();
  const colors = CATEGORY_COLORS[tool.category];
  const isCustomFunction = tool.id === "cat_custom_function_generic_api_connector";

  return (
    <div className="relative flex flex-col gap-3 rounded-2xl border border-ink/10 bg-white/70 p-4 shadow-neu-raised-sm transition-colors dark:border-white/10 dark:bg-[#181B29] dark:shadow-none dark:hover:border-white/20">
      <div className="flex items-start justify-between gap-2">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink/5 text-ink dark:bg-white/[0.08] dark:text-ink-dark">
          <CategoryIcon name={tool.icon} size={17} />
        </div>
        <button
          type="button"
          onClick={onAdd}
          disabled={added}
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all",
            added
              ? "cursor-default bg-status-success-bg text-status-success-text dark:bg-status-success/15 dark:text-status-success"
              : "bg-accent-purple-50 text-accent-purple-700 hover:brightness-95 dark:bg-accent-purple-500/15 dark:text-accent-purple-300"
          )}
        >
          {added ? (
            <>
              <Check size={12} /> {t("agentStudio.newToolModal.added", "Added")}
            </>
          ) : isCustomFunction ? (
            <>
              <Plus size={12} /> {t("agentStudio.newToolModal.configure", "Configure")}
            </>
          ) : (
            <>
              <Plus size={12} /> {t("agentStudio.newToolModal.add", "Add")}
            </>
          )}
        </button>
      </div>

      <div>
        <p className="text-sm font-semibold text-ink dark:text-ink-dark">{tool.name}</p>
        <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted dark:text-ink-dark-muted">{tool.description}</p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
            colors.bg,
            colors.text,
            colors.darkBg,
            colors.darkText
          )}
        >
          {tool.category}
        </span>
        {tool.isComplianceGate && (
          <span className="rounded-full bg-status-danger-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger">
            {t("agentStudio.newToolModal.gateBadge", "Gate")}
          </span>
        )}
      </div>
    </div>
  );
}

// ---------- Config drawer (slide-in, built-in tools) ----------

const inputClass =
  "w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
      {children}
    </label>
  );
}

function useToolConfigForm(tool: CatalogTool | null, editingTool?: StoredTool | null) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookParams, setWebhookParams] = useState("");

  useEffect(() => {
    if (!tool) return;
    const initial: Record<string, string> = {};
    for (const field of tool.fields) {
      initial[field.key] = (editingTool?.config?.[field.key] as string | undefined) ?? field.defaultValue ?? "";
    }
    setValues(initial);
    setWebhookUrl((editingTool?.config?.preCallWebhookUrl as string | undefined) ?? "");
    setWebhookParams((editingTool?.config?.preCallWebhookParams as string | undefined) ?? "");
  }, [tool, editingTool]);

  const setField = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));

  const buildStoredTool = (): StoredTool | null => {
    if (!tool) return null;
    return {
      id: editingTool?.id ?? `tool_${crypto.randomUUID().slice(0, 8)}`,
      name: tool.name,
      category: tool.category,
      isComplianceGate: !!tool.isComplianceGate,
      config: {
        ...values,
        preCallWebhookUrl: webhookUrl || undefined,
        preCallWebhookParams: webhookParams || undefined,
      },
      createdAt: editingTool?.createdAt ?? new Date().toISOString(),
    };
  };

  return { values, setField, webhookUrl, setWebhookUrl, webhookParams, setWebhookParams, buildStoredTool };
}

function ToolConfigFields({ tool, form }: { tool: CatalogTool; form: ReturnType<typeof useToolConfigForm> }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      {tool.fields.map((field) => (
        <ConfigField key={field.key} field={field} value={form.values[field.key] ?? ""} onChange={(v) => form.setField(field.key, v)} />
      ))}

      <div className="mt-2 border-t border-ink/10 pt-4 dark:border-white/10">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
          {t("agentStudio.newToolModal.webhookSectionTitle", "Pre-call Webhook (optional)")}
        </p>
        <div className="flex flex-col gap-3">
          <div>
            <FieldLabel>{t("agentStudio.newToolModal.webhookUrl", "Pre-call Webhook URL")}</FieldLabel>
            <input
              className={inputClass}
              value={form.webhookUrl}
              onChange={(e) => form.setWebhookUrl(e.target.value)}
              placeholder="https://hooks.example.com/pre-call"
            />
          </div>
          <div>
            <FieldLabel>{t("agentStudio.newToolModal.webhookParams", "Pre-call Webhook Parameters")}</FieldLabel>
            <textarea
              className={cn(inputClass, "min-h-24 resize-y font-mono text-xs")}
              value={form.webhookParams}
              onChange={(e) => form.setWebhookParams(e.target.value)}
              placeholder={'{\n  "caller_phone": "%(caller_phone)s",\n  "agent_id": "%(agent_id)s"\n}'}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Inline single-modal "configure" step used by NewToolModal's Add flow. */
function ToolConfigureStep({
  tool,
  onBack,
  onSave,
}: {
  tool: CatalogTool;
  onBack: () => void;
  onSave: (storedTool: StoredTool) => void;
}) {
  const t = useT();
  const form = useToolConfigForm(tool, null);

  return (
    <>
      <div className="scrollbar-thin max-h-[60vh] min-h-0 overflow-y-auto pr-1">
        <ToolConfigFields tool={tool} form={form} />
      </div>
      <div className="mt-5 flex items-center justify-between border-t border-ink/10 pt-4 dark:border-white/10">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
        >
          <ArrowLeft size={15} /> {t("common.back", "Back")}
        </button>
        <PurpleButton
          onClick={() => {
            const storedTool = form.buildStoredTool();
            if (storedTool) onSave(storedTool);
          }}
        >
          {t("agentStudio.newToolModal.saveTool", "Save Tool")}
        </PurpleButton>
      </div>
    </>
  );
}

/** Standalone slide-in drawer used to edit an already-stored tool from the Tools list. */
export function ToolConfigDrawer({
  tool,
  onClose,
  onSave,
  editingTool,
}: {
  tool: CatalogTool | null;
  onClose: () => void;
  onSave: (storedTool: StoredTool) => void;
  editingTool?: StoredTool | null;
}) {
  const t = useT();
  const form = useToolConfigForm(tool, editingTool);

  if (!tool) return null;

  return (
    <Drawer open={!!tool} onClose={onClose} title={tool.name} subtitle={tool.description} width="w-[440px]">
      <div className="flex h-full flex-col">
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-6">
          <ToolConfigFields tool={tool} form={form} />
        </div>
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-ink/10 px-6 py-4 dark:border-white/10">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <PurpleButton
            onClick={() => {
              const storedTool = form.buildStoredTool();
              if (storedTool) onSave(storedTool);
            }}
          >
            {t("agentStudio.newToolModal.saveTool", "Save Tool")}
          </PurpleButton>
        </div>
      </div>
    </Drawer>
  );
}

function ConfigField({ field, value, onChange }: { field: ConfigFieldSpec; value: string; onChange: (v: string) => void }) {
  if (field.type === "select") {
    return (
      <div>
        <FieldLabel>{field.label}</FieldLabel>
        <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="" disabled>
            Select…
          </option>
          {(field.options ?? []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    );
  }
  if (field.type === "textarea") {
    return (
      <div>
        <FieldLabel>{field.label}</FieldLabel>
        <textarea
          className={cn(inputClass, "min-h-20 resize-y")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
        />
      </div>
    );
  }
  return (
    <div>
      <FieldLabel>{field.label}</FieldLabel>
      <input
        type={field.type === "password" ? "password" : field.type === "number" ? "number" : "text"}
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.placeholder}
      />
    </div>
  );
}

// ---------- Custom Function / Generic API Connector sub-modal ----------

interface ParsedCurlSchema {
  name: string;
  description: string;
  key: "custom_task";
  method: string;
  url: string;
  headers: string;
}

function parseCurl(command: string): ParsedCurlSchema {
  const methodMatch = command.match(/-X\s+([A-Za-z]+)/);
  const urlMatch = command.match(/curl\s+(?:-\S+\s+(?:\S+\s+)?)*['"]?(https?:\/\/[^\s'"]+)['"]?/);
  const headerMatches = [...command.matchAll(/-H\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);

  const headersObj: Record<string, string> = {};
  for (const h of headerMatches) {
    const idx = h.indexOf(":");
    if (idx > -1) headersObj[h.slice(0, idx).trim()] = h.slice(idx + 1).trim();
  }

  return {
    name: "",
    description: "",
    key: "custom_task",
    method: methodMatch ? methodMatch[1].toUpperCase() : "GET",
    url: urlMatch ? urlMatch[1] : "",
    headers: JSON.stringify(headersObj, null, 2),
  };
}

function useCustomFunctionForm(open: boolean, editingTool?: StoredTool | null) {
  const [mode, setMode] = useState<"manual" | "curl">("manual");
  const [curlInput, setCurlInput] = useState("");
  const [schema, setSchema] = useState<ParsedCurlSchema>({
    name: "",
    description: "",
    key: "custom_task",
    method: "GET",
    url: "",
    headers: "{}",
  });
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookParams, setWebhookParams] = useState("");

  useEffect(() => {
    if (!open) return;
    setMode("manual");
    setCurlInput("");
    if (editingTool) {
      setSchema({
        name: editingTool.name,
        description: (editingTool.config?.description as string) ?? "",
        key: "custom_task",
        method: (editingTool.config?.method as string) ?? "GET",
        url: (editingTool.config?.url as string) ?? "",
        headers: (editingTool.config?.headers as string) ?? "{}",
      });
      setWebhookUrl((editingTool.config?.preCallWebhookUrl as string) ?? "");
      setWebhookParams((editingTool.config?.preCallWebhookParams as string) ?? "");
    } else {
      setSchema({ name: "", description: "", key: "custom_task", method: "GET", url: "", headers: "{}" });
      setWebhookUrl("");
      setWebhookParams("");
    }
  }, [open, editingTool]);

  const setSchemaField = <K extends keyof ParsedCurlSchema>(key: K, value: ParsedCurlSchema[K]) =>
    setSchema((s) => ({ ...s, [key]: value }));

  const handleParseCurl = () => {
    const parsed = parseCurl(curlInput);
    setSchema((s) => ({ ...parsed, name: s.name, description: s.description }));
    setMode("manual");
  };

  const canSave = schema.name.trim().length > 0 && schema.url.trim().length > 0;

  const buildStoredTool = (): StoredTool => ({
    id: editingTool?.id ?? `tool_${crypto.randomUUID().slice(0, 8)}`,
    name: schema.name.trim(),
    category: "Platform",
    isComplianceGate: false,
    config: {
      description: schema.description,
      key: "custom_task",
      method: schema.method,
      url: schema.url,
      headers: schema.headers,
      preCallWebhookUrl: webhookUrl || undefined,
      preCallWebhookParams: webhookParams || undefined,
    },
    createdAt: editingTool?.createdAt ?? new Date().toISOString(),
  });

  return {
    mode,
    setMode,
    curlInput,
    setCurlInput,
    schema,
    setSchemaField,
    handleParseCurl,
    canSave,
    webhookUrl,
    setWebhookUrl,
    webhookParams,
    setWebhookParams,
    buildStoredTool,
  };
}

function CustomFunctionFields({ form }: { form: ReturnType<typeof useCustomFunctionForm> }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-2 rounded-xl bg-ink/5 p-1 dark:bg-white/5">
        <button
          type="button"
          onClick={() => form.setMode("manual")}
          className={cn(
            "flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-all",
            form.mode === "manual"
              ? "bg-white text-ink shadow-neu-raised-sm dark:bg-white/10 dark:text-ink-dark"
              : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
          )}
        >
          {t("agentStudio.newToolModal.customFunction.writeManually", "Write manually")}
        </button>
        <button
          type="button"
          onClick={() => form.setMode("curl")}
          className={cn(
            "flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-all",
            form.mode === "curl"
              ? "bg-white text-ink shadow-neu-raised-sm dark:bg-white/10 dark:text-ink-dark"
              : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
          )}
        >
          {t("agentStudio.newToolModal.customFunction.generateFromCurl", "Generate from cURL")}
        </button>
      </div>

      {form.mode === "curl" ? (
        <div className="flex flex-col gap-3">
          <div>
            <FieldLabel>{t("agentStudio.newToolModal.customFunction.curlCommand", "cURL Command")}</FieldLabel>
            <textarea
              className={cn(inputClass, "min-h-28 resize-y font-mono text-xs")}
              value={form.curlInput}
              onChange={(e) => form.setCurlInput(e.target.value)}
              placeholder={`curl -X POST https://api.example.com/v1/lookup \\\n  -H "Authorization: Bearer TOKEN" \\\n  -H "Content-Type: application/json"`}
            />
          </div>
          <div>
            <PurpleButton disabled={!form.curlInput.trim()} onClick={form.handleParseCurl}>
              {t("agentStudio.newToolModal.customFunction.parse", "Parse & Review")}
            </PurpleButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel>{t("agentStudio.newToolModal.customFunction.name", "Name")}</FieldLabel>
              <input className={inputClass} value={form.schema.name} onChange={(e) => form.setSchemaField("name", e.target.value)} placeholder="e.g. check_hostel_availability" />
            </div>
            <div>
              <FieldLabel>{t("agentStudio.newToolModal.customFunction.method", "Method")}</FieldLabel>
              <select className={inputClass} value={form.schema.method} onChange={(e) => form.setSchemaField("method", e.target.value)}>
                {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <FieldLabel>{t("agentStudio.newToolModal.customFunction.description", "Description")}</FieldLabel>
            <textarea
              className={cn(inputClass, "min-h-16 resize-y")}
              value={form.schema.description}
              onChange={(e) => form.setSchemaField("description", e.target.value)}
              placeholder="What does this tool do?"
            />
          </div>
          <div>
            <FieldLabel>{t("agentStudio.newToolModal.customFunction.key", "Key")}</FieldLabel>
            <input className={cn(inputClass, "font-mono text-xs opacity-70")} value="custom_task" disabled readOnly />
          </div>
          <div>
            <FieldLabel>{t("agentStudio.newToolModal.customFunction.url", "URL")}</FieldLabel>
            <input className={cn(inputClass, "font-mono text-xs")} value={form.schema.url} onChange={(e) => form.setSchemaField("url", e.target.value)} placeholder="https://api.example.com/v1/…" />
          </div>
          <div>
            <FieldLabel>{t("agentStudio.newToolModal.customFunction.headers", "Headers (JSON)")}</FieldLabel>
            <textarea
              className={cn(inputClass, "min-h-20 resize-y font-mono text-xs")}
              value={form.schema.headers}
              onChange={(e) => form.setSchemaField("headers", e.target.value)}
              placeholder={'{\n  "Authorization": "Bearer …"\n}'}
            />
          </div>

          <div className="border-t border-ink/10 pt-4 dark:border-white/10">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
              {t("agentStudio.newToolModal.webhookSectionTitle", "Pre-call Webhook (optional)")}
            </p>
            <div className="flex flex-col gap-3">
              <div>
                <FieldLabel>{t("agentStudio.newToolModal.webhookUrl", "Pre-call Webhook URL")}</FieldLabel>
                <input className={inputClass} value={form.webhookUrl} onChange={(e) => form.setWebhookUrl(e.target.value)} placeholder="https://hooks.example.com/pre-call" />
              </div>
              <div>
                <FieldLabel>{t("agentStudio.newToolModal.webhookParams", "Pre-call Webhook Parameters")}</FieldLabel>
                <textarea
                  className={cn(inputClass, "min-h-20 resize-y font-mono text-xs")}
                  value={form.webhookParams}
                  onChange={(e) => form.setWebhookParams(e.target.value)}
                  placeholder={'{\n  "caller_phone": "%(caller_phone)s"\n}'}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Inline single-modal "custom function" step used by NewToolModal's Add flow. */
function CustomFunctionStep({ onBack, onSave }: { onBack: () => void; onSave: (storedTool: StoredTool) => void }) {
  const t = useT();
  const form = useCustomFunctionForm(true, null);

  return (
    <>
      <div className="scrollbar-thin max-h-[60vh] min-h-0 overflow-y-auto pr-1">
        <CustomFunctionFields form={form} />
      </div>
      <div className="mt-5 flex items-center justify-between border-t border-ink/10 pt-4 dark:border-white/10">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
        >
          <ArrowLeft size={15} /> {t("common.back", "Back")}
        </button>
        <PurpleButton disabled={!form.canSave} onClick={() => onSave(form.buildStoredTool())}>
          {t("agentStudio.newToolModal.saveTool", "Save Tool")}
        </PurpleButton>
      </div>
    </>
  );
}

/** Standalone modal used to edit an already-stored custom function tool from the Tools list. */
export function CustomFunctionModal({
  open,
  onClose,
  onSave,
  editingTool,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (storedTool: StoredTool) => void;
  editingTool?: StoredTool | null;
}) {
  const t = useT();
  const form = useCustomFunctionForm(open, editingTool);

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title={t("agentStudio.newToolModal.customFunction.title", "Custom Function / Generic API Connector")}
      subtitle={t("agentStudio.newToolModal.customFunction.subtitle", "Write the tool schema manually, or generate it from a cURL command.")}
      footer={
        <>
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10 dark:hover:text-ink-dark"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <PurpleButton disabled={!form.canSave} onClick={() => onSave(form.buildStoredTool())}>
            {t("agentStudio.newToolModal.saveTool", "Save Tool")}
          </PurpleButton>
        </>
      }
    >
      <CustomFunctionFields form={form} />
    </Modal>
  );
}

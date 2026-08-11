"use client";

import { useState } from "react";
import { ListTree, Plus, Trash2 } from "lucide-react";
import { TabPanel } from "./shared";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

interface ExtractionField {
  id: string;
  name: string;
  type: "string" | "number" | "boolean" | "enum";
  required: boolean;
}

const initialFields: ExtractionField[] = [
  { id: "f1", name: "disposition", type: "enum", required: true },
  { id: "f2", name: "applicant_name", type: "string", required: false },
  { id: "f3", name: "callback_requested", type: "boolean", required: false },
];

export function ExtractionsTab() {
  const t = useT();
  const [fields, setFields] = useState(initialFields);

  function addField() {
    setFields((f) => [...f, { id: `f${Date.now()}`, name: "", type: "string", required: false }]);
  }
  function removeField(id: string) {
    setFields((f) => f.filter((x) => x.id !== id));
  }
  function updateField(id: string, patch: Partial<ExtractionField>) {
    setFields((f) => f.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }

  return (
    <TabPanel>
      <div className="flex items-center gap-2 border-b border-accent-teal-200/50 pb-2 text-accent-teal-700 dark:border-accent-teal-500/20 dark:text-accent-teal-300">
        <ListTree size={15} />
        <h3 className="text-sm font-bold">{t("agentStudio.builder.tabs.extractions.sectionTitle", "Structured Output Schema")}</h3>
      </div>
      <p className="text-xs text-ink-muted dark:text-ink-dark-muted">
        {t(
          "agentStudio.builder.tabs.extractions.description",
          "Fields extracted per call and written to the Call record's structured disposition data."
        )}
      </p>

      <div className="flex flex-col gap-2">
        {fields.map((field) => (
          <div key={field.id} className="grid grid-cols-[1fr_120px_auto_auto] items-center gap-2 rounded-xl bg-base p-2.5 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
            <input
              value={field.name}
              onChange={(e) => updateField(field.id, { name: e.target.value })}
              placeholder={t("agentStudio.builder.tabs.extractions.fieldNamePlaceholder", "field_name")}
              className="rounded-lg bg-white px-2.5 py-1.5 font-mono text-xs text-ink outline-none dark:bg-black/20 dark:text-ink-dark"
            />
            <select
              value={field.type}
              onChange={(e) => updateField(field.id, { type: e.target.value as ExtractionField["type"] })}
              className="rounded-lg bg-white px-2 py-1.5 text-xs text-ink outline-none dark:bg-black/20 dark:text-ink-dark"
            >
              <option value="string">string</option>
              <option value="number">number</option>
              <option value="boolean">boolean</option>
              <option value="enum">enum</option>
            </select>
            <label className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-ink-muted dark:text-ink-dark-muted">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => updateField(field.id, { required: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-accent-teal-500"
              />
              {t("agentStudio.builder.tabs.extractions.required", "required")}
            </label>
            <button
              onClick={() => removeField(field.id)}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>

      <button
        onClick={addField}
        className={cn(
          "flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-ink/20 py-2.5 text-sm font-medium text-ink-muted hover:border-accent-teal-400 hover:text-accent-teal-600 dark:border-white/15 dark:text-ink-dark-muted dark:hover:text-accent-teal-300"
        )}
      >
        <Plus size={14} /> {t("agentStudio.builder.tabs.extractions.addField", "Add Field")}
      </button>
    </TabPanel>
  );
}

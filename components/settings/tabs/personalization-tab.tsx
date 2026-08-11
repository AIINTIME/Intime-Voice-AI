"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { FormField, Select } from "@/components/settings/form-field";
import { SettingsSection, SaveButton } from "@/components/settings/settings-section";
import { cn } from "@/lib/utils";
import { personalizationPreference, tabGroupOptions } from "@/lib/mock-data";

export function PersonalizationTab() {
  const [landing, setLanding] = useState(personalizationPreference.defaultLandingTabGroup);
  const [density, setDensity] = useState(personalizationPreference.defaultTableDensity);
  const [filters, setFilters] = useState(personalizationPreference.savedFilterDefaults);
  const [newFilter, setNewFilter] = useState("");
  const [saved, setSaved] = useState(false);

  const addFilter = () => {
    if (!newFilter.trim()) return;
    setFilters((prev) => [...prev, { id: `f${prev.length + 1}`, name: newFilter.trim() }]);
    setNewFilter("");
  };

  const removeFilter = (id: string) => {
    setFilters((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <SettingsSection
      title="Personalization"
      description="Scoped narrowly by design — no theme or color customization lives here."
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="flex max-w-xl flex-col gap-5">
        <FormField label="Default Landing Tab Group" hint="Where you land after login.">
          <Select
            value={landing}
            onChange={setLanding}
            options={tabGroupOptions.map((t) => ({ label: t, value: t }))}
          />
        </FormField>

        <FormField label="Default Table Density" hint="Applies platform-wide for this user.">
          <div className="flex w-fit gap-1 rounded-xl bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
            {(["comfortable", "dense"] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDensity(d)}
                className={cn(
                  "rounded-lg px-3.5 py-1.5 text-sm font-medium capitalize transition-all duration-200 ease-soft",
                  density === d
                    ? "bg-gradient-settings text-white shadow-neu-raised-sm"
                    : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </FormField>

        <FormField label="Saved Default Filters" hint="Set as the default view when opening a given page.">
          <div className="flex flex-col gap-2">
            {filters.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-lg bg-base px-3 py-2 text-sm text-ink shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
              >
                {f.name}
                <button onClick={() => removeFilter(f.id)} aria-label={`Remove ${f.name}`}>
                  <X size={13} className="text-ink-muted hover:text-status-danger dark:text-ink-dark-muted" />
                </button>
              </div>
            ))}
            <div className="flex gap-2">
              <input
                value={newFilter}
                onChange={(e) => setNewFilter(e.target.value)}
                placeholder="Name a saved filter…"
                className="flex-1 rounded-xl bg-base px-3.5 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark dark:placeholder:text-ink-dark-muted"
              />
              <button
                onClick={addFilter}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark"
              >
                <Plus size={13} /> Add
              </button>
            </div>
          </div>
        </FormField>

        <div>
          <SaveButton onClick={handleSave} saved={saved} />
        </div>
      </div>
    </SettingsSection>
  );
}

"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { FormField, Select } from "@/features/settings/components/form-field";
import { SettingsSection, SaveButton } from "@/features/settings/components/settings-section";
import { cn } from "@/lib/utils";
import { personalizationPreference, tabGroupOptions, dateFormatOptions } from "@mock/settings/settings";
import { useLanguage, useT } from "@/lib/i18n/language-provider";
import { languageOptions, type Locale } from "@/lib/i18n/config";
import { RetentionCard } from "@/features/settings/components/tabs/retention-card";

export function PersonalizationTab() {
  const [landing, setLanding] = useState(personalizationPreference.defaultLandingTabGroup);
  const [density, setDensity] = useState(personalizationPreference.defaultTableDensity);
  const [filters, setFilters] = useState(personalizationPreference.savedFilterDefaults);
  const [newFilter, setNewFilter] = useState("");
  const [saved, setSaved] = useState(false);

  const { locale, setLocale } = useLanguage();
  const t = useT();
  const [dateFormat, setDateFormat] = useState(personalizationPreference.dateFormat);
  const [timeFormat, setTimeFormat] = useState(personalizationPreference.timeFormat);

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
      title={t("settings.personalization.title", "Personalization")}
      description={t(
        "settings.personalization.description",
        "Workspace behavior, appearance, and locale — scoped to you."
      )}
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:gap-y-8 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <FormField
            label={t("settings.personalization.landingTab", "Default Landing Tab Group")}
            hint={t("settings.personalization.landingTabHint", "Where you land after login.")}
          >
            <Select
              value={landing}
              onChange={setLanding}
              options={tabGroupOptions.map((tg) => ({ label: tg, value: tg }))}
            />
          </FormField>

          <FormField
            label={t("settings.personalization.density", "Default Table Density")}
            hint={t("settings.personalization.densityHint", "Applies platform-wide for this user.")}
          >
            <div className="flex w-fit gap-1 rounded-xl bg-base p-1 shadow-neu-pressed">
              {(["comfortable", "dense"] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDensity(d)}
                  className={cn(
                    "rounded-lg px-3.5 py-1.5 text-sm font-medium capitalize transition-all duration-200 ease-soft max-sm:py-2.5",
                    density === d
                      ? "bg-gradient-settings text-white shadow-neu-raised-sm"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {t(`settings.personalization.density.${d}`, d)}
                </button>
              ))}
            </div>
          </FormField>

          <FormField
            label={t("settings.personalization.savedFilters", "Saved Default Filters")}
            hint={t(
              "settings.personalization.savedFiltersHint",
              "Set as the default view when opening a given page."
            )}
          >
            <div className="flex flex-col gap-2">
              {filters.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between rounded-lg bg-base px-3 py-2 text-sm text-ink shadow-neu-raised-sm"
                >
                  {f.name}
                  <button className="max-sm:-m-2.5 max-sm:p-2.5" onClick={() => removeFilter(f.id)} aria-label={`${t("common.remove", "Remove")} ${f.name}`}>
                    <X size={13} className="text-ink-muted hover:text-status-danger" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  value={newFilter}
                  onChange={(e) => setNewFilter(e.target.value)}
                  placeholder={t("settings.personalization.newFilterPlaceholder", "Name a saved filter…")}
                  className="min-w-0 flex-1 rounded-xl bg-base px-3.5 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted"
                />
                <button
                  onClick={addFilter}
                  className="flex shrink-0 items-center gap-1 rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink max-sm:min-h-11"
                >
                  <Plus size={13} /> {t("common.add", "Add")}
                </button>
              </div>
            </div>
          </FormField>
        </div>

        <div className="flex flex-col gap-5 lg:border-l lg:border-ink/10 lg:pl-10">
          <FormField
            label={t("settings.personalization.language", "Language")}
            hint={t(
              "settings.personalization.languageHint",
              "Applies immediately across the entire platform."
            )}
          >
            <Select
              value={locale}
              onChange={(v) => setLocale(v as Locale)}
              options={languageOptions}
            />
          </FormField>

          <FormField label={t("settings.personalization.dateFormat", "Date Format")}>
            <Select
              value={dateFormat}
              onChange={setDateFormat}
              options={dateFormatOptions.map((f) => ({ label: f, value: f }))}
            />
          </FormField>

          <FormField label={t("settings.personalization.timeFormat", "Time Format")}>
            <div className="flex w-fit gap-1 rounded-xl bg-base p-1 shadow-neu-pressed">
              {(["12-hour", "24-hour"] as const).map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeFormat(tf)}
                  className={cn(
                    "rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-200 ease-soft max-sm:py-2.5",
                    timeFormat === tf
                      ? "bg-gradient-settings text-white shadow-neu-raised-sm"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {t(`settings.personalization.timeFormat.${tf}`, tf)}
                </button>
              ))}
            </div>
          </FormField>
        </div>

        <div className="lg:col-span-2">
          <RetentionCard />
        </div>

        <div className="lg:col-span-2">
          <SaveButton
            onClick={handleSave}
            saved={saved}
            label={t("common.save", "Save changes")}
            savedLabel={t("common.saved", "Saved") + " ✓"}
          />
        </div>
      </div>
    </SettingsSection>
  );
}

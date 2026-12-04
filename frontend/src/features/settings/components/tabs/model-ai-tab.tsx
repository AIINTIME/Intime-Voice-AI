"use client";

import { useEffect, useState } from "react";
import { SettingsSection, SaveButton } from "@/features/settings/components/settings-section";
import { FormField, Select } from "@/features/settings/components/form-field";
import {
  AI_KINDS,
  getModelAi,
  saveModelAi,
  type AgentLimits,
  type AiKind,
  type AiKindPreferences,
  type ModelAiPreferences,
} from "@/features/settings/api/model-ai";
import { errorMessage } from "@/features/settings/api/users";
import { useT } from "@/lib/i18n/language-provider";

const blocks: { key: AiKind; labelKey: string; label: string }[] = [
  { key: "llm", labelKey: "settings.modelAi.blocks.llm", label: "Default LLM" },
  { key: "stt", labelKey: "settings.modelAi.blocks.stt", label: "Default STT" },
  { key: "tts", labelKey: "settings.modelAi.blocks.tts", label: "Default TTS" },
];

/** What the Admin has picked on screen, per kind. "" means nothing chosen. */
type Draft = Record<AiKind, { primary: string; fallback: string }>;

function ProviderChip({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-accent-teal-50 px-2.5 py-1 text-[11px] font-semibold text-accent-teal-700">
      {children}
    </span>
  );
}

/** What the server last saved, as the screen's draft. A saved choice that is no longer allocated is shown as unchosen. */
function toDraft(data: ModelAiPreferences): Draft {
  const pick = (k: AiKindPreferences) => ({
    primary: k.primary && !k.primaryUnavailable ? k.primary : "",
    fallback: k.fallback && !k.fallbackUnavailable ? k.fallback : "",
  });
  return { llm: pick(data.llm), stt: pick(data.stt), tts: pick(data.tts) };
}

function LimitsCard({ limits }: { limits: AgentLimits }) {
  const t = useT();
  const notSet = t("settings.modelAi.limits.notSet", "Not set by platform admin");
  return (
    <div className="rounded-xl bg-base p-4 shadow-neu-pressed">
      <h4 className="mb-3 text-sm font-semibold text-ink">{t("settings.modelAi.limits.title", "Agent limits")}</h4>
      <dl className="grid max-w-xl grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-xs font-semibold text-ink-muted">{t("settings.modelAi.limits.agents", "Agents")}</dt>
          <dd className="mt-1 font-medium text-ink">
            {limits.maxAgents === null
              ? `${limits.agentsUsed} · ${notSet}`
              : `${limits.agentsUsed} ${t("settings.modelAi.limits.of", "of")} ${limits.maxAgents} ${t("settings.modelAi.limits.used", "used")}`}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-ink-muted">{t("settings.modelAi.limits.versions", "Versions per agent")}</dt>
          <dd className="mt-1 font-medium text-ink">{limits.maxVersionsPerAgent === null ? notSet : limits.maxVersionsPerAgent}</dd>
        </div>
      </dl>
      <p className="mt-3 text-[11px] text-ink-muted/80">
        {t("settings.modelAi.limits.note", "These limits are set by the platform administrator and cannot be changed here.")}
      </p>
    </div>
  );
}

export function ModelAiTab() {
  const t = useT();
  const [data, setData] = useState<ModelAiPreferences | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    getModelAi()
      .then((fresh) => {
        if (cancelled) return;
        setLoadError(null);
        setData(fresh);
        setDraft(toDraft(fresh));
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err, ""));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const update = (kind: AiKind, field: "primary" | "fallback", value: string) => {
    setSaved(false);
    setSaveError("");
    setDraft((prev) => {
      if (!prev) return prev;
      const next = { ...prev[kind], [field]: value };
      // The fallback must differ from the primary: drop it if the primary now takes its place.
      if (field === "primary" && next.fallback === value) next.fallback = "";
      return { ...prev, [kind]: next };
    });
  };

  // A kind needs saving when a primary is chosen and it differs from what the server holds.
  const changed = (kind: AiKind) => {
    if (!data || !draft) return false;
    const d = draft[kind];
    if (!d.primary) return false;
    const s = data[kind];
    return d.primary !== s.primary || d.fallback !== (s.fallback ?? "") || s.primaryUnavailable || s.fallbackUnavailable;
  };
  const dirtyKinds = AI_KINDS.filter(changed);

  const handleSave = async () => {
    if (!draft || dirtyKinds.length === 0) return;
    setSaving(true);
    setSaveError("");
    try {
      let latest: ModelAiPreferences | null = null;
      for (const kind of dirtyKinds) {
        latest = await saveModelAi(kind, draft[kind].primary, draft[kind].fallback || null);
      }
      if (latest) {
        setData(latest);
        setDraft(toDraft(latest));
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setSaveError(errorMessage(err, t("settings.modelAi.saveFailed", "Could not save. Try again.")));
      reload(); // the options may have changed since the page opened
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsSection
      title={t("settings.modelAi.title", "Model & AI preferences")}
      description={t("settings.modelAi.description", "Org-level defaults new agents inherit for LLM, STT, and TTS.")}
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      {loadError !== null ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-sm font-medium text-red-700">
            {loadError || t("settings.modelAi.loadFailed", "Could not load your model preferences. Try again.")}
          </p>
          <button onClick={() => { setLoadError(null); reload(); }} className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink shadow-neu-raised-sm">
            {t("common.retry", "Retry")}
          </button>
        </div>
      ) : !data || !draft ? (
        <p className="text-sm text-ink-muted">{t("settings.modelAi.loading", "Loading your model preferences...")}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {blocks.map((block) => {
            const kind = data[block.key];
            const chosen = draft[block.key];
            const empty = kind.options.length === 0;
            const primaryLabel = kind.options.find((o) => o.id === chosen.primary)?.label;
            const toOptions = (excludeId?: string) => kind.options.filter((o) => o.id !== excludeId).map((o) => ({ label: o.label, value: o.id }));
            return (
              <div key={block.key} className="rounded-xl bg-base p-4 shadow-neu-pressed">
                <div className="mb-3 flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-ink">{t(block.labelKey, block.label)}</h4>
                  {primaryLabel ? <ProviderChip>{primaryLabel}</ProviderChip> : null}
                </div>
                {empty ? (
                  <p className="text-sm text-ink-muted">
                    {t("settings.modelAi.empty", "Nothing is allocated to your organization yet. Contact your platform administrator.")}
                  </p>
                ) : (
                  <div className="grid max-w-xl grid-cols-2 gap-4">
                    <FormField label={t("settings.modelAi.primaryProvider", "Primary provider")}>
                      <Select
                        value={chosen.primary}
                        onChange={(v) => update(block.key, "primary", v)}
                        options={[{ label: t("settings.modelAi.choose", "Choose..."), value: "" }, ...toOptions()]}
                      />
                    </FormField>
                    <FormField label={t("settings.modelAi.fallbackProvider", "Fallback provider")}>
                      <Select
                        value={chosen.fallback}
                        onChange={(v) => update(block.key, "fallback", v)}
                        options={[{ label: t("settings.modelAi.none", "None"), value: "" }, ...toOptions(chosen.primary || undefined)]}
                      />
                    </FormField>
                  </div>
                )}
                {kind.primaryUnavailable || kind.fallbackUnavailable ? (
                  <p role="alert" className="mt-3 text-xs font-medium text-amber-700">
                    {t("settings.modelAi.unavailable", "A saved choice is no longer allocated to your organization. Choose again and save.")}
                  </p>
                ) : null}
              </div>
            );
          })}

          <LimitsCard limits={data.limits} />

          <p className="text-xs text-ink-muted">
            {t("settings.modelAi.inheritNote", "New agents inherit these defaults. Change per-agent in Agent Studio if needed.")}
          </p>

          {saveError ? <p role="alert" className="text-xs font-medium text-red-700">{saveError}</p> : null}

          <div className="flex items-center gap-3">
            <SaveButton onClick={() => void handleSave()} saved={saved} />
            {saving ? <span className="text-xs text-ink-muted">{t("settings.modelAi.saving", "Saving...")}</span> : null}
            {!saving && dirtyKinds.length === 0 && !saved ? (
              <span className="text-xs text-ink-muted">{t("settings.modelAi.nothingToSave", "No changes to save.")}</span>
            ) : null}
          </div>
        </div>
      )}
    </SettingsSection>
  );
}

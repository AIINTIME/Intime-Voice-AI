"use client";

import { useEffect, useState } from "react";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { getModelAi, type AgentLimits, type AiKind, type AiOption, type ModelAiPreferences } from "@/features/settings/api/model-ai";
import { errorMessage } from "@/features/settings/api/users";
import { useT } from "@/lib/i18n/language-provider";

/** Read only. What the organization can use is set by the platform's Super Admin; nothing here can be chosen or changed.
 *  The list refreshes by itself (every 30 seconds while the tab is visible, and when the tab regains focus), so a model the Super
 *  Admin adds or withdraws shows without a reload. */

const REFRESH_MS = 30_000;

const blocks: { key: AiKind; labelKey: string; label: string }[] = [
  { key: "llm", labelKey: "settings.modelAi.lists.llm", label: "LLM models" },
  { key: "stt", labelKey: "settings.modelAi.lists.stt", label: "Speech-to-text (STT)" },
  { key: "tts", labelKey: "settings.modelAi.lists.tts", label: "Text-to-speech (TTS)" },
];

function ProviderChip({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-accent-teal-50 px-2.5 py-1 text-[11px] font-semibold text-accent-teal-700">
      {children}
    </span>
  );
}

function OptionList({ options, showProvider }: { options: AiOption[]; showProvider: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {options.map((o) => (
        <li key={o.id} className="flex items-center justify-between gap-3 rounded-xl bg-base px-3.5 py-2.5 text-sm font-medium text-ink shadow-neu-raised-sm">
          <span>{o.label}</span>
          {showProvider ? <ProviderChip>{o.provider}</ProviderChip> : null}
        </li>
      ))}
    </ul>
  );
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // quiet = a background refresh: it never replaces the list with an error or a spinner, it only swaps in fresh data.
    const load = (quiet: boolean) => {
      getModelAi()
        .then((fresh) => {
          if (cancelled) return;
          setLoadError(null);
          setData(fresh);
        })
        .catch((err) => {
          if (!cancelled && !quiet) setLoadError(errorMessage(err, ""));
        });
    };
    load(false);
    const refresh = () => {
      if (document.visibilityState === "visible") load(true);
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [reloadKey]);

  return (
    <SettingsSection
      title={t("settings.modelAi.title", "Model & AI preferences")}
      description={t("settings.modelAi.descriptionReadOnly", "The models and providers your organization can use for LLM, STT, and TTS. Access is set by your platform administrator.")}
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      {loadError !== null ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-sm font-medium text-red-700">
            {loadError || t("settings.modelAi.loadFailed", "Could not load your model preferences. Try again.")}
          </p>
          <button
            onClick={() => {
              setLoadError(null);
              setReloadKey((k) => k + 1);
            }}
            className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink shadow-neu-raised-sm"
          >
            {t("common.retry", "Retry")}
          </button>
        </div>
      ) : !data ? (
        <p className="text-sm text-ink-muted">{t("settings.modelAi.loading", "Loading your model preferences...")}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {blocks.map((block) => {
            const options = data[block.key].options;
            return (
              <div key={block.key} className="rounded-xl bg-base p-4 shadow-neu-pressed">
                <div className="mb-3 flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-ink">{t(block.labelKey, block.label)}</h4>
                  <span className="text-[11px] font-medium text-ink-muted">{options.length}</span>
                </div>
                {options.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    {t("settings.modelAi.empty", "Nothing is allocated to your organization yet. Contact your platform administrator.")}
                  </p>
                ) : (
                  <div className="max-w-xl">
                    <OptionList options={options} showProvider={block.key === "llm"} />
                  </div>
                )}
              </div>
            );
          })}

          <LimitsCard limits={data.limits} />

          <p className="text-xs text-ink-muted">
            {t("settings.modelAi.readOnlyNote", "To change what is available, contact your platform administrator. Choose the model for each agent in Agent Studio.")}
          </p>
        </div>
      )}
    </SettingsSection>
  );
}

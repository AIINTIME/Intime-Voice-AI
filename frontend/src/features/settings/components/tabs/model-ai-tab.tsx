"use client";

import { useEffect, useMemo, useState } from "react";
import { AudioLines, Box, Cpu, Layers, MessageSquare, Mic, Search, UserRound, UsersRound, Volume2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FilterSelect } from "@/components/ui/filter-select";
import { ProviderLogo, providerLogoFile } from "@/features/agent-studio/components/agent-builder/tabs/provider-logo";
import { GlassCard } from "@/components/ui/glass-card";
import { getModelAi, type AgentLimits, type AiKind, type AiOption, type ModelAiPreferences } from "@/features/settings/api/model-ai";
import { errorMessage } from "@/features/settings/api/users";
import { useT } from "@/lib/i18n/language-provider";

/** Read only. What the organization can use is set by the platform's Super Admin; nothing here can be chosen or changed.
 *  The list refreshes by itself (every 30 seconds while the tab is visible, and when the tab regains focus), so a model the Super
 *  Admin adds or withdraws shows without a reload. */

const REFRESH_MS = 30_000;

type Block = { key: AiKind; labelKey: string; label: string; short: string; descKey: string; desc: string; icon: LucideIcon; tone: string; tile: string };

const blocks: Block[] = [
  {
    key: "llm",
    labelKey: "settings.modelAi.lists.llm",
    label: "LLM Models",
    short: "LLM Models",
    descKey: "settings.modelAi.desc.llm",
    desc: "Large Language Models for chat, reasoning and content generation.",
    icon: Box,
    tone: "from-[#e1f6ea] via-[#ecf9f2] to-[#f6fcf9]",
    tile: "bg-[#d3f1e1] text-[#0b8a5a]",
  },
  {
    key: "stt",
    labelKey: "settings.modelAi.lists.stt",
    label: "Speech-to-Text (STT)",
    short: "Speech-to-Text (STT)",
    descKey: "settings.modelAi.desc.stt",
    desc: "Convert spoken audio into accurate, readable text.",
    icon: AudioLines,
    tone: "from-[#e3eefb] via-[#edf3fd] to-[#f7f9fe]",
    tile: "bg-[#d9e7fb] text-[#2f63c8]",
  },
  {
    key: "tts",
    labelKey: "settings.modelAi.lists.tts",
    label: "Text-to-Speech (TTS)",
    short: "Text-to-Speech (TTS)",
    descKey: "settings.modelAi.desc.tts",
    desc: "Convert text into natural, human-like speech.",
    icon: Volume2,
    tone: "from-[#fdeedd] via-[#fef4e8] to-[#fffaf4]",
    tile: "bg-[#fde3c8] text-[#c2670b]",
  },
];

function ModelTile({ option }: { option: AiOption }) {
  const same = option.label.trim().toLowerCase() === option.provider.trim().toLowerCase();
  // The logo comes from /public/additional icon. If the provider name has no file, the model name is tried (for example "Claude ..."), then the first letter.
  const logoName = providerLogoFile(option.provider) ? option.provider : providerLogoFile(option.label) ? option.label : option.provider;
  return (
    <li className="flex min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-white/80 bg-white/90 px-3 py-4 text-center shadow-[0_2px_8px_rgba(16,94,60,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(16,94,60,0.14)]">
      <span className="flex max-w-full items-center gap-2">
        <ProviderLogo name={logoName} size={26} />
        <span className="truncate text-sm font-bold text-ink">{option.provider}</span>
      </span>
      {!same && <span className="max-w-full break-words text-[13px] leading-snug text-ink-muted">{option.label}</span>}
    </li>
  );
}

function ModelSection({ block, options, id }: { block: Block; options: AiOption[]; id: string }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("all");
  const providers = useMemo(() => [...new Set(options.map((o) => o.provider))].sort((a, b) => a.localeCompare(b)), [options]);
  const q = query.trim().toLowerCase();
  const shown = options.filter(
    (o) => (provider === "all" || o.provider === provider) && (!q || o.label.toLowerCase().includes(q) || o.provider.toLowerCase().includes(q)),
  );
  const Icon = block.icon;
  return (
    <section id={id} className={cn("scroll-mt-2 rounded-3xl border border-white/80 bg-gradient-to-br p-4 shadow-[0_1px_2px_rgba(16,94,60,0.06)] sm:p-5", block.tone)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl", block.tile)}>
            <Icon size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="font-display text-lg font-bold leading-tight text-ink">{t(block.labelKey, block.label)}</h4>
              <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-bold text-ink shadow-sm">{options.length}</span>
            </div>
            <p className="text-xs text-ink-muted">{t(block.descKey, block.desc)}</p>
          </div>
        </div>
        {options.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <label className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("settings.modelAi.search", "Search models...")}
                aria-label={`${t("settings.modelAi.search", "Search models...")} ${t(block.labelKey, block.label)}`}
                autoComplete="off"
                className="h-9 w-48 rounded-xl border border-ink/10 bg-white/90 pl-9 pr-3 text-xs text-ink outline-none transition placeholder:text-ink-muted focus:border-[#16a967] focus:ring-2 focus:ring-[#16a967]/15 max-sm:w-full"
              />
            </label>
            {block.key === "llm" && providers.length > 1 && (
              <FilterSelect
                label={t("settings.modelAi.filterProvider", "Filter by provider")}
                value={provider}
                onChange={setProvider}
                options={[{ value: "all", label: t("settings.modelAi.allProviders", "All Providers") }, ...providers.map((p) => ({ value: p, label: p }))]}
                fixedWidth="w-[170px] max-sm:w-full"
                rootClassName="max-sm:w-full"
                className="!h-9 !text-[13px]"
              />
            )}
          </div>
        )}
      </div>

      {options.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">
          {t("settings.modelAi.empty", "Nothing is allocated to your organization yet. Contact your platform administrator.")}
        </p>
      ) : shown.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">{t("settings.modelAi.noMatch", "No models match.")}</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {shown.map((o) => (
            <ModelTile key={o.id} option={o} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LimitsCard({ limits, id }: { limits: AgentLimits; id: string }) {
  const t = useT();
  const notSet = t("settings.modelAi.limits.notSet", "Not set by platform admin");
  const over = limits.maxAgents !== null && limits.agentsUsed >= limits.maxAgents;
  const pct = limits.maxAgents ? Math.min(100, Math.round((limits.agentsUsed / limits.maxAgents) * 100)) : 0;
  return (
    <section id={id} className="scroll-mt-2 rounded-3xl border border-white/80 bg-gradient-to-br from-[#e1f6ea] via-[#ecf9f2] to-[#f6fcf9] p-4 shadow-[0_1px_2px_rgba(16,94,60,0.06)] sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#d3f1e1] text-[#0b8a5a]">
          <UserRound size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h4 className="font-display text-lg font-bold leading-tight text-ink">{t("settings.modelAi.limits.title", "Agent Limits")}</h4>
          <p className="text-xs text-ink-muted">{t("settings.modelAi.limits.subtitle", "Configured limits for agents and model versions in your organization.")}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="flex items-center gap-4 rounded-2xl border border-white/80 bg-white/90 p-4 shadow-[0_2px_8px_rgba(16,94,60,0.08)]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e1f6ea] text-[#0b8a5a]">
            <UsersRound size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-ink-muted">{t("settings.modelAi.limits.agents", "Agents")}</p>
            <p className="mt-0.5 text-lg font-bold text-ink">
              {limits.maxAgents === null ? (
                `${limits.agentsUsed} · ${notSet}`
              ) : (
                <>
                  <span className={over ? "text-[#d64545]" : "text-[#0b8a5a]"}>{limits.agentsUsed}</span> {t("settings.modelAi.limits.of", "of")} {limits.maxAgents}{" "}
                  {t("settings.modelAi.limits.used", "used")}
                </>
              )}
            </p>
            {limits.maxAgents !== null && (
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={limits.maxAgents}
                aria-valuenow={Math.min(limits.agentsUsed, limits.maxAgents)}
                aria-label={t("settings.modelAi.limits.agents", "Agents")}
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ink/10"
              >
                <div className={cn("h-full rounded-full transition-all", over ? "bg-[#d64545]" : "bg-[#12b57a]")} style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border border-white/80 bg-white/90 p-4 shadow-[0_2px_8px_rgba(16,94,60,0.08)]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e1f6ea] text-[#0b8a5a]">
            <Layers size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-ink-muted">{t("settings.modelAi.limits.versions", "Versions per agent")}</p>
            <p className="mt-0.5 text-lg font-bold text-ink">{limits.maxVersionsPerAgent === null ? notSet : limits.maxVersionsPerAgent}</p>
          </div>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-ink-muted/80">
        {t("settings.modelAi.limits.note", "These limits are set by the platform administrator and cannot be changed here.")}
      </p>
    </section>
  );
}

const bone = "animate-pulse rounded-lg bg-[#dcebe3]";

/** What shows while the lists load: the same shapes as the real page (banner, pill bar, three tile sections, limits), pulsing. */
function ModelAiSkeleton({ label }: { label: string }) {
  const section = (tiles: number, cols: string) => (
    <div className="rounded-3xl border border-white/80 bg-white/50 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={cn(bone, "h-12 w-12 rounded-2xl")} />
          <div className="flex flex-col gap-2">
            <span className={cn(bone, "h-4 w-36")} />
            <span className={cn(bone, "h-3 w-56 max-w-full")} />
          </div>
        </div>
        <span className={cn(bone, "hidden h-9 w-48 rounded-xl sm:block")} />
      </div>
      <div className={cn("mt-4 grid gap-3", cols)}>
        {Array.from({ length: tiles }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-2 rounded-2xl bg-white/80 px-3 py-4">
            <span className={cn(bone, "h-6 w-24")} />
            <span className={cn(bone, "h-3 w-20")} />
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-4">
      <div className="rounded-3xl border border-white/80 bg-white/50 px-5 py-6 sm:px-8">
        <span className={cn(bone, "block h-7 w-64 max-w-full")} />
        <span className={cn(bone, "mt-3 block h-3.5 w-80 max-w-full")} />
      </div>
      <div className="flex gap-1 rounded-2xl bg-white/70 p-1 ring-1 ring-[#dcefe3]">
        {[0, 1, 2, 3].map((n) => (
          <span key={n} className={cn(bone, "h-10 flex-1 rounded-xl")} />
        ))}
      </div>
      {section(10, "grid-cols-2 md:grid-cols-3 xl:grid-cols-5")}
      {section(6, "grid-cols-2 md:grid-cols-3 xl:grid-cols-5")}
      {section(8, "grid-cols-2 md:grid-cols-3 xl:grid-cols-5")}
      <div className="rounded-3xl border border-white/80 bg-white/50 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className={cn(bone, "h-12 w-12 rounded-2xl")} />
          <div className="flex flex-col gap-2">
            <span className={cn(bone, "h-4 w-28")} />
            <span className={cn(bone, "h-3 w-64 max-w-full")} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <span className={cn(bone, "h-20 rounded-2xl")} />
          <span className={cn(bone, "h-20 rounded-2xl")} />
        </div>
      </div>
    </div>
  );
}

/** The banner at the top: the page's one-line promise, with a small stack of tiles on the right. */
function Hero() {
  const t = useT();
  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/80 bg-gradient-to-r from-[#d6f1e4] via-[#e4f6ed] to-[#d4eef3] px-5 py-6 sm:px-8">
      <div className="max-w-md">
        <h3 className="font-display text-2xl font-bold tracking-tight text-[#0b4d33] sm:text-3xl">{t("settings.modelAi.hero.title", "Available AI Models")}</h3>
        <p className="mt-2 text-sm text-[#2f5a47]">
          {t("settings.modelAi.hero.text", "A unified view of all supported models across LLM, Speech-to-Text and Text-to-Speech.")}
        </p>
      </div>
      <div className="pointer-events-none absolute right-6 top-1/2 hidden -translate-y-1/2 items-center gap-3 md:flex" aria-hidden="true">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-[#0b8a5a] shadow-md"><MessageSquare size={20} /></span>
        <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-[#16b67c] to-[#0a8c5f] text-white shadow-[0_10px_24px_rgba(10,140,95,0.4)]"><Cpu size={36} /></span>
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-[#0b8a5a] shadow-md"><Mic size={20} /></span>
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-[#0b8a5a] shadow-md"><AudioLines size={20} /></span>
      </div>
    </div>
  );
}

export function ModelAiTab() {
  const t = useT();
  const [data, setData] = useState<ModelAiPreferences | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [active, setActive] = useState<string>("llm");
  const navItems = [
    ...blocks.map((b) => ({ id: b.key as string, label: t(b.labelKey, b.short), icon: b.icon })),
    { id: "limits", label: t("settings.modelAi.limits.title", "Agent Limits"), icon: UserRound },
  ];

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
    <GlassCard className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 scrollbar-thin max-sm:p-3 sm:p-5">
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
        <ModelAiSkeleton label={t("settings.modelAi.loading", "Loading your model preferences...")} />
      ) : (
        <div className="flex flex-col gap-4">
          <Hero />

          <nav aria-label={t("settings.modelAi.nav", "Jump to a list")} className="flex flex-wrap gap-1 rounded-2xl bg-white/70 p-1 ring-1 ring-[#dcefe3]">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActive(item.id);
                  document.getElementById(`model-ai-${item.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                aria-current={active === item.id ? "true" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors max-sm:min-h-10",
                  active === item.id ? "bg-gradient-to-r from-[#0f9d68] to-[#12b57a] text-white shadow-[0_3px_8px_rgba(10,140,95,0.35)]" : "text-ink-muted hover:bg-ink/5 hover:text-ink",
                )}
              >
                <item.icon size={15} aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </nav>

          {blocks.map((block) => (
            <ModelSection key={block.key} id={`model-ai-${block.key}`} block={block} options={data[block.key].options} />
          ))}

          <LimitsCard id="model-ai-limits" limits={data.limits} />

          <p className="text-xs text-ink-muted">
            {t("settings.modelAi.readOnlyNote", "To change what is available, contact your platform administrator. Choose the model for each agent in Agent Studio.")}
          </p>
        </div>
      )}
    </GlassCard>
  );
}

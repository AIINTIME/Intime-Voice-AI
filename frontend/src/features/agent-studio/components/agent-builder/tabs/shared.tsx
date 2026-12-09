"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Info, Layers, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownPanel, FormSelect, useDropdownPanel } from "@/components/ui/form-select";
import { useT } from "@/lib/i18n/language-provider";
import type { AllocatedProvider } from "@/features/agent-studio/api/providers";
import { ProviderLogo, providerTone } from "./provider-logo";

export function Field({
  label,
  children,
  hint,
  className,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
        {label}
      </label>
      {children}
      {hint && <p className="text-[12.5px] text-ink-muted">{hint}</p>}
    </div>
  );
}

export function Select({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="px-3.5 py-2.5 text-sm text-ink outline-none rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/** Model / provider picker. The browser's own list can't be limited in height and opens over the field, so this is the app's dropdown:
 *  a fixed-height list that scrolls inside itself and always opens directly under the field, drawn dark grey like the system menu it replaces.
 *  Providers that are not configured (or are switched off) stay in the list, greyed out and not selectable, with the reason after the name. */
export function ProviderSelect({
  value,
  onChange,
  options,
  placeholder = "Select a provider…",
  ariaLabel = "Provider",
}: {
  value: string | null;
  onChange: (v: string) => void;
  options: { id: string; label: string; configured: boolean; disabled?: boolean; disabledReason?: string }[];
  placeholder?: string;
  ariaLabel?: string;
}) {
  const items = [
    { value: "", label: placeholder, disabled: true },
    ...options.map((o) => {
      const off = !o.configured || Boolean(o.disabled);
      const reason = !o.configured ? "not configured" : o.disabled ? o.disabledReason ?? "unavailable" : null;
      return { value: o.id, label: reason ? `${o.label} (${reason})` : o.label, disabled: off };
    }),
  ];
  return (
    <FormSelect
      value={value ?? ""}
      onChange={onChange}
      options={items}
      ariaLabel={ariaLabel}
      tone="graphite"
      maxPanelHeight={220}
      className="rounded-[14px] border border-accent-violet-500/25 bg-white/70 px-3.5 py-2.5 text-sm leading-5 text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] aria-expanded:border-accent-violet-500 aria-expanded:bg-white"
    />
  );
}

const PICKER_CLASS =
  "rounded-[14px] border border-accent-violet-500/25 bg-white/70 px-3.5 py-2.5 text-sm leading-5 text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] aria-expanded:border-accent-violet-500 aria-expanded:bg-white";

/** One model slot (Primary or Fallback): a card with a tinted header (icon, title, one-line description) over the pickers it holds.
 *  Used in place of a plain Field for the LLM, STT and TTS model pickers. */
export function ModelPickerCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: React.ElementType;
  title: React.ReactNode;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative overflow-hidden rounded-[24px] border border-[#cfe8dc] bg-white/70 p-2 shadow-[0_10px_28px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
      {/* soft wave in the lower right corner */}
      <svg className="pointer-events-none absolute bottom-0 right-0 h-[45%] w-[60%]" viewBox="0 0 300 120" preserveAspectRatio="none" fill="none" aria-hidden="true">
        <path d="M300 30C250 34 215 66 165 84C125 98 70 96 30 120H300Z" fill="#d6f1e3" opacity="0.55" />
      </svg>
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-[#e4f5ec]/90 px-5 py-3.5">
        <div className="flex items-center gap-3 whitespace-nowrap text-accent-violet-600">
          <Icon size={26} strokeWidth={1.9} />
          <span className="text-[16px] font-bold uppercase tracking-[0.01em] text-[#0f3a26]">{title}</span>
        </div>
        {description && (
          <>
            <span className="hidden h-6 w-px bg-ink/20 sm:block" aria-hidden="true" />
            <p className="min-w-0 text-[13.5px] text-[#3d564a]">{description}</p>
          </>
        )}
      </div>
      <div className="relative flex flex-col gap-3 px-4 pb-4 pt-4">{children}</div>
    </div>
  );
}

/** Two-step picker for the LLM, STT and TTS models: Provider first, then the Model under it. The options are the models the platform (Super Admin)
 *  allocated to this company, read from the database. The stored value is the model's own id (see AllocatedModel).
 *  Picking a provider only opens its model list: nothing is selected for the user, and the saved value changes only when a model is picked.
 *  `excludeId` is the model chosen in the paired slot (the fallback for the primary picker, the primary for the fallback picker): it is left
 *  out of the model list, so the same model can never be both. A provider with no model left shows greyed out.
 *  A model with no stored key, or one this application cannot call yet, stays in the list greyed out with the reason. A saved value that is
 *  no longer allocated is never blanked: the pickers show empty and say so. */
export function ProviderModelSelect({
  value,
  onChange,
  catalog,
  loaded,
  excludeId = null,
  ariaLabel = "Model",
}: {
  value: string | null;
  onChange: (v: string) => void;
  catalog: AllocatedProvider[];
  loaded: boolean;
  excludeId?: string | null;
  ariaLabel?: string;
}) {
  const t = useT();
  // The provider the user opened without having picked a model yet. It only counts while the saved value is still the one it was opened
  // over, so any change of the value (a model picked, a version reverted) hands control back to the provider the value belongs to.
  const [opened, setOpened] = useState<{ providerId: string; over: string | null } | null>(null);
  const owner = value ? catalog.find((p) => p.models.some((m) => m.id === value)) : undefined;
  const providerId = opened && opened.over === value ? opened.providerId : owner?.id ?? "";
  const provider = catalog.find((p) => p.id === providerId);
  const tone = providerTone(provider?.name);
  const offered = (p: AllocatedProvider) => p.models.filter((m) => m.id !== excludeId || m.id === value);

  const providerItems = [
    { value: "", label: t("agentStudio.builder.pickers.selectProvider", "Select a provider…"), disabled: true },
    ...catalog.map((p) => {
      const models = offered(p);
      const usable = models.some((m) => m.configured);
      const reason = usable ? null : models.length === 0 ? t("agentStudio.builder.pickers.alreadyChosen", "already chosen") : models[0]?.reason ?? "unavailable";
      return { value: p.id, label: reason ? `${p.name} (${reason})` : p.name, disabled: !usable, icon: (
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white p-[2px]">
            <ProviderLogo name={p.name} size={16} />
          </span>
        ),
      };
    }),
  ];
  const modelItems = [
    { value: "", label: t("agentStudio.builder.pickers.selectModel", "Select a model…"), disabled: true },
    ...(provider ? offered(provider) : []).map((m) => ({
      value: m.id,
      label: m.configured ? m.label : `${m.label} (${m.reason ?? "unavailable"})`,
      disabled: !m.configured,
    })),
  ];
  return (
    <div className="flex flex-col gap-2">
      {/* The provider as a large logo tile, the model beside it. */}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex min-w-[150px] flex-[1.1_1_170px] flex-col gap-2">
          <span className="text-[15px] font-bold text-[#0f3a26]">{t("agentStudio.builder.pickers.selectProviderTitle", "Select Provider")}</span>
          <FormSelect
            value={providerId}
            onChange={(id) => setOpened({ providerId: id, over: value })}
            options={providerItems}
            ariaLabel={`${ariaLabel} provider`}
            tone="graphite"
            maxPanelHeight={220}
            leading={
              provider ? (
                <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-white/90 bg-white/75 shadow-[0_3px_8px_rgba(31,41,55,0.08)]">
                  <ProviderLogo name={provider.name} size={30} />
                </span>
              ) : (
                <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-white/90 bg-white/75">
                  <Layers size={24} className="text-accent-violet-500" />
                </span>
              )
            }
            className={cn("h-[68px] gap-3.5 rounded-2xl border px-3 font-display text-[19px] font-bold leading-6 shadow-[0_6px_16px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] transition-[border-color,box-shadow,transform] hover:-translate-y-px", tone.tile)}
          />
        </div>
        <div className="flex min-w-[150px] flex-[1_1_150px] flex-col gap-2">
          <span className="text-[15px] font-bold text-[#0f3a26]">{t("agentStudio.builder.pickers.selectModelTitle", "Select Model")}</span>
          <div className="flex h-[68px] items-center">
            <FormSelect
              value={provider && provider.models.some((m) => m.id === value) ? (value ?? "") : ""}
              onChange={(id) => {
                setOpened(null);
                onChange(id);
              }}
              options={modelItems}
              ariaLabel={ariaLabel}
              tone="graphite"
              maxPanelHeight={220}
              className={cn(PICKER_CLASS, "h-[58px] !rounded-2xl !bg-white px-4 text-[15px] font-medium", tone.field)}
            />
          </div>
        </div>
      </div>
      {loaded && value && !owner && !opened && (
        <p className="text-xs text-status-danger-text">
          {t(
            "agentStudio.builder.pickers.notAllocated",
            "The saved model is not allocated to your organization. Pick a provider and a model."
          )}
        </p>
      )}
    </div>
  );
}

/** Voice picker. A vendor can offer dozens of voices, and the browser's own select list grows to the height of the screen,
 *  so this uses the app's dropdown: a fixed-height list that scrolls inside itself, drawn dark grey like the model pickers.
 *  "Provider default" stays a real choice at the top. Typing a few letters jumps to a voice. */
export function VoiceSelect({
  value,
  onChange,
  options,
  defaultLabel = "Provider default",
  ariaLabel = "Voice",
  providerName,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  options: { id: string; name: string; language?: string | null; gender?: string | null }[];
  defaultLabel?: string;
  ariaLabel?: string;
  /** The voice model's provider: its colour tints the field's border, as in ProviderModelSelect. */
  providerName?: string;
}) {
  const t = useT();
  const items = [
    { value: "", label: defaultLabel },
    ...options.map((o) => ({
      value: o.id,
      label: `${o.name}${o.language ? ` (${o.language}${o.gender ? `, ${o.gender}` : ""})` : o.gender ? ` (${o.gender})` : ""}`,
    })),
  ];
  const tone = providerTone(providerName);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[15px] font-bold text-[#0f3a26]">{t("agentStudio.builder.pickers.selectVoiceTitle", "Select Voice")}</span>
      <FormSelect
        value={value ?? ""}
        onChange={(v) => onChange(v || null)}
        options={items}
        ariaLabel={ariaLabel}
        tone="graphite"
        maxPanelHeight={220}
        className={cn(PICKER_CLASS, "h-[58px] !rounded-2xl !bg-white px-4 text-[15px] font-medium", tone.field)}
      />
    </div>
  );
}

/** One line of an Advanced Configuration card: icon, label, a small "i" that explains it on hover, and the control on the right.
 *  `stack` puts the control under the label, for wide controls (a chip picker). */
export function SettingRow({
  icon: Icon,
  label,
  hint,
  children,
  stack = false,
  className,
}: {
  icon: React.ElementType;
  label: React.ReactNode;
  hint?: string;
  children: React.ReactNode;
  stack?: boolean;
  className?: string;
}) {
  const labelEl = (
    <div className="flex min-w-0 items-center gap-3">
      <Icon size={22} strokeWidth={1.7} className="shrink-0 text-[#4d6a5b]" />
      <span className="text-[15px] font-medium text-ink">{label}</span>
      {hint && <Info size={15} className="shrink-0 cursor-help text-[#6f8b7c]" aria-label={hint}><title>{hint}</title></Info>}
    </div>
  );
  return (
    <div className={cn("py-3", className)}>
      {stack ? (
        <div className="flex flex-col gap-2.5">
          {labelEl}
          {children}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {labelEl}
          {children}
        </div>
      )}
    </div>
  );
}

/** On/off switch for a SettingRow. */
export function SwitchControl({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-200 motion-reduce:transition-none",
        checked ? "border-[#1f9a5b] bg-[#1f9a5b]" : "border-ink/15 bg-ink/10"
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none",
          checked && "translate-x-5"
        )}
      />
    </button>
  );
}

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = "",
  icon,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** With an icon the slider is drawn as a SettingRow (label left, slider, value pill) instead of a stacked field. */
  icon?: React.ElementType;
  hint?: string;
}) {
  if (icon) {
    const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;
    return (
      <SettingRow icon={icon} label={label} hint={hint}>
        <div className="flex min-w-[220px] flex-1 items-center gap-4 sm:max-w-[62%]">
          <input
            type="range"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            style={{ background: `linear-gradient(to right, #1f9a5b ${pct}%, rgba(19,43,32,0.1) ${pct}%)` }}
            className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full outline-none [&::-moz-range-thumb]:h-[18px] [&::-moz-range-thumb]:w-[18px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#1f9a5b] [&::-webkit-slider-thumb]:h-[18px] [&::-webkit-slider-thumb]:w-[18px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#1f9a5b] [&::-webkit-slider-thumb]:shadow-[0_2px_6px_rgba(19,43,32,0.3)] focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-[#1f9a5b]/20"
          />
          <span className="min-w-[52px] shrink-0 rounded-lg border border-[#cfe8dc] bg-[#e8f6ee] px-3 py-1 text-center text-[14px] font-semibold text-[#14573a]">
            {value}
            {unit}
          </span>
        </div>
      </SettingRow>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
          {label}
        </label>
        <span className="shrink-0 rounded-lg bg-accent-violet-500/10 px-2 py-0.5 text-xs font-bold text-accent-violet-600">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink/10 accent-accent-violet-500"
      />
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)]">
      <div>
        <p className="text-sm font-medium text-ink">{label}</p>
        {description && <p className="text-xs text-ink-muted">{description}</p>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 rounded accent-accent-violet-500"
      />
    </label>
  );
}

/** `wide` panels (Voice & Models) fill the whole tab with the same 16px side gap as Basic Settings; the others stay a centred, narrower column. */
export function TabPanel({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn("flex w-full flex-col gap-5 py-[18px]", wide ? "px-4" : "mx-auto max-w-[940px] px-[22px] max-sm:px-3.5")}>
      {children}
    </div>
  );
}

/** Primary on the left, Fallback on the right, each made of a field followed by its Advanced Configuration card (exactly two children each).
 *  Side by side, the fields share one row and the cards share the next, so the two cards start on the same line and, when both are open,
 *  stretch to the same height (see .model-pair-grid in globals.css). Narrow panels stack them. It follows the panel width, not the
 *  window, so hiding the agents list matters. */
export function ModelPair({ primary, fallback }: { primary: React.ReactNode; fallback: React.ReactNode }) {
  return (
    <div className="model-pair">
      <div className="model-pair-grid">
        <div className="mp-col">{primary}</div>
        <div className="mp-col">{fallback}</div>
      </div>
    </div>
  );
}

export function SectionHeading({
  icon: Icon,
  children,
  action,
  hint,
}: {
  icon?: React.ElementType;
  children: React.ReactNode;
  action?: React.ReactNode;
  /** Short description shown on the same line as the title. When the whole line does not fit (a narrow panel) it drops under the title. */
  hint?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-accent-violet-500/15 pb-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
        <div className="flex items-center gap-2 whitespace-nowrap text-accent-violet-600">
          {Icon && <Icon size={16} />}
          <h3 className="text-[17px] font-bold tracking-[-0.01em]">{children}</h3>
        </div>
        {hint && <p className="min-w-0 text-[13px] text-[#3d564a]">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/** Short explanatory paragraph under a heading. Most new sections lead with one. */
export function SectionHint({ children }: { children: React.ReactNode }) {
  return <p className="-mt-2 text-[12.5px] text-ink-muted">{children}</p>;
}

/** Nearest ancestor that scrolls vertically (the builder's tab area). */
function scrollParentOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

/** While a card grows open, scroll its tab area just enough to keep the card's bottom edge in view, so the whole card ends up visible.
 *  It follows the growth frame by frame (the card animates open), so it reads as one movement. Nothing moves if the card already fits;
 *  a card taller than the area is scrolled only until its top reaches the top edge; scrolling by hand (wheel or touch) takes over at once.
 *  With reduced motion the card opens instantly, so it is a single adjustment. */
export function keepCardInView(card: HTMLElement, margin = 16, followMs = 450) {
  const box = scrollParentOf(card);
  if (!box) return;
  let cancelled = false;
  const stop = () => {
    cancelled = true;
  };
  box.addEventListener("wheel", stop, { once: true, passive: true });
  box.addEventListener("touchstart", stop, { once: true, passive: true });
  const cleanup = () => {
    box.removeEventListener("wheel", stop);
    box.removeEventListener("touchstart", stop);
  };
  const adjust = () => {
    const c = card.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const overflow = c.bottom + margin - b.bottom; // how far the card's bottom edge is below the visible area
    if (overflow <= 0) return;
    const roomAbove = c.top - (b.top + 8); // never push the card's own top out of view
    box.scrollTop += Math.min(overflow, Math.max(0, roomAbove));
  };
  let reduce = false;
  try {
    reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    /* no matchMedia: animate */
  }
  if (reduce) {
    requestAnimationFrame(() => {
      if (!cancelled) adjust();
      cleanup();
    });
    return;
  }
  const startedAt = performance.now();
  const tick = (now: number) => {
    if (cancelled || now - startedAt > followMs) {
      cleanup();
      return;
    }
    adjust();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** A block that glides open and shut. `open` drives it: the height animates (a grid row going between 0fr and 1fr, so nothing is measured) and the
 *  content fades and slides in. The content is built when it first opens and dropped once the closing animation has played, so each opening starts
 *  fresh (a form gets a clean draft). On the way open the content is built and laid out while the block is still folded, and the glide starts
 *  a moment later; building a whole form in the same frame the animation starts stalls those first frames, and the card seems to leap open.
 *  Closed content is inert: it cannot be tabbed to or read out. With reduced motion it simply switches. */
export function Expandable({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [ready, setReady] = useState(open); // true once the content has been laid out folded and the glide may start
  if (open && !mounted) setMounted(true); // building the content in the same render that opens it
  useEffect(() => {
    if (open) {
      let second = 0;
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setReady(true));
      });
      return () => {
        cancelAnimationFrame(first);
        cancelAnimationFrame(second);
      };
    }
    const id = setTimeout(() => {
      setMounted(false);
      setReady(false);
    }, 450);
    return () => clearTimeout(id);
  }, [open]);
  const shown = open && ready;
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        shown ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      )}
    >
      <div className="min-h-0 overflow-hidden">
        {mounted && (
          <div
            inert={!open}
            className={cn(
              "transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              shown ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
            )}
          >
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

/** The "Advanced Configuration" disclosure used throughout Voice & Models. Collapsed by
 *  default so the common case (pick a model, move on) stays a single dropdown.
 *  `tag` adds a short bracketed note after the label, e.g. "(Primary)". Opening and closing glide: the panel's height animates
 *  (a grid row going between 0fr and 1fr, so no height has to be measured), and with reduced motion it simply switches. */
export function Collapsible({
  label,
  tag,
  children,
  defaultOpen = false,
  rows = false,
}: {
  label: string;
  tag?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  /** The content is a list of SettingRow lines, divided by thin rules, instead of stacked fields with a gap. */
  rows?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // The content is built the first time the panel opens and then stays, so that closing can animate too. Until then nothing is rendered.
  const [built, setBuilt] = useState(defaultOpen);
  const panelId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  return (
    <div className="mp-slot flex min-w-0 flex-col">
      <div
        ref={cardRef}
        data-collapsible=""
        data-open={open}
        className="rounded-[22px] border border-[#cfe8dc] bg-white/70 p-2 shadow-[0_8px_22px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]"
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setBuilt(true);
            setOpen((o) => !o);
            if (!open && cardRef.current) keepCardInView(cardRef.current); // opening: bring the whole card into view
          }}
          className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#e4f5ec]/90 px-4 py-3 text-[#0f3a26] transition-colors hover:bg-[#dcf1e6] max-sm:min-h-11"
        >
          <span className="flex items-center gap-3">
            <SlidersHorizontal size={22} strokeWidth={1.8} className="shrink-0 text-accent-violet-600" />
            <span className="text-[15px] font-bold uppercase tracking-[0.01em]">{label}</span>
            {tag && <span className="text-[14px] font-medium normal-case tracking-normal text-[#4d6a5b]">({tag})</span>}
          </span>
          <ChevronDown size={18} className={cn("transition-transform duration-300 ease-out motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        <div
          id={panelId}
          className={cn(
            "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
            open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          )}
        >
          <div className="min-h-0 overflow-hidden">
            {built && (
              // inert while closed: nothing in the hidden panel can be tabbed to or read out.
              <div
                inert={!open}
                className={cn(
                  "flex flex-col",
                  rows ? "px-3 pb-1 pt-1 [&>*+*]:border-t [&>*+*]:border-ink/[0.07] [&>*:only-child]:border-0" : "gap-4 border-t border-ink/5 px-4 py-4"
                )}
              >
                {children}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Vendor blurb shown inside an Advanced Configuration panel, describing the selected model. */
export function ModelNote({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-ink/[0.03] px-3 py-2">
      <p className="text-xs font-semibold text-ink">{title}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{children}</p>
    </div>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  min,
  max,
  step,
  placeholder,
  icon,
}: {
  label: string;
  value: number | null;
  onChange: (v: number) => void;
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  /** With an icon the field is drawn as a SettingRow (label left, number box with up/down arrows right). */
  icon?: React.ElementType;
}) {
  if (icon) {
    const bump = (dir: 1 | -1) => {
      const inc = step ?? 1;
      let next = Math.round(((value ?? 0) + dir * inc) * 1e6) / 1e6;
      if (min !== undefined) next = Math.max(min, next);
      if (max !== undefined) next = Math.min(max, next);
      onChange(next);
    };
    return (
      <SettingRow icon={icon} label={label} hint={hint}>
        <div className="flex h-11 w-[140px] shrink-0 items-center rounded-xl border border-[#cfe8dc] bg-white pl-4 pr-1.5 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow] focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
          <input
            type="number"
            aria-label={label}
            value={value ?? ""}
            min={min}
            max={max}
            step={step}
            placeholder={placeholder}
            onChange={(e) => onChange(Number(e.target.value))}
            className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="flex shrink-0 flex-col">
            <button type="button" tabIndex={-1} aria-label="Increase" onClick={() => bump(1)} className="flex h-4 w-6 items-center justify-center text-[#6f8b7c] hover:text-accent-violet-600">
              <ChevronUp size={14} />
            </button>
            <button type="button" tabIndex={-1} aria-label="Decrease" onClick={() => bump(-1)} className="flex h-4 w-6 items-center justify-center text-[#6f8b7c] hover:text-accent-violet-600">
              <ChevronDown size={14} />
            </button>
          </span>
        </div>
      </SettingRow>
    );
  }
  return (
    <Field label={label} hint={hint}>
      <input
        type="number"
        value={value ?? ""}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        onChange={(e) => onChange(Number(e.target.value))}
        className="px-3.5 py-2.5 text-sm text-ink outline-none rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
      />
    </Field>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  hint,
  placeholder,
  rows = 3,
  mono = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  placeholder?: string;
  rows?: number;
  mono?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <textarea
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "scrollbar-thin resize-y px-3.5 py-2.5 text-sm leading-relaxed text-ink outline-none rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]",
          mono && "font-mono"
        )}
      />
    </Field>
  );
}

/** Labelled select whose options carry a separate value and display label. `Select` above
 *  only handles the case where the two are identical. */
export function LabeledSelect<T extends string>({
  value,
  onChange,
  options,
  placeholder,
  disabled,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      disabled={disabled}
      className="px-3.5 py-2.5 text-sm text-ink outline-none disabled:cursor-not-allowed disabled:opacity-40 rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
    >
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function RadioGroup<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; description?: string }[];
}) {
  return (
    <div className="flex flex-col gap-2">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-xl p-3 transition-colors",
            value === o.value
              ? "bg-accent-violet-50"
              : "rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)]"
          )}
        >
          <input
            type="radio"
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-accent-violet-500"
          />
          <div>
            <p className="text-sm font-medium text-ink">{o.label}</p>
            {o.description && <p className="text-xs text-ink-muted">{o.description}</p>}
          </div>
        </label>
      ))}
    </div>
  );
}

/** Searchable checkbox list with selected values shown as removable chips — STT language
 *  hints and TTS emotions. Both lists are long enough that a plain multi-select is unusable. */
export function MultiSelect({
  label,
  selected,
  onChange,
  options,
  hint,
  searchPlaceholder = "Search options",
  placeholder = "Select…",
  icon,
}: {
  /** With an icon the picker is drawn as a stacked SettingRow instead of a Field. */
  icon?: React.ElementType;
  label: string;
  selected: string[];
  onChange: (v: string[]) => void;
  options: { value: string; label: string }[];
  hint?: string;
  searchPlaceholder?: string;
  placeholder?: string;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panel = useDropdownPanel(triggerRef, Math.min(options.length, 7) * 36 + 70);
  const { mounted, shown, open, close } = panel;
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
  const labelOf = (value: string) => options.find((o) => o.value === value)?.label ?? value;

  function toggle(value: string) {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  }

  function openList() {
    setQuery("");
    open();
  }

  const wrap = (inner: React.ReactNode) =>
    icon ? (
      <SettingRow icon={icon} label={label} hint={hint} stack>
        {inner}
      </SettingRow>
    ) : (
      <Field label={label} hint={hint}>
        {inner}
      </Field>
    );
  return wrap(
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={shown}
        onClick={() => (mounted ? close() : openList())}
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-accent-violet-500/25 bg-white/70 px-3.5 py-2 text-left text-sm text-ink shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] outline-none transition-[border-color,box-shadow,background-color] hover:bg-white focus-visible:border-accent-violet-500 focus-visible:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
      >
        {selected.length === 0 ? (
          <span className="truncate text-ink-muted">{placeholder}</span>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            {selected.slice(0, 2).map((value) => (
              <span
                key={value}
                className="max-w-[60%] truncate rounded-full bg-accent-violet-50 px-2.5 py-0.5 text-xs font-medium text-accent-violet-700"
              >
                {labelOf(value)}
              </span>
            ))}
            {selected.length > 2 && <span className="shrink-0 text-xs font-medium text-ink-muted">+{selected.length - 2}</span>}
          </span>
        )}
        <ChevronDown size={16} className={cn("shrink-0 text-ink-muted transition-transform duration-200", shown && "rotate-180")} />
      </button>

      {mounted && (
        <DropdownPanel panel={panel} className="flex flex-col overflow-hidden p-1.5">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation(); // keep the dialog this lives in open
                close();
                triggerRef.current?.focus();
              }
            }}
            placeholder={searchPlaceholder}
            className="mb-1 shrink-0 rounded-[10px] border border-accent-violet-500/20 bg-white/70 px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-muted focus:border-accent-violet-500"
          />
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {visible.length === 0 ? (
              <p className="px-2 py-2 text-xs text-ink-muted">No matches.</p>
            ) : (
              visible.map((o) => (
                <label
                  key={o.value}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink transition-colors hover:bg-accent-violet-500/10"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(o.value)}
                    onChange={() => toggle(o.value)}
                    className="h-4 w-4 shrink-0 rounded accent-accent-violet-500"
                  />
                  <span className="truncate">{o.label}</span>
                </label>
              ))
            )}
          </div>
        </DropdownPanel>
      )}
      <p className="text-xs text-ink-muted">{selected.length} selected</p>
    </>
  );
}

/** Editable key/value rows — HTTP headers on an MCP server, custom SIP headers on a transfer. */
export function KeyValueRows({
  label,
  rows,
  onChange,
  emptyLabel = "None configured",
  addLabel = "Add",
  maxRowsClassName,
}: {
  label: string;
  rows: { key: string; value: string }[];
  onChange: (rows: { key: string; value: string }[]) => void;
  emptyLabel?: string;
  addLabel?: string;
  /** Max-height class for the rows area (e.g. "max-h-44"): past it the rows scroll inside the
   *  field instead of making the surrounding form taller. Unset = grow with the rows. */
  maxRowsClassName?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const prevCount = useRef(rows.length);
  // A row added below the fold would be invisible in a capped list — scroll it into view.
  useEffect(() => {
    if (rows.length > prevCount.current) listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
    prevCount.current = rows.length;
  }, [rows.length]);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
          {label}
        </label>
        <button
          type="button"
          onClick={() => onChange([...rows, { key: "", value: "" }])}
          className="flex items-center gap-1 text-xs font-medium text-accent-violet-600 hover:underline max-sm:min-h-10"
        >
          <Plus size={12} /> {addLabel}
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-ink-muted">{emptyLabel}</p>
      ) : (
        <div ref={listRef} className={cn("flex flex-col gap-2", maxRowsClassName && cn("scrollbar-thin -m-1 overflow-y-auto p-1", maxRowsClassName))}>
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_auto]">
            <input
              value={row.key}
              placeholder="Name"
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))}
              className="min-h-11 min-w-0 px-3.5 py-2.5 font-mono text-sm text-ink outline-none rounded-xl border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
            />
            <input
              value={row.value}
              placeholder="Value"
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))}
              className="min-h-11 min-w-0 px-3.5 py-2.5 font-mono text-sm text-ink outline-none rounded-xl border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
            />
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
              className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text max-sm:flex max-sm:items-center max-sm:justify-center max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 max-sm:h-10 max-sm:w-10 max-sm:p-0"
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        </div>
      )}
    </div>
  );
}

/** Card list with add/remove — transfers, MCP servers, KB tools, audio configs, analysis
 *  fields are all this same shape, so the add button, empty state, and per-card delete live
 *  here rather than being re-typed in five tabs. */
export function RepeatableList<T>({
  items,
  onChange,
  makeNew,
  addLabel,
  emptyTitle,
  emptyBody,
  emptyIcon: EmptyIcon,
  renderItem,
  itemTitle,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  makeNew: () => T;
  addLabel: string;
  emptyTitle?: string;
  emptyBody?: string;
  emptyIcon?: React.ElementType;
  renderItem: (item: T, update: (patch: Partial<T>) => void, index: number) => React.ReactNode;
  itemTitle?: (item: T, index: number) => string;
}) {
  function update(index: number, patch: Partial<T>) {
    onChange(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 && (emptyTitle || emptyBody) ? (
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center rounded-[18px] border border-white bg-white/50 shadow-[inset_0_2px_8px_rgba(41,123,85,0.05)]">
          {EmptyIcon && <EmptyIcon className="text-ink-muted" size={24} />}
          {emptyTitle && <p className="text-sm font-medium text-ink">{emptyTitle}</p>}
          {emptyBody && <p className="max-w-sm text-xs text-ink-muted">{emptyBody}</p>}
        </div>
      ) : (
        items.map((item, index) => (
          <div key={index} className="flex flex-col gap-3 p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(41,123,85,0.07)]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#345746]">
                {itemTitle ? itemTitle(item, index) : `Item ${index + 1}`}
              </p>
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== index))}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text max-sm:flex max-sm:items-center max-sm:justify-center max-sm:h-10 max-sm:w-10 max-sm:p-0"
              >
                <Trash2 size={13} />
              </button>
            </div>
            {renderItem(item, (patch) => update(index, patch), index)}
          </div>
        ))
      )}

      <button
        type="button"
        onClick={() => onChange([...items, makeNew()])}
        className="flex h-[46px] items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-accent-violet-500/35 bg-white/40 text-[13.5px] font-semibold text-accent-violet-600 transition-colors hover:border-accent-violet-500 hover:bg-accent-violet-500/10"
      >
        <Plus size={14} /> {addLabel}
      </button>
    </div>
  );
}

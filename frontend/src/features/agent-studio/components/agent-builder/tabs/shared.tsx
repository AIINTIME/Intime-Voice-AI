"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownPanel, useDropdownPanel } from "@/components/ui/form-select";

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
      <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#34507c] dark:text-ink-dark-muted">
        {label}
      </label>
      {children}
      {hint && <p className="text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{hint}</p>}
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
      className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

export function ProviderSelect({
  value,
  onChange,
  options,
  placeholder = "Select a provider…",
}: {
  value: string | null;
  onChange: (v: string) => void;
  options: { id: string; label: string; configured: boolean; disabled?: boolean; disabledReason?: string }[];
  placeholder?: string;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {options.map((o) => {
        const isDisabled = !o.configured || Boolean(o.disabled);
        const reason = !o.configured ? "not configured" : o.disabled ? o.disabledReason ?? "unavailable" : null;
        return (
          <option key={o.id} value={o.id} disabled={isDisabled}>
            {o.label}
            {reason ? ` (${reason})` : ""}
          </option>
        );
      })}
    </select>
  );
}

export function VoiceSelect({
  value,
  onChange,
  options,
  defaultLabel = "Provider default",
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  options: { id: string; name: string; language?: string | null; gender?: string | null }[];
  defaultLabel?: string;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
    >
      <option value="">{defaultLabel}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
          {o.language ? ` (${o.language}${o.gender ? `, ${o.gender}` : ""})` : o.gender ? ` (${o.gender})` : ""}
        </option>
      ))}
    </select>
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
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#34507c] dark:text-ink-dark-muted">
          {label}
        </label>
        <span className="rounded-lg bg-accent-violet-500/10 px-2 py-0.5 text-xs font-bold text-accent-violet-600 dark:bg-accent-violet-500/20 dark:text-accent-violet-300">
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
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink/10 accent-accent-violet-500 dark:bg-white/10"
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
    <label className="flex cursor-pointer items-start justify-between gap-4 p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
      <div>
        <p className="text-sm font-medium text-ink dark:text-ink-dark">{label}</p>
        {description && <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{description}</p>}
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

export function TabPanel({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex w-full max-w-[940px] flex-col gap-5 px-[22px] py-[18px]">{children}</div>;
}

export function SectionHeading({
  icon: Icon,
  children,
  action,
}: {
  icon?: React.ElementType;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-accent-violet-500/15 pb-2 dark:border-white/10">
      <div className="flex items-center gap-2 text-accent-violet-600 dark:text-accent-violet-300">
        {Icon && <Icon size={16} />}
        <h3 className="text-[17px] font-bold tracking-[-0.01em]">{children}</h3>
      </div>
      {action}
    </div>
  );
}

/** Short explanatory paragraph under a heading. Most new sections lead with one. */
export function SectionHint({ children }: { children: React.ReactNode }) {
  return <p className="-mt-2 text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{children}</p>;
}

/** The "Advanced Configuration" disclosure used throughout Voice & Models. Collapsed by
 *  default so the common case (pick a model, move on) stays a single dropdown. */
export function Collapsible({
  label,
  children,
  defaultOpen = false,
}: {
  label: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-[0.06em] text-[#34507c] dark:text-ink-dark-muted"
      >
        {label}
        <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="flex flex-col gap-4 border-t border-ink/5 px-4 py-4 dark:border-white/5">{children}</div>}
    </div>
  );
}

/** Vendor blurb shown inside an Advanced Configuration panel, describing the selected model. */
export function ModelNote({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-ink/[0.03] px-3 py-2 dark:bg-white/[0.03]">
      <p className="text-xs font-semibold text-ink dark:text-ink-dark">{title}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted dark:text-ink-dark-muted">{children}</p>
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
}: {
  label: string;
  value: number | null;
  onChange: (v: number) => void;
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}) {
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
        className="px-3.5 py-2.5 text-sm text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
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
          "scrollbar-thin resize-y px-3.5 py-2.5 text-sm leading-relaxed text-ink outline-none dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10",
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
      className="px-3.5 py-2.5 text-sm text-ink outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:text-ink-dark rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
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
              ? "bg-accent-violet-50 dark:bg-accent-violet-500/15"
              : "rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none"
          )}
        >
          <input
            type="radio"
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-accent-violet-500"
          />
          <div>
            <p className="text-sm font-medium text-ink dark:text-ink-dark">{o.label}</p>
            {o.description && <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{o.description}</p>}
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
}: {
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

  return (
    <Field label={label} hint={hint}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={shown}
        onClick={() => (mounted ? close() : openList())}
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-accent-violet-500/25 bg-white/70 px-3.5 py-2 text-left text-sm text-ink shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] outline-none transition-[border-color,box-shadow,background-color] hover:bg-white focus-visible:border-accent-violet-500 focus-visible:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:text-ink-dark dark:shadow-none dark:hover:bg-white/10"
      >
        {selected.length === 0 ? (
          <span className="truncate text-ink-muted dark:text-ink-dark-muted">{placeholder}</span>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            {selected.slice(0, 2).map((value) => (
              <span
                key={value}
                className="max-w-[60%] truncate rounded-full bg-accent-violet-50 px-2.5 py-0.5 text-xs font-medium text-accent-violet-700 dark:bg-accent-violet-500/15 dark:text-accent-violet-300"
              >
                {labelOf(value)}
              </span>
            ))}
            {selected.length > 2 && <span className="shrink-0 text-xs font-medium text-ink-muted dark:text-ink-dark-muted">+{selected.length - 2}</span>}
          </span>
        )}
        <ChevronDown size={16} className={cn("shrink-0 text-ink-muted transition-transform duration-200 dark:text-ink-dark-muted", shown && "rotate-180")} />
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
            className="mb-1 shrink-0 rounded-[10px] border border-accent-violet-500/20 bg-white/70 px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-muted focus:border-accent-violet-500 dark:border-white/10 dark:bg-white/5 dark:text-ink-dark"
          />
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {visible.length === 0 ? (
              <p className="px-2 py-2 text-xs text-ink-muted dark:text-ink-dark-muted">No matches.</p>
            ) : (
              visible.map((o) => (
                <label
                  key={o.value}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink transition-colors hover:bg-accent-violet-500/10 dark:text-ink-dark dark:hover:bg-white/10"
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
      <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{selected.length} selected</p>
    </Field>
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
        <label className="text-xs font-bold uppercase tracking-[0.06em] text-[#34507c] dark:text-ink-dark-muted">
          {label}
        </label>
        <button
          type="button"
          onClick={() => onChange([...rows, { key: "", value: "" }])}
          className="flex items-center gap-1 text-xs font-medium text-accent-violet-600 hover:underline dark:text-accent-violet-300"
        >
          <Plus size={12} /> {addLabel}
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{emptyLabel}</p>
      ) : (
        <div ref={listRef} className={cn("flex flex-col gap-2", maxRowsClassName && cn("scrollbar-thin -m-1 overflow-y-auto p-1", maxRowsClassName))}>
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
            <input
              value={row.key}
              placeholder="Name"
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))}
              className="min-h-11 min-w-0 px-3.5 py-2.5 font-mono text-sm text-ink outline-none dark:text-ink-dark rounded-xl border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
            />
            <input
              value={row.value}
              placeholder="Value"
              onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))}
              className="min-h-11 min-w-0 px-3.5 py-2.5 font-mono text-sm text-ink outline-none dark:text-ink-dark rounded-xl border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(37,99,235,0.05)] transition-[border-color,box-shadow,background-color] focus:border-accent-violet-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus:bg-white/10"
            />
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
              className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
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
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center rounded-[18px] border border-white bg-white/50 shadow-[inset_0_2px_8px_rgba(37,99,235,0.05)] dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none">
          {EmptyIcon && <EmptyIcon className="text-ink-muted dark:text-ink-dark-muted" size={24} />}
          {emptyTitle && <p className="text-sm font-medium text-ink dark:text-ink-dark">{emptyTitle}</p>}
          {emptyBody && <p className="max-w-sm text-xs text-ink-muted dark:text-ink-dark-muted">{emptyBody}</p>}
        </div>
      ) : (
        items.map((item, index) => (
          <div key={index} className="flex flex-col gap-3 p-4 rounded-2xl border border-white bg-white/60 shadow-[0_6px_16px_rgba(37,99,235,0.07)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#34507c] dark:text-ink-dark-muted">
                {itemTitle ? itemTitle(item, index) : `Item ${index + 1}`}
              </p>
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== index))}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text dark:text-ink-dark-muted dark:hover:bg-status-danger/10"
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
        className="flex h-[46px] items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-accent-violet-500/35 bg-white/40 text-[13.5px] font-semibold text-accent-violet-600 transition-colors hover:border-accent-violet-500 hover:bg-accent-violet-500/10 dark:border-accent-violet-400/35 dark:bg-white/[0.03] dark:text-accent-violet-300"
      >
        <Plus size={14} /> {addLabel}
      </button>
    </div>
  );
}

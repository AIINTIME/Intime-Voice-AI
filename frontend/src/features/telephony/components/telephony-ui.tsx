"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, Loader2, Phone, X } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

/* ---------- helpers ---------- */

/** Backend errors arrive as the raw FastAPI JSON body ({"detail": "..."}) inside Error.message
 *  (see ApiError in lib/api/client.ts) — this pulls the human-readable detail back out so a real
 *  validation message (e.g. the 409 "another agent already handles inbound calls…" conflict)
 *  shows cleanly instead of raw JSON. */
export function extractErrorDetail(e: unknown): string | null {
  if (!(e instanceof Error) || !e.message) return null;
  try {
    const parsed = JSON.parse(e.message);
    if (parsed && typeof parsed.detail === "string") return parsed.detail;
  } catch {
    // not JSON — fall through to the raw message
  }
  return e.message;
}

// E.164 dial code → ISO country, longest prefix wins. Only used to decorate a number with a flag.
const DIAL_CODES: Record<string, string> = {
  "1": "US", "7": "RU", "20": "EG", "27": "ZA", "31": "NL", "33": "FR", "34": "ES", "39": "IT", "41": "CH",
  "44": "GB", "45": "DK", "46": "SE", "47": "NO", "49": "DE", "52": "MX", "55": "BR", "60": "MY", "61": "AU",
  "62": "ID", "63": "PH", "64": "NZ", "65": "SG", "66": "TH", "81": "JP", "82": "KR", "84": "VN", "86": "CN",
  "90": "TR", "91": "IN", "92": "PK", "94": "LK", "234": "NG", "254": "KE", "353": "IE", "880": "BD",
  "965": "KW", "966": "SA", "968": "OM", "971": "AE", "973": "BH", "974": "QA", "977": "NP",
};

export function flagFor(number: string): string | null {
  const digits = number.replace(/[^\d+]/g, "");
  if (!digits.startsWith("+")) return null;
  const rest = digits.slice(1);
  for (const len of [3, 2, 1]) {
    const iso = DIAL_CODES[rest.slice(0, len)];
    if (iso) return String.fromCodePoint(...[...iso].map((c) => 0x1f1a5 + c.charCodeAt(0)));
  }
  return null;
}

export function FlagTile({ number, size = 48 }: { number: string; size?: number }) {
  const flag = flagFor(number);
  return (
    <span
      className="glass-tile flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, fontSize: size * 0.5 }}
    >
      {flag ? <span aria-hidden="true">{flag}</span> : <Phone size={size * 0.42} className="text-accent-violet-600 dark:text-accent-violet-300" />}
    </span>
  );
}

/* ---------- switch ---------- */

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-7 w-[52px] shrink-0 overflow-hidden rounded-full border transition-colors duration-200 disabled:opacity-60",
        checked ? "border-transparent bg-gradient-accent shadow-[0_6px_16px_rgba(41,123,85,0.3)]" : "border-accent-violet-500/20 bg-ink/10 dark:bg-white/15"
      )}
    >
      <span
        className={cn(
          "absolute top-1/2 h-[22px] w-[22px] -translate-y-1/2 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-[left] duration-200",
          checked ? "left-[27px]" : "left-0.5"
        )}
      />
    </button>
  );
}

/* ---------- buttons ---------- */

export const glassButtonCls =
  "flex h-11 items-center justify-center gap-2 rounded-[14px] border border-white bg-white/80 px-4 text-[13.5px] font-semibold text-accent-violet-600 shadow-[0_4px_12px_rgba(41,123,85,0.08)] transition-colors hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-accent-violet-300 dark:shadow-none dark:hover:bg-white/10";

export const dangerIconButtonCls =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-[#ef4444]/55 bg-[#ef4444]/10 text-[#dc2626] transition-all duration-200 hover:border-white/50 hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] hover:text-white hover:shadow-[0_10px_22px_rgba(239,68,68,0.32)] dark:border-[#f87171]/45 dark:text-[#fca5a5] dark:hover:text-white";

export const primaryButtonCls =
  "flex h-11 items-center justify-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

export const rowIconButtonCls =
  "flex h-9 w-9 items-center justify-center rounded-[11px] border transition-colors";

/* ---------- form fields ---------- */

export const fieldBase =
  "min-w-0 flex-1 bg-transparent px-3 text-[14px] text-ink outline-none placeholder:text-ink-muted/70 dark:text-ink-dark dark:placeholder:text-ink-dark-muted";

export function IconField({ icon: Icon, className, children }: { icon: React.ElementType; className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex h-12 items-center overflow-hidden rounded-[14px] border border-accent-violet-500/25 bg-white/70 shadow-[inset_0_1px_2px_rgba(41,123,85,0.05)] transition-[border-color,box-shadow,background-color] focus-within:border-accent-violet-500 focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:focus-within:bg-white/10",
        className
      )}
    >
      <span className="flex h-full w-12 shrink-0 items-center justify-center border-r border-accent-violet-500/10 bg-accent-violet-500/[0.06] text-accent-violet-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-accent-violet-300">
        <Icon size={18} />
      </span>
      {children}
    </div>
  );
}

export function FormField({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-[14px] font-semibold text-ink dark:text-ink-dark">
        {label}
        {required && <span className="ml-1 text-status-danger-text dark:text-status-danger">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-[12.5px] text-ink-muted dark:text-ink-dark-muted">{hint}</p>}
    </div>
  );
}

/** Native <select> wrapped in the icon field, with our own chevron. */
export function SelectField({
  icon,
  value,
  onChange,
  children,
}: {
  icon: React.ElementType;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="relative">
      <IconField icon={icon}>
        <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(fieldBase, "h-full cursor-pointer appearance-none pr-10")}>
          {children}
        </select>
      </IconField>
      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted dark:text-ink-dark-muted" />
    </div>
  );
}

/* ---------- glass dropdown (filters, page size) ---------- */

export interface GlassOption {
  value: string;
  label: string;
}

export function GlassSelect({
  value,
  onChange,
  options,
  ariaLabel,
  className,
  up,
}: {
  value: string;
  onChange: (v: string) => void;
  options: GlassOption[];
  ariaLabel: string;
  className?: string;
  /** Open the list above the button (for controls at the bottom of the page). */
  up?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="glass-pill flex h-11 w-full items-center justify-between gap-3 rounded-[14px] px-3.5 text-[13.5px] font-medium text-ink transition-shadow focus-visible:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] dark:text-ink-dark"
      >
        <span className="truncate">{current?.label}</span>
        <ChevronDown size={16} className={cn("shrink-0 text-ink-muted transition-transform duration-200 dark:text-ink-dark-muted", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <ul
            role="listbox"
            className={cn(
              "absolute left-0 z-20 min-w-full rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95",
              up ? "bottom-full mb-1.5" : "top-full mt-1.5"
            )}
          >
            {options.map((o) => (
              <li key={o.value} role="option" aria-selected={o.value === value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-[9px] px-2.5 py-2 text-left text-[13px] transition-colors",
                    o.value === value
                      ? "bg-accent-violet-500/10 font-semibold text-accent-violet-600 dark:bg-white/10 dark:text-accent-violet-300"
                      : "text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600 dark:text-ink-dark dark:hover:bg-white/10"
                  )}
                >
                  {o.label}
                  {o.value === value && <Check size={14} />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ---------- dialog ---------- */

export function GlassDialog({
  open,
  onClose,
  icon: Icon,
  title,
  subtitle,
  footer,
  width = "max-w-[520px]",
  children,
}: {
  open: boolean;
  onClose: () => void;
  icon: React.ElementType;
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  width?: string;
  children?: React.ReactNode;
}) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <Portal>
      {/* centred over the page content (to the right of the sidebar) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 sm:p-6 lg:pl-[272px]">
        <div className="absolute inset-0" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          className={cn(
            "relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[22px] border border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl dark:border-white/10 dark:bg-[#0D111C]/95",
            width
          )}
        >
          <div className="flex shrink-0 items-center gap-4 border-b border-accent-violet-500/10 px-6 py-4 dark:border-white/10">
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(145deg,#2caf6f,#297b55)] text-white shadow-[0_12px_24px_rgba(41,123,85,0.32),inset_0_1px_0_rgba(255,255,255,0.5)]">
              <Icon size={24} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[21px] font-bold tracking-[-0.02em] text-ink dark:text-ink-dark">{title}</h2>
              {subtitle && <p className="text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close", "Close")}
              className="flex h-9 w-9 items-center justify-center rounded-[11px] text-[#345746] transition-colors hover:bg-white/70 dark:text-ink-dark-muted dark:hover:bg-white/10"
            >
              <X size={20} />
            </button>
          </div>
          {children && <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">{children}</div>}
          {footer && <div className="flex shrink-0 items-center justify-end gap-3 border-t border-accent-violet-500/10 px-6 py-4 dark:border-white/10">{footer}</div>}
        </div>
      </div>
    </Portal>
  );
}

export function DialogFooter({
  onCancel,
  onConfirm,
  confirmLabel,
  saving,
  disabled,
  danger,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  saving?: boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  const t = useT();
  return (
    <>
      <button type="button" onClick={onCancel} className={glassButtonCls}>
        {t("common.cancel", "Cancel")}
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={saving || disabled}
        className={
          danger
            ? "flex h-11 items-center justify-center gap-2 rounded-[14px] border border-white/30 bg-[linear-gradient(145deg,#f87171,#dc2626)] px-5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(220,38,38,0.32),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
            : primaryButtonCls
        }
      >
        {saving && <Loader2 size={15} className="animate-spin" />}
        {confirmLabel}
      </button>
    </>
  );
}

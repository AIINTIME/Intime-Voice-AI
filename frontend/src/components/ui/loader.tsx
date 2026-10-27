import { cn } from "@/lib/utils";

/** Voice-waveform equalizer — the platform's loading indicator. */
export function VoiceLoader({ size = "md", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  const dims = { sm: "h-4 gap-[3px]", md: "h-8 gap-1", lg: "h-12 gap-1.5" }[size];
  const bar = { sm: "w-[3px]", md: "w-1", lg: "w-[5px]" }[size];
  return (
    <span className={cn("inline-flex items-center", dims, className)} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={cn("eq-bar h-full origin-center rounded-full bg-gradient-accent", bar)}
          style={{ animationDelay: `${i * 0.12}s` }}
        />
      ))}
    </span>
  );
}

/** Small ring spinner for inline / button use. */
export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("spinner-ring inline-block shrink-0 rounded-full", className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}

/** Centered loading block for pages, panels and empty regions. */
export function PageLoader({
  label = "Loading…",
  size = "lg",
  className,
}: {
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("flex h-full min-h-[200px] w-full flex-col items-center justify-center gap-3.5 py-10", className)}
    >
      <VoiceLoader size={size} />
      <p className="loader-label text-[13px] font-medium text-ink-muted dark:text-ink-dark-muted">{label}</p>
    </div>
  );
}

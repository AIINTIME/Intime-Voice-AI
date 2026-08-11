import { Sparkles } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";

export function ComingSoon({ label }: { label: string }) {
  return (
    <GlassCard className="flex h-full flex-col items-center justify-center gap-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-accent-soft shadow-neu-raised-sm dark:shadow-neu-raised-dark">
        <Sparkles className="text-accent-violet-500" size={28} />
      </div>
      <div>
        <h2 className="font-display text-xl font-bold text-ink dark:text-ink-dark">
          {label}
        </h2>
        <p className="mt-1 max-w-sm text-sm text-ink-muted dark:text-ink-dark-muted">
          This module is on the roadmap. We&apos;re building it out in a
          coming pass — check back soon.
        </p>
      </div>
    </GlassCard>
  );
}

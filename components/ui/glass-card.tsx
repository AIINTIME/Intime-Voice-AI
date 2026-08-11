import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function GlassCard({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-3xl border-2 border-ink/15 bg-white/70 p-6 shadow-xl shadow-accent-blue-100/50 backdrop-blur-lg",
        "dark:border-white/10 dark:bg-black/30 dark:shadow-black/50",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

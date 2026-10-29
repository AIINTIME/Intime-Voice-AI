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
        "glass-card p-6 transition-[transform,box-shadow] duration-300 ease-soft",
        "dark:text-ink-dark",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

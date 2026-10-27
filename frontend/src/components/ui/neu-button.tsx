"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost";

interface NeuButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export function NeuButton({
  className,
  variant = "primary",
  children,
  ...props
}: NeuButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[14px] px-5 py-2.5 text-[13.5px] font-semibold transition-all duration-200 ease-soft hover:-translate-y-px active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55",
        variant === "primary" &&
          "border border-white/35 bg-gradient-accent text-white shadow-[0_12px_26px_rgba(37,99,235,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] [text-shadow:0_1px_1px_rgba(16,38,74,0.25)] hover:shadow-[0_16px_32px_rgba(37,99,235,0.46),inset_0_1px_0_rgba(255,255,255,0.5)] hover:brightness-105 dark:shadow-[0_12px_26px_rgba(37,99,235,0.35),inset_0_1px_0_rgba(255,255,255,0.3)]",
        variant === "secondary" &&
          "border border-accent-violet-500/55 bg-white/60 text-accent-violet-600 hover:bg-white/85 dark:border-accent-violet-400/45 dark:bg-white/5 dark:text-accent-violet-300 dark:hover:bg-white/10",
        variant === "ghost" &&
          "border border-white/80 bg-gradient-to-b from-white/90 to-white/60 text-[#34507c] shadow-neu-raised-sm hover:shadow-neu-raised dark:border-white/10 dark:from-white/10 dark:to-white/5 dark:text-ink-dark dark:shadow-neu-raised-dark",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

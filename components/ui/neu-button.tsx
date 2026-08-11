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
        "inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-all duration-200 ease-soft active:scale-[0.97]",
        variant === "primary" &&
          "bg-gradient-accent text-white shadow-neu-raised-sm hover:shadow-neu-raised hover:brightness-105 dark:shadow-neu-raised-dark",
        variant === "secondary" &&
          "border border-white/50 bg-white/60 text-accent-violet-600 backdrop-blur-md hover:bg-white/80 dark:border-white/10 dark:bg-white/5 dark:text-accent-blue-300 dark:hover:bg-white/10",
        variant === "ghost" &&
          "bg-base text-ink shadow-neu-raised-sm hover:shadow-neu-raised active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark dark:active:shadow-neu-pressed-dark",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

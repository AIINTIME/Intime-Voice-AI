"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const t = useT();

  useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <button
      aria-label={t("theme.toggle.ariaLabel", "Toggle theme")}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="relative h-9 w-16 shrink-0 rounded-full bg-base p-1 shadow-neu-pressed transition-colors duration-200 dark:bg-base-dark dark:shadow-neu-pressed-dark"
    >
      <span
        className={cn(
          "flex h-7 w-7 items-center justify-center rounded-full bg-gradient-accent text-white shadow-neu-raised-sm transition-transform duration-300 ease-soft dark:shadow-none",
          isDark ? "translate-x-7" : "translate-x-0"
        )}
      >
        {isDark ? <Moon size={14} /> : <Sun size={14} />}
      </span>
    </button>
  );
}

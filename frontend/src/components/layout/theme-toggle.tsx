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
      className="glass-pill relative flex h-10 w-[74px] shrink-0 items-center rounded-full p-1 transition-colors duration-200"
    >
      {/* sliding thumb sits under whichever icon is active */}
      <span
        className={cn(
          "absolute left-1 top-1 h-8 w-8 rounded-full bg-gradient-accent shadow-[0_6px_14px_rgba(37,99,235,0.35)] transition-transform duration-300 ease-soft",
          isDark ? "translate-x-8" : "translate-x-0"
        )}
      />
      <span className={cn("relative z-10 flex h-8 w-8 items-center justify-center transition-colors", isDark ? "text-ink-muted dark:text-ink-dark-muted" : "text-white")}>
        <Sun size={16} />
      </span>
      <span className={cn("relative z-10 flex h-8 w-8 items-center justify-center transition-colors", isDark ? "text-white" : "text-ink-muted")}>
        <Moon size={15} />
      </span>
    </button>
  );
}

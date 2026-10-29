"use client";

import { PhoneCall } from "lucide-react";
import { cn } from "@/lib/utils";
import { TopBar } from "@/components/layout/top-bar";
import { useT } from "@/lib/i18n/language-provider";

export function TelephonyPageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-col">
      <TopBar title={title} subtitle={subtitle ?? t("telephony.shell.title", "Telephony")} icon={<PhoneCall size={24} />} />
    </div>
  );
}

export function ToolbarRow({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-3 border-b border-white/60 bg-white/25 px-6 py-3 dark:border-white/[0.07] dark:bg-white/[0.02]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function ContentRegion({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("scrollbar-thin min-h-0 flex-1 overflow-y-auto", className)}>{children}</div>;
}

export function BlueButton({
  onClick,
  children,
  className,
  disabled,
  title,
  type = "button",
}: {
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "flex items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(37,99,235,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-200 ease-soft [text-shadow:0_1px_1px_rgba(16,38,74,0.25)] hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      {children}
    </button>
  );
}

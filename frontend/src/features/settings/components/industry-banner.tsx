"use client";

import Link from "next/link";
import { useSettings } from "@/features/settings/context/settings-context";
import { useT } from "@/lib/i18n/language-provider";

export function IndustryBanner() {
  const { activeOrg, bannerVisible } = useSettings();
  const t = useT();

  if (!bannerVisible) return null;

  return (
    <div className="flex h-8 shrink-0 items-center justify-between bg-graphite px-6 text-xs text-white">
      <span className="font-medium tracking-wide">
        {t("settings.industryBanner.industryLabel", "Industry:")}{" "}
        <span className="font-semibold">{activeOrg.industryType}</span>
      </span>
      <Link
        href="/settings"
        className="font-medium text-accent-deepblue-400 transition-colors hover:text-accent-deepblue-300"
      >
        {t("settings.industryBanner.change", "Change")}
      </Link>
    </div>
  );
}

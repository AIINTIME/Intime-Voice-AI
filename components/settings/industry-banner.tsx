"use client";

import Link from "next/link";
import { useSettings } from "@/lib/settings-context";

export function IndustryBanner() {
  const { activeOrg, bannerVisible } = useSettings();

  if (!bannerVisible) return null;

  return (
    <div className="flex h-8 shrink-0 items-center justify-between bg-graphite px-6 text-xs text-white">
      <span className="font-medium tracking-wide">
        Industry: <span className="font-semibold">{activeOrg.industryType}</span>
      </span>
      <Link
        href="/settings"
        className="font-medium text-accent-deepblue-400 transition-colors hover:text-accent-deepblue-300"
      >
        Change
      </Link>
    </div>
  );
}

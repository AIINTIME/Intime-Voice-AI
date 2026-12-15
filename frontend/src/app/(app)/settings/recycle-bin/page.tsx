"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { RecycleBinCard } from "@/features/settings/components/recycle-bin/recycle-bin-card";
import { useT } from "@/lib/i18n/language-provider";

/** The first real sub-route under Settings (every other "sub page" there is a tab on one page): Settings > Recycle
 * Bin, reached from the Data Compliance tab and from every delete-confirmation popup's hyperlink. */
export default function RecycleBinSettingsPage() {
  const t = useT();

  return (
    <>
      <TopBar
        title={t("settings.recycleBin.pageTitle", "Recycle Bin")}
        subtitle={t("settings.recycleBin.pageSubtitle", "Choose, per kind, whether a delete goes to a recycle bin or happens for good right away")}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-6">
        <Link
          href="/settings"
          className="flex w-fit items-center gap-1.5 rounded-lg px-1 text-[13px] font-semibold text-accent-deepblue-600 max-md:min-h-10"
        >
          <ArrowLeft size={15} /> {t("settings.recycleBin.backToSettings", "Back to Settings")}
        </Link>
        <div className="max-w-3xl">
          <RecycleBinCard />
        </div>
      </div>
    </>
  );
}

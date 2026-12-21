"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { getRecycleBin, type RecycleBinKind } from "@/features/settings/api/recycle-bin";
import { useT } from "@/lib/i18n/language-provider";

/**
 * Dropped into a delete-confirmation dialog for one of the five recyclable kinds (agent, telephony, tools, kb,
 * contact). Reads the company's current Recycle Bin choice for that kind and says, in one line, what this
 * particular delete will do — with a link to the settings page where the choice can be changed. Says nothing
 * while loading or if the setting could not be read (deleting still works either way; the copy is advisory).
 */
export function RecycleBinNotice({ kind }: { kind: RecycleBinKind }) {
  const t = useT();
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRecycleBin()
      .then((settings) => {
        if (!cancelled && settings.available) setEnabled(settings[kind].enabled);
      })
      .catch(() => undefined); // advisory only: say nothing rather than block the delete
    return () => {
      cancelled = true;
    };
  }, [kind]);

  if (enabled === null) return null;

  return (
    <p className="flex items-start gap-1.5 rounded-[12px] bg-[#EFF6FF] px-3 py-2 text-[12.5px] leading-relaxed text-[#1D4ED8]">
      <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        {enabled
          ? t("settings.recycleBin.noticeOn", "This moves it to the Recycle Bin. You can restore it later, or choose not to keep deleted data in")
          : t("settings.recycleBin.noticeOff", "This deletes it permanently. It cannot be recovered. Change this in")}{" "}
        <Link href="/settings/recycle-bin" className="font-semibold underline hover:no-underline">
          {t("settings.recycleBin.noticeLink", "Recycle Bin settings")}
        </Link>
        .
      </span>
    </p>
  );
}

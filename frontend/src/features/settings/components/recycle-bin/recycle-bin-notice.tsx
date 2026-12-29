"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { getRecycleBin, type RecycleBinKind } from "@/features/settings/api/recycle-bin";
import { useT } from "@/lib/i18n/language-provider";

// The last answer, kept so the notice is there the moment a delete dialog opens. It is read again each time
// (the choice can be changed on the settings page); calls made while one is on the way share it.
let cached: Awaited<ReturnType<typeof getRecycleBin>> | null = null;
let pending: ReturnType<typeof getRecycleBin> | null = null;

function load() {
  pending ??= getRecycleBin()
    .then((settings) => (cached = settings))
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Call from a page that has a delete dialog, so the setting is already read before the dialog is opened. */
export function usePreloadRecycleBinNotice() {
  useEffect(() => {
    load().catch(() => undefined);
  }, []);
}

/** Whether a deleted item of this kind goes to the Recycle Bin. null until the setting has been read. */
export function useRecycleBinEnabled(kind: RecycleBinKind) {
  const [settings, setSettings] = useState(cached);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((next) => !cancelled && setSettings(next))
      .catch(() => undefined); // advisory only: say nothing rather than block the delete
    return () => {
      cancelled = true;
    };
  }, []);

  return settings?.available ? settings[kind].enabled : null;
}

/**
 * Dropped into a delete-confirmation dialog for one of the five recyclable kinds (agent, telephony, tools, kb,
 * contact). Reads the company's current Recycle Bin choice for that kind and says, in one line, what this
 * particular delete will do — with a link to the settings page where the choice can be changed. Says nothing
 * while loading or if the setting could not be read (deleting still works either way; the copy is advisory).
 */
export function RecycleBinNotice({ kind }: { kind: RecycleBinKind }) {
  const t = useT();
  const enabled = useRecycleBinEnabled(kind);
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

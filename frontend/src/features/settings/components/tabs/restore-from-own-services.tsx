"use client";

import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import { errorMessage } from "@/features/settings/api/users";
import { restoreFromOwnServices, scanOwnServices, type RestoreScan } from "@/features/settings/api/storage";

const SHOWN_NAMES = 5;

/**
 * Own accounts only. After a stay on Hi & Hello Managed Services, Hi & Hello holds no record of the organisation's Knowledge Base, but
 * its files and search data are still in its own AWS and Pinecone. This looks there (read only) and, when it finds collections the app
 * does not show, offers to show them again. Nothing is written to the organisation's accounts. Agent links are not restored.
 * Shows nothing when there is nothing to restore or the scan cannot be done (the rest of the screen works without it).
 */
export function RestoreFromOwnServices() {
  const t = useT();
  const [scan, setScan] = useState<RestoreScan | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ collections: number; documents: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    scanOwnServices()
      .then((result) => {
        if (!cancelled) setScan(result);
      })
      .catch(() => {
        if (!cancelled) setScan(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const restore = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setDone(await restoreFromOwnServices());
      setScan(null);
    } catch (err) {
      setError(errorMessage(err, t("settings.restoreOwn.failed", "Could not restore. Check your AWS and Pinecone details and try again.")));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div role="status" className="flex items-start gap-2 rounded-xl border border-accent-blue-200 bg-accent-blue-50/60 px-4 py-3 text-xs text-ink max-sm:text-[13px]">
        <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {t("settings.restoreOwn.done", "Restored {collections} collection(s) and {documents} file(s). Link your agents to them again in Agent Studio.")
            .replace("{collections}", String(done.collections))
            .replace("{documents}", String(done.documents))}
        </span>
      </div>
    );
  }

  if (!scan || scan.collections === 0) return null;

  const names = scan.items.slice(0, SHOWN_NAMES).map((item) => item.name);
  const more = scan.items.length - names.length;

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-accent-blue-200 bg-accent-blue-50/60 px-4 py-3 text-xs text-ink max-sm:text-[13px]" aria-labelledby="restore-own-title">
      <div className="flex items-start gap-2">
        <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p id="restore-own-title" className="font-semibold">
            {t("settings.restoreOwn.found", "Found {collections} collection(s) with {documents} file(s) in your own services that Hi & Hello does not show yet.")
              .replace("{collections}", String(scan.collections))
              .replace("{documents}", String(scan.documents))}
          </p>
          <p className="mt-1 break-words text-ink-muted">
            {names.join(", ")}
            {more > 0 ? ` +${more}` : ""}
          </p>
          <p className="mt-1 text-ink-muted">
            {t(
              "settings.restoreOwn.note",
              "Restoring writes nothing to your AWS or Pinecone. It only shows these collections here again. Agents are not linked back: link them again in Agent Studio."
            )}
          </p>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={restore}
        disabled={busy}
        className="self-start rounded-lg bg-accent-blue-500 px-4 py-2 text-xs font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? t("settings.restoreOwn.working", "Restoring...") : t("settings.restoreOwn.button", "Restore")}
      </button>
    </section>
  );
}

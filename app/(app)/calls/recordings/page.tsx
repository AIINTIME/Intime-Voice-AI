"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Disc3, Download, Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { CallsPageHeader, ToolbarRow, ContentRegion } from "@/components/calls/calls-shell";
import { ToolbarButton, ToolbarSearch } from "@/components/calls/form-controls";
import { Modal } from "@/components/ui/modal";
import { clients, fmtDuration, fmtDate, recordings } from "@/lib/calls-data";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";

function retentionTone(iso: string) {
  const days = (new Date(iso).getTime() - Date.now()) / 86400000;
  if (days < 0) return "expired" as const;
  if (days <= 7) return "soon" as const;
  return "ok" as const;
}

export default function RecordingsPage() {
  const t = useT();
  const [search, setSearch] = useState("");
  const [client, setClient] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const filtered = useMemo(() => {
    return recordings.filter((r) => {
      if (search && !r.contactName.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [search]);

  const toggleOne = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <>
      <CallsPageHeader title={t("calls.recordings.title", "Recordings")} subtitle={t("calls.sectionLabel", "Calls")} />

      <ToolbarRow>
        <div className="flex flex-wrap items-center gap-2">
          <button className="flex items-center gap-2 rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark">
            {t("calls.recordings.last30Days", "Last 30 days")}
          </button>
          <select
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
          >
            <option value="all">{t("calls.recordings.allClients", "All Clients")}</option>
            {clients.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <ToolbarSearch value={search} onChange={setSearch} placeholder={t("calls.recordings.searchPlaceholder", "Search contact...")} />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <ToolbarButton variant="secondary" disabled={selected.length === 0}>
            <Download size={14} /> {t("calls.recordings.export", "Export")} {selected.length > 0 && `(${selected.length})`}
          </ToolbarButton>
          <ToolbarButton variant="danger" disabled={selected.length === 0} onClick={() => setDeleteOpen(true)}>
            <Trash2 size={14} /> {t("common.delete", "Delete")} {selected.length > 0 && `(${selected.length})`}
          </ToolbarButton>
        </div>
      </ToolbarRow>

      <ContentRegion>
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Disc3 className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="font-medium text-ink dark:text-ink-dark">{t("calls.recordings.emptyState", "No recordings match these filters")}</p>
          </div>
        ) : (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-12" />
              <col className="w-[14%]" />
              <col className="w-[20%]" />
              <col className="w-[12%]" />
              <col className="w-[10%]" />
              <col className="w-[20%]" />
              <col className="w-[24%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-[#0D111C]/95">
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-6 py-3" />
                <th className="px-3 py-3 font-medium">{t("calls.recordings.columns.callRef", "Call Ref")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.recordings.columns.contact", "Contact")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.recordings.columns.duration", "Duration")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.recordings.columns.size", "Size")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.recordings.columns.retentionExpires", "Retention Expires")}</th>
                <th className="px-6 py-3 font-medium">{t("calls.recordings.columns.play", "Play")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const tone = retentionTone(r.retentionExpiresAt);
                return (
                  <tr key={r.id} className="border-b border-ink/10 dark:border-white/10">
                    <td className="px-6 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.includes(r.id)}
                        onChange={() => toggleOne(r.id)}
                        className="h-3.5 w-3.5 rounded accent-accent-blue-500"
                      />
                    </td>
                    <td className="truncate px-3 py-2.5">
                      <Link
                        href="/calls/history"
                        className="font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400"
                      >
                        {r.callId}
                      </Link>
                    </td>
                    <td className="truncate px-3 py-2.5 text-ink dark:text-ink-dark">{r.contactName}</td>
                    <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{fmtDuration(r.durationSec)}</td>
                    <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted">{r.sizeMb} MB</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
                          tone === "expired" &&
                            "bg-status-danger-bg text-status-danger-text dark:bg-status-danger/15 dark:text-status-danger",
                          tone === "soon" &&
                            "bg-status-warning-bg text-status-warning-text dark:bg-status-warning/15 dark:text-status-warning",
                          tone === "ok" && "bg-ink/5 text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted"
                        )}
                      >
                        {tone !== "ok" && <AlertTriangle size={11} />}
                        {tone === "expired" ? t("calls.recordings.expiredNotPurged", "Expired — not purged") : fmtDate(r.retentionExpiresAt)}
                      </span>
                    </td>
                    <td className="px-6 py-2.5">
                      {r.urlExpired ? (
                        <button className="flex items-center gap-1 text-xs font-medium text-accent-blue-600 hover:underline dark:text-accent-blue-400">
                          <RefreshCw size={12} /> {t("calls.recordings.linkExpiredRefresh", "Link expired — refresh")}
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setPlayingId((p) => (p === r.id ? null : r.id))}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-accent text-white shadow-neu-raised-sm"
                          >
                            {playingId === r.id ? <Pause size={12} /> : <Play size={12} className="ml-0.5" />}
                          </button>
                          <div className="h-1 w-20 rounded-full bg-ink/10 dark:bg-white/10">
                            <div
                              className={cn(
                                "h-full rounded-full bg-accent-blue-500 transition-all",
                                playingId === r.id ? "w-1/3" : "w-0"
                              )}
                            />
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </ContentRegion>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t("calls.recordings.deleteModal.title", "Delete Recordings")}
        subtitle={
          selected.length === 1
            ? t("calls.recordings.deleteModal.subtitleSingular", "1 recording selected")
            : t("calls.recordings.deleteModal.subtitlePlural", `${selected.length} recordings selected`)
        }
        width="max-w-md"
        footer={
          <>
            <ToolbarButton variant="secondary" onClick={() => setDeleteOpen(false)}>
              {t("common.cancel", "Cancel")}
            </ToolbarButton>
            <ToolbarButton
              variant="danger"
              onClick={() => {
                setSelected([]);
                setDeleteOpen(false);
              }}
            >
              {t("calls.recordings.deleteModal.permanentlyDelete", "Permanently Delete")}
            </ToolbarButton>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 shrink-0 text-status-danger" size={20} />
          <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
            {t(
              "calls.recordings.deleteModal.warning",
              "This permanently deletes the selected recordings and their signed URLs. Under DPDP retention policy this action cannot be reversed, and any pending erasure requests tied to these calls will be marked fulfilled. The associated transcript and call record remain for audit purposes."
            )}
          </p>
        </div>
      </Modal>
    </>
  );
}

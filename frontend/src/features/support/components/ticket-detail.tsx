"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Paperclip } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { ToolbarSelect } from "@/features/calls/components/form-controls";
import { SlateButton } from "@/features/support/components/support-shell";
import { AttachmentPicker } from "@/features/support/components/attachment-picker";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import {
  addComment,
  attachmentUrl,
  formatBytes,
  updateTicket,
  uploadAttachments,
  type TicketAttachment,
  type TicketDetail,
  type TicketEvent,
} from "@/features/support/api/support";
import { categoryLabel, priorityLabel, statusLabel, type TicketCategory, type TicketPriority, type TicketStatus } from "@/features/support/data/support";

function fmtRelative(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

const label = "mb-1.5 block text-xs font-medium text-ink-muted dark:text-ink-dark-muted";
const sectionTitle = "mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted";

function AttachmentChip({ a }: { a: TicketAttachment }) {
  return (
    <a
      href={attachmentUrl(a.id)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-ink/5 px-2.5 py-1.5 text-xs text-ink transition-colors hover:bg-ink/10 dark:bg-white/10 dark:text-ink-dark dark:hover:bg-white/15"
      title={a.filename}
    >
      <Download size={12} className="shrink-0" />
      <span className="truncate">{a.filename}</span>
      <span className="shrink-0 text-ink-muted dark:text-ink-dark-muted">{formatBytes(a.sizeBytes)}</span>
    </a>
  );
}

/** Everything inside the ticket drawer: description, files, status/priority/assignee, conversation + activity. */
export function TicketDetailView({
  ticket,
  assignees,
  actor,
  onChange,
}: {
  ticket: TicketDetail;
  assignees: string[];
  actor: string;
  /** Called with the fresh ticket after any successful change (the page refreshes the list from it). */
  onChange: (ticket: TicketDetail) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<"conversation" | "activity">("conversation");
  const [draft, setDraft] = useState("");
  const [isNote, setIsNote] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [assignDraft, setAssignDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guard = async (fn: () => Promise<TicketDetail>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await fn());
      return true;
    } catch (e) {
      setError(extractErrorDetail(e) ?? fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const usedBytes = [...ticket.attachments, ...ticket.comments.flatMap((c) => c.attachments)].reduce((s, a) => s + a.sizeBytes, 0);

  const submitReply = async () => {
    const body = draft.trim();
    if (!body) return;
    const ok = await guard(async () => {
      let updated = await addComment(ticket.id, { body, isInternalNote: isNote, author: actor });
      if (files.length) {
        const newest = updated.comments[updated.comments.length - 1];
        updated = await uploadAttachments(ticket.id, files, { commentId: newest?.id, uploadedBy: actor });
      }
      return updated;
    }, t("campaigns.customerSupport.drawer.replyFailed", "Couldn't send that."));
    if (ok) {
      setDraft("");
      setFiles([]);
      setIsNote(false);
    }
  };

  const commitAssignee = async () => {
    const next = (assignDraft ?? "").trim();
    setAssignDraft(null);
    if (next === (ticket.assignedTo ?? "")) return;
    await guard(
      () => updateTicket(ticket.id, next ? { assignedTo: next, updatedBy: actor } : { clearAssignee: true, updatedBy: actor }),
      t("campaigns.customerSupport.drawer.updateFailed", "Couldn't update the ticket.")
    );
  };

  const eventText = (e: TicketEvent) => {
    const show = (map: Record<string, string>, v: string | null) => (v ? (map[v] ?? v) : "—");
    switch (e.kind) {
      case "created":
        return t("campaigns.customerSupport.activity.created", "created the ticket");
      case "status":
        return `${t("campaigns.customerSupport.activity.status", "changed status")}: ${show(statusLabel, e.fromValue)} → ${show(statusLabel, e.toValue)}`;
      case "priority":
        return `${t("campaigns.customerSupport.activity.priority", "changed priority")}: ${show(priorityLabel, e.fromValue)} → ${show(priorityLabel, e.toValue)}`;
      case "category":
        return `${t("campaigns.customerSupport.activity.category", "changed category")}: ${show(categoryLabel, e.fromValue)} → ${show(categoryLabel, e.toValue)}`;
      case "assignee":
        return e.toValue ? `${t("campaigns.customerSupport.activity.assigned", "assigned to")} ${e.toValue}` : t("campaigns.customerSupport.activity.unassigned", "removed the assignee");
      case "comment":
        return t("campaigns.customerSupport.activity.comment", "replied");
      case "note":
        return t("campaigns.customerSupport.activity.note", "added an internal note");
      case "attachment":
        return `${t("campaigns.customerSupport.activity.attachment", "attached")} ${e.toValue ?? ""}`;
      default:
        return e.kind;
    }
  };

  const statusOptions = (["open", "in-progress", "waiting-on-client", "resolved", "closed"] as TicketStatus[]).map((v) => ({ value: v, label: statusLabel[v] }));
  const priorityOptions = (["low", "medium", "high", "urgent"] as TicketPriority[]).map((v) => ({ value: v, label: priorityLabel[v] }));
  const categoryOptions = (["bug", "billing", "feature-request", "agent-quality", "general"] as TicketCategory[]).map((v) => ({ value: v, label: categoryLabel[v] }));
  const patch = (p: Parameters<typeof updateTicket>[1]) =>
    guard(() => updateTicket(ticket.id, { ...p, updatedBy: actor }), t("campaigns.customerSupport.drawer.updateFailed", "Couldn't update the ticket."));

  return (
    <div className="flex flex-col gap-5 px-6 py-5">
      {error && (
        <p role="alert" className="rounded-xl border border-[#ef4444]/25 bg-[#ef4444]/10 px-3 py-2 text-sm text-status-danger-text dark:text-status-danger">
          {error}
        </p>
      )}

      <div>
        <p className={sectionTitle}>
          #{ticket.number} · {t("campaigns.customerSupport.drawer.description", "Description")}
        </p>
        <p className="whitespace-pre-wrap rounded-xl bg-base p-3 text-sm text-ink shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark">
          {ticket.description || t("campaigns.customerSupport.drawer.noDescription", "No description.")}
        </p>
        {ticket.attachments.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {ticket.attachments.map((a) => (
              <AttachmentChip key={a.id} a={a} />
            ))}
          </div>
        )}
      </div>

      {(ticket.relatedCallId || ticket.relatedAgentId) && (
        <div className="flex flex-col gap-2">
          <p className={sectionTitle}>{t("campaigns.customerSupport.drawer.related", "Related")}</p>
          {ticket.relatedCallId && (
            <Link href={`/calls?call=${ticket.relatedCallId}`} className="flex items-center justify-between rounded-xl border border-ink/10 bg-white/70 px-3 py-2.5 text-sm transition-all hover:border-accent-blue-300 dark:border-white/10 dark:bg-white/[0.02]">
              <span className="text-ink dark:text-ink-dark">{t("campaigns.customerSupport.drawer.linkedCall", "Linked call")}</span>
              <span className="text-xs font-medium text-accent-blue-600 dark:text-accent-blue-400">{t("campaigns.customerSupport.drawer.viewInCallHistory", "View in Call History ↗")}</span>
            </Link>
          )}
          {ticket.relatedAgentId && (
            <Link href={`/agent-studio/agents/${ticket.relatedAgentId}`} className="flex items-center justify-between rounded-xl border border-ink/10 bg-white/70 px-3 py-2.5 text-sm transition-all hover:border-accent-blue-300 dark:border-white/10 dark:bg-white/[0.02]">
              <span className="text-ink dark:text-ink-dark">{t("campaigns.customerSupport.drawer.linkedAgent", "Linked agent")}</span>
              <span className="text-xs font-medium text-accent-blue-600 dark:text-accent-blue-400">{t("campaigns.customerSupport.drawer.viewInAgentStudio", "View in Agent Studio ↗")}</span>
            </Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label}>{t("campaigns.customerSupport.table.status", "Status")}</label>
          <ToolbarSelect value={ticket.status} onChange={(v) => patch({ status: v as TicketStatus })} options={statusOptions} className="w-full" />
        </div>
        <div>
          <label className={label}>{t("campaigns.customerSupport.table.priority", "Priority")}</label>
          <ToolbarSelect value={ticket.priority} onChange={(v) => patch({ priority: v as TicketPriority })} options={priorityOptions} className="w-full" />
        </div>
        <div>
          <label className={label}>{t("campaigns.customerSupport.table.category", "Category")}</label>
          <ToolbarSelect value={ticket.category} onChange={(v) => patch({ category: v as TicketCategory })} options={categoryOptions} className="w-full" />
        </div>
        <div>
          <label className={label}>{t("campaigns.customerSupport.table.assignedTo", "Assigned To")}</label>
          <input
            list="support-assignees"
            value={assignDraft ?? ticket.assignedTo ?? ""}
            placeholder={t("campaigns.customerSupport.drawer.unassigned", "Unassigned")}
            maxLength={100}
            onChange={(e) => setAssignDraft(e.target.value)}
            onBlur={commitAssignee}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            className="w-full rounded-xl bg-base px-3 py-2 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
          />
          <datalist id="support-assignees">
            {assignees.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </div>
      </div>

      <div>
        <div className="mb-3 flex gap-1 border-b border-ink/10 dark:border-white/10">
          {(["conversation", "activity"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                tab === k ? "border-[#334155] text-ink dark:border-white dark:text-ink-dark" : "border-transparent text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              )}
            >
              {k === "conversation"
                ? `${t("campaigns.customerSupport.drawer.conversation", "Conversation")} (${ticket.comments.length})`
                : `${t("campaigns.customerSupport.drawer.activity", "Activity")} (${ticket.events.length})`}
            </button>
          ))}
        </div>

        {tab === "conversation" ? (
          <>
            <div className="flex flex-col gap-3">
              {ticket.comments.map((c) => (
                <div
                  key={c.id}
                  className={cn(
                    "rounded-xl border p-3 text-sm dark:border-white/10",
                    c.isInternalNote ? "border-[#f59e0b]/30 bg-[#f59e0b]/[0.07]" : "border-ink/10 bg-white/70 dark:bg-white/[0.02]"
                  )}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-medium text-ink dark:text-ink-dark">{c.author}</span>
                    <div className="flex items-center gap-2">
                      <StatusPill status={c.isInternalNote ? "warning" : "info"} className="text-[10px]">
                        {c.isInternalNote ? t("campaigns.customerSupport.drawer.internalNote", "Internal note") : t("campaigns.customerSupport.drawer.reply", "Reply")}
                      </StatusPill>
                      <span className="text-[11px] text-ink-muted dark:text-ink-dark-muted" title={fmtDateTime(c.createdAt)}>
                        {fmtRelative(c.createdAt)}
                      </span>
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap text-ink-muted dark:text-ink-dark-muted">{c.body}</p>
                  {c.attachments.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {c.attachments.map((a) => (
                        <AttachmentChip key={a.id} a={a} />
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {ticket.comments.length === 0 && <p className="text-sm text-ink-muted dark:text-ink-dark-muted">{t("campaigns.customerSupport.drawer.noComments", "No messages yet.")}</p>}
            </div>

            <div className="mt-3 flex flex-col gap-2 rounded-xl border border-ink/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.02]">
              <textarea
                value={draft}
                maxLength={10000}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={isNote ? t("campaigns.customerSupport.drawer.notePlaceholder", "Internal note — only your team sees this…") : t("campaigns.customerSupport.drawer.replyPlaceholder", "Write a reply…")}
                rows={3}
                className="w-full resize-none rounded-lg bg-base px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-muted dark:bg-base-dark dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
              />
              <AttachmentPicker files={files} onChange={setFiles} usedBytes={usedBytes} compact />
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-ink/5 p-0.5 text-xs dark:bg-white/10">
                  {[false, true].map((note) => (
                    <button
                      key={String(note)}
                      type="button"
                      onClick={() => setIsNote(note)}
                      className={cn("rounded-md px-3 py-1 font-medium transition-colors", isNote === note ? "bg-white text-ink shadow-sm dark:bg-white/20 dark:text-ink-dark" : "text-ink-muted dark:text-ink-dark-muted")}
                    >
                      {note ? t("campaigns.customerSupport.drawer.internalNote", "Internal note") : t("campaigns.customerSupport.drawer.reply", "Reply")}
                    </button>
                  ))}
                </div>
                <SlateButton onClick={submitReply} disabled={!draft.trim() || busy} className="px-3 py-1.5 text-xs">
                  {files.length > 0 && <Paperclip size={12} />}
                  {isNote ? t("campaigns.customerSupport.drawer.addNote", "Add note") : t("campaigns.customerSupport.drawer.sendReply", "Send reply")}
                </SlateButton>
              </div>
            </div>
          </>
        ) : (
          <ol className="flex flex-col gap-2.5">
            {ticket.events.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
                <span className="text-ink dark:text-ink-dark">
                  <strong className="font-medium">{e.actor}</strong> <span className="text-ink-muted dark:text-ink-dark-muted">{eventText(e)}</span>
                </span>
                <span className="shrink-0 text-[11px] text-ink-muted dark:text-ink-dark-muted" title={fmtDateTime(e.createdAt)}>
                  {fmtRelative(e.createdAt)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

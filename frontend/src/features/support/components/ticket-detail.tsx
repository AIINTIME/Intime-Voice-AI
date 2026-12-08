"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Calendar,
  CircleCheck,
  CircleDot,
  Download,
  Eye,
  FileText,
  Flag,
  Hourglass,
  History,
  Loader,
  Lock,
  MessagesSquare,
  NotebookText,
  Paperclip,
  Pencil,
  RotateCcw,
  Send,
  Tag,
  Ticket,
  User,
  type LucideIcon,
} from "lucide-react";
import { AnimatedTrash } from "@/components/ui/animated-trash";
import { Drawer } from "@/components/ui/drawer";
import { FilterSelect } from "@/components/ui/filter-select";
import { PageLoader } from "@/components/ui/loader";
import { AttachmentPicker } from "@/features/support/components/attachment-picker";
import { DeleteTicketDialog } from "@/features/support/components/delete-ticket-dialog";
import { ImageViewer } from "@/features/support/components/image-viewer";
import { Initials, TicketCategoryPill, TicketPriorityPill, TicketStatusPill } from "@/features/support/components/ticket-pills";
import { extractErrorDetail } from "@/features/telephony/components/telephony-ui";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { EditOnly } from "@/lib/auth/use-access";
import {
  addComment,
  attachmentPreviewUrl,
  deleteAttachment,
  deleteTicket,
  deleteUnavailable,
  formatBytes,
  formatClock,
  formatWhen,
  getTicket,
  isImage,
  openAttachment,
  ticketCode,
  updateTicket,
  uploadAttachments,
  type TicketAttachment,
  type TicketComment,
  type TicketDetail,
} from "@/features/support/api/support";
import { categoryLabel, type TicketCategory } from "@mock/support/support";

const SUB = "customer_support.main";
/** Most files one ticket can hold, the same cap as the New Ticket form. */
const MAX_TICKET_FILES = 8;
const CATEGORIES: TicketCategory[] = ["bug", "billing", "feature-request", "agent-quality", "general"];

type Tab = "details" | "status" | "chat" | "remarks";

/** The steps a ticket can go through, each with its own icon and colour. The colours match the status pills of the list. */
type Stage = "opened" | "in-progress" | "waiting" | "resolved" | "closed" | "reopened";
const STAGE_META: Record<Stage, { icon: LucideIcon; tone: string; label: string }> = {
  opened: { icon: Ticket, tone: "bg-[#FBE1E1] text-[#B42318]", label: "Ticket opened" },
  "in-progress": { icon: Loader, tone: "bg-[#E1ECFD] text-[#2F6FD6]", label: "In progress" },
  waiting: { icon: Hourglass, tone: "bg-[#FDF1D6] text-[#9A5B00]", label: "Waiting on client" },
  resolved: { icon: CircleCheck, tone: "bg-[#DFF4E8] text-[#1B7A47]", label: "Resolved" },
  closed: { icon: Lock, tone: "bg-[#ECEEF1] text-[#5B6470]", label: "Ticket closed" },
  reopened: { icon: RotateCcw, tone: "bg-[#EBDDFB] text-[#6B3FC2]", label: "Ticket re-opened" },
};

const DAY = 24 * 60;

/** MOCKUP. A made-up life of a ticket, so the Status tab can be designed before the real status history is connected.
 *  The times count forward from the ticket's real created time. Replace this with the ticket's status events when the data is ready. */
const MOCK_STEPS: { stage: Stage; afterMin: number; by: "reporter" | "support"; note: string }[] = [
  { stage: "opened", afterMin: 0, by: "reporter", note: "Ticket raised from the app" },
  { stage: "in-progress", afterMin: 120, by: "support", note: "Support picked it up" },
  { stage: "waiting", afterMin: DAY, by: "support", note: "Asked for more details" },
  { stage: "resolved", afterMin: DAY + 300, by: "support", note: "Fix confirmed" },
  { stage: "closed", afterMin: 3 * DAY, by: "support", note: "Closed after no reply" },
  { stage: "reopened", afterMin: 4 * DAY, by: "reporter", note: "Issue came back" },
  { stage: "in-progress", afterMin: 4 * DAY + 180, by: "support", note: "Looking into it again" },
  { stage: "resolved", afterMin: 5 * DAY, by: "support", note: "Fixed and confirmed" },
];

/** "2h later", "1d 4h later" for the gap between two steps. */
function gapLabel(min: number): string {
  if (min < 60) return `${min}m later`;
  const d = Math.floor(min / DAY);
  const h = Math.floor((min % DAY) / 60);
  return [d ? `${d}d` : "", h ? `${h}h` : "", "later"].filter(Boolean).join(" ");
}

/** The Status tab: every step of the ticket from open to its latest state, from top to bottom, the first step at the top. */
function StatusTimeline({ ticket }: { ticket: TicketDetail }) {
  const t = useT();
  const start = Date.parse(ticket.createdAt) || 0;
  const steps = MOCK_STEPS.map((m, i) => ({ ...m, at: new Date(start + m.afterMin * 60_000).toISOString(), gap: i === 0 ? 0 : m.afterMin - MOCK_STEPS[i - 1].afterMin }));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-ink/10 pb-3">
      <p className="mb-1 flex flex-wrap items-center gap-2 text-[13.5px] font-bold text-ink">
        {t("support.tickets.statusHistory", "Status history")}
        <span className="font-normal text-ink-muted">{steps.length} {t("support.tickets.steps", "steps")}</span>
        <span className="rounded-full bg-[#FDF1D6] px-2 py-0.5 text-[11px] font-bold text-[#9A5B00]">{t("support.tickets.sampleData", "Sample data")}</span>
      </p>
      <p className="text-[12.5px] text-ink-muted">{t("support.tickets.statusMock", "A preview of the layout. The real status history will appear here once it is connected.")}</p>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-1 pb-4 pt-5">
      <ol>
        {steps.map((s, i) => {
          const meta = STAGE_META[s.stage];
          const Icon = meta.icon;
          const last = i === steps.length - 1;
          return (
            <li key={`${s.stage}-${i}`} className={cn("relative flex gap-4", !last && "pb-5")}>
              {/* The line down the middle of the icons. It stops at the last one. */}
              {!last && <span aria-hidden="true" className="absolute bottom-0 left-[24px] top-[50px] w-0.5 -translate-x-1/2 bg-[#CDE3D6]" />}
              <span className={cn("relative z-10 flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full ring-4 ring-[#f7faff]", meta.tone, last && "shadow-[0_0_0_3px_rgba(30,158,90,0.35)]")}>
                <Icon size={21} strokeWidth={2} aria-hidden="true" />
              </span>
              <div className={cn("min-w-0 flex-1 rounded-xl border bg-white px-3.5 py-3", last ? "border-[#1E9E5A]/50" : "border-ink/10")}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="flex items-center gap-2 text-[13.5px] font-bold text-ink">
                    {t(`support.tickets.stage.${s.stage}`, meta.label)}
                    {last && <span className="rounded-full bg-[#DFF4E8] px-2 py-0.5 text-[10.5px] font-bold text-[#1B7A47]">{t("support.tickets.current", "Latest")}</span>}
                  </p>
                  {s.gap > 0 && <span className="rounded-full bg-[#F1F6F3] px-2 py-0.5 text-[11px] font-semibold text-ink-muted">{gapLabel(s.gap)}</span>}
                </div>
                <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{s.note}</p>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[12px]">
                  <span className="font-semibold text-ink">{s.by === "support" ? t("support.tickets.supportTeam", "Support team") : ticket.reportedBy || "—"}</span>
                  <span className="text-ink-muted" aria-hidden="true">&bull;</span>
                  <span className="font-medium text-[#1B7A47]">{formatWhen(s.at)}</span>
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      </div>
    </div>
  );
}

/** One fact of the ticket in its own soft tile: a small icon and label on top, the value under them. */
function InfoTile({ icon: Icon, label, children, className }: { icon: LucideIcon; label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 rounded-xl border border-ink/10 bg-[#F4F8F6] px-3.5 py-3", className)}>
      <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-ink-muted">
        <Icon size={13} strokeWidth={2} aria-hidden="true" />
        {label}
      </p>
      <div className="flex min-h-[28px] items-center gap-2 text-[13.5px] font-semibold text-ink">{children}</div>
    </div>
  );
}

/** A file on the ticket as a tile, in the same look as the picture tiles of the New Ticket form. A picture shows its preview and opens
 *  full size; any other file shows its type and downloads. */
function AttachmentTile({ a, onView, onRemove }: { a: TicketAttachment; onView: (src: string, name: string) => void; onRemove?: () => void }) {
  const t = useT();
  const image = isImage(a);
  const [thumb, setThumb] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const ext = a.filename.includes(".") ? a.filename.split(".").pop()!.toUpperCase().slice(0, 5) : "FILE";

  // Pictures get their preview when the tile appears. A blob URL made here is released when the tile goes away.
  useEffect(() => {
    if (!image) return;
    let cancelled = false;
    let made: string | null = null;
    attachmentPreviewUrl(a.id)
      .then(({ url, revoke }) => {
        if (cancelled) {
          if (revoke) URL.revokeObjectURL(url);
          return;
        }
        if (revoke) made = url;
        setThumb(url);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [a.id, image]);

  const open = () => {
    setFailed(false);
    openAttachment(a.id, a.filename).catch(() => setFailed(true));
  };

  const overlayBtn = "inline-flex h-8 max-sm:h-10 items-center gap-1.5 rounded-lg bg-white/95 px-3 text-[12px] font-semibold text-[#1B7A47] shadow-sm transition-colors hover:bg-white";

  return (
    <li className="min-w-0">
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-ink/10 bg-[#F4F8F6]">
        {image && thumb ? (
          <button type="button" onClick={() => onView(thumb, a.filename)} aria-label={`${t("support.tickets.view", "View")} ${a.filename}`} className="block h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link or blob from storage */}
            <img src={thumb} alt={`${t("support.tickets.preview", "Preview of")} ${a.filename}`} className="h-full w-full object-cover object-top" />
          </button>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#1E9E5A]" aria-hidden="true">
            <FileText size={34} strokeWidth={1.6} />
            <span className="rounded-md bg-[#DFF4E8] px-2 py-0.5 text-[11px] font-bold text-[#1B7A47]">{ext}</span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent px-2 pb-2 pt-8">
          {image && thumb ? (
            <button type="button" onClick={() => onView(thumb, a.filename)} aria-label={`${t("support.tickets.view", "View")} ${a.filename}`} className={overlayBtn}>
              <Eye size={14} aria-hidden="true" />
              {t("support.tickets.view", "View")}
            </button>
          ) : (
            <button type="button" onClick={open} aria-label={`${t("support.tickets.open", "Open")} ${a.filename}`} className={overlayBtn}>
              <Download size={14} aria-hidden="true" />
              {t("support.tickets.open", "Open")}
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`${t("campaigns.customerSupport.attach.remove", "Remove file")}: ${a.filename}`}
              title={t("campaigns.customerSupport.attach.remove", "Remove file")}
              className="group inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/95 text-[#B42318] shadow-sm transition-colors hover:bg-[#FDECEA] max-sm:h-10 max-sm:w-10"
            >
              <AnimatedTrash size={15} />
            </button>
          )}
        </div>
      </div>
      <p className="mt-1.5 truncate text-[12.5px] font-semibold text-ink" title={a.filename}>{a.filename}</p>
      <p className="text-[11.5px] text-ink-muted">{ext} · {formatBytes(a.sizeBytes)}</p>
      {failed && <p className="mt-0.5 text-[11.5px] text-[#B42318]">{t("support.tickets.noLink", "The file could not be opened. Try again later.")}</p>}
    </li>
  );
}

/** A small file link under a chat bubble or a remark. */
function AttachmentChip({ a }: { a: TicketAttachment }) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setFailed(false);
        openAttachment(a.id, a.filename).catch(() => setFailed(true));
      }}
      className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-ink/5 px-2.5 py-1.5 max-sm:min-h-10 text-xs text-ink transition-colors hover:bg-ink/10"
      title={failed ? "Could not open this file. Try again." : a.filename}
    >
      <Download size={12} className="shrink-0" />
      <span className="truncate">{a.filename}</span>
      <span className="shrink-0 text-ink-muted">{failed ? "failed, retry" : formatBytes(a.sizeBytes)}</span>
    </button>
  );
}

/** One ticket in a side panel, opened from the View button. Tabs: ticket details (with the files, and Edit and Delete at the bottom), the live chat
 *  with the support team, the remarks (notes only your own team sees) and the activity timeline. Every change is saved on the server. */
export function TicketDrawer({
  id,
  detail,
  error,
  actor,
  onClose,
  onRetry,
  onChange,
  onDeleted,
}: {
  /** The ticket being opened, or null when the panel is closed. */
  id: string | null;
  detail: TicketDetail | null;
  error: string | null;
  actor: string;
  onClose: () => void;
  onRetry: () => void;
  /** Called with the fresh ticket after any successful change (the page refreshes its list from it). */
  onChange: (ticket: TicketDetail) => void;
  /** Called with the ticket id once it is deleted, so the page can close the panel and drop it from the list. */
  onDeleted: (id: string) => void;
}) {
  const t = useT();
  return (
    <Drawer open={!!id} onClose={onClose} title={detail && detail.id === id ? `${t("support.tickets.number", "Ticket Number")}: #${ticketCode(detail.number)}` : t("support.tickets.detail", "Ticket")} width="w-full sm:w-[620px]" roundClose>
      {id && !detail && !error && <PageLoader label={t("common.loading", "Loading…")} />}
      {id && error && !detail && (
        <div className="px-5 py-10 text-center">
          <p role="alert" className="text-[14px] font-semibold text-[#B42318]">{error}</p>
          <button type="button" onClick={onRetry} className="mt-3 h-10 rounded-xl border border-ink/15 bg-white px-4 text-[13.5px] font-semibold text-ink">{t("support.tickets.retry", "Try again")}</button>
        </div>
      )}
      {/* Keyed by ticket, so opening another ticket starts on Ticket Details with empty message boxes. */}
      {id && detail && detail.id === id && <TicketBody key={id} ticket={detail} actor={actor} onChange={onChange} onDeleted={onDeleted} />}
    </Drawer>
  );
}

function TicketBody({ ticket, actor, onChange, onDeleted }: { ticket: TicketDetail; actor: string; onChange: (ticket: TicketDetail) => void; onDeleted: (id: string) => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("details");
  const [chatDraft, setChatDraft] = useState("");
  const [remarkDraft, setRemarkDraft] = useState("");
  const [viewing, setViewing] = useState<{ src: string; name: string } | null>(null);
  // Edit mode: only the title, the description, the category and the pictures can be changed. Status and priority are not editable here.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ subject: string; description: string; category: TicketCategory }>({ subject: ticket.subject, description: ticket.description, category: ticket.category });
  // Files to add when Save is pressed, and ids of files to take off the ticket.
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  // Delete: the confirmation popup, whether the delete is running, and why it failed.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // One action runs at a time. The message of a failed save stays on screen until the next try.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  const chat = ticket.comments.filter((c) => !c.isInternalNote);
  const remarks = ticket.comments.filter((c) => c.isInternalNote);

  // Show the newest message when the chat opens and whenever one is added.
  useEffect(() => {
    if (tab === "chat") chatEnd.current?.scrollIntoView({ block: "end" });
  }, [tab, chat.length]);

  /** Runs a save. Returns true when it worked; on a failure the message shows under the tabs. */
  const run = async (work: () => Promise<TicketDetail>, fallback: string) => {
    setBusy(true);
    setProblem(null);
    try {
      onChange(await work());
      return true;
    } catch (e) {
      setProblem(extractErrorDetail(e) ?? fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const startEdit = () => {
    setProblem(null);
    setDraft({ subject: ticket.subject, description: ticket.description, category: ticket.category });
    setNewFiles([]);
    setRemovedIds([]);
    setEditing(true);
  };

  const cancelEdit = () => {
    setProblem(null);
    setNewFiles([]);
    setRemovedIds([]);
    setEditing(false);
  };

  /** Saves the edit in steps: the title, description and category together, then new pictures, then removed files. Each step shows on screen as soon as it
   *  works. A change the server does not keep is told to the person instead of being shown as saved, and the form stays open so nothing typed is lost. */
  const saveEdit = async () => {
    const subject = draft.subject.trim();
    const description = draft.description.trim();
    if (!subject) {
      setProblem(t("support.tickets.titleRequired", "The title can't be empty."));
      return;
    }
    setBusy(true);
    setProblem(null);
    const notes: string[] = [];
    try {
      const patch: Parameters<typeof updateTicket>[1] = {};
      if (subject !== ticket.subject) patch.subject = subject;
      if (description !== ticket.description) patch.description = description;
      if (draft.category !== ticket.category) patch.category = draft.category;
      if (Object.keys(patch).length > 0) {
        const updated = await updateTicket(ticket.id, { ...patch, updatedBy: actor });
        onChange(updated);
        // [TO CONFIRM] The admin API does not take a new title or description yet and ignores them, so check what came back.
        const kept: string[] = [];
        if (patch.subject !== undefined && updated.subject !== patch.subject) kept.push(t("support.tickets.ticketTitle", "Ticket Title"));
        if (patch.description !== undefined && updated.description !== patch.description) kept.push(t("support.tickets.description", "Description"));
        if (kept.length > 0) notes.push(`${t("support.tickets.edit.notKept", "The server doesn't accept changes to these yet, so they were not saved")}: ${kept.join(", ")}.`);
      }
      if (newFiles.length > 0) {
        onChange(await uploadAttachments(ticket.id, newFiles, { uploadedBy: actor }));
        setNewFiles([]);
      }
      if (removedIds.length > 0) {
        let unavailable = false;
        let failed = false;
        for (const id of removedIds) {
          try {
            await deleteAttachment(id);
          } catch (e) {
            failed = true;
            if (deleteUnavailable(e)) unavailable = true;
          }
        }
        // The fresh ticket still lists any file that was not removed, so it shows again.
        onChange(await getTicket(ticket.id));
        setRemovedIds([]);
        if (unavailable) notes.push(t("support.tickets.edit.removeUnavailable", "Removing files isn't available on the server yet, so they were kept."));
        else if (failed) notes.push(t("support.tickets.edit.removeFailed", "Some files could not be removed."));
      }
      if (notes.length > 0) setProblem(notes.join(" "));
      else setEditing(false);
    } catch (e) {
      setProblem(extractErrorDetail(e) ?? t("support.tickets.updateFailed", "Couldn't update the ticket."));
    } finally {
      setBusy(false);
    }
  };

  const confirmAndDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteTicket(ticket.id);
      onDeleted(ticket.id);
    } catch (e) {
      setDeleteError(
        deleteUnavailable(e)
          ? t("support.tickets.delete.unavailable", "Deleting tickets isn't available on the server yet, so this ticket was not deleted.")
          : (extractErrorDetail(e) ?? t("support.tickets.delete.failed", "Couldn't delete the ticket."))
      );
      setDeleting(false);
    }
  };

  /** Posts a message. A chat message goes to the support team; a remark stays with your own team. */
  const post = (body: string, isInternalNote: boolean) =>
    run(() => addComment(ticket.id, { body, isInternalNote, author: actor }), t("support.tickets.sendFailed", "Couldn't send that."));

  const sendChat = async () => {
    const text = chatDraft.trim();
    if (!text || busy) return;
    if (await post(text, false)) setChatDraft("");
  };

  const sendRemark = async () => {
    const text = remarkDraft.trim();
    if (!text || busy) return;
    if (await post(text, true)) setRemarkDraft("");
  };

  const tabs: { id: Tab; label: string; icon: LucideIcon; badge?: number }[] = [
    { id: "details", label: t("support.tickets.tab.details", "Ticket Details"), icon: FileText },
    { id: "status", label: t("support.tickets.tab.status", "Status"), icon: History },
    { id: "chat", label: t("support.tickets.tab.chat", "Live Chat"), icon: MessagesSquare, badge: chat.length },
    { id: "remarks", label: t("support.tickets.tab.remarks", "Remarks"), icon: NotebookText, badge: remarks.length },
  ];

  const inputCls = "border-ink/10 bg-white outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-[#1E9E5A] focus-visible:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]";
  const pickerTone = "border-ink/10 bg-white text-ink";

  const keptFiles = ticket.attachments.filter((a) => !removedIds.includes(a.id));
  const slotsLeft = Math.max(0, MAX_TICKET_FILES - keptFiles.length);

  const remarkCard = (c: TicketComment) => (
    <div key={c.id} className="flex gap-2.5">
      <Initials name={c.author || "?"} size={30} />
      <div className="min-w-0 flex-1 rounded-xl border border-ink/10 bg-white/80 px-3 py-2">
        <p className="text-[12.5px] font-semibold text-ink">{c.author} <span className="font-normal text-ink-muted">&bull; {formatWhen(c.createdAt)}</span></p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-[13.5px] text-ink">{c.body}</p>
        {c.attachments.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{c.attachments.map((a) => <AttachmentChip key={a.id} a={a} />)}</div>}
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div role="tablist" aria-label={t("support.tickets.detail", "Ticket")} className="scrollbar-none mx-5 mt-3 flex shrink-0 gap-4 overflow-x-auto overflow-y-hidden border-b border-ink/10">
        {tabs.map(({ id, label, icon: Icon, badge }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn("-mb-px flex items-center gap-2 whitespace-nowrap border-b-[3px] py-3 text-[13.5px] font-semibold transition-colors", tab === id ? "border-[#1E9E5A] text-[#1B7A47]" : "border-transparent text-ink-muted hover:text-ink")}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            {!!badge && <span className="rounded-full bg-[#DFF4E8] px-1.5 text-[11px] font-bold text-[#1B7A47]">{badge}</span>}
          </button>
        ))}
      </div>

      <div className={cn("min-h-0 flex-1", tab === "chat" ? "flex flex-col" : tab === "status" ? "flex flex-col px-5 pt-4" : "scrollbar-thin overflow-y-auto px-5 py-4")}>
        {tab === "details" && (
          <div className="flex flex-col gap-5">
            {/* Row 1 is the state of the ticket (status, priority, category); row 2 is who raised it and when. In Edit mode only the category becomes a picker. */}
            <div className="grid grid-cols-6 gap-3">
              <InfoTile icon={CircleDot} label={t("support.tickets.status", "Status")} className="col-span-6 sm:col-span-2">
                <TicketStatusPill status={ticket.status} />
              </InfoTile>
              <InfoTile icon={Flag} label={t("support.tickets.priority", "Priority")} className="col-span-3 sm:col-span-2">
                <TicketPriorityPill priority={ticket.priority} />
              </InfoTile>
              <InfoTile icon={Tag} label={t("support.tickets.category", "Category")} className={cn("sm:col-span-2", editing ? "col-span-6" : "col-span-3")}>
                {editing ? (
                  <FilterSelect label={t("support.tickets.category", "Category")} value={draft.category} onChange={(v) => setDraft((d) => ({ ...d, category: v as TicketCategory }))} options={CATEGORIES.map((c) => ({ value: c, label: categoryLabel[c] }))} toneClass={pickerTone} fixedWidth="w-full" rootClassName="w-full" />
                ) : (
                  <TicketCategoryPill category={ticket.category} />
                )}
              </InfoTile>
              <InfoTile icon={User} label={t("support.tickets.reportedBy", "Reported by")} className="col-span-6 sm:col-span-3">
                <Initials name={ticket.reportedBy || "?"} size={26} />
                <span className="truncate" title={ticket.reportedBy}>{ticket.reportedBy || "—"}</span>
              </InfoTile>
              <InfoTile icon={Calendar} label={t("support.tickets.raised", "Raised")} className="col-span-6 sm:col-span-3">
                <span className="truncate" title={formatWhen(ticket.createdAt)}>{formatWhen(ticket.createdAt)}</span>
              </InfoTile>
            </div>

            <div>
              <h4 className="mb-2 text-[14px] font-bold text-ink">{t("support.tickets.ticketTitle", "Ticket Title")}</h4>
              {editing ? (
                <input
                  value={draft.subject}
                  maxLength={200}
                  onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                  aria-label={t("support.tickets.ticketTitle", "Ticket Title")}
                  className={cn("h-11 w-full rounded-xl border px-3.5 text-[14px] font-semibold text-ink", inputCls)}
                />
              ) : (
                <p className="break-words rounded-xl border border-ink/10 bg-[#F4F8F6] px-3.5 py-3 text-[14px] font-semibold text-ink">{ticket.subject}</p>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-[14px] font-bold text-ink">{t("support.tickets.description", "Description")}</h4>
              {editing ? (
                <textarea
                  value={draft.description}
                  maxLength={10000}
                  rows={7}
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                  aria-label={t("support.tickets.description", "Description")}
                  className={cn("scrollbar-thin min-h-[170px] max-h-[320px] w-full resize-y rounded-xl border p-4 text-[14px] leading-relaxed text-ink", inputCls)}
                />
              ) : (
                // A roomy box: tall enough for a few paragraphs, and it scrolls inside when the text is longer.
                <div className="scrollbar-thin max-h-[300px] min-h-[150px] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-ink/10 bg-[#F4F8F6] p-4 text-[14px] leading-relaxed text-ink">
                  {ticket.description || <span className="text-ink-muted">{t("support.tickets.noDescription", "No description.")}</span>}
                </div>
              )}
            </div>

            {(ticket.relatedCallId || ticket.relatedAgentId) && (
              <div>
                <h4 className="mb-2 text-[14px] font-bold text-ink">{t("support.tickets.related", "Related")}</h4>
                <div className="flex flex-col gap-2">
                  {ticket.relatedCallId && (
                    <Link href={`/calls?call=${ticket.relatedCallId}`} className="flex items-center justify-between rounded-xl border border-ink/10 bg-[#F4F8F6] px-3.5 py-2.5 text-[13.5px] transition-colors hover:border-[#1E9E5A]/50">
                      <span className="text-ink">{t("support.tickets.linkedCall", "Linked call")}</span>
                      <span className="text-xs font-semibold text-[#1B7A47]">{t("support.tickets.viewInCallHistory", "View in Call History ↗")}</span>
                    </Link>
                  )}
                  {ticket.relatedAgentId && (
                    <Link href={`/agent-studio/agents/${ticket.relatedAgentId}`} className="flex items-center justify-between rounded-xl border border-ink/10 bg-[#F4F8F6] px-3.5 py-2.5 text-[13.5px] transition-colors hover:border-[#1E9E5A]/50">
                      <span className="text-ink">{t("support.tickets.linkedAgent", "Linked agent")}</span>
                      <span className="text-xs font-semibold text-[#1B7A47]">{t("support.tickets.viewInAgentStudio", "View in Agent Studio ↗")}</span>
                    </Link>
                  )}
                </div>
              </div>
            )}

            <div>
              <h4 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-ink">
                {t("support.tickets.attachment", "Attachments")}
                {keptFiles.length > 0 && <span className="rounded-full bg-[#DFF4E8] px-2 text-[11.5px] font-bold text-[#1B7A47]">{keptFiles.length}</span>}
              </h4>
              {keptFiles.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-dashed border-ink/20 bg-white/60 px-4 py-5 text-ink-muted">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F1F6F3]" aria-hidden="true">
                    <Paperclip size={18} />
                  </span>
                  <p className="text-[13.5px]">{t("support.tickets.noAttachment", "No attachments on this ticket.")}</p>
                </div>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {keptFiles.map((a) => (
                    <AttachmentTile key={a.id} a={a} onView={(src, name) => setViewing({ src, name })} onRemove={editing ? () => setRemovedIds((ids) => [...ids, a.id]) : undefined} />
                  ))}
                </ul>
              )}
              {/* Adding pictures: only while editing, and only while the ticket has room for more. */}
              {editing && (
                <div className="mt-3">
                  {slotsLeft > 0 ? (
                    <AttachmentPicker files={newFiles} onChange={setNewFiles} imagesOnly maxFiles={slotsLeft} usedBytes={keptFiles.reduce((sum, a) => sum + a.sizeBytes, 0)} />
                  ) : (
                    <p className="rounded-xl bg-[#F4F8F6] px-3.5 py-2.5 text-[12.5px] text-ink-muted">{t("support.tickets.edit.fileLimit", "A ticket can hold 8 files. Remove one to add another.")}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "chat" && (
          // A chat in the app's own colours: a plain header, a soft grey wall, brand green for your team and white bubbles for the support team.
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-3 border-b border-ink/10 bg-white/90 px-5 py-3">
              <Initials name="Support" size={38} />
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-semibold leading-tight text-ink">{t("support.tickets.supportTeam", "Support team")}</p>
                <p className="truncate text-[12px] leading-tight text-ink-muted">{t("support.tickets.chatNote", "Replies from the support team appear here.")}</p>
              </div>
            </div>
            <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto bg-[#F1F6F3] px-5 py-4">
              {chat.length === 0 && <p className="m-auto text-[13.5px] text-ink-muted">{t("support.tickets.noChat", "No messages yet.")}</p>}
              {chat.map((m, i) => {
                const support = m.senderType === "support";
                const prevSame = i > 0 && (chat[i - 1].senderType === "support") === support;
                return (
                  <div key={m.id} className={cn("flex shrink-0", support ? "justify-start" : "justify-end", !prevSame && i > 0 && "mt-1.5")}>
                    <div className={cn("max-w-[80%] rounded-2xl px-3.5 pb-1.5 pt-2", support ? "rounded-bl-md border border-ink/10 bg-white text-ink" : "rounded-br-md bg-[#1E9E5A] text-white")}>
                      {!prevSame && (
                        <p className={cn("mb-0.5 text-[11.5px] font-semibold", support ? "text-[#1B7A47]" : "text-white/85")}>
                          {support ? t("support.tickets.supportTeam", "Support team") : m.author}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap break-words text-[13.5px] leading-snug">{m.body}</p>
                      {m.attachments.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{m.attachments.map((a) => <AttachmentChip key={a.id} a={a} />)}</div>}
                      <p className={cn("mt-1 flex items-center justify-end gap-1 text-[11px] leading-none", support ? "text-ink-muted" : "text-white/80")}>{formatClock(m.createdAt)}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEnd} />
            </div>
          </div>
        )}

        {tab === "remarks" && (
          <div className="flex flex-col gap-3">
            <p className="text-[12.5px] text-ink-muted">{t("support.tickets.remarksNote", "Remarks are for your own team. The support team cannot see them.")}</p>
            {remarks.length === 0 && <p className="text-[13.5px] text-ink-muted">{t("support.tickets.noRemarks", "No remarks yet.")}</p>}
            {remarks.map(remarkCard)}
          </div>
        )}

        {tab === "status" && <StatusTimeline ticket={ticket} />}
      </div>

      {problem && <p role="alert" className="shrink-0 border-t border-[#F3C6C2] bg-[#FDECEA] px-5 py-2 text-[12.5px] font-semibold text-[#B42318]">{problem}</p>}

      {/* The bottom bar follows the tab: Edit and Delete on Ticket Details (Cancel and Save while editing), the message box on Live Chat, the note box on Remarks.
          Only someone with Edit on this page sees it; a View-only person can read everything. */}
      <EditOnly sub={SUB}>
        {tab === "details" && (
          <div className="sticky bottom-0 flex shrink-0 items-center gap-3 border-t border-ink/10 bg-[#f7faff]/95 px-5 py-4">
            {editing ? (
              <>
                <button type="button" onClick={cancelEdit} disabled={busy} className="h-11 flex-1 rounded-xl border border-ink/15 bg-white text-[13.5px] font-semibold text-ink transition-colors hover:bg-[#F4F8F6] disabled:opacity-50">
                  {t("common.cancel", "Cancel")}
                </button>
                <button type="button" onClick={() => void saveEdit()} disabled={busy || !draft.subject.trim()} className="h-11 flex-1 rounded-xl bg-[#1E9E5A] text-[13.5px] font-semibold text-white transition-opacity hover:brightness-105 disabled:opacity-60">
                  {busy ? t("support.tickets.saving", "Saving…") : t("support.tickets.saveChanges", "Save changes")}
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={startEdit} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[#1E9E5A]/40 bg-white text-[13.5px] font-semibold text-[#1B7A47] transition-colors hover:bg-[#DFF4E8]">
                  <Pencil size={16} aria-hidden="true" />
                  {t("support.tickets.edit", "Edit")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmDelete(true);
                  }}
                  className="group flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[#E5484D]/40 bg-white text-[13.5px] font-semibold text-[#B42318] transition-colors hover:bg-[#FDECEA]"
                >
                  <AnimatedTrash size={17} />
                  {t("support.tickets.delete.button", "Delete")}
                </button>
              </>
            )}
          </div>
        )}

        {tab === "chat" && (
          <div className="sticky bottom-0 flex shrink-0 flex-col gap-2 border-t border-ink/10 bg-[#f7faff]/95 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <input
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                maxLength={4000}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void sendChat();
                  }
                }}
                aria-label={t("support.tickets.typeMessage", "Type a message")}
                placeholder={t("support.tickets.typeMessage", "Type a message")}
                className={cn("h-11 min-w-0 flex-1 rounded-xl border px-3.5 text-[14px] text-ink", inputCls)}
              />
              <button type="button" onClick={() => void sendChat()} disabled={!chatDraft.trim() || busy} aria-label={t("support.tickets.sendMessage", "Send message")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E9E5A] text-white transition-opacity disabled:opacity-40">
                <Send size={18} />
              </button>
            </div>
          </div>
        )}

        {tab === "remarks" && (
          <div className="sticky bottom-0 flex shrink-0 items-stretch gap-2 border-t border-ink/10 bg-[#f7faff]/95 px-5 py-4">
            <textarea
              value={remarkDraft}
              onChange={(e) => setRemarkDraft(e.target.value)}
              rows={2}
              maxLength={2000}
              aria-label={t("support.tickets.writeRemark", "Write a remark")}
              placeholder={t("support.tickets.writeRemark", "Write a remark")}
              className={cn("min-h-[56px] flex-1 resize-none rounded-xl border px-3 py-2 text-[13.5px] text-ink", inputCls)}
            />
            <button type="button" onClick={() => void sendRemark()} disabled={!remarkDraft.trim() || busy} aria-label={t("support.tickets.postRemark", "Post remark")} className="flex w-14 shrink-0 items-center justify-center rounded-xl bg-[#1E9E5A] text-white transition-opacity disabled:opacity-40">
              <Send size={19} />
            </button>
          </div>
        )}
      </EditOnly>

      {viewing && <ImageViewer src={viewing.src} name={viewing.name} onClose={() => setViewing(null)} />}
      {confirmDelete && (
        <DeleteTicketDialog
          code={ticketCode(ticket.number)}
          subject={ticket.subject}
          busy={deleting}
          error={deleteError}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void confirmAndDelete()}
        />
      )}
    </div>
  );
}

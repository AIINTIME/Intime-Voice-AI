"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Contact as ContactIcon,
  Filter,
  Pencil,
  Search,
  Trash2,
  UploadCloud,
  UserPlus,
  X,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { GlassMultiSelect, headerButtonCls, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { DialogFooter, GlassDialog, glassButtonCls, rowIconButtonCls } from "@/features/telephony/components/telephony-ui";
import { ImportCsvModal } from "@/features/calls/components/import-csv-modal";
import { AddContactModal } from "@/features/calls/components/add-contact-modal";
import { ScheduleCallsModal } from "@/features/calls/components/schedule-calls-modal";
import { ContactDetailDrawer } from "@/features/calls/components/contact-detail-drawer";
import { ContactRecycleBin } from "@/features/calls/components/contact-recycle-bin";
import { avatarTone, tagTone } from "@/features/calls/lib/tones";
import { fmtDateTime } from "@mock/calls/calls";
import { listContacts, deleteContact, type Contact } from "@/features/calls/api/contacts";
import { RecycleBinNotice, usePreloadRecycleBinNotice } from "@/features/settings/components/recycle-bin/recycle-bin-notice";
import { PageLoader } from "@/components/ui/loader";
import { useT } from "@/lib/i18n/language-provider";
import { useAccess } from "@/lib/auth/use-access";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;
const LETTERS = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function letterOf(name: string) {
  const c = name.trim().charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

const byName = (a: Contact, b: Contact) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/** The API caps page size at 100, so walk every page to get the whole list. */
async function fetchAllContacts(): Promise<Contact[]> {
  const first = await listContacts({ page: 1, pageSize: 100 });
  const all = [...first.contacts];
  for (let page = 2; all.length < first.total && page <= Math.ceil(first.total / 100); page++) {
    all.push(...(await listContacts({ page, pageSize: 100 })).contacts);
  }
  return all;
}

export default function ContactsPage() {
  usePreloadRecycleBinNotice();
  const t = useT();
  const { canEdit } = useAccess();
  const canEditContacts = canEdit("contacts.main");
  // Schedule Calls posts to the scheduled-calls route, so it needs Edit on both sub-pages. Row selection only exists for it.
  const canSchedule = canEditContacts && canEdit("call_history.bulk_and_scheduled");
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [activeContact, setActiveContact] = useState<Contact | null>(null);
  const [editContact, setEditContact] = useState<Contact | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showBin, setShowBin] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Results are tagged with the refresh they belong to, so "loading" is just "no answer for this key yet".
  const [result, setResult] = useState<{ key: number; contacts: Contact[]; error: string | null } | null>(null);
  const loading = result?.key !== refreshKey;
  const contacts = useMemo(() => result?.contacts ?? [], [result]);

  useEffect(() => {
    let cancelled = false;
    fetchAllContacts()
      .then((list) => !cancelled && setResult({ key: refreshKey, contacts: list, error: null }))
      .catch((err) => !cancelled && setResult({ key: refreshKey, contacts: [], error: err instanceof Error ? err.message : "Failed to load contacts" }));
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const allTags = useMemo(() => Array.from(new Set(contacts.flatMap((c) => c.tags))).sort((a, b) => a.localeCompare(b)), [contacts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return contacts.filter((c) => {
      if (tagFilter.length && !c.tags.some((tag) => tagFilter.includes(tag))) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (digits.length > 0 && c.phone.replace(/\D/g, "").includes(digits))
      );
    });
  }, [contacts, search, tagFilter]);

  // Always A–Z by name; the group headings and the letter rail rely on that order.
  const sorted = useMemo(() => [...filtered].sort(byName), [filtered]);

  // The stored page belongs to the search/tag/data set it was chosen under; when any of those
  // change we fall back to page 1 without an effect.
  const filterSig = JSON.stringify([search, tagFilter, refreshKey]);
  const [pageState, setPageState] = useState({ sig: filterSig, page: 1 });
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(pageState.sig === filterSig ? pageState.page : 1, pageCount);
  const goToPage = (next: number) => setPageState({ sig: filterSig, page: Math.min(Math.max(1, next), pageCount) });
  const pageItems = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // Alphabet rail: jump to the page where a letter's contacts start (always in A–Z name order).
  const letterPages = useMemo(() => {
    const map = new Map<string, number>();
    sorted.forEach((c, i) => {
      const l = letterOf(c.name);
      if (!map.has(l)) map.set(l, Math.floor(i / PAGE_SIZE) + 1);
    });
    return map;
  }, [sorted]);

  const activeLetter = pageItems[0] ? letterOf(pageItems[0].name) : null;

  function jumpToLetter(letter: string) {
    const page = letterPages.get(letter);
    if (!page) return;
    setPageState({ sig: filterSig, page });
  }

  const allChecked = pageItems.length > 0 && pageItems.every((c) => selectedIds.includes(c.id));
  const toggleAllOnPage = () =>
    setSelectedIds((prev) =>
      allChecked ? prev.filter((id) => !pageItems.some((c) => c.id === id)) : Array.from(new Set([...prev, ...pageItems.map((c) => c.id)]))
    );
  const toggleOne = (id: string) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteContact(deleteTarget.id);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
      setRefreshKey((k) => k + 1);
    } finally {
      setDeleting(false);
    }
  };

  function pageNumbersToShow(): (number | "...")[] {
    const nums: number[] = [];
    const add = (n: number) => {
      if (!nums.includes(n)) nums.push(n);
    };
    add(1);
    for (let n = currentPage - 1; n <= currentPage + 1; n++) {
      if (n > 1 && n < pageCount) add(n);
    }
    if (pageCount > 1) add(pageCount);
    const withGaps: (number | "...")[] = [];
    let prev = 0;
    for (const n of nums) {
      if (prev && n - prev > 1) withGaps.push("...");
      withGaps.push(n);
      prev = n;
    }
    return withGaps;
  }

  const cols = "44px minmax(0,2fr) minmax(0,1.4fr) minmax(0,1.7fr) minmax(0,1.4fr) 96px";
  return (
    <div className="flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto">
      <TopBar
        title={t("calls.contacts.title", "Contacts")}
        subtitle={t("calls.contacts.subtitle", "Manage your contacts and view their call history.")}
        icon={<ContactIcon size={24} />}
        actions={
          canEditContacts ? (
            <>
              <button
                type="button"
                onClick={() => setShowBin((v) => !v)}
                aria-pressed={showBin}
                aria-label={t("calls.contacts.bin.title", "Recycle bin")}
                title={t("calls.contacts.bin.title", "Recycle bin")}
                className={cn(headerButtonCls, "h-11 px-4 text-[13.5px]", showBin && "border-accent-violet-500 bg-accent-violet-500/10 text-accent-violet-600")}
              >
                <Trash2 size={16} /> {t("calls.contacts.bin.title", "Recycle bin")}
              </button>
              <button type="button" onClick={() => setImportOpen(true)} className={cn(headerButtonCls, "h-11 px-4 text-[13.5px]")}>
                <UploadCloud size={16} /> {t("calls.contacts.importCsv", "Import CSV")}
              </button>
              <button type="button" onClick={() => setAddContactOpen(true)} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px]")}>
                <UserPlus size={16} /> {t("calls.contacts.addContact", "Add Contact")}
              </button>
            </>
          ) : undefined
        }
      />

      <div className="flex min-h-0 flex-1 gap-4 p-4 max-lg:flex-none max-sm:p-3">
        <section className="glass-card flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 max-sm:gap-3 max-sm:p-3">
          {showBin ? (
            <ContactRecycleBin
              onClose={() => {
                setShowBin(false);
                setRefreshKey((k) => k + 1); // a restore in the bin may have changed the active list behind it
              }}
            />
          ) : (
          <>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <label className="glass-pill flex h-11 min-w-[240px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow max-sm:min-w-0 max-sm:basis-full focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
              <Search size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("calls.contacts.searchPlaceholder", "Search contacts by name or phone...")}
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
              />
            </label>
            <GlassMultiSelect
              icon={Filter}
              className="w-[170px] max-sm:w-full"
              label={t("calls.contacts.filters.tags", "Tags")}
              allLabel={t("calls.contacts.allTags", "All Tags")}
              selected={tagFilter}
              options={allTags}
              onToggle={(v) => setTagFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
              onClear={() => setTagFilter([])}
            />
          </div>

          {canSchedule && selectedIds.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-[14px] border border-accent-violet-500/25 bg-accent-violet-500/10 px-4 py-2.5">
              <span className="text-[13.5px] font-semibold text-accent-violet-600">
                {selectedIds.length} {t("calls.contacts.selected", "selected")}
              </span>
              <button type="button" onClick={() => setScheduleOpen(true)} className={cn(glassButtonCls, "h-9 px-3.5 text-[13px] max-sm:h-10")}>
                <CalendarClock size={14} /> {t("calls.contacts.scheduleCalls", "Schedule Calls")}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="ml-auto flex h-9 items-center gap-1.5 rounded-[11px] px-3 text-[13px] font-medium text-ink-muted transition-colors hover:bg-white/70 max-sm:h-10"
              >
                <X size={14} /> {t("calls.contacts.clearSelection", "Clear")}
              </button>
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-white bg-white/45 max-lg:min-h-[220px]">
            {loading ? (
              <PageLoader label={t("common.loading", "Loading…")} />
            ) : result?.error ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                <p className="font-medium text-status-danger-text">{t("common.loadFailed", "Couldn't load contacts")}</p>
                <p className="text-xs text-ink-muted">{result.error}</p>
              </div>
            ) : sorted.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                <UserPlus className="text-ink-muted" size={28} />
                <p className="font-medium text-ink">
                  {contacts.length === 0 ? t("calls.contacts.noContacts", "No contacts yet — add one or import a CSV.") : t("calls.contacts.emptyState", "No contacts match these filters")}
                </p>
              </div>
            ) : (
              <>
                <div
                  className="flex shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-4 py-1 text-[12.5px] font-bold text-[#345746] md:grid md:py-3 md:[grid-template-columns:var(--contacts-cols)]"
                  style={{ "--contacts-cols": cols } as React.CSSProperties}
                >
                  {canSchedule ? (
                    <label className="flex h-10 w-8 shrink-0 items-center justify-center md:contents">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={toggleAllOnPage}
                        aria-label={t("calls.contacts.selectAll", "Select all on this page")}
                        className="h-4 w-4 rounded accent-accent-blue-500 max-md:h-5 max-md:w-5"
                      />
                    </label>
                  ) : (
                    <span className="max-md:hidden" />
                  )}
                  <span className="pl-[52px] max-md:pl-0">{t("calls.contacts.columns.name", "Name")}</span>
                  <span className="max-md:hidden">{t("calls.contacts.columns.phone", "Phone")}</span>
                  <span className="max-md:hidden">{t("calls.contacts.columns.tags", "Tags")}</span>
                  <span className="max-md:hidden">{t("calls.contacts.columns.lastCall", "Last Call")}</span>
                  <span className="max-md:hidden" />
                </div>

                <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
                  {pageItems.map((c, i) => {
                    const letter = letterOf(c.name);
                    const showHeading = (i === 0 || letterOf(pageItems[i - 1].name) !== letter);
                    return (
                      <div key={c.id}>
                        {showHeading && (
                          <div className="border-b border-accent-violet-500/[0.07] bg-accent-violet-500/[0.05] px-4 py-2 text-[14px] font-bold text-ink">
                            {letter}
                          </div>
                        )}
                        <div
                          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-accent-violet-500/[0.07] px-4 py-2.5 transition-colors hover:bg-white/55 md:grid md:gap-3 md:py-3 md:[grid-template-columns:var(--contacts-cols)]"
                          style={{ "--contacts-cols": cols } as React.CSSProperties}
                        >
                          {canSchedule ? (
                            <label className="flex h-10 w-8 shrink-0 items-center justify-center md:contents">
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(c.id)}
                                onChange={() => toggleOne(c.id)}
                                aria-label={`${t("calls.contacts.select", "Select")} ${c.name}`}
                                className="h-4 w-4 rounded accent-accent-blue-500 max-md:h-5 max-md:w-5"
                              />
                            </label>
                          ) : (
                            <span className="max-md:hidden" />
                          )}
                          <button type="button" onClick={() => setActiveContact(c)} className={cn("flex min-w-0 items-center gap-3 text-left max-md:min-h-11 max-md:flex-1", canSchedule ? "max-md:basis-[calc(100%-2.75rem)]" : "max-md:basis-full")}>
                            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-bold max-sm:h-9 max-sm:w-9", avatarTone(c.name))}>{initials(c.name)}</span>
                            <span className="min-w-0 truncate text-[14px] font-bold text-ink max-md:overflow-visible max-md:whitespace-normal max-md:break-words" title={c.name}>
                              {c.name}
                            </span>
                          </button>
                          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 max-md:order-1 max-md:max-w-[calc(100%-6.75rem)] md:contents">
                          <span className="truncate text-[13.5px] text-ink-muted">{c.phone}</span>
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-md:order-last max-md:basis-full">
                            {c.tags.slice(0, 2).map((tag) => (
                              <span key={tag} className={cn("max-w-[120px] truncate rounded-full border px-3 py-1 text-[12px] font-semibold", tagTone(tag))} title={tag}>
                                {tag}
                              </span>
                            ))}
                            {c.tags.length > 2 && (
                              <span className="text-[12px] font-semibold text-ink-muted" title={c.tags.slice(2).join(", ")}>
                                +{c.tags.length - 2}
                              </span>
                            )}
                          </div>
                          <span className="truncate text-[13.5px] text-ink-muted">{c.lastCallAt ? fmtDateTime(c.lastCallAt) : "—"}</span>
                          </div>
                          <div className="flex items-center justify-end gap-2 max-md:order-2 max-md:ml-auto max-sm:gap-1.5">
                            {canEditContacts && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditContact(c)}
                                  aria-label={t("common.edit", "Edit")}
                                  title={t("common.edit", "Edit")}
                                  className={cn(rowIconButtonCls, "border-accent-violet-500/25 bg-accent-violet-500/10 text-accent-violet-600 hover:bg-accent-violet-500/20 max-md:h-10 max-md:w-10")}
                                >
                                  <Pencil size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(c)}
                                  aria-label={t("common.delete", "Delete")}
                                  title={t("common.delete", "Delete")}
                                  className={cn(rowIconButtonCls, "max-md:h-10 max-md:w-10 border-[#ef4444]/55 bg-[#ef4444]/10 text-[#dc2626] hover:border-white/50 hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] hover:text-white hover:shadow-[0_8px_18px_rgba(239,68,68,0.32)]")}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-accent-violet-500/10 px-4 py-3 text-[13px] max-sm:justify-center">
                  <p className="text-ink-muted max-sm:w-full max-sm:text-center">
                    {t("calls.contacts.showing", "Showing")} {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, sorted.length)} {t("calls.contacts.of", "of")} {sorted.length}{" "}
                    {t("calls.contacts.contactsLower", "contacts")}
                  </p>
                  <div className="flex items-center gap-1.5 max-sm:flex-wrap max-sm:justify-center">
                    <button
                      type="button"
                      onClick={() => goToPage(currentPage - 1)}
                      disabled={currentPage === 1}
                      aria-label={t("common.previous", "Previous page")}
                      className="flex h-9 w-9 items-center justify-center rounded-[11px] text-ink-muted transition-colors hover:bg-white/70 disabled:opacity-40 max-sm:h-10 max-sm:w-10"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    {pageNumbersToShow().map((n, i) =>
                      n === "..." ? (
                        <span key={`gap-${i}`} className="px-1 text-ink-muted">
                          …
                        </span>
                      ) : (
                        <button
                          key={n}
                          type="button"
                          onClick={() => goToPage(n)}
                          aria-current={n === currentPage ? "page" : undefined}
                          className={cn(
                            "flex h-9 min-w-9 items-center justify-center rounded-[11px] px-2 text-[13.5px] font-semibold transition-colors max-sm:h-10 max-sm:min-w-10",
                            n === currentPage
                              ? "border-white/35 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(41,123,85,0.3)]"
                              : "text-ink-muted hover:bg-white/70"
                          )}
                        >
                          {n}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => goToPage(currentPage + 1)}
                      disabled={currentPage === pageCount}
                      aria-label={t("common.next", "Next page")}
                      className="flex h-9 w-9 items-center justify-center rounded-[11px] text-ink-muted transition-colors hover:bg-white/70 disabled:opacity-40 max-sm:h-10 max-sm:w-10"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
          </>
          )}
        </section>

        {/* ---- A–Z index ---- */}
        {!showBin && (
        <nav aria-label={t("calls.contacts.alphabetIndex", "Jump to letter")} className="glass-card flex w-[52px] shrink-0 flex-col items-center justify-center gap-0.5 py-3 max-lg:hidden">
          {LETTERS.map((l) => {
            const enabled = letterPages.has(l);
            const active = activeLetter === l;
            return (
              <button
                key={l}
                type="button"
                disabled={!enabled}
                onClick={() => jumpToLetter(l)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex h-[22px] w-[22px] items-center justify-center rounded-full text-[11.5px] font-semibold transition-colors",
                  active
                    ? "bg-gradient-accent text-white shadow-[0_4px_10px_rgba(41,123,85,0.35)]"
                    : enabled
                      ? "text-[#345746] hover:bg-accent-violet-500/10"
                      : "text-ink-muted/40"
                )}
              >
                {l}
              </button>
            );
          })}
        </nav>
        )}
      </div>

      <ImportCsvModal open={importOpen} onClose={() => setImportOpen(false)} />
      <AddContactModal open={addContactOpen} onClose={() => setAddContactOpen(false)} onSaved={() => setRefreshKey((k) => k + 1)} />
      <AddContactModal open={!!editContact} onClose={() => setEditContact(null)} onSaved={() => setRefreshKey((k) => k + 1)} contact={editContact} />
      <ScheduleCallsModal open={scheduleOpen} onClose={() => setScheduleOpen(false)} contactIds={selectedIds} onScheduled={() => setRefreshKey((k) => k + 1)} />
      <ContactDetailDrawer contact={activeContact} onClose={() => setActiveContact(null)} />

      <GlassDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        icon={Trash2}
        width="max-w-[460px]"
        title={t("calls.contacts.deleteTitle", "Delete Contact")}
        subtitle={deleteTarget?.phone}
        footer={<DialogFooter danger onCancel={() => setDeleteTarget(null)} onConfirm={confirmDelete} saving={deleting} confirmLabel={t("common.delete", "Delete")} />}
      >
        <p className="text-[14px] text-ink">
          {t("calls.contacts.deleteConfirm", "Delete {name}?").replace("{name}", deleteTarget?.name ?? "")}
        </p>
        <RecycleBinNotice kind="contact" />
      </GlassDialog>
    </div>
  );
}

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
import { avatarTone, tagTone } from "@/features/calls/lib/tones";
import { fmtDateTime } from "@/features/calls/data/calls";
import { listContacts, deleteContact, type Contact } from "@/features/calls/api/contacts";
import { PageLoader } from "@/components/ui/loader";
import { useT } from "@/lib/i18n/language-provider";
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
  const t = useT();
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
    <>
      <TopBar
        title={t("calls.contacts.title", "Contacts")}
        subtitle={t("calls.contacts.subtitle", "Manage your contacts and view their call history.")}
        icon={<ContactIcon size={24} />}
        actions={
          <>
            <button type="button" onClick={() => setImportOpen(true)} className={cn(headerButtonCls, "h-11 px-4 text-[13.5px]")}>
              <UploadCloud size={16} /> {t("calls.contacts.importCsv", "Import CSV")}
            </button>
            <button type="button" onClick={() => setAddContactOpen(true)} className={cn(headerPrimaryButtonCls, "h-11 px-5 text-[13.5px]")}>
              <UserPlus size={16} /> {t("calls.contacts.addContact", "Add Contact")}
            </button>
          </>
        }
      />

      <div className="flex min-h-0 flex-1 gap-4 p-4">
        <section className="glass-card flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4">
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <label className="glass-pill flex h-11 min-w-[240px] flex-1 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(37,99,235,0.1)] dark:text-ink-dark-muted">
              <Search size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("calls.contacts.searchPlaceholder", "Search contacts by name or phone...")}
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted dark:text-ink-dark dark:placeholder:text-ink-dark-muted"
              />
            </label>
            <GlassMultiSelect
              icon={Filter}
              className="w-[170px]"
              label={t("calls.contacts.filters.tags", "Tags")}
              allLabel={t("calls.contacts.allTags", "All Tags")}
              selected={tagFilter}
              options={allTags}
              onToggle={(v) => setTagFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
              onClear={() => setTagFilter([])}
            />
          </div>

          {selectedIds.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-[14px] border border-accent-violet-500/25 bg-accent-violet-500/10 px-4 py-2.5">
              <span className="text-[13.5px] font-semibold text-accent-violet-600 dark:text-accent-violet-300">
                {selectedIds.length} {t("calls.contacts.selected", "selected")}
              </span>
              <button type="button" onClick={() => setScheduleOpen(true)} className={cn(glassButtonCls, "h-9 px-3.5 text-[13px]")}>
                <CalendarClock size={14} /> {t("calls.contacts.scheduleCalls", "Schedule Calls")}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="ml-auto flex h-9 items-center gap-1.5 rounded-[11px] px-3 text-[13px] font-medium text-ink-muted transition-colors hover:bg-white/70 dark:text-ink-dark-muted dark:hover:bg-white/10"
              >
                <X size={14} /> {t("calls.contacts.clearSelection", "Clear")}
              </button>
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-white bg-white/45 dark:border-white/10 dark:bg-white/[0.03]">
            {loading ? (
              <PageLoader label={t("common.loading", "Loading…")} />
            ) : result?.error ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                <p className="font-medium text-status-danger-text dark:text-status-danger">{t("common.loadFailed", "Couldn't load contacts")}</p>
                <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{result.error}</p>
              </div>
            ) : sorted.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                <UserPlus className="text-ink-muted dark:text-ink-dark-muted" size={28} />
                <p className="font-medium text-ink dark:text-ink-dark">
                  {contacts.length === 0 ? t("calls.contacts.noContacts", "No contacts yet — add one or import a CSV.") : t("calls.contacts.emptyState", "No contacts match these filters")}
                </p>
              </div>
            ) : (
              <>
                <div
                  className="grid shrink-0 items-center gap-3 border-b border-accent-violet-500/10 px-4 py-3 text-[12.5px] font-bold text-[#34507c] dark:border-white/10 dark:text-ink-dark-muted"
                  style={{ gridTemplateColumns: cols }}
                >
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={toggleAllOnPage}
                    aria-label={t("calls.contacts.selectAll", "Select all on this page")}
                    className="h-4 w-4 rounded accent-accent-blue-500"
                  />
                  <span className="pl-[52px]">{t("calls.contacts.columns.name", "Name")}</span>
                  <span>{t("calls.contacts.columns.phone", "Phone")}</span>
                  <span>{t("calls.contacts.columns.tags", "Tags")}</span>
                  <span>{t("calls.contacts.columns.lastCall", "Last Call")}</span>
                  <span />
                </div>

                <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
                  {pageItems.map((c, i) => {
                    const letter = letterOf(c.name);
                    const showHeading = (i === 0 || letterOf(pageItems[i - 1].name) !== letter);
                    return (
                      <div key={c.id}>
                        {showHeading && (
                          <div className="border-b border-accent-violet-500/[0.07] bg-accent-violet-500/[0.05] px-4 py-2 text-[14px] font-bold text-ink dark:border-white/[0.06] dark:bg-white/[0.05] dark:text-ink-dark">
                            {letter}
                          </div>
                        )}
                        <div
                          className="grid items-center gap-3 border-b border-accent-violet-500/[0.07] px-4 py-3 transition-colors hover:bg-white/55 dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                          style={{ gridTemplateColumns: cols }}
                        >
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(c.id)}
                            onChange={() => toggleOne(c.id)}
                            aria-label={`${t("calls.contacts.select", "Select")} ${c.name}`}
                            className="h-4 w-4 rounded accent-accent-blue-500"
                          />
                          <button type="button" onClick={() => setActiveContact(c)} className="flex min-w-0 items-center gap-3 text-left">
                            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-bold", avatarTone(c.name))}>{initials(c.name)}</span>
                            <span className="truncate text-[14px] font-bold text-ink dark:text-ink-dark" title={c.name}>
                              {c.name}
                            </span>
                          </button>
                          <span className="truncate text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{c.phone}</span>
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            {c.tags.slice(0, 2).map((tag) => (
                              <span key={tag} className={cn("max-w-[120px] truncate rounded-full border px-3 py-1 text-[12px] font-semibold", tagTone(tag))} title={tag}>
                                {tag}
                              </span>
                            ))}
                            {c.tags.length > 2 && (
                              <span className="text-[12px] font-semibold text-ink-muted dark:text-ink-dark-muted" title={c.tags.slice(2).join(", ")}>
                                +{c.tags.length - 2}
                              </span>
                            )}
                          </div>
                          <span className="truncate text-[13.5px] text-ink-muted dark:text-ink-dark-muted">{c.lastCallAt ? fmtDateTime(c.lastCallAt) : "—"}</span>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditContact(c)}
                              aria-label={t("common.edit", "Edit")}
                              title={t("common.edit", "Edit")}
                              className={cn(rowIconButtonCls, "border-accent-violet-500/25 bg-accent-violet-500/10 text-accent-violet-600 hover:bg-accent-violet-500/20 dark:text-accent-violet-300")}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              aria-label={t("common.delete", "Delete")}
                              title={t("common.delete", "Delete")}
                              className={cn(rowIconButtonCls, "border-[#ef4444]/55 bg-[#ef4444]/10 text-[#dc2626] hover:border-white/50 hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] hover:text-white hover:shadow-[0_8px_18px_rgba(239,68,68,0.32)] dark:border-[#f87171]/45 dark:text-[#fca5a5] dark:hover:text-white")}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-accent-violet-500/10 px-4 py-3 text-[13px] dark:border-white/10">
                  <p className="text-ink-muted dark:text-ink-dark-muted">
                    {t("calls.contacts.showing", "Showing")} {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, sorted.length)} {t("calls.contacts.of", "of")} {sorted.length}{" "}
                    {t("calls.contacts.contactsLower", "contacts")}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => goToPage(currentPage - 1)}
                      disabled={currentPage === 1}
                      aria-label={t("common.previous", "Previous page")}
                      className="flex h-9 w-9 items-center justify-center rounded-[11px] text-ink-muted transition-colors hover:bg-white/70 disabled:opacity-40 dark:text-ink-dark-muted dark:hover:bg-white/10"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    {pageNumbersToShow().map((n, i) =>
                      n === "..." ? (
                        <span key={`gap-${i}`} className="px-1 text-ink-muted dark:text-ink-dark-muted">
                          …
                        </span>
                      ) : (
                        <button
                          key={n}
                          type="button"
                          onClick={() => goToPage(n)}
                          aria-current={n === currentPage ? "page" : undefined}
                          className={cn(
                            "flex h-9 min-w-9 items-center justify-center rounded-[11px] px-2 text-[13.5px] font-semibold transition-colors",
                            n === currentPage
                              ? "border-white/35 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(37,99,235,0.3)]"
                              : "text-ink-muted hover:bg-white/70 dark:text-ink-dark-muted dark:hover:bg-white/10"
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
                      className="flex h-9 w-9 items-center justify-center rounded-[11px] text-ink-muted transition-colors hover:bg-white/70 disabled:opacity-40 dark:text-ink-dark-muted dark:hover:bg-white/10"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>

        {/* ---- A–Z index ---- */}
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
                    ? "bg-gradient-accent text-white shadow-[0_4px_10px_rgba(37,99,235,0.35)]"
                    : enabled
                      ? "text-[#34507c] hover:bg-accent-violet-500/10 dark:text-ink-dark-muted dark:hover:bg-white/10"
                      : "text-ink-muted/40 dark:text-ink-dark-muted/30"
                )}
              >
                {l}
              </button>
            );
          })}
        </nav>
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
        <p className="text-[14px] text-ink dark:text-ink-dark">
          {t("calls.contacts.deleteConfirm", "Delete {name}? This cannot be undone.").replace("{name}", deleteTarget?.name ?? "")}
        </p>
      </GlassDialog>
    </>
  );
}

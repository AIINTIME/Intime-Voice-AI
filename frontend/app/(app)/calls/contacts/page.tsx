"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, MoreVertical, UploadCloud, UserPlus, Users } from "lucide-react";
import { CallsPageHeader, ToolbarRow, ContentRegion } from "@/components/calls/calls-shell";
import { ToolbarButton, ToolbarSearch, MultiSelectPopover } from "@/components/calls/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { ImportCsvModal } from "@/components/calls/import-csv-modal";
import { AddContactModal } from "@/components/calls/add-contact-modal";
import { ScheduleCallsModal } from "@/components/calls/schedule-calls-modal";
import { ContactDetailDrawer } from "@/components/calls/contact-detail-drawer";
import { dispositionStatus, fmtDate, fmtDateTime, clients as knownClients } from "@/lib/calls-data";
import { listContacts, type Contact } from "@/lib/api/contacts";
import { useT } from "@/lib/i18n/language-provider";

export default function ContactsPage() {
  const t = useT();
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [client, setClient] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [activeContact, setActiveContact] = useState<Contact | null>(null);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    listContacts({
      search: search || undefined,
      client: client !== "all" ? client : undefined,
      pageSize: 100,
    })
      .then((res) => {
        if (!cancelled) setContacts(res.contacts);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load contacts");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, client, refreshKey]);

  const allTags = useMemo(() => Array.from(new Set(contacts.flatMap((c) => c.tags))), [contacts]);

  const filtered = useMemo(() => {
    if (!tagFilter.length) return contacts;
    return contacts.filter((c) => c.tags.some((tag) => tagFilter.includes(tag)));
  }, [contacts, tagFilter]);

  const allChecked = filtered.length > 0 && filtered.every((c) => selectedIds.includes(c.id));

  const toggleAll = () => {
    if (allChecked) {
      setSelectedIds((prev) => prev.filter((id) => !filtered.some((c) => c.id === id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filtered.map((c) => c.id)])));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <>
      <CallsPageHeader title={t("calls.contacts.title", "Contacts")} subtitle={t("calls.sectionLabel", "Calls")} />

      <ToolbarRow>
        <div className="flex flex-wrap items-center gap-2">
          <ToolbarSearch value={search} onChange={setSearch} placeholder={t("calls.contacts.searchPlaceholder", "Search name or phone...")} />

          <MultiSelectPopover
            label={t("calls.contacts.filters.tags", "Tags")}
            selected={tagFilter}
            options={allTags}
            onToggle={(v) => setTagFilter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
            onClear={() => setTagFilter([])}
          />

          <select
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className="whitespace-nowrap rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
          >
            <option value="all">{t("calls.contacts.filters.allClients", "All Clients")}</option>
            {knownClients.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <ToolbarButton variant="secondary" disabled={selectedIds.length === 0} onClick={() => setScheduleOpen(true)}>
            <CalendarClock size={14} /> {t("calls.contacts.scheduleCalls", "Schedule Calls")} {selectedIds.length > 0 && `(${selectedIds.length})`}
          </ToolbarButton>
          <ToolbarButton variant="secondary" disabled={selectedIds.length === 0}>
            <Users size={14} /> {t("calls.contacts.addToCampaign", "Add to Campaign")}
          </ToolbarButton>
          <ToolbarButton variant="secondary" onClick={() => setImportOpen(true)}>
            <UploadCloud size={14} /> {t("calls.contacts.importCsv", "Import CSV")}
          </ToolbarButton>
          <ToolbarButton variant="primary" onClick={() => setAddContactOpen(true)}>
            <UserPlus size={14} /> {t("calls.contacts.addContact", "Add Contact")}
          </ToolbarButton>
        </div>
      </ToolbarRow>

      <ContentRegion>
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-ink-muted dark:text-ink-dark-muted">
            {t("common.loading", "Loading...")}
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <p className="font-medium text-status-danger">{t("common.loadFailed", "Couldn't load contacts")}</p>
            <p className="text-xs text-ink-muted dark:text-ink-dark-muted">{error}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <UserPlus className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="font-medium text-ink dark:text-ink-dark">{t("calls.contacts.emptyState", "No contacts match these filters")}</p>
          </div>
        ) : (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-12" />
              <col className="w-[14%]" />
              <col className="w-[13%]" />
              <col className="w-[14%]" />
              <col className="w-[12%]" />
              <col className="w-[9%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-12" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-[#0D111C]/95">
              <tr className="border-b border-ink/10 text-left text-xs text-ink-muted dark:border-white/10 dark:text-ink-dark-muted">
                <th className="px-6 py-3">
                  <input type="checkbox" checked={allChecked} onChange={toggleAll} className="h-3.5 w-3.5 rounded accent-accent-blue-500" />
                </th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.name", "Name")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.phone", "Phone")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.tags", "Tags")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.callStatus", "Call Status")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.lastCall", "Last Call")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.createdAt", "Created At")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.updatedAt", "Updated At")}</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  className="cursor-pointer border-b border-ink/10 transition-colors duration-150 hover:bg-accent-blue-50/50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <td className="px-6 py-2.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(c.id)}
                      onChange={() => toggleOne(c.id)}
                      className="h-3.5 w-3.5 rounded accent-accent-blue-500"
                    />
                  </td>
                  <td className="truncate px-3 py-2.5 font-medium text-ink dark:text-ink-dark" onClick={() => setActiveContact(c)}>
                    {c.name}
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted" onClick={() => setActiveContact(c)}>
                    {c.phone}
                  </td>
                  <td className="px-3 py-2.5" onClick={() => setActiveContact(c)}>
                    <div className="flex flex-wrap gap-1">
                      {c.tags.map((tag) => (
                        <span key={tag} className="whitespace-nowrap rounded-full bg-ink/5 px-2 py-0.5 text-[11px] text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2.5" onClick={() => setActiveContact(c)}>
                    {c.lastCallDisposition ? (
                      <StatusPill status={dispositionStatus[c.lastCallDisposition as keyof typeof dispositionStatus] ?? "neutral"}>
                        {c.lastCallDisposition}
                      </StatusPill>
                    ) : (
                      <span className="text-ink-muted dark:text-ink-dark-muted">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted" onClick={() => setActiveContact(c)}>
                    {c.lastCallAt ? fmtDate(c.lastCallAt) : "—"}
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted" onClick={() => setActiveContact(c)}>
                    {fmtDateTime(c.createdAt)}
                  </td>
                  <td className="truncate px-3 py-2.5 text-ink-muted dark:text-ink-dark-muted" onClick={() => setActiveContact(c)}>
                    {fmtDateTime(c.updatedAt)}
                  </td>
                  <td className="px-6 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <button className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink dark:text-ink-dark-muted dark:hover:bg-white/10">
                      <MoreVertical size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ContentRegion>

      <ImportCsvModal open={importOpen} onClose={() => setImportOpen(false)} />
      <AddContactModal
        open={addContactOpen}
        onClose={() => setAddContactOpen(false)}
        onCreated={() => setRefreshKey((k) => k + 1)}
      />
      <ScheduleCallsModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        contactIds={selectedIds}
        onScheduled={() => setRefreshKey((k) => k + 1)}
      />
      <ContactDetailDrawer contact={activeContact} onClose={() => setActiveContact(null)} />
    </>
  );
}

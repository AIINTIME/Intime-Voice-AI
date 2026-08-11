"use client";

import { useMemo, useState } from "react";
import { MoreVertical, UploadCloud, UserPlus, Users } from "lucide-react";
import { CallsPageHeader, ToolbarRow, ContentRegion } from "@/components/calls/calls-shell";
import { ToolbarButton, ToolbarSearch, MultiSelectPopover } from "@/components/calls/form-controls";
import { StatusPill } from "@/components/ui/status-pill";
import { ImportCsvModal } from "@/components/calls/import-csv-modal";
import { ContactDetailDrawer } from "@/components/calls/contact-detail-drawer";
import { contacts, clients, dispositionStatus, fmtDate, fmtFullDateTime } from "@/lib/calls-data";
import { useT } from "@/lib/i18n/language-provider";

const allTags = Array.from(new Set(contacts.flatMap((c) => c.tags)));

export default function ContactsPage() {
  const t = useT();
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [dndFilter, setDndFilter] = useState<string>("all");
  const [consentFilter, setConsentFilter] = useState<string>("all");
  const [client, setClient] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [activeContact, setActiveContact] = useState<(typeof contacts)[number] | null>(null);

  const filtered = useMemo(() => {
    return contacts.filter((c) => {
      if (search && !c.name.toLowerCase().includes(search.toLowerCase()) && !c.phone.includes(search)) return false;
      if (tagFilter.length && !c.tags.some((t) => tagFilter.includes(t))) return false;
      if (dndFilter !== "all" && c.dndStatus !== dndFilter) return false;
      if (consentFilter !== "all" && c.consentStatus !== consentFilter) return false;
      if (client !== "all" && c.client !== client) return false;
      return true;
    });
  }, [search, tagFilter, dndFilter, consentFilter, client]);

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
            value={dndFilter}
            onChange={(e) => setDndFilter(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
          >
            <option value="all">{t("calls.contacts.filters.allDnd", "All DND")}</option>
            <option value="clear">{t("calls.contacts.filters.dndClear", "Clear")}</option>
            <option value="flagged">{t("calls.contacts.filters.dndFlagged", "Flagged")}</option>
          </select>

          <select
            value={consentFilter}
            onChange={(e) => setConsentFilter(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
          >
            <option value="all">{t("calls.contacts.filters.allConsent", "All Consent")}</option>
            <option value="captured">{t("calls.contacts.filters.consentCaptured", "Captured")}</option>
            <option value="pending">{t("calls.contacts.filters.consentPending", "Pending")}</option>
          </select>

          <select
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className="rounded-xl bg-base px-3 py-2 text-sm font-medium text-ink shadow-neu-raised-sm outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark"
          >
            <option value="all">{t("calls.contacts.filters.allClients", "All Clients")}</option>
            {clients.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <ToolbarButton variant="secondary" disabled={selectedIds.length === 0}>
            <Users size={14} /> {t("calls.contacts.addToCampaign", "Add to Campaign")} {selectedIds.length > 0 && `(${selectedIds.length})`}
          </ToolbarButton>
          <ToolbarButton variant="primary" onClick={() => setImportOpen(true)}>
            <UploadCloud size={14} /> {t("calls.contacts.importCsv", "Import CSV")}
          </ToolbarButton>
        </div>
      </ToolbarRow>

      <ContentRegion>
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <UserPlus className="text-ink-muted dark:text-ink-dark-muted" size={28} />
            <p className="font-medium text-ink dark:text-ink-dark">{t("calls.contacts.emptyState", "No contacts match these filters")}</p>
          </div>
        ) : (
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-12" />
              <col className="w-[18%]" />
              <col className="w-[16%]" />
              <col className="w-[18%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[14%]" />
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
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.dndStatus", "DND Status")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.consent", "Consent")}</th>
                <th className="px-3 py-3 font-medium">{t("calls.contacts.columns.lastCall", "Last Call")}</th>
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
                        <span key={tag} className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2.5" onClick={() => setActiveContact(c)}>
                    <StatusPill status={c.dndStatus === "clear" ? "success" : "danger"}>
                      {c.dndStatus === "clear" ? t("calls.contacts.filters.dndClear", "Clear") : t("calls.contacts.filters.dndFlagged", "Flagged")}
                    </StatusPill>
                  </td>
                  <td className="px-3 py-2.5" onClick={() => setActiveContact(c)}>
                    <span title={c.consentCapturedAt ? fmtFullDateTime(c.consentCapturedAt) : undefined}>
                      <StatusPill status={c.consentStatus === "captured" ? "success" : "warning"}>
                        {c.consentStatus === "captured" ? t("calls.contacts.filters.consentCaptured", "Captured") : t("calls.contacts.filters.consentPending", "Pending")}
                      </StatusPill>
                    </span>
                  </td>
                  <td className="px-3 py-2.5" onClick={() => setActiveContact(c)}>
                    {c.lastCallAt ? (
                      <div>
                        <p className="text-ink-muted dark:text-ink-dark-muted">
                          {fmtDate(c.lastCallAt)}
                        </p>
                        {c.lastCallDisposition && (
                          <StatusPill status={dispositionStatus[c.lastCallDisposition]} className="mt-0.5">
                            {c.lastCallDisposition}
                          </StatusPill>
                        )}
                      </div>
                    ) : (
                      <span className="text-ink-muted dark:text-ink-dark-muted">—</span>
                    )}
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
      <ContactDetailDrawer contact={activeContact} onClose={() => setActiveContact(null)} />
    </>
  );
}

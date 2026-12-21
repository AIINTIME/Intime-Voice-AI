"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  EyeOff,
  Filter,
  KeyRound,
  ListChecks,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  UserPlus,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { FilterSelect } from "@/components/ui/filter-select";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/ui/status-pill";
import {
  FormField,
  Select,
  TextInput,
  Toggle,
} from "@/features/settings/components/form-field";
import {
  SettingsTable,
  SettingsTableCell,
  SettingsTableRow,
} from "@/features/settings/components/settings-table";
import { initials } from "@/lib/auth/auth-context";
import { ViewOnlyNote } from "@/lib/auth/use-access";
import { AccessTree, expandablePageKeys } from "@/features/settings/components/access-tree";
import {
  RESOURCE_TYPES,
  createMember,
  errorMessage,
  getAccessCatalogue,
  getMemberPages,
  getOrganization,
  listMembers,
  listRecordOptions,
  resetMemberPassword,
  setMemberAccess,
  setRecordAssignees,
  updateMember,
  type AccessCatalogue,
  type AccessMap,
  type RecordOption,
  type TeamMember,
} from "@/features/settings/api/users";

const COLUMNS = [
  { key: "name", label: "Person", width: "30%" },
  { key: "role", label: "Role", width: "10%" },
  { key: "pages", label: "Pages", width: "14%" },
  { key: "records", label: "Records", width: "12%" },
  { key: "status", label: "Status", width: "14%" },
  { key: "login", label: "Last sign-in", width: "20%" },
];

function Banner({
  tone,
  children,
}: {
  tone: "error" | "ok";
  children: React.ReactNode;
}) {
  return (
    <p
      className={`rounded-lg px-3 py-2 text-xs ${tone === "error" ? "bg-status-danger-bg text-status-danger-text" : "bg-status-success-bg text-status-success-text"}`}
    >
      {children}
    </p>
  );
}

function AddUserModal({
  open,
  onClose,
  onCreated,
  catalogue,
  emailDomains,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  catalogue: AccessCatalogue | null;
  emailDomains: string[];
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [access, setAccess] = useState<AccessMap>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Which pages are opened in the Access list, so one button can open or close them all.
  const [openPages, setOpenPages] = useState<ReadonlySet<string>>(new Set());
  const expandable = useMemo(() => expandablePageKeys(catalogue), [catalogue]);
  const allOpen = expandable.length > 0 && expandable.every((k) => openPages.has(k));
  const togglePage = (key: string) =>
    setOpenPages((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await createMember({ name, email, password, access });
      setName("");
      setEmail("");
      setPassword("");
      setAccess({});
      onCreated();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Could not add the user."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      variant="form"
      icon={<UserPlus size={20} />}
      title="Add a user"
      subtitle="They sign in with your organization name, their email and this password."
      width="w-[620px]"
      footer={
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#8fcfae] bg-white px-4 py-2.5 text-sm font-semibold text-[#0b6b45] transition-colors hover:bg-[#f1faf5] max-sm:min-h-10"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !name.trim() || !email.trim() || !password}
            onClick={submit}
            className="rounded-xl bg-gradient-to-br from-[#0f9d68] to-[#12b57a] px-6 py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(10,140,95,0.35)] transition-all duration-200 hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:brightness-100 max-sm:min-h-10"
          >
            {busy ? "Adding..." : "Add user"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        {error && <Banner tone="error">{error}</Banner>}

        <PanelCard
          icon={<UserRound size={17} />}
          title="Details"
          hint="Who they are and how they sign in."
        >
          <div className="flex flex-col gap-4">
            <FormField label="Name">
              <TextInput value={name} onChange={setName} autoComplete="off" />
            </FormField>
            <FormField
              label="Email"
              hint={
                emailDomains.length
                  ? `Their own address, at your company's domain: ${emailDomains.map((d) => "@" + d).join(" or ")}.`
                  : "Their own address. Each person needs a different email."
              }
            >
              <TextInput
                value={email}
                onChange={setEmail}
                type="email"
                autoComplete="off"
              />
            </FormField>
            <FormField
              label="Temporary password"
              hint="At least 8 characters. Share it with them yourself; they can change it after signing in."
            >
              <div className="relative min-w-0 [&_input]:w-full [&_input]:pr-11">
                <TextInput
                  value={password}
                  onChange={setPassword}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </FormField>
          </div>
        </PanelCard>

        <PanelCard
          banner="mint"
          icon={<ShieldCheck size={22} />}
          title="Access"
          hint="No access, View or Edit for each page. You can change this at any time. Records are assigned separately, after you add them."
          right={
            expandable.length > 0 ? (
              <button
                type="button"
                onClick={() => setOpenPages(allOpen ? new Set() : new Set(expandable))}
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#8fcfae] bg-white px-3 py-1.5 text-xs font-semibold text-[#0b6b45] transition-colors hover:bg-[#f1faf5]"
              >
                {allOpen ? <ChevronsDownUp size={14} /> : <ChevronsUpDown size={14} />}
                {allOpen ? "Collapse all" : "Expand all"}
              </button>
            ) : undefined
          }
        >
          <AccessTree
            catalogue={catalogue}
            value={access}
            onChange={setAccess}
            rich
            openPages={openPages}
            onTogglePage={togglePage}
          />
        </PanelCard>
      </div>
    </Drawer>
  );
}

/** A record the admin has ticked or unticked in the panel but not saved yet. */
type RecordEdit = { typeKey: string; record: RecordOption; checked: boolean };

type SaveBar = { dirty: boolean; saved: boolean; save: () => void; restore: () => void };

/** Two access maps are the same when they hold the same pages at the same levels, whatever the key order. */
const accessKey = (a: AccessMap) => JSON.stringify(Object.entries(a).sort(([x], [y]) => x.localeCompare(y)));

function MemberDrawer({
  member,
  onClose,
  onChanged,
  catalogue,
  readOnly,
}: {
  member: TeamMember | null;
  onClose: () => void;
  onChanged: () => void;
  catalogue: AccessCatalogue | null;
  /** The Settings page is at View: the person's details and access are shown and nothing can be changed. */
  readOnly: boolean;
}) {
  // The open panel reports whether there is anything to save, and how to save it.
  const [bar, setBar] = useState<SaveBar | null>(null);
  return (
    <Drawer
      open={!!member}
      onClose={onClose}
      variant="form"
      icon={<UserRound size={20} />}
      title={member?.name ?? ""}
      subtitle={member?.email}
      width="w-[620px]"
      footer={readOnly ? undefined : (
        <div className="flex w-full flex-wrap items-center gap-3">
          {bar?.dirty && (
            <p
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 text-sm font-medium text-[#9a5b00]"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#f59e0b]" aria-hidden="true" />
              You have unsaved changes
            </p>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              disabled={!bar?.dirty}
              onClick={() => bar?.restore()}
              className="flex items-center gap-1.5 rounded-xl border border-[#8fcfae] bg-white px-4 py-2.5 text-sm font-semibold text-[#0b6b45] transition-colors hover:bg-[#f1faf5] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white max-sm:min-h-10"
            >
              <RotateCcw size={14} /> Restore default
            </button>
            <button
              type="button"
              disabled={!bar?.dirty}
              onClick={() => bar?.save()}
              className="rounded-xl bg-gradient-to-br from-[#0f9d68] to-[#12b57a] px-6 py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(10,140,95,0.35)] transition-all duration-200 hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:brightness-100 max-sm:min-h-10"
            >
              {bar?.saved ? "Saved" : "Save changes"}
            </button>
          </div>
        </div>
      )}
    >
      {/* keyed so the form state resets for each person */}
      {member && (
        <MemberDetail
          key={member.id}
          member={member}
          onChanged={onChanged}
          catalogue={catalogue}
          onBar={setBar}
          readOnly={readOnly}
        />
      )}
    </Drawer>
  );
}

/** One card of the panel: a tile icon, a title and a hint on the left, and an optional control on the right.
 *  With `banner`, the header is a large tinted band with a big green tile and a divider, as on the Access and Records cards. */
function PanelCard({
  icon,
  title,
  hint,
  right,
  banner,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  right?: React.ReactNode;
  banner?: "mint" | "lavender";
  children?: React.ReactNode;
}) {
  if (banner) {
    return (
      <section className="overflow-hidden rounded-2xl border border-[#cfe6d8] bg-white shadow-[0_1px_2px_rgba(16,94,60,0.06)]">
        <div
          className={cn(
            "flex items-center gap-4 px-4 py-4",
            banner === "mint"
              ? "bg-gradient-to-r from-[#dff6ea] via-[#e6f8f0] to-[#d6eff5]"
              : "bg-gradient-to-r from-[#e9f3fb] via-[#eef0fd] to-[#e3e4fb]",
          )}
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e1f6ea] text-[#067a4f] ring-1 ring-[#bfe3cf]">
            {icon}
          </span>
          <span className="h-10 w-px shrink-0 bg-[#12a46f]/50" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h4 className="font-display text-lg font-bold leading-tight text-[#0b4d33]">{title}</h4>
            {hint && <p className="mt-0.5 text-xs leading-snug text-[#4a6b5a]">{hint}</p>}
          </div>
          {right}
        </div>
        {children && <div className="p-3">{children}</div>}
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-[#cfe6d8] bg-white p-4 shadow-[0_1px_2px_rgba(16,94,60,0.06)]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e1f6ea] text-[#067a4f]">
            {icon}
          </span>
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-ink">{title}</h4>
            {hint && <p className="text-xs text-ink-muted">{hint}</p>}
          </div>
        </div>
        {right}
      </div>
      {children && <div className="mt-3.5">{children}</div>}
    </section>
  );
}

function MemberDetail({
  member,
  onChanged,
  catalogue,
  onBar,
  readOnly,
}: {
  member: TeamMember;
  onChanged: () => void;
  catalogue: AccessCatalogue | null;
  onBar: (bar: SaveBar | null) => void;
  readOnly: boolean;
}) {
  const [access, setAccess] = useState<AccessMap>(member.access ?? {});
  // What the server holds now. Save is on only while the ticks differ from it.
  const [baseline, setBaseline] = useState<AccessMap>(member.access ?? {});
  const [active, setActive] = useState(member.isActive);
  const [password, setPassword] = useState("");
  const [note, setNote] = useState<{
    tone: "error" | "ok";
    text: string;
  } | null>(null);
  const [savedPages, setSavedPages] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Record ticks wait here until Save changes is pressed, keyed by "type|record id". Only ticks that differ from the server are kept.
  const [recordEdits, setRecordEdits] = useState<Record<string, RecordEdit>>({});
  // Which pages are opened in the Access list, so one button can open or close them all.
  const [openPages, setOpenPages] = useState<ReadonlySet<string>>(new Set());
  const expandable = useMemo(() => expandablePageKeys(catalogue), [catalogue]);
  const allOpen = expandable.length > 0 && expandable.every((k) => openPages.has(k));
  const togglePage = (key: string) =>
    setOpenPages((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const [typeKey, setTypeKey] = useState(RESOURCE_TYPES[0].key);
  const [options, setOptions] = useState<RecordOption[] | null>(null);

  const say = (tone: "error" | "ok", text: string) => setNote({ tone, text });

  useEffect(() => {
    let alive = true;
    getMemberPages(member.id)
      .then((info) => {
        if (!alive) return;
        setAccess(info.access);
        setBaseline(info.access);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [member.id]);

  useEffect(() => {
    let alive = true;
    listRecordOptions(typeKey)
      .then((records) => alive && setOptions(records))
      .catch((err) => {
        if (!alive) return;
        setOptions([]);
        setNote({
          tone: "error",
          text: errorMessage(err, "Could not load the records."),
        });
      });
    return () => {
      alive = false;
    };
  }, [typeKey]);

  const savePages = useCallback(async () => {
    if (!active) return; // nothing can be changed while the account is off
    try {
      if (accessKey(access) !== accessKey(baseline)) {
        const info = await setMemberAccess(member.id, access);
        setAccess(info.access);
        setBaseline(info.access);
      }
      for (const [key, edit] of Object.entries(recordEdits)) {
        const others = edit.record.assigneeIds.filter((id) => id !== member.id);
        const next = edit.checked ? [...others, member.id] : others;
        const saved = await setRecordAssignees(edit.typeKey, edit.record.id, next);
        if (edit.typeKey === typeKey) {
          setOptions((prev) => prev && prev.map((r) => (r.id === edit.record.id ? { ...r, assigneeIds: saved } : r)));
        }
        setRecordEdits((prev) => {
          const rest = { ...prev };
          delete rest[key];
          return rest;
        });
      }
      setSavedPages(true);
      setTimeout(() => setSavedPages(false), 2500);
      onChanged();
    } catch (err) {
      setNote({
        tone: "error",
        text: errorMessage(err, "Could not save the changes."),
      });
    }
  }, [member.id, access, baseline, recordEdits, typeKey, onChanged, active]);

  const dirty = accessKey(access) !== accessKey(baseline) || Object.keys(recordEdits).length > 0;
  // Drop every unsaved tick and go back to what the server holds.
  const restore = useCallback(() => {
    setAccess(baseline);
    setRecordEdits({});
  }, [baseline]);
  useEffect(() => {
    onBar({ dirty: dirty && active, saved: savedPages, save: savePages, restore });
  }, [dirty, active, savedPages, savePages, restore, onBar]);
  useEffect(() => () => onBar(null), [onBar]);

  const changeActive = async (next: boolean) => {
    try {
      await updateMember(member.id, { isActive: next });
      setActive(next);
      say(
        "ok",
        next
          ? "Account switched on."
          : "Account switched off. They are signed out.",
      );
      onChanged();
    } catch (err) {
      say("error", errorMessage(err, "Could not change the account."));
    }
  };

  const resetPassword = async () => {
    try {
      await resetMemberPassword(member.id, password);
      setPassword("");
      say("ok", "Password changed. They are signed out everywhere.");
    } catch (err) {
      say("error", errorMessage(err, "Could not change the password."));
    }
  };

  const toggleRecord = (record: RecordOption) => {
    const key = `${typeKey}|${record.id}`;
    const onServer = record.assigneeIds.includes(member.id);
    const shown = recordEdits[key]?.checked ?? onServer;
    setRecordEdits((prev) => {
      const rest = { ...prev };
      if (!shown === onServer) delete rest[key]; // back to what is saved: nothing to save
      else rest[key] = { typeKey, record, checked: !shown };
      return rest;
    });
  };

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-5">
      {note && <Banner tone={note.tone}>{note.text}</Banner>}

      <PanelCard
        icon={<Power size={17} />}
        title="Account"
        hint="Switch it off to stop them signing in."
        right={<Toggle checked={active} onChange={changeActive} disabled={readOnly} />}
      />

      {/* While the account is off, nothing below can be changed: a disabled fieldset turns off every field and button inside it. */}
      <fieldset
        disabled={!active}
        className={cn(
          "m-0 flex min-w-0 flex-col gap-4 border-0 p-0 transition-opacity duration-200",
          !active && "opacity-50",
        )}
      >
      {!readOnly && (
      <PanelCard
        icon={<KeyRound size={17} />}
        title="New password"
        hint="At least 8 characters. They are signed out everywhere."
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 [&_input]:w-full [&_input]:pr-11">
            <TextInput
              value={password}
              onChange={setPassword}
              type={showPassword ? "text" : "password"}
              placeholder="At least 8 characters"
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <button
            type="button"
            disabled={!password}
            onClick={resetPassword}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#8fcfae] bg-white px-4 py-2.5 text-sm font-semibold text-[#0b6b45] transition-colors hover:bg-[#f1faf5] disabled:opacity-50 max-sm:min-h-11"
          >
            <KeyRound size={14} /> Update password
          </button>
        </div>
      </PanelCard>
      )}

      <PanelCard
        banner="mint"
        icon={<ShieldCheck size={22} />}
        title="Access"
        hint="No access, View or Edit for each page. Edit includes View and running things (calls, campaigns, tests)."
        right={
          expandable.length > 0 ? (
            <button
              type="button"
              onClick={() => setOpenPages(allOpen ? new Set() : new Set(expandable))}
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#8fcfae] bg-white px-3 py-1.5 text-xs font-semibold text-[#0b6b45] transition-colors hover:bg-[#f1faf5]"
            >
              {allOpen ? <ChevronsDownUp size={14} /> : <ChevronsUpDown size={14} />}
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
          ) : undefined
        }
      >
        <AccessTree
          catalogue={catalogue}
          value={access}
          onChange={setAccess}
          rich
          openPages={openPages}
          onTogglePage={togglePage}
          readOnly={readOnly}
        />
      </PanelCard>

      <PanelCard
        banner="lavender"
        icon={<ListChecks size={22} />}
        title="Records"
        hint="They see only the records you tick here, and the ones they create themselves."
      >
        <div className="flex flex-col gap-3">
          <Select
            value={typeKey}
            onChange={(v) => {
              setOptions(null);
              setTypeKey(v);
            }}
            options={RESOURCE_TYPES.map((t) => ({
              value: t.key,
              label: t.label,
            }))}
          />
          {options === null ? (
            <p className="text-xs text-ink-muted">Loading...</p>
          ) : options.length === 0 ? (
            <p className="text-xs text-ink-muted">Nothing of this kind yet.</p>
          ) : (
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto scrollbar-thin">
              {options.map((record) => (
                <li key={record.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-ink/5 max-sm:min-h-10">
                    <input
                      type="checkbox"
                      checked={recordEdits[`${typeKey}|${record.id}`]?.checked ?? record.assigneeIds.includes(member.id)}
                      disabled={readOnly}
                      onChange={() => toggleRecord(record)}
                      className="h-4 w-4 accent-[#1b4d35]"
                    />
                    <span className="truncate">{record.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PanelCard>
      </fieldset>
    </div>
  );
}

const PAGE_SIZE = 8;
type SortKey = "name" | "email" | "role" | "login" | "status";

function SortHead({
  label,
  active,
  dir,
  onClick,
  className = "",
}: {
  label: string;
  active: boolean;
  dir: 1 | -1;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 text-left text-[13px] font-semibold text-ink ${className}`}
    >
      {label}
      <ChevronsUpDown
        size={14}
        className={active ? "text-[#079653]" : "text-ink-muted"}
        aria-label={
          active
            ? dir === 1
              ? "sorted ascending"
              : "sorted descending"
            : undefined
        }
      />
    </button>
  );
}

function RolePill({ admin, label }: { admin: boolean; label: string }) {
  return admin ? (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#e4efff] px-2.5 py-1 text-xs font-semibold text-[#1f56c4]">
      <Shield size={13} /> {label}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f1e8ff] px-2.5 py-1 text-xs font-semibold text-[#7a2fd0]">
      <UserRound size={13} /> {label}
    </span>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${active ? "border-[#9fd9b8] bg-[#e1f8ea] text-[#067a4f]" : "border-[#f2b8b5] bg-[#fdeded] text-[#c0392b]"}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${active ? "bg-[#12b76a]" : "bg-[#d64545]"}`}
      />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

export function UsersAccessTab({ readOnly = false }: { readOnly?: boolean }) {
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [catalogue, setCatalogue] = useState<AccessCatalogue | null>(null);
  const [emailDomains, setEmailDomains] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({
    key: "name",
    dir: 1,
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setMembers(await listMembers());
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Could not load the users."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    listMembers()
      .then((list) => alive && setMembers(list))
      .catch(
        (err) =>
          alive && setError(errorMessage(err, "Could not load the users.")),
      )
      .finally(() => alive && setLoading(false));
    getAccessCatalogue()
      .then((c) => alive && setCatalogue(c))
      .catch(
        (err) =>
          alive &&
          setError(errorMessage(err, "Could not load the list of pages.")),
      );
    getOrganization()
      .then((o) => alive && setEmailDomains(o.emailDomains ?? []))
      .catch(() => undefined); // the hint is optional: the server still refuses a wrong address
    return () => {
      alive = false;
    };
  }, []);

  const open = members?.find((m) => m.id === openId) ?? null;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (members ?? []).filter((m) => {
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !m.email.toLowerCase().includes(q)
      )
        return false;
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (statusFilter === "active" && !m.isActive) return false;
      if (statusFilter === "off" && m.isActive) return false;
      return true;
    });
    const val = (m: TeamMember): string | number => {
      switch (sort.key) {
        case "email":
          return m.email.toLowerCase();
        case "role":
          return m.roleLabel.toLowerCase();
        case "login":
          return m.lastLoginAt ? new Date(m.lastLoginAt).getTime() : 0;
        case "status":
          return m.isActive ? 1 : 0;
        default:
          return m.name.toLowerCase();
      }
    };
    return [...list].sort((a, b) =>
      val(a) < val(b) ? -sort.dir : val(a) > val(b) ? sort.dir : 0,
    );
  }, [members, query, roleFilter, statusFilter, sort]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const from = rows.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1;
  const to = Math.min(current * PAGE_SIZE, rows.length);

  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 },
    );
  const fieldBox =
    "h-10 rounded-xl border border-ink/10 bg-white px-3.5 text-sm text-ink outline-none transition focus:border-[#16a967] focus:ring-2 focus:ring-[#16a967]/15";

  return (
    <section className="glass-card relative flex min-h-0 flex-1 flex-col overflow-hidden p-0 max-sm:p-0">
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 z-0 h-[110px] w-[55%]"
        viewBox="0 0 460 110"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient
            id="ua-wave"
            x1="40"
            y1="20"
            x2="460"
            y2="80"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#e9fff2" stopOpacity="0" />
            <stop offset=".6" stopColor="#8de5b5" stopOpacity=".22" />
            <stop offset="1" stopColor="#34c87c" stopOpacity=".3" />
          </linearGradient>
        </defs>
        <path
          d="M0 110C70 104 120 50 200 48c70-2 110 36 170 16C410 50 440 20 460 0v110H0Z"
          fill="url(#ua-wave)"
        />
        <path
          d="M30 110c60-6 110-44 180-44 60 0 100 30 160 12 40-12 70-46 90-78"
          stroke="#fff"
          strokeOpacity=".7"
          strokeWidth="1.5"
        />
      </svg>

      {readOnly && <ViewOnlyNote className="relative z-10 mx-4 mt-3 sm:mx-6" />}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-[#e3f1ea] px-4 py-4 sm:px-6">
        <div className="flex min-w-0 shrink-0 items-center gap-4">
          <span className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
            <UsersRound size={22} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-ink">
              Users &amp; Access
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              Manage your organization users, roles, and access permissions.
            </p>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2.5 lg:flex-nowrap">
          <label className="relative min-w-[200px] flex-1 lg:max-w-[420px]">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              name="users-search"
              autoComplete="off"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name or email..."
              aria-label="Search users"
              className={`${fieldBox} w-full pl-10 placeholder:text-ink-muted`}
            />
          </label>
          <FilterSelect
            label="Filter by role"
            value={roleFilter}
            onChange={(v) => {
              setRoleFilter(v);
              setPage(1);
            }}
            options={[
              { value: "all", label: "Role: All" },
              { value: "admin", label: "Role: Admin" },
              { value: "user", label: "Role: User" },
            ]}
            icon={<Filter size={15} className="shrink-0 text-ink-muted" />}
            fixedWidth="w-[170px]"
            className="h-10 shrink-0"
          />
          <FilterSelect
            label="Filter by status"
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            options={[
              { value: "all", label: "Status: All" },
              { value: "active", label: "Status: Active" },
              { value: "off", label: "Status: Inactive" },
            ]}
            fixedWidth="w-[160px]"
            className="h-10 shrink-0"
          />
          <button
            type="button"
            onClick={reload}
            aria-label="Refresh users"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ink/10 bg-white text-ink transition hover:border-[#99cdb2]"
          >
            <RefreshCw size={16} />
          </button>
          {!readOnly && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-gradient-settings px-5 text-sm font-semibold text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed max-sm:min-h-10 max-sm:w-full max-sm:justify-center"
          >
            <Plus size={16} /> Add User
          </button>
          )}
        </div>
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-4 sm:px-6">
        {error && <Banner tone="error">{error}</Banner>}

        {
          <div className="min-h-[260px] flex-1 overflow-auto scrollbar-thin">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[2fr_2fr_1.1fr_1.6fr_1fr_150px] items-center gap-3 rounded-xl bg-[#dcece3] px-4 py-3">
                <SortHead
                  label="User"
                  active={sort.key === "name"}
                  dir={sort.dir}
                  onClick={() => toggleSort("name")}
                />
                <SortHead
                  label="Email"
                  active={sort.key === "email"}
                  dir={sort.dir}
                  onClick={() => toggleSort("email")}
                />
                <SortHead
                  label="Role"
                  active={sort.key === "role"}
                  dir={sort.dir}
                  onClick={() => toggleSort("role")}
                />
                <SortHead
                  label="Last Login"
                  active={sort.key === "login"}
                  dir={sort.dir}
                  onClick={() => toggleSort("login")}
                />
                <SortHead
                  label="Status"
                  active={sort.key === "status"}
                  dir={sort.dir}
                  onClick={() => toggleSort("status")}
                />
                <span className="text-right text-[13px] font-semibold text-ink">
                  Actions
                </span>
              </div>
              {loading ? (
                <div
                  role="status"
                  aria-label="Loading users"
                  className="flex flex-col"
                >
                  {[0, 1, 2].map((n) => (
                    <div
                      key={n}
                      className="grid grid-cols-[2fr_2fr_1.1fr_1.6fr_1fr_150px] items-center gap-3 border-b border-[#e6f0ea] px-4 py-3 last:border-b-0"
                    >
                      <div className="flex items-center gap-3">
                        <span className="h-10 w-10 animate-pulse rounded-full bg-[#dff3e7]" />
                        <span className="h-3.5 w-28 animate-pulse rounded bg-[#e3efe9]" />
                      </div>
                      <span className="h-3.5 w-40 animate-pulse rounded bg-[#e3efe9]" />
                      <span className="h-6 w-16 animate-pulse rounded-lg bg-[#e3efe9]" />
                      <span className="h-3.5 w-36 animate-pulse rounded bg-[#e3efe9]" />
                      <span className="h-6 w-16 animate-pulse rounded-lg bg-[#e3efe9]" />
                      <span />
                    </div>
                  ))}
                </div>
              ) : visible.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-ink-muted">
                  No users match.
                </p>
              ) : (
                visible.map((m) => {
                  const isAdmin = m.role === "admin";
                  return (
                    <div
                      key={m.id}
                      className="grid grid-cols-[2fr_2fr_1.1fr_1.6fr_1fr_150px] items-center gap-3 border-b border-[#e6f0ea] px-4 py-3 last:border-b-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e1f8ea] text-sm font-bold text-[#067a4f]">
                          {initials(m.name)}
                        </span>
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-ink">
                            {m.name}
                          </span>
                        </div>
                      </div>
                      <span className="truncate text-sm text-ink">
                        {m.email}
                      </span>
                      <span>
                        <RolePill admin={isAdmin} label={m.roleLabel} />
                      </span>
                      <span className="text-sm text-ink">
                        {m.lastLoginAt
                          ? new Date(m.lastLoginAt).toLocaleString(undefined, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : "Never"}
                      </span>
                      <span>
                        <StatusBadge active={m.isActive} />
                      </span>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isAdmin}
                          onClick={() => setOpenId(m.id)}
                          title={
                            isAdmin
                              ? "Admins can open every page your organization has and see every record."
                              : "Manage this person\u2019s access"
                          }
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#9fd9b8] bg-white px-3 py-1.5 text-xs font-semibold text-[#067a4f] transition hover:bg-[#e8f7ef] disabled:cursor-not-allowed disabled:border-ink/10 disabled:text-ink-muted disabled:opacity-60 disabled:hover:bg-white"
                        >
                          <KeyRound size={13} /> Manage Access
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        }

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6f0ea] pt-3">
          <p className="text-sm text-ink-muted">
            {loading
              ? "Loading users..."
              : `Showing ${from}–${to} of ${rows.length} ${rows.length === 1 ? "user" : "users"}`}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous page"
              disabled={current <= 1}
              onClick={() => setPage(current - 1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-white text-ink transition hover:border-[#99cdb2] disabled:opacity-40"
            >
              <ChevronLeft size={16} />
            </button>
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setPage(n)}
                aria-current={n === current ? "page" : undefined}
                className={`flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition ${n === current ? "bg-gradient-settings text-white shadow-neu-raised-sm" : "border border-ink/10 bg-white text-ink hover:border-[#99cdb2]"}`}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              aria-label="Next page"
              disabled={current >= pageCount}
              onClick={() => setPage(current + 1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-white text-ink transition hover:border-[#99cdb2] disabled:opacity-40"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      <AddUserModal
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={reload}
        catalogue={catalogue}
        emailDomains={emailDomains}
      />
      <MemberDrawer
        member={open}
        onClose={() => setOpenId(null)}
        onChanged={reload}
        catalogue={catalogue}
        readOnly={readOnly}
      />
    </section>
  );
}

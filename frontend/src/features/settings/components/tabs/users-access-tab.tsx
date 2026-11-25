"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, UserCheck, UserX } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { FormField, Select, TextInput, Toggle } from "@/features/settings/components/form-field";
import { SaveButton, SettingsSection } from "@/features/settings/components/settings-section";
import { SettingsTable, SettingsTableCell, SettingsTableRow } from "@/features/settings/components/settings-table";
import {
  PAGE_LABELS,
  RESOURCE_TYPES,
  createMember,
  errorMessage,
  getMemberPages,
  listMembers,
  listRecordOptions,
  resetMemberPassword,
  setMemberPages,
  setRecordAssignees,
  updateMember,
  type RecordOption,
  type TeamMember,
} from "@/features/settings/api/users";

/** The pages an Admin can switch on for a User (everything except Developers), in sidebar order. */
const GRANTABLE = Object.keys(PAGE_LABELS).filter((k) => k !== "developers");

const COLUMNS = [
  { key: "name", label: "Person", width: "30%" },
  { key: "role", label: "Role", width: "10%" },
  { key: "pages", label: "Pages", width: "14%" },
  { key: "records", label: "Records", width: "12%" },
  { key: "status", label: "Status", width: "14%" },
  { key: "login", label: "Last sign-in", width: "20%" },
];

function PageChecks({ selected, onChange }: { selected: string[]; onChange: (pages: string[]) => void }) {
  const toggle = (key: string) =>
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : GRANTABLE.filter((k) => k === key || selected.includes(k)));
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
      {GRANTABLE.map((key) => (
        <label key={key} className="flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={selected.includes(key)} onChange={() => toggle(key)} className="h-4 w-4 accent-[#1b4d35]" />
          {PAGE_LABELS[key]}
        </label>
      ))}
    </div>
  );
}

function Banner({ tone, children }: { tone: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p className={`rounded-lg px-3 py-2 text-xs ${tone === "error" ? "bg-status-danger-bg text-status-danger-text" : "bg-status-success-bg text-status-success-text"}`}>
      {children}
    </p>
  );
}

function AddUserModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await createMember({ name, email, password, pages });
      setName("");
      setEmail("");
      setPassword("");
      setPages([]);
      onCreated();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Could not add the user."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a user"
      subtitle="They sign in with your organization name, their email and this password."
      width="max-w-xl"
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !name.trim() || !email.trim() || !password}
            onClick={submit}
            className="rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm disabled:opacity-50"
          >
            {busy ? "Adding..." : "Add user"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <Banner tone="error">{error}</Banner>}
        <FormField label="Name">
          <TextInput value={name} onChange={setName} />
        </FormField>
        <FormField label="Email">
          <TextInput value={email} onChange={setEmail} type="email" />
        </FormField>
        <FormField label="Temporary password" hint="At least 8 characters. Share it with them yourself; they can change it after signing in.">
          <TextInput value={password} onChange={setPassword} type="password" />
        </FormField>
        <FormField label="Pages they can open" hint="You can change this at any time. Records are assigned separately, after you add them.">
          <PageChecks selected={pages} onChange={setPages} />
        </FormField>
      </div>
    </Modal>
  );
}

function MemberDrawer({ member, onClose, onChanged }: { member: TeamMember | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Drawer open={!!member} onClose={onClose} title={member?.name ?? ""} subtitle={member?.email} width="w-[560px]">
      {/* keyed so the form state resets for each person */}
      {member && <MemberDetail key={member.id} member={member} onChanged={onChanged} />}
    </Drawer>
  );
}

function MemberDetail({ member, onChanged }: { member: TeamMember; onChanged: () => void }) {
  const [pages, setPages] = useState<string[]>(member.pages);
  const [active, setActive] = useState(member.isActive);
  const [password, setPassword] = useState("");
  const [note, setNote] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [savedPages, setSavedPages] = useState(false);

  const [typeKey, setTypeKey] = useState(RESOURCE_TYPES[0].key);
  const [options, setOptions] = useState<RecordOption[] | null>(null);

  const say = (tone: "error" | "ok", text: string) => setNote({ tone, text });

  useEffect(() => {
    let alive = true;
    getMemberPages(member.id)
      .then((info) => alive && setPages(info.pages))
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
        setNote({ tone: "error", text: errorMessage(err, "Could not load the records.") });
      });
    return () => {
      alive = false;
    };
  }, [typeKey]);

  const savePages = async () => {
    try {
      const info = await setMemberPages(member.id, pages);
      setPages(info.pages);
      setSavedPages(true);
      setTimeout(() => setSavedPages(false), 2500);
      onChanged();
    } catch (err) {
      say("error", errorMessage(err, "Could not save the pages."));
    }
  };

  const changeActive = async (next: boolean) => {
    try {
      await updateMember(member.id, { isActive: next });
      setActive(next);
      say("ok", next ? "Account switched on." : "Account switched off. They are signed out.");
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

  const toggleRecord = async (record: RecordOption) => {
    const has = record.assigneeIds.includes(member.id);
    const next = has ? record.assigneeIds.filter((id) => id !== member.id) : [...record.assigneeIds, member.id];
    try {
      const saved = await setRecordAssignees(typeKey, record.id, next);
      setOptions((prev) => (prev ?? []).map((r) => (r.id === record.id ? { ...r, assigneeIds: saved } : r)));
      onChanged();
    } catch (err) {
      say("error", errorMessage(err, "Could not change the assignment."));
    }
  };

  return (
    // The Drawer does not pad its content (each screen adds its own), so this wrapper does.
    <div className="flex flex-col gap-6 px-6 py-5">
      {note && <Banner tone={note.tone}>{note.text}</Banner>}

      <section className="flex items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-semibold text-ink">Account</h4>
          <p className="text-xs text-ink-muted">Switch it off to stop them signing in.</p>
        </div>
        <Toggle checked={active} onChange={changeActive} />
      </section>

      <section className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold text-ink">New password</h4>
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <TextInput value={password} onChange={setPassword} type="password" placeholder="At least 8 characters" />
          </div>
          <button
            type="button"
            disabled={!password}
            onClick={resetPassword}
            className="flex items-center gap-1.5 rounded-xl bg-base px-3.5 py-2.5 text-sm font-medium text-ink shadow-neu-raised-sm disabled:opacity-50"
          >
            <KeyRound size={14} /> Set
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-semibold text-ink">Pages</h4>
            <p className="text-xs text-ink-muted">The pages they can open.</p>
          </div>
          <SaveButton onClick={savePages} saved={savedPages} label="Save pages" savedLabel="Saved" />
        </div>
        <PageChecks selected={pages} onChange={setPages} />
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h4 className="text-sm font-semibold text-ink">Records</h4>
          <p className="text-xs text-ink-muted">They see only the records you tick here, and the ones they create themselves.</p>
        </div>
        <Select value={typeKey} onChange={(v) => { setOptions(null); setTypeKey(v); }} options={RESOURCE_TYPES.map((t) => ({ value: t.key, label: t.label }))} />
        {options === null ? (
          <p className="text-xs text-ink-muted">Loading...</p>
        ) : options.length === 0 ? (
          <p className="text-xs text-ink-muted">Nothing of this kind yet.</p>
        ) : (
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto scrollbar-thin">
            {options.map((record) => (
              <li key={record.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-ink/5">
                  <input type="checkbox" checked={record.assigneeIds.includes(member.id)} onChange={() => toggleRecord(record)} className="h-4 w-4 accent-[#1b4d35]" />
                  <span className="truncate">{record.label}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function UsersAccessTab() {
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setMembers(await listMembers());
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Could not load the users."));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    listMembers()
      .then((list) => alive && setMembers(list))
      .catch((err) => alive && setError(errorMessage(err, "Could not load the users.")));
    return () => {
      alive = false;
    };
  }, []);

  const open = members?.find((m) => m.id === openId) ?? null;

  return (
    <SettingsSection
      title="Users & Access"
      description="Add people to your organization, choose the pages they can open, and give them the records they work on."
      action={
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm"
        >
          <Plus size={15} /> Add user
        </button>
      }
      className="flex-1"
      bodyClassName="flex flex-col"
    >
      {error && <Banner tone="error">{error}</Banner>}
      {members === null && !error ? (
        <p className="text-sm text-ink-muted">Loading...</p>
      ) : (
        <SettingsTable columns={COLUMNS}>
          {(members ?? []).map((m) => {
            const isAdmin = m.role === "admin";
            return (
              <SettingsTableRow key={m.id}>
                <SettingsTableCell>
                  <button
                    type="button"
                    disabled={isAdmin}
                    onClick={() => setOpenId(m.id)}
                    className="text-left disabled:cursor-default"
                    title={isAdmin ? "Admins can open every page and see every record." : "Manage access"}
                  >
                    <span className="block truncate font-medium text-ink">{m.name}</span>
                    <span className="block truncate text-xs text-ink-muted">{m.email}</span>
                  </button>
                </SettingsTableCell>
                <SettingsTableCell>{m.roleLabel}</SettingsTableCell>
                <SettingsTableCell muted>{isAdmin ? "All" : `${m.pages.length} of ${GRANTABLE.length}`}</SettingsTableCell>
                <SettingsTableCell muted>{isAdmin ? "All" : m.assignedCount}</SettingsTableCell>
                <SettingsTableCell>
                  <StatusPill status={m.isActive ? "success" : "neutral"}>
                    {m.isActive ? (
                      <span className="inline-flex items-center gap-1"><UserCheck size={12} /> Active</span>
                    ) : (
                      <span className="inline-flex items-center gap-1"><UserX size={12} /> Off</span>
                    )}
                  </StatusPill>
                </SettingsTableCell>
                <SettingsTableCell muted>{m.lastLoginAt ? new Date(m.lastLoginAt).toLocaleString() : "Never"}</SettingsTableCell>
              </SettingsTableRow>
            );
          })}
        </SettingsTable>
      )}

      <AddUserModal open={adding} onClose={() => setAdding(false)} onCreated={reload} />
      <MemberDrawer member={open} onClose={() => setOpenId(null)} onChanged={reload} />
    </SettingsSection>
  );
}

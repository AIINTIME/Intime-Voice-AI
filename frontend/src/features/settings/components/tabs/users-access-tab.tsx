"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, UserCheck, UserX } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { FormField, Select, TextInput, Toggle } from "@/features/settings/components/form-field";
import { SaveButton, SettingsSection } from "@/features/settings/components/settings-section";
import { SettingsTable, SettingsTableCell, SettingsTableRow } from "@/features/settings/components/settings-table";
import { AccessTree } from "@/features/settings/components/access-tree";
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

function Banner({ tone, children }: { tone: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p className={`rounded-lg px-3 py-2 text-xs ${tone === "error" ? "bg-status-danger-bg text-status-danger-text" : "bg-status-success-bg text-status-success-text"}`}>
      {children}
    </p>
  );
}

function AddUserModal({ open, onClose, onCreated, catalogue, emailDomains }: { open: boolean; onClose: () => void; onCreated: () => void; catalogue: AccessCatalogue | null; emailDomains: string[] }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [access, setAccess] = useState<AccessMap>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <Modal
      open={open}
      onClose={onClose}
      title="Add a user"
      subtitle="They sign in with your organization name, their email and this password."
      width="max-w-xl"
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink max-sm:min-h-10">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !name.trim() || !email.trim() || !password}
            onClick={submit}
            className="rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm disabled:opacity-50 max-sm:min-h-10"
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
        <FormField label="Email" hint={emailDomains.length ? `Their own address, at your company's domain: ${emailDomains.map((d) => "@" + d).join(" or ")}.` : "Their own address. Each person needs a different email."}>
          <TextInput value={email} onChange={setEmail} type="email" />
        </FormField>
        <FormField label="Temporary password" hint="At least 8 characters. Share it with them yourself; they can change it after signing in.">
          <TextInput value={password} onChange={setPassword} type="password" />
        </FormField>
        <FormField label="What they can do" hint="No access, View or Edit for each page. You can change this at any time. Records are assigned separately, after you add them.">
          <AccessTree catalogue={catalogue} value={access} onChange={setAccess} />
        </FormField>
      </div>
    </Modal>
  );
}

function MemberDrawer({ member, onClose, onChanged, catalogue }: { member: TeamMember | null; onClose: () => void; onChanged: () => void; catalogue: AccessCatalogue | null }) {
  return (
    <Drawer open={!!member} onClose={onClose} title={member?.name ?? ""} subtitle={member?.email} width="w-[560px]">
      {/* keyed so the form state resets for each person */}
      {member && <MemberDetail key={member.id} member={member} onChanged={onChanged} catalogue={catalogue} />}
    </Drawer>
  );
}

function MemberDetail({ member, onChanged, catalogue }: { member: TeamMember; onChanged: () => void; catalogue: AccessCatalogue | null }) {
  const [access, setAccess] = useState<AccessMap>(member.access ?? {});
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
      .then((info) => alive && setAccess(info.access))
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
      const info = await setMemberAccess(member.id, access);
      setAccess(info.access);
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
    <div className="flex flex-col gap-6 px-4 py-4 sm:px-6 sm:py-5">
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
          <div className="min-w-0 flex-1">
            <TextInput value={password} onChange={setPassword} type="password" placeholder="At least 8 characters" />
          </div>
          <button
            type="button"
            disabled={!password}
            onClick={resetPassword}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-base px-3.5 py-2.5 text-sm font-medium text-ink shadow-neu-raised-sm disabled:opacity-50 max-sm:min-h-11"
          >
            <KeyRound size={14} /> Set
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-semibold text-ink">Access</h4>
            <p className="text-xs text-ink-muted">No access, View or Edit for each page. Edit includes View and running things (calls, campaigns, tests).</p>
          </div>
          <div className="shrink-0 [&_button]:whitespace-nowrap">
            <SaveButton onClick={savePages} saved={savedPages} label="Save access" savedLabel="Saved" />
          </div>
        </div>
        <AccessTree catalogue={catalogue} value={access} onChange={setAccess} />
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
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-ink/5 max-sm:min-h-10">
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
  const [catalogue, setCatalogue] = useState<AccessCatalogue | null>(null);
  const [emailDomains, setEmailDomains] = useState<string[]>([]);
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
    getAccessCatalogue()
      .then((c) => alive && setCatalogue(c))
      .catch((err) => alive && setError(errorMessage(err, "Could not load the list of pages.")));
    getOrganization()
      .then((o) => alive && setEmailDomains(o.emailDomains ?? []))
      .catch(() => undefined); // the hint is optional: the server still refuses a wrong address
    return () => {
      alive = false;
    };
  }, []);

  const open = members?.find((m) => m.id === openId) ?? null;

  return (
    <SettingsSection
      title="Users & Access"
      description="Add people to your organization, choose what they can do on each page (No access, View or Edit), and give them the records they work on."
      action={
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm max-sm:min-h-10 max-sm:w-full max-sm:justify-center"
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
                    className="min-w-0 max-w-full text-left disabled:cursor-default"
                    title={isAdmin ? "Admins can open every page your organization has and see every record." : "Manage access"}
                  >
                    <span className="block truncate font-medium text-ink">{m.name}</span>
                    <span className="block truncate text-xs text-ink-muted">{m.email}</span>
                  </button>
                </SettingsTableCell>
                <SettingsTableCell>{m.roleLabel}</SettingsTableCell>
                <SettingsTableCell muted>{m.pages.length === 1 ? "1 page" : `${m.pages.length} pages`}</SettingsTableCell>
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

      <AddUserModal open={adding} onClose={() => setAdding(false)} onCreated={reload} catalogue={catalogue} emailDomains={emailDomains} />
      <MemberDrawer member={open} onClose={() => setOpenId(null)} onChanged={reload} catalogue={catalogue} />
    </SettingsSection>
  );
}

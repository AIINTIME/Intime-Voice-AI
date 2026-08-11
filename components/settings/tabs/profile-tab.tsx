"use client";

import { useState } from "react";
import { FormField, TextInput } from "@/components/settings/form-field";
import { SettingsSection, SaveButton } from "@/components/settings/settings-section";
import { Modal } from "@/components/ui/modal";
import { userProfile } from "@/lib/mock-data";

export function ProfileTab() {
  const [name, setName] = useState(userProfile.name);
  const [email, setEmail] = useState(userProfile.email);
  const [saved, setSaved] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const closePw = () => {
    setPwOpen(false);
    setCurrentPw("");
    setNewPw("");
    setConfirmPw("");
  };

  return (
    <SettingsSection title="Profile" description="Your account details." bodyClassName="overflow-y-auto scrollbar-thin">
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-settings text-lg font-semibold text-white shadow-neu-raised-sm">
          {name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
        </div>
        <button className="rounded-xl bg-base px-4 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark">
          Upload avatar
        </button>
      </div>

      <div className="mt-6 grid max-w-2xl grid-cols-2 gap-4">
        <FormField label="Name">
          <TextInput value={name} onChange={setName} />
        </FormField>
        <FormField label="Email" hint="Changing email requires re-verification.">
          <TextInput type="email" value={email} onChange={setEmail} />
        </FormField>
        <FormField label="Role" hint="Set via org-level access control.">
          <TextInput value={userProfile.role} disabled />
        </FormField>
        <FormField label="Last Login">
          <TextInput value={userProfile.lastLoginAt} disabled />
        </FormField>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <SaveButton onClick={handleSave} saved={saved} />
        <button
          onClick={() => setPwOpen(true)}
          className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark"
        >
          Change password
        </button>
      </div>

      <Modal
        open={pwOpen}
        onClose={closePw}
        title="Change password"
        subtitle="You'll stay signed in on this device."
        footer={
          <>
            <button
              onClick={closePw}
              className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
            >
              Cancel
            </button>
            <SaveButton onClick={closePw} label="Update password" />
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <FormField label="Current password">
            <TextInput type="password" value={currentPw} onChange={setCurrentPw} />
          </FormField>
          <FormField label="New password">
            <TextInput type="password" value={newPw} onChange={setNewPw} />
          </FormField>
          <FormField label="Confirm new password">
            <TextInput type="password" value={confirmPw} onChange={setConfirmPw} />
          </FormField>
        </div>
      </Modal>
    </SettingsSection>
  );
}

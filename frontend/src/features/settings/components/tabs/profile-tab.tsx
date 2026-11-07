"use client";

import { useState } from "react";
import { FormField, TextInput } from "@/features/settings/components/form-field";
import { SettingsSection, SaveButton } from "@/features/settings/components/settings-section";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/lib/i18n/language-provider";
import { ConsentPanel } from "@/features/consent/consent-panel";
import { changePassword, authErrorMessage, updateProfile } from "@/lib/auth/api";
import { initials, useAuth } from "@/lib/auth/auth-context";

const MIN_PASSWORD_LENGTH = 8;

function formatLastLogin(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Your own account, straight from the logged-in profile (nothing hard-coded). */
export function ProfileTab() {
  const t = useT();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");

  if (!user) return null;

  const handleSave = async () => {
    const next = name.trim();
    if (!next) {
      setSaveError(t("settings.profile.nameRequired", "Enter your name."));
      return;
    }
    setSaveError(null);
    try {
      setUser(await updateProfile(next));
      setName(next);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setSaveError(authErrorMessage(e));
    }
  };

  const closePw = () => {
    setPwOpen(false);
    setPwError(null);
    setCurrentPw("");
    setNewPw("");
    setConfirmPw("");
  };

  const submitPw = async () => {
    if (newPw.length < MIN_PASSWORD_LENGTH) {
      setPwError(t("settings.profile.passwordTooShort", `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`));
      return;
    }
    if (newPw !== confirmPw) {
      setPwError(t("settings.profile.passwordMismatch", "The new passwords don't match."));
      return;
    }
    setPwError(null);
    try {
      setUser(await changePassword(currentPw, newPw));
      closePw();
    } catch (e) {
      setPwError(authErrorMessage(e));
    }
  };

  return (
    <SettingsSection
      title={t("settings.profile.title", "Profile")}
      description={t("settings.profile.description", "Your account details.")}
      bodyClassName="overflow-y-auto scrollbar-thin"
    >
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-settings text-lg font-semibold text-white shadow-neu-raised-sm dark:shadow-none">
          {initials(name || user.name)}
        </div>
        <button className="rounded-xl bg-base px-4 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark">
          {t("settings.profile.uploadAvatar", "Upload avatar")}
        </button>
      </div>

      <div className="mt-6 grid max-w-2xl grid-cols-2 gap-4">
        <FormField label={t("settings.profile.name", "Name")}>
          <TextInput value={name} onChange={setName} />
        </FormField>
        <FormField
          label={t("settings.profile.email", "Email")}
          hint={t("settings.profile.emailHint", "Your email is your account's identity, so it can't be changed here.")}
        >
          <TextInput type="email" value={user.email} disabled />
        </FormField>
        <FormField
          label={t("settings.profile.role", "Role")}
          hint={t("settings.profile.roleHint", "Set via org-level access control.")}
        >
          <TextInput value={user.roleLabel} disabled />
        </FormField>
        <FormField label={t("settings.profile.lastLogin", "Last Login")}>
          <TextInput value={formatLastLogin(user.lastLoginAt)} disabled />
        </FormField>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <SaveButton onClick={handleSave} saved={saved} />
        {user.hasPassword && (
          <button
            onClick={() => setPwOpen(true)}
            className="rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm hover:text-ink dark:bg-base-dark dark:text-ink-dark-muted dark:shadow-neu-raised-dark"
          >
            {t("settings.profile.changePassword", "Change password")}
          </button>
        )}
      </div>
      {saveError && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">
          {saveError}
        </p>
      )}

      <ConsentPanel variant="settings" />

      <Modal
        open={pwOpen}
        onClose={closePw}
        title={t("settings.profile.changePasswordModalTitle", "Change password")}
        subtitle={t("settings.profile.changePasswordModalSubtitle", "You'll stay signed in on this device.")}
        footer={
          <>
            <button
              onClick={closePw}
              className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <SaveButton onClick={submitPw} label={t("settings.profile.updatePassword", "Update password")} />
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <FormField label={t("settings.profile.currentPassword", "Current password")}>
            <TextInput type="password" value={currentPw} onChange={setCurrentPw} />
          </FormField>
          <FormField label={t("settings.profile.newPassword", "New password")}>
            <TextInput type="password" value={newPw} onChange={setNewPw} />
          </FormField>
          <FormField label={t("settings.profile.confirmNewPassword", "Confirm new password")}>
            <TextInput type="password" value={confirmPw} onChange={setConfirmPw} />
          </FormField>
          {pwError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-300">
              {pwError}
            </p>
          )}
        </div>
      </Modal>
    </SettingsSection>
  );
}

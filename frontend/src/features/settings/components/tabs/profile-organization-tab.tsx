"use client";

import { useState, type ReactNode } from "react";
import {
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  CreditCard,
  KeyRound,
  Layers3,
  Mail,
  MapPin,
  Shield,
  Upload,
  UserRound,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ConsentPanel } from "@/features/consent/consent-panel";
import { useSettings } from "@/features/settings/context/settings-context";
import type { IndustryType } from "@mock/settings/settings";
import { authErrorMessage, changePassword, updateProfile } from "@/lib/auth/api";
import { initials, useAuth } from "@/lib/auth/auth-context";
import { ReadOnlyScope } from "@/lib/auth/use-access";
import { useT } from "@/lib/i18n/language-provider";

const MIN_PASSWORD_LENGTH = 8;
const INDUSTRIES: IndustryType[] = [
  "Travel",
  "Marketplaces",
  "Healthcare",
  "Education",
  "HR & Recruitment",
  "E-Commerce",
  "IT services",
  "Logistics",
  "FMCG",
  "Real Estate",
  "Hyperlocal",
  "Manufacturing",
  "Hospitality",
  "Marketing & Advertising",
  "Food & Beverage",
  "NGO & Social Enterprises",
  "BFSI & NBFC",
  "Others",
];

function formatLastLogin(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function PanelHeading({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children?: ReactNode }) {
  return (
    <div className="relative z-10 flex items-center gap-3 px-5 pt-5 sm:px-6">
      <div className="glass-tile relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
        {icon}
      </div>
      <div className="relative min-w-0">
        <h2 className="font-display text-base font-bold text-ink">{title}</h2>
        <p className="mt-0.5 truncate text-xs text-ink-muted">{description}</p>
      </div>
      {children}
    </div>
  );
}

function ProfileWaves() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute right-0 top-0 z-0 h-[136px] w-[47%]" viewBox="0 0 340 136" fill="none" preserveAspectRatio="none">
      <defs>
        <linearGradient id="profile-wave-back" x1="86" y1="17" x2="330" y2="93" gradientUnits="userSpaceOnUse">
          <stop stopColor="#e9fff2" stopOpacity=".08" />
          <stop offset=".55" stopColor="#8de5b5" stopOpacity=".24" />
          <stop offset="1" stopColor="#34c87c" stopOpacity=".34" />
        </linearGradient>
        <linearGradient id="profile-wave-front" x1="96" y1="51" x2="330" y2="111" gradientUnits="userSpaceOnUse">
          <stop stopColor="#e5fff0" stopOpacity=".08" />
          <stop offset=".58" stopColor="#90e9b9" stopOpacity=".25" />
          <stop offset="1" stopColor="#26bd70" stopOpacity=".36" />
        </linearGradient>
        <linearGradient id="profile-wave-ribbon" x1="114" y1="54" x2="331" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#c9f4dc" stopOpacity=".04" />
          <stop offset=".62" stopColor="#71dba2" stopOpacity=".23" />
          <stop offset="1" stopColor="#32c77a" stopOpacity=".38" />
        </linearGradient>
      </defs>
      <path d="M0 91C48 86 78 52 124 51c45-1 62 23 102 18 44-5 65-47 114-56v52c-42 11-65 33-111 36-43 3-62-20-105-17-46 3-72 28-124 29V91Z" fill="url(#profile-wave-back)" />
      <path d="M0 106c47-2 77-29 121-30 42-1 62 19 101 16 44-3 70-38 118-48v35c-44 11-68 31-111 34-43 3-65-17-105-14-44 3-74 25-124 24v-17Z" fill="url(#profile-wave-front)" />
      <path d="M22 89c44-6 71-35 113-35 40 0 59 20 97 16 43-5 65-42 108-50v12c-42 10-65 47-108 52-39 5-58-15-97-15-40 0-68 29-113 36V89Z" fill="url(#profile-wave-ribbon)" />
      <path d="M0 91C48 86 78 52 124 51c45-1 62 23 102 18 44-5 65-47 114-56" stroke="#51d391" strokeOpacity=".28" strokeWidth="1.5" />
      <path d="M35 113c40-5 63-24 101-24 37 0 56 16 92 13 38-3 64-29 103-39" stroke="#fff" strokeOpacity=".64" strokeWidth="1.5" />
    </svg>
  );
}

function OrganizationIllustration() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute right-0 top-0 z-0 h-[136px] w-[61%]" viewBox="0 0 320 136" fill="none" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="office-sky" x1="64" y1="3" x2="266" y2="115" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f4fff9" stopOpacity="0" />
          <stop offset=".55" stopColor="#dff7ea" stopOpacity=".36" />
          <stop offset="1" stopColor="#a8e6c4" stopOpacity=".28" />
        </linearGradient>
        <linearGradient id="office-glass" x1="206" y1="16" x2="262" y2="105" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8fdcb4" stopOpacity=".72" />
          <stop offset="1" stopColor="#e7f8ee" stopOpacity=".3" />
        </linearGradient>
        <linearGradient id="office-side" x1="259" y1="20" x2="292" y2="101" gradientUnits="userSpaceOnUse">
          <stop stopColor="#39b77b" stopOpacity=".48" />
          <stop offset="1" stopColor="#b8ead0" stopOpacity=".2" />
        </linearGradient>
        <linearGradient id="office-mid" x1="147" y1="48" x2="185" y2="112" gradientUnits="userSpaceOnUse">
          <stop stopColor="#b3e8ca" stopOpacity=".45" />
          <stop offset="1" stopColor="#f0fbf4" stopOpacity=".22" />
        </linearGradient>
      </defs>
      <path d="M0 0h320v136H0z" fill="url(#office-sky)" />
      <path d="m26 119 74-27 36 4 53-22 131 25v37H26v-17Z" fill="#d8f0e1" fillOpacity=".34" />
      <path d="m112 111 34-47 38 4 5 46-77-3Z" fill="url(#office-mid)" stroke="#8fcba8" strokeOpacity=".28" />
      <path d="m146 64 13-10 30 4-5 10-38-4Z" fill="#effbf4" fillOpacity=".72" />
      <path d="m193 111 4-78 47-20 3 99-54-1Z" fill="url(#office-glass)" stroke="#55b984" strokeOpacity=".45" />
      <path d="m247 13 22 9v89l-22-1V13Z" fill="url(#office-side)" stroke="#51b982" strokeOpacity=".4" />
      <path d="m197 33 47-20 25 9-50 21-22-10Z" fill="#d6f4e2" fillOpacity=".62" stroke="#74c99a" strokeOpacity=".45" />
      <path d="m197 42 49 20m-50-7 50 20m-51-6 51 20m-51-6 51 18M209 27v82m15-88v89m15-95v96m16-82v80" stroke="#fff" strokeOpacity=".62" strokeWidth="1" />
      <path d="m274 44 28-12v67l-28 10V44Z" fill="#b9e9ce" fillOpacity=".28" stroke="#7bc99c" strokeOpacity=".42" />
      <path d="m276 54 24-10m-24 22 24-9m-24 21 24-9m-24 21 24-9m-16-23v44m9-48v45" stroke="#fff" strokeOpacity=".54" strokeWidth="1" />
      <path d="M0 124c55-9 91-3 129-8 50-7 85-14 126-9 24 3 43 8 65 6" stroke="#7ecb9d" strokeOpacity=".28" strokeWidth="1.5" />
      <path d="m44 116 40-17 22 2-43 18-19-3Zm31-1 33-14 16 2-31 14-18-2Z" fill="#a9ddbd" fillOpacity=".45" />
    </svg>
  );
}

function Field({ label, required, icon, children, hint, className = "" }: { label: string; required?: boolean; icon?: ReactNode; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`min-w-0 ${className}`}>
      <span className="mb-1.5 block text-xs font-semibold text-ink-muted">
        {label} {required && <span className="text-status-danger-text">*</span>}
      </span>
      <span className="relative block">
        {icon && <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-ink-muted">{icon}</span>}
        {children}
      </span>
      {hint && <span className="mt-1 block text-[11px] text-ink-muted/80">{hint}</span>}
    </label>
  );
}

const inputClass = "w-full min-w-0 rounded-xl bg-base px-3.5 py-2.5 text-sm text-ink shadow-neu-pressed outline-none placeholder:text-ink-muted disabled:cursor-not-allowed disabled:opacity-60";

function Input({ className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement> & { className?: string }) {
  return <input {...props} className={`${inputClass} ${className}`} />;
}

function Select({ children, className = "", ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select {...props} className={`${inputClass} appearance-none pr-8 font-medium shadow-neu-raised-sm ${className}`}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
    </span>
  );
}

function PrimaryButton({ children, onClick, type = "button" }: { children: ReactNode; onClick?: () => void; type?: "button" | "submit" }) {
  return (
    <button type={type} onClick={onClick} className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-settings px-4 py-2 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed max-sm:min-h-10">
      {children}
    </button>
  );
}

function SecondaryButton({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center justify-center gap-2 rounded-xl bg-base px-4 py-2 text-sm font-medium text-ink-muted shadow-neu-raised-sm transition-all duration-200 ease-soft hover:text-ink max-sm:min-h-10">
      {children}
    </button>
  );
}

function ProfileCard({ onChangePassword }: { onChangePassword: () => void }) {
  const t = useT();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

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
      window.setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setSaveError(authErrorMessage(e));
    }
  };

  return (
    <section className="glass-card relative overflow-hidden">
      <ProfileWaves />
      <PanelHeading icon={<UserRound className="h-5 w-5" />} title={t("settings.profile.title", "Profile")} description={t("settings.profile.description", "Your account details and personal information.")} />
      <div className="relative z-10 px-5 pb-5 pt-4 sm:px-6">
        <div className="flex items-center gap-4">
          {user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover shadow-neu-raised-sm" />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-settings text-lg font-bold text-white shadow-neu-raised-sm">{initials(name || user.name)}</div>
          )}
          <SecondaryButton><Upload className="h-3.5 w-3.5" /> {t("settings.profile.uploadAvatar", "Upload Avatar")}</SecondaryButton>
          <button type="button" className="inline-flex items-center rounded-xl bg-base px-3 py-2 text-xs font-medium text-ink-muted shadow-neu-raised-sm transition hover:text-ink max-sm:min-h-10">{t("settings.profile.removeAvatar", "Remove")}</button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
          <Field label={t("settings.profile.name", "Name")} required icon={<UserRound className="h-3.5 w-3.5" />}>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="pl-9" />
          </Field>
          <Field label={t("settings.profile.email", "Email")} required icon={<Mail className="h-3.5 w-3.5" />} hint={t("settings.profile.emailHint", "Your email is your account's identity, so it can't be changed here.")}>
            <Input type="email" value={user.email} disabled className="pl-9" />
          </Field>
          <Field label={t("settings.profile.role", "Role")} icon={<Shield className="h-3.5 w-3.5" />}>
            <Select value={user.roleLabel} disabled onChange={() => undefined} className="pl-9">
              <option>{user.roleLabel}</option>
            </Select>
          </Field>
          <Field label={t("settings.profile.lastLogin", "Last Login")} icon={<CalendarDays className="h-3.5 w-3.5" />}>
            <Input value={formatLastLogin(user.lastLoginAt)} disabled className="pl-9" />
          </Field>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PrimaryButton onClick={handleSave}><Check className="h-3.5 w-3.5" /> {saved ? t("common.saved", "Saved") : t("common.save", "Save Changes")}</PrimaryButton>
          {user.hasPassword && <SecondaryButton onClick={onChangePassword}><KeyRound className="h-3.5 w-3.5" /> {t("settings.profile.changePassword", "Change Password")}</SecondaryButton>}
        </div>
        {saveError && <p role="alert" className="mt-2 text-xs text-red-600">{saveError}</p>}
      </div>
    </section>
  );
}

function OrganizationCard() {
  const t = useT();
  const { activeOrg, setActiveOrgIndustry } = useSettings();
  const { user } = useAuth();
  const orgName = user?.tenant.name ?? activeOrg.name;
  const [name] = useState(orgName);
  const [industry, setIndustry] = useState<string>(activeOrg.industryType ?? "");
  const [timezone, setTimezone] = useState(activeOrg.timezone);
  const [gstin, setGstin] = useState(activeOrg.gstin);
  const [pan, setPan] = useState(activeOrg.pan);
  const [registeredAddress, setRegisteredAddress] = useState(activeOrg.registeredAddress);

  const saveIndustry = (nextIndustry: string) => {
    if (nextIndustry && nextIndustry !== (activeOrg.industryType ?? "")) setActiveOrgIndustry(nextIndustry as IndustryType);
  };

  return (
    <section className="glass-card relative overflow-hidden">
      <OrganizationIllustration />
      <PanelHeading icon={<Building2 className="h-5 w-5" />} title={t("settings.organization.title", "Organization")} description={t("settings.organization.descriptionShort", "Your organization details and system information.")} />
      <div className="relative z-10 px-5 pb-5 pt-4 sm:px-6">
        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-muted">{t("settings.organization.logo", "Organization Logo")}</p>
          <button type="button" className="flex w-full max-w-[260px] items-center gap-3 rounded-xl border border-dashed border-ink/20 bg-base/60 px-3 py-2.5 text-left transition hover:border-[#16a967]">
            <span className="glass-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"><Upload className="h-4 w-4" /></span>
            <span className="min-w-0">
              <span className="block text-sm font-medium leading-tight text-ink">{t("settings.organization.uploadLogo", "Upload Logo")}</span>
              <span className="mt-0.5 block text-[11px] text-ink-muted/80">JPG, PNG or SVG (max 5 MB)</span>
            </span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
          <Field label={t("settings.organization.name", "Organization Name")} required icon={<Building2 className="h-3.5 w-3.5" />}>
            <Input value={name} disabled className="pl-9" />
          </Field>
          <Field label="GSTIN" icon={<CreditCard className="h-3.5 w-3.5" />}>
            <Input value={gstin} onChange={(e) => setGstin(e.target.value)} className="pl-9" />
          </Field>
          <Field label="PAN" icon={<CreditCard className="h-3.5 w-3.5" />}>
            <Input value={pan} onChange={(e) => setPan(e.target.value)} className="pl-9" />
          </Field>
          <Field label={t("settings.organization.registeredAddress", "Registered Address")} icon={<MapPin className="h-3.5 w-3.5" />}>
            <Input value={registeredAddress} onChange={(e) => setRegisteredAddress(e.target.value)} className="pl-9" />
          </Field>
          <Field label={t("settings.organization.industry", "Industry")} icon={<Layers3 className="h-3.5 w-3.5" />}>
            <Select value={industry} onChange={(e) => { setIndustry(e.target.value); saveIndustry(e.target.value); }} className="pl-9">
              <option value="">Select industry</option>
              {INDUSTRIES.map((item) => <option key={item} value={item}>{item}</option>)}
            </Select>
          </Field>
          <Field label={t("settings.organization.timezone", "Time Zone")} icon={<Clock3 className="h-3.5 w-3.5" />}>
            <Select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="pl-9">
              <option value="Asia/Kolkata">Asia/Kolkata</option>
              <option value="Asia/Dubai">Asia/Dubai</option>
              <option value="UTC">UTC</option>
            </Select>
          </Field>
        </div>
        <p className="mt-3 text-[11px] text-ink-muted/80">These details are used for compliance, billing and organization-wide preferences.</p>
      </div>
    </section>
  );
}

function PasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const { setUser } = useAuth();
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    setCurrentPw("");
    setNewPw("");
    setConfirmPw("");
    onClose();
  };

  const submit = async () => {
    if (newPw.length < MIN_PASSWORD_LENGTH) {
      setError(t("settings.profile.passwordTooShort", `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`));
      return;
    }
    if (newPw !== confirmPw) {
      setError(t("settings.profile.passwordMismatch", "The new passwords don't match."));
      return;
    }
    try {
      setUser(await changePassword(currentPw, newPw));
      close();
    } catch (e) {
      setError(authErrorMessage(e));
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("settings.profile.changePasswordModalTitle", "Change password")}
      subtitle={t("settings.profile.changePasswordModalSubtitle", "You'll stay signed in on this device.")}
      footer={<><button onClick={close} className="rounded-xl px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink">{t("common.cancel", "Cancel")}</button><PrimaryButton onClick={submit}>{t("settings.profile.updatePassword", "Update password")}</PrimaryButton></>}
    >
      <div className="flex flex-col gap-4">
        <Field label={t("settings.profile.currentPassword", "Current password")}><Input type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} /></Field>
        <Field label={t("settings.profile.newPassword", "New password")}><Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} /></Field>
        <Field label={t("settings.profile.confirmNewPassword", "Confirm new password")}><Input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

export function ProfileOrganizationTab({ showOrganization = true }: { showOrganization?: boolean }) {
  const [passwordOpen, setPasswordOpen] = useState(false);

  return (
    <div className="settings-overview scrollbar-thin min-h-0 flex-1 overflow-y-auto pr-0.5">
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <ProfileCard onChangePassword={() => setPasswordOpen(true)} />
        {showOrganization && <ReadOnlyScope sub="settings.organization"><OrganizationCard /></ReadOnlyScope>}
      </div>
      <div className="mt-3">
        <ConsentPanel variant="settings-compact" />
      </div>
      <PasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}

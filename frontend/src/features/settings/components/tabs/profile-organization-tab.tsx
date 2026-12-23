"use client";

import { useState, type ReactNode } from "react";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  CreditCard,
  Eye,
  EyeClosed,
  EyeOff,
  KeyRound,
  Layers3,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Shield,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useSettings } from "@/features/settings/context/settings-context";
import type { IndustryType } from "@mock/settings/settings";
import { authErrorMessage, changePassword, updateProfile } from "@/lib/auth/api";
import { initials, useAuth } from "@/lib/auth/auth-context";
import { useT } from "@/lib/i18n/language-provider";

// Loaded on demand: it carries every country's flag and dial code.
const PhoneCountrySelect = dynamic(() => import("./phone-country-select").then((m) => m.PhoneCountrySelect), {
  ssr: false,
  loading: () => <span className="block h-[42px] w-full rounded-lg border border-[#e1ece6] bg-[#f3f8f5]" />,
});

const MIN_PASSWORD_LENGTH = 8;

// Strength guidance only. The server enforces the minimum length; the other checks just help people choose well.
const STRENGTH_LEVELS = [
  { label: "Weak", color: "#e5484d" },
  { label: "Fair", color: "#f5a524" },
  { label: "Good", color: "#34c38f" },
  { label: "Strong", color: "#0f9f6e" },
];

function passwordChecks(pw: string) {
  return {
    length: pw.length >= MIN_PASSWORD_LENGTH,
    number: /\d/.test(pw),
    upper: /[A-Z]/.test(pw),
    special: /[^A-Za-z0-9]/.test(pw),
  };
}
const PHONE_DIGITS = 10;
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

/** Trash can whose lid lifts on hover (the button carries the `photo-btn-bin` class). */
function AnimatedBinIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`overflow-visible ${className ?? ""}`}>
      <g className="bin-lid">
        <path d="M3 6h18" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
      </g>
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

/** Camera that squeezes, snaps its lens and fires a flash on hover (the button carries the `photo-btn-cam` class). */
function AnimatedCameraIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`overflow-visible ${className ?? ""}`}>
      <g className="cam-body" style={{ transformBox: "fill-box", transformOrigin: "center" }}>
        <path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z" />
        <circle className="cam-lens" cx="12" cy="13" r="3" />
      </g>
      <circle className="cam-flash" cx="19.5" cy="3.5" r="2" fill="#ffffff" stroke="none" />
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

// Flat, bordered fields for the Profile card (Organization keeps its own style).
const flatField = "w-full min-w-0 rounded-lg border border-[#cfe3d8] bg-white px-3.5 py-2.5 text-sm text-ink shadow-none outline-none transition-colors placeholder:text-ink-muted/70 hover:border-[#9fcdb4] focus:border-[#0f7a52] focus:ring-2 focus:ring-[#0f7a52]/20 disabled:cursor-not-allowed disabled:border-[#e1ece6] disabled:bg-[#f3f8f5] disabled:text-ink-muted disabled:hover:border-[#e1ece6]";

function FlatInput({ className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${flatField} ${className}`} />;
}

function FlatSelect({ children, className = "", ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select {...props} className={`${flatField} appearance-none pr-9 font-medium ${className}`}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
    </span>
  );
}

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

function PasswordInput({ value, onChange, autoComplete, label, disabled, noAutofill, placeholder }: { value: string; onChange: (v: string) => void; autoComplete: string; label: string; disabled?: boolean; noAutofill?: boolean; placeholder?: string }) {
  const [shown, setShown] = useState(false);
  // Browsers fill saved passwords into password fields on load. Read-only until the person clicks in stops that.
  const [locked, setLocked] = useState(!!noAutofill);
  return (
    <span className="relative block">
      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      <input
        type={shown ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        aria-label={label}
        disabled={disabled}
        placeholder={placeholder}
        readOnly={locked}
        onFocus={() => setLocked(false)}
        className={`${flatField} pl-10 pr-10 ${!shown && value ? "font-[Verdana,Tahoma,sans-serif] text-[32px] font-black leading-5 tracking-[0.14em] text-ink" : ""}`}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? "Hide password" : "Show password"}
        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:text-ink disabled:pointer-events-none disabled:opacity-50"
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  );
}

/** The round buttons on a photo or logo: a closed eye that opens on hover, or camera + delete while editing. Visual only for now. */
function PhotoActionBadges({ editing, rightClass = "bottom-2 right-2", leftClass = "bottom-2 left-2", viewLabel, uploadLabel, deleteLabel }: { editing: boolean; rightClass?: string; leftClass?: string; viewLabel: string; uploadLabel: string; deleteLabel: string }) {
  const badge = "absolute flex h-11 w-11 items-center justify-center rounded-full shadow-neu-raised-sm ring-2 ring-white";
  if (editing) {
    return (
      <>
        <button type="button" aria-label={uploadLabel} title={uploadLabel} className={`${badge} photo-btn-cam ${rightClass} bg-[#0f7a52] text-white`}>
          <AnimatedCameraIcon className="h-5 w-5" />
        </button>
        <button type="button" aria-label={deleteLabel} title={deleteLabel} className={`${badge} photo-btn-bin ${leftClass} bg-white text-red-600`}>
          <AnimatedBinIcon className="h-5 w-5" />
        </button>
      </>
    );
  }
  return (
    <button type="button" aria-label={viewLabel} title={viewLabel} className={`${badge} group ${rightClass} bg-[#0f7a52] text-white`}>
      <span className="relative block h-5 w-5">
        <EyeClosed className="absolute inset-0 h-5 w-5 transition-all duration-200 ease-soft group-hover:scale-75 group-hover:opacity-0 group-focus-visible:scale-75 group-focus-visible:opacity-0" />
        <Eye className="absolute inset-0 h-5 w-5 scale-75 opacity-0 transition-all duration-200 ease-soft group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100" />
      </span>
    </button>
  );
}

function ProfileCard() {
  const t = useT();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwDone, setPwDone] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [detailsEditing, setDetailsEditing] = useState(false);
  const [countryIso, setCountryIso] = useState("IN");
  const [phone, setPhone] = useState(""); // design only: not stored yet

  if (!user) return null;

  const nameChanged = name.trim() !== user.name;
  const checks = passwordChecks(newPw);
  const strength = !newPw ? 0 : !checks.length ? 1 : Object.values(checks).filter(Boolean).length; // too short is always Weak
  const mismatch = confirmPw.length > 0 && confirmPw !== newPw;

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
      setDetailsEditing(false);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setSaveError(authErrorMessage(e));
    }
  };

  const handleChangePassword = async () => {
    setPwDone(false);
    if (!currentPw || !newPw) {
      setPwError(t("settings.profile.passwordBothRequired", "Enter your current password and a new password."));
      return;
    }
    if (newPw.length < MIN_PASSWORD_LENGTH) {
      setPwError(t("settings.profile.passwordTooShort", `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`));
      return;
    }
    if (newPw !== confirmPw) {
      setPwError(t("settings.profile.passwordMismatch", "The new passwords do not match."));
      return;
    }
    setPwError(null);
    setPwBusy(true);
    try {
      setUser(await changePassword(currentPw, newPw));
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      setPwDone(true);
      window.setTimeout(() => setPwDone(false), 3000);
    } catch (e) {
      setPwError(authErrorMessage(e));
    } finally {
      setPwBusy(false);
    }
  };

  const avatarRing = "h-[190px] w-[190px] rounded-full ring-4 ring-[#0f7a52] shadow-neu-raised-sm max-xl:h-[150px] max-xl:w-[150px]";

  return (
    <section className="glass-card relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 left-[18%] h-44 w-80 rounded-full bg-[#bff0dc]/40 blur-3xl" />
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_1px_minmax(0,7fr)]">
        <div className="flex items-center gap-6 px-5 py-6 max-sm:flex-col max-sm:text-center sm:px-6">
          <div className="relative shrink-0">
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatarUrl} alt="" className={`${avatarRing} object-cover`} />
            ) : (
              <div className={`${avatarRing} flex items-center justify-center bg-gradient-to-br from-white to-[#c9f1dc] text-6xl font-extrabold text-[#0c3d2a] max-xl:text-5xl`}>
                {initials(name || user.name)}
              </div>
            )}
            <PhotoActionBadges
              editing={detailsEditing}
              viewLabel={t("settings.profile.viewPhoto", "View photo")}
              uploadLabel={t("settings.profile.uploadPhoto", "Upload photo")}
              deleteLabel={t("settings.profile.deletePhoto", "Delete photo")}
            />
          </div>
          <div className="min-w-0 sm:relative sm:top-5">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#d7f1e2] px-3.5 py-2 text-sm font-semibold text-[#0c5a3d]">
              <UserRound className="h-4 w-4" /> {user.roleLabel}
            </span>
            <h2 className="mt-3 break-words text-3xl font-extrabold leading-tight text-ink">{user.name}</h2>
            <p className="mt-1 text-lg text-ink-muted">{user.roleLabel === "Admin" ? t("settings.profile.administrator", "Administrator") : user.roleLabel}</p>
            {/* Always takes its space (hidden until Edit) so the block above never shifts. */}
            <p className={`mt-2 text-sm text-ink-muted ${detailsEditing ? "" : "invisible"}`}>
              <span className="block">{t("settings.profile.photoHint", "Upload a clear photo (JPG, PNG or SVG)")}</span>
              <span className="block">{t("settings.profile.photoMax", "Max size: 5 MB")}</span>
            </p>
          </div>
        </div>

        <span aria-hidden="true" className="my-6 hidden bg-ink/10 lg:block" />

        <div className="min-w-0 px-5 py-6 sm:px-6">
          <div className="flex items-start gap-3">
            <div className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
              <UserRound className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold leading-tight text-ink">{t("settings.profile.personalDetails", "Personal Details")}</h3>
              <p className="mt-0.5 text-sm text-ink-muted">{t("settings.profile.personalDetailsHint", "Manage your basic information and account details.")}</p>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {(detailsEditing || saved) && (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!nameChanged && !saved}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-settings px-4 py-2 text-sm font-semibold text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-10"
                >
                  <Check className="h-4 w-4" /> {saved ? t("common.saved", "Saved") : t("common.save", "Save Changes")}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (detailsEditing) {
                    setName(user.name);
                    setSaveError(null);
                  }
                  setDetailsEditing((v) => !v);
                }}
                className={`group inline-flex items-center justify-center gap-2 rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors max-sm:min-h-10 ${
                  detailsEditing
                    ? "border-red-600 bg-white/60 text-red-600 hover:bg-red-600 hover:text-white"
                    : "border-[#0f7a52] bg-white/60 text-[#0c5a3d] hover:bg-white"
                }`}
              >
                {detailsEditing ? <X className="h-4 w-4 transition-transform duration-300 ease-out group-hover:rotate-180 group-focus-visible:rotate-180 motion-reduce:transition-none" /> : <Pencil className="h-4 w-4 fill-current" />}
                {detailsEditing ? t("common.cancel", "Cancel") : t("settings.profile.editDetails", "Edit Details")}
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
            <Field label={t("settings.profile.name", "Full Name")} required icon={<UserRound className="h-4 w-4" />}>
              <FlatInput value={name} onChange={(e) => setName(e.target.value)} disabled={!detailsEditing} className="pl-10" />
            </Field>
            <Field label={t("settings.profile.email", "Email")} required icon={<Mail className="h-4 w-4" />}>
              <FlatInput type="email" value={user.email} disabled className="pl-10" />
            </Field>
            <div className="min-w-0">
              <div className="mb-1.5 flex h-4 items-center justify-between gap-2">
                <span className="text-xs font-semibold leading-4 text-ink-muted">{t("settings.profile.phone", "Phone")}</span>
                {/* Sits on the label line, so showing it never changes the card height. */}
                {detailsEditing && phone.length > 0 && phone.length < PHONE_DIGITS && (
                  <span role="alert" className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 text-[11px] font-medium leading-4 text-red-700 ring-1 ring-red-200">
                    <AlertCircle className="h-3 w-3 shrink-0" /> {t("settings.profile.phoneRule", `Enter all ${PHONE_DIGITS} digits.`)}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <span className="block w-[132px] shrink-0">
                  <PhoneCountrySelect
                    value={countryIso}
                    onChange={setCountryIso}
                    disabled={!detailsEditing}
                    ariaLabel={t("settings.profile.countryCode", "Country code")}
                    searchPlaceholder={t("settings.profile.countrySearch", "Search country or code")}
                    className={flatField}
                  />
                </span>
                <span className="relative block min-w-0 flex-1">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={PHONE_DIGITS}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, PHONE_DIGITS))}
                    disabled={!detailsEditing}
                    placeholder="10 digit number"
                    aria-label={t("settings.profile.phone", "Phone")}
                    className={`${flatField} pl-10`}
                  />
                </span>
              </div>
            </div>
            <Field label={t("settings.profile.role", "Role")} icon={<Shield className="h-4 w-4" />}>
              <FlatSelect value={user.roleLabel} disabled onChange={() => undefined} className="pl-10">
                <option>{user.roleLabel}</option>
              </FlatSelect>
            </Field>
          </div>
          {saveError && <p role="alert" className="mt-3 text-xs text-red-600">{saveError}</p>}
        </div>
      </div>

      {user.hasPassword && (
        <div className="relative z-10 px-5 pb-5 sm:px-6">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#eefaf3] via-[#f1fbf6] to-[#e2f2fb] p-5 ring-1 ring-[#cfeadb]">
            <div className="relative flex flex-wrap items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-settings text-white shadow-neu-raised-sm">
                <Lock className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-bold leading-tight text-ink">{t("settings.profile.changePassword", "Change Password")}</h3>
                <p className="mt-0.5 text-sm text-ink-muted">{t("settings.profile.changePasswordHint", "Update your account password to keep it secure.")}</p>
              </div>
              {pwDone && (
                <p role="status" className="ml-auto inline-flex items-center gap-2 rounded-full bg-[#e3f6ec] px-4 py-2 text-sm font-medium text-[#067a4f] ring-1 ring-[#b8e6cd]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" /> {t("settings.profile.passwordUpdated", "Password updated. You stay signed in on this device.")}
                </p>
              )}
              {!pwDone && (pwError || mismatch) && (
                <p role="alert" className="ml-auto inline-flex items-center gap-2 rounded-full bg-red-50 px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0" /> {pwError ?? t("settings.profile.passwordMismatch", "The new passwords do not match.")}
                </p>
              )}
            </div>

            <div className="relative mt-4 grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,2fr)_1px_minmax(0,1fr)]">
              <div className="grid grid-cols-1 items-start gap-x-5 gap-y-3 lg:grid-cols-2">
                <Field label={t("settings.profile.currentPassword", "Current Password")} required className="lg:col-start-1 lg:row-start-1">
                  <PasswordInput value={currentPw} onChange={setCurrentPw} autoComplete="off" noAutofill label={t("settings.profile.currentPassword", "Current Password")} />
                </Field>
                <Field label={t("settings.profile.newPassword", "New Password")} required className="lg:col-start-1 lg:row-start-2">
                  <PasswordInput value={newPw} onChange={setNewPw} autoComplete="new-password" disabled={!currentPw} placeholder={currentPw ? t("settings.profile.newPasswordPlaceholder", "Enter a new password") : t("settings.profile.newPasswordLocked", "Enter your current password first")} label={t("settings.profile.newPassword", "New Password")} />
                </Field>
                <Field label={t("settings.profile.confirmPassword", "Confirm Password")} required className="lg:col-start-2 lg:row-start-1">
                  <PasswordInput value={confirmPw} onChange={setConfirmPw} autoComplete="new-password" disabled={!newPw} placeholder={newPw ? t("settings.profile.confirmPasswordPlaceholder", "Enter the new password again") : t("settings.profile.confirmPasswordLocked", "Enter the new password first")} label={t("settings.profile.confirmPassword", "Confirm Password")} />
                </Field>
                <button
                  type="button"
                  onClick={handleChangePassword}
                  disabled={pwBusy || !currentPw || !newPw || !confirmPw}
                  className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-settings px-6 py-3 text-base font-semibold text-white shadow-neu-raised-sm transition-all duration-200 ease-soft active:shadow-neu-pressed disabled:cursor-not-allowed disabled:opacity-60 lg:col-start-2 lg:row-start-2 lg:mt-[22px]"
                >
                  <KeyRound className="h-5 w-5" /> {t("settings.profile.changePassword", "Change Password")}
                </button>
              </div>

              <span aria-hidden="true" className="hidden bg-ink/10 lg:block" />

              <div className="rounded-2xl bg-white/70 p-4 ring-1 ring-[#cfeadb]">
                <p className="text-sm font-bold text-ink">{t("settings.profile.passwordStrength", "Password Strength")}</p>
                <div className="mt-3 flex items-center gap-3">
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#d9e7df]" role="img" aria-label={strength ? STRENGTH_LEVELS[strength - 1].label : "No password entered"}>
                    <span
                      className="block h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${strength * 25}%`,
                        backgroundImage: "linear-gradient(90deg,#ff3b7a,#ff8a3d,#ffd400,#a3e635,#10c98f)",
                        backgroundSize: strength ? `${10000 / (strength * 25)}% 100%` : undefined,
                      }}
                    />
                  </span>
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold"
                    style={strength ? { color: STRENGTH_LEVELS[strength - 1].color, backgroundColor: `${STRENGTH_LEVELS[strength - 1].color}1f` } : undefined}
                  >
                    {strength ? (
                      <>
                        {STRENGTH_LEVELS[strength - 1].label}
                        {strength === 4 && <CheckCircle2 className="h-4 w-4" />}
                      </>
                    ) : (
                      <span className="font-normal text-ink-muted">—</span>
                    )}
                  </span>
                </div>
                <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  {[
                    { ok: checks.length, text: t("settings.profile.ruleLength", `Min ${MIN_PASSWORD_LENGTH} characters`) },
                    { ok: checks.number, text: t("settings.profile.ruleNumber", "1 number") },
                    { ok: checks.upper, text: t("settings.profile.ruleUpper", "1 uppercase") },
                    { ok: checks.special, text: t("settings.profile.ruleSpecial", "1 special character") },
                  ].map((r) => (
                    <li key={r.text} className={`flex items-center gap-2 ${r.ok ? "text-ink" : "text-ink-muted"}`}>
                      {r.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0f9f6e]" /> : <Circle className="h-5 w-5 shrink-0 text-ink-muted/50" />}
                      {r.text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

          </div>
        </div>
      )}
    </section>
  );
}

function OrganizationCard() {
  const t = useT();
  const { activeOrg } = useSettings();
  const { user } = useAuth();
  const name = user?.tenant.name ?? activeOrg.name;
  // Only the logo is editable. The details on the right are shown read-only.
  const [editing, setEditing] = useState(false);

  return (
    <section className="glass-card relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 left-[18%] h-44 w-80 rounded-full bg-[#bff0dc]/40 blur-3xl" />
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_1px_minmax(0,7fr)]">
        <div className="flex items-center gap-6 px-5 py-6 max-sm:flex-col max-sm:text-center sm:px-6">
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label={t("settings.organization.uploadLogo", "Upload Logo")}
              className="group flex h-[204px] w-[204px] shrink-0 flex-col items-center justify-center gap-2.5 rounded-[2rem] max-xl:h-[170px] max-xl:w-[170px] border-2 border-dashed border-[#9fcdb4] bg-white/70 text-center transition-colors hover:border-[#0f7a52] hover:bg-white"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#d7f1e2] text-[#0c5a3d] transition-transform duration-200 group-hover:-translate-y-0.5">
                <Upload className="h-7 w-7" />
              </span>
              <span className="text-base font-semibold text-ink">{t("settings.organization.uploadLogo", "Upload Logo")}</span>
              <span className="px-3 text-xs leading-snug text-ink-muted">JPG, PNG or SVG (max 5 MB)</span>
            </button>
            <PhotoActionBadges
              editing={editing}
              rightClass="-bottom-3 -right-3"
              leftClass="-bottom-3 -left-3"
              viewLabel={t("settings.organization.viewLogo", "View logo")}
              uploadLabel={t("settings.organization.uploadLogoShort", "Upload logo")}
              deleteLabel={t("settings.organization.deleteLogo", "Delete logo")}
            />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#d7f1e2] px-3.5 py-2 text-sm font-semibold text-[#0c5a3d]">
              <Building2 className="h-4 w-4" /> {t("settings.organization.title", "Organization")}
            </span>
            <h2 className="mt-3 break-words text-3xl font-extrabold leading-tight text-ink">{name}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t("settings.organization.logo", "Organization Logo")}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2 max-sm:justify-center">
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className={`group inline-flex items-center justify-center gap-2 rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors max-sm:min-h-10 ${
                  editing
                    ? "border-red-600 bg-white/60 text-red-600 hover:bg-red-600 hover:text-white"
                    : "border-[#0f7a52] bg-white/60 text-[#0c5a3d] hover:bg-white"
                }`}
              >
                {editing ? <X className="h-4 w-4 transition-transform duration-300 ease-out group-hover:rotate-180 group-focus-visible:rotate-180 motion-reduce:transition-none" /> : <Pencil className="h-4 w-4 fill-current" />}
                {editing ? t("common.cancel", "Cancel") : t("settings.organization.editDetails", "Edit Details")}
              </button>
            </div>
          </div>
        </div>

        <span aria-hidden="true" className="my-6 hidden bg-ink/10 lg:block" />

        <div className="min-w-0 px-5 py-6 sm:px-6">
          <div className="flex items-start gap-3">
            <div className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
              <Building2 className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold leading-tight text-ink">{t("settings.organization.details", "Organization Details")}</h3>
              <p className="mt-0.5 text-sm text-ink-muted">{t("settings.organization.descriptionShort", "Your organization details and system information.")}</p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
            <Field label={t("settings.organization.name", "Organization Name")} required icon={<Building2 className="h-4 w-4" />} className="sm:col-start-1">
              <FlatInput value={name} disabled className="pl-10" />
            </Field>
            <Field label="GSTIN" icon={<CreditCard className="h-4 w-4" />} className="sm:col-start-1">
              <FlatInput value={activeOrg.gstin} disabled className="pl-10" />
            </Field>
            <Field label={t("settings.organization.industry", "Industry")} icon={<Layers3 className="h-4 w-4" />} className="sm:col-start-1">
              <FlatSelect value={activeOrg.industryType ?? ""} onChange={() => undefined} disabled className="pl-10">
                <option value="">Select industry</option>
                {INDUSTRIES.map((item) => <option key={item} value={item}>{item}</option>)}
              </FlatSelect>
            </Field>
            <div className="min-w-0 sm:col-start-2 sm:row-span-3 sm:row-start-1">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-ink-muted">{t("settings.organization.registeredAddress", "Registered Address")}</span>
                <span className="relative block">
                  <MapPin className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-muted" />
                  <textarea
                    value={activeOrg.registeredAddress}
                    readOnly
                    disabled
                    rows={4}
                    className={`${flatField} scrollbar-thin h-[132px] resize-none py-2.5 pl-10 leading-5`}
                  />
                </span>
              </label>
              <p className="mt-3 text-xs text-ink-muted">These details are used for compliance, billing and organization-wide preferences.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ProfileOrganizationTab({ showOrganization = true }: { showOrganization?: boolean }) {
  return (
    <div className="settings-overview scrollbar-thin min-h-0 flex-1 overflow-y-auto pr-0.5">
      <div className="grid grid-cols-1 items-start gap-3">
        <ProfileCard />
        {showOrganization && <OrganizationCard />}
      </div>
    </div>
  );
}

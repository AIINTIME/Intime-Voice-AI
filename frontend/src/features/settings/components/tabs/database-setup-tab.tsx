"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  Info,
  Layers,
  Check,
  Plug,
  RefreshCw,
  ShieldCheck,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { useAccess } from "@/lib/auth/use-access";
import { chooseManagedStorage, getStorageSettings, readSwitchConfirm, type StorageSettings, type StorageSwitchConfirm } from "@/features/settings/api/storage";
import { errorMessage } from "@/features/settings/api/users";
import { CustomServiceIllustration, ManagedServiceIllustration } from "./database-service-illustrations";
import { CustomServicesSetup, EMPTY_CUSTOM_CONFIGURATION } from "./custom-services-setup";
import { StorageSwitchConfirmDialog } from "./storage-switch-confirm-dialog";
import { RestoreFromOwnServices } from "./restore-from-own-services";
import styles from "./database-setup-tab.module.css";

type Choice = "managed" | "custom";
type SetupView = "choices" | "custom" | "managed";

const AWS_ICON = "/additional%20icon/Amazon-AWS.svg";
const PINECONE_ICON = "/additional%20icon/Pinecone.svg";

function Feature({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <li className={styles.feature}>
      <span className={styles.featureIcon} aria-hidden="true">
        {children}
      </span>
      <span className={styles.featureLabel}>{label}</span>
    </li>
  );
}

function ServiceArtwork({ custom = false }: { custom?: boolean }) {
  return (
    <div className={styles.artwork} aria-hidden="true">
      <svg className={styles.waves} viewBox="0 0 428 150" preserveAspectRatio="none" fill="none" focusable="false">
        <path d="M8 150C55 64 137 4 215 5C277 6 279 107 335 121L428 150H8Z" fill={custom ? "#dcd5fb" : "#c2f1e4"} fillOpacity=".65" />
        <path d="M175 150C247 94 306 14 377 49C405 62 420 87 440 109V150H175Z" fill="#bfeee5" fillOpacity=".7" />
      </svg>
      <div className={styles.illustration}>
        {custom ? <CustomServiceIllustration /> : <ManagedServiceIllustration />}
      </div>
    </div>
  );
}

/** Top-left badge of a choice card: says which of the two is in use now. Hidden until the server has told us the choice. */
function UseBadge({ active, label, idleLabel }: { active: boolean; label: string; idleLabel: string }) {
  return active ? (
    <span className={styles.inUse} role="status">
      <span className={styles.pulse} aria-hidden="true" />
      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  ) : (
    <span className={styles.notInUse}>
      <span className={styles.dash} aria-hidden="true" />
      {idleLabel}
    </span>
  );
}

export function DatabaseSetupTab() {
  const t = useT();
  const { settingsViewOnly } = useAccess();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [consent, setConsent] = useState(false);
  const [view, setView] = useState<SetupView>("choices");
  const [nextView, setNextView] = useState<SetupView | null>(null);
  const [customConfiguration, setCustomConfiguration] = useState(EMPTY_CUSTOM_CONFIGURATION);
  // What the server holds (never any secret). null until loaded, or if it could not be loaded.
  const [storage, setStorage] = useState<StorageSettings | null>(null);
  const [managedBusy, setManagedBusy] = useState(false);
  const [managedError, setManagedError] = useState("");
  // Set when the server says going back to Managed Services removes our records of the Knowledge Base and waits for the Admin to confirm.
  const [switchConfirm, setSwitchConfirm] = useState<StorageSwitchConfirm | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const hasNavigated = useRef(false);
  // Until the settings have been loaded from the server, this whole screen stays a preview and nothing is sent.
  const enabled = storage !== null;

  useEffect(() => {
    let cancelled = false;
    getStorageSettings()
      .then((settings) => {
        if (cancelled) return;
        setStorage(settings);
        if (settings.mode === "custom") {
          setCustomConfiguration((current) => ({
            ...current,
            region: settings.awsRegion ?? "",
            bucketName: settings.s3Bucket ?? "",
            host: settings.pineconeHost ?? "",
            indexName: settings.pineconeIndexName ?? "",
            namespace: settings.pineconeNamespace ?? "",
          }));
        }
      })
      .catch(() => {
        if (!cancelled) setStorage(null); // stays a preview: the buttons that talk to the server stay off
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const acceptManaged = async (confirmDelete = false) => {
    if (!enabled || managedBusy) return;
    setManagedBusy(true);
    setManagedError("");
    setSwitchError(null);
    try {
      setStorage(await chooseManagedStorage(confirmDelete));
      setSwitchConfirm(null);
      setConsent(false);
      openView("choices"); // stay on Database Setup: the card now shows Managed Services as in use
    } catch (err) {
      const needsConfirm = readSwitchConfirm(err);
      const message = errorMessage(err, t("settings.managedServices.failed", "Could not save your choice. Try again."));
      if (needsConfirm) setSwitchConfirm(needsConfirm); // nothing was removed or saved: ask first
      else if (confirmDelete) setSwitchError(message);
      else setManagedError(message);
    } finally {
      setManagedBusy(false);
    }
  };

  useEffect(() => {
    if (!hasNavigated.current) return;
    headingRef.current?.focus({ preventScroll: true });
    if (screenRef.current) screenRef.current.scrollTop = 0;
  }, [view]);

  const openView = (destination: SetupView) => {
    if (nextView || view === destination) return;
    hasNavigated.current = true;
    setNextView(destination);
  };

  // Shown in the card of the service in use, in place of its "Continue" button.
  const inUseDetails = (items: { label: string; value: string }[], note?: string) => (
    <div className="relative mt-auto overflow-hidden rounded-[12px] border border-[#e2e8f0] bg-white shadow-[0_2px_8px_rgba(15,23,42,0.05)]">
      <p className="border-b border-[#e2e8f0] bg-[#f8fafc] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#475569]">
        {t("settings.databaseSetup.activeConfiguration", "Active configuration")}
      </p>
      <dl className="divide-y divide-[#f1f5f9] px-4">
        {items.map((item) => (
          <div key={item.label} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-[12.5px] text-[#64748b]">{item.label}</dt>
            <dd className="min-w-0 break-all text-right text-[12.5px] font-semibold text-[#0f172a]">{item.value}</dd>
          </div>
        ))}
      </dl>
      {note ? (
        <p className="flex items-start gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-4 py-2.5 text-[12px] text-[#475569]">
          <Info size={14} className="mt-0.5 shrink-0 text-[#1d4ed8]" aria-hidden="true" />
          {note}
        </p>
      ) : null}
    </div>
  );

  return (
    <div
      key={view}
      ref={screenRef}
      className={cn("-ml-1 -mr-5 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pl-1 pr-5 scrollbar-thin max-sm:-mr-3 max-sm:pr-3", styles.screen, nextView && styles.screenLeaving)}
      aria-busy={nextView !== null}
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget || !nextView) return;
        setView(nextView);
        setNextView(null);
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        {view !== "choices" ? (
          <button
            type="button"
            onClick={() => openView("choices")}
            aria-label={t("settings.customServices.back", "Back to service selection")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/70 text-accent-blue-500 shadow-neu-raised-sm transition-colors hover:bg-white"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/70 text-accent-blue-500 shadow-neu-raised-sm">
            <Plug className="h-5 w-5" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <h3 ref={headingRef} tabIndex={-1} className="font-display text-lg font-bold text-ink focus:outline-none">
            {view === "custom"
              ? t("settings.customServices.title", "Custom Service Configuration")
              : view === "managed"
                ? t("settings.managedServices.title", "Managed Services Consent")
                : t("settings.integrationSetup.title", "Integration Setup")}
          </h3>
          <p className="text-xs text-ink-muted">
            {view === "custom" ? t("settings.customServices.subtitle", "Configure your AWS storage and Pinecone vector search.") : view === "managed" ? t("settings.managedServices.subtitle", "Review and accept before using Hi & Hello managed infrastructure.") : t(
              "settings.integrationSetup.subtitle",
              "Choose how you want to connect services for storage and vector search."
            )}
          </p>
        </div>
      </div>

      {enabled && !storage?.mode && !settingsViewOnly ? (
        <div role="status" className="flex shrink-0 items-center gap-4 rounded-[14px] border border-l-4 border-[#e2e8f0] border-l-[#1d4ed8] bg-white px-4 py-3 shadow-[0_2px_10px_rgba(19,43,32,0.06)]">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#dbeafe] text-[#1d4ed8]">
            <Info size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold text-[#0f172a]">{t("settings.databaseSetup.pendingTitle", "Storage not configured")}</p>
            <p className="mt-0.5 text-[13px] text-[#475569]">
              {t("settings.databaseSetup.selectOption", "Select a storage option below to start uploading Knowledge Base documents.")}
            </p>
          </div>
        </div>
      ) : null}

      {enabled && storage?.mode === "custom" && view !== "managed" ? (
        <RestoreFromOwnServices key={`${storage.s3Bucket}|${storage.pineconeIndexName}|${storage.pineconeNamespace ?? ""}`} />
      ) : null}

      {view === "custom" ? (
        <CustomServicesSetup
          value={customConfiguration}
          onChange={setCustomConfiguration}
          enabled={enabled}
          saved={storage}
          onSaved={(settings) => {
            setStorage(settings);
            openView("choices"); // saved: back to service selection, where the card shows these details as in use
          }}
        />
      ) : view === "managed" ? (
        <section className="flex flex-col gap-5 rounded-2xl border border-white/70 bg-white/70 p-4 shadow-neu-raised-sm sm:p-6" aria-labelledby="managed-consent-title">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-blue-50 text-accent-blue-500">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <h4 id="managed-consent-title" className="font-display text-base font-bold text-ink">
              {t("settings.managedServices.heading", "Use Hi & Hello Managed Services")}
            </h4>
          </div>
          <p className="text-sm text-ink-muted">
            {t(
              "settings.managedServices.intro",
              "Hi & Hello will host your file storage and vector search on platform-managed infrastructure. By continuing, you confirm the following:"
            )}
          </p>
          <ul className="flex flex-col gap-2.5 text-sm text-ink">
            {[
              t("settings.managedServices.point1", "Your files and the vector data derived from them are stored and processed on infrastructure managed by Hi & Hello."),
              t("settings.managedServices.point2", "You do not need to provide AWS or Pinecone credentials."),
              t("settings.managedServices.point3", "You have the authority to share this data on behalf of your organization."),
              t("settings.managedServices.point4", "You can switch to your own AWS and Pinecone accounts later from Integrations."),
              ...(storage?.mode === "custom"
                ? [
                    t(
                      "settings.managedServices.pointKept",
                      "Nothing is deleted in your own AWS and Pinecone: your files and search data stay with you until you delete them. Hi & Hello removes its records of your collections and files and your saved keys. If you switch back, you enter your details again."
                    ),
                  ]
                : []),
            ].map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-blue-500" aria-hidden="true" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-accent-blue-200 bg-accent-blue-50/60 p-4 text-sm text-ink">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#159763]"
            />
            <span>
              {t(
                "settings.managedServices.consent",
                "I have read and agree to use Hi & Hello Managed Services for storage and vector search."
              )}
            </span>
          </label>
          {managedError ? (
            <p role="alert" className="text-xs font-medium text-red-700">{managedError}</p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => openView("choices")}
              className="inline-flex items-center gap-2 rounded-xl border border-white/60 bg-white/60 px-4 py-2.5 text-sm font-medium text-ink shadow-neu-raised-sm max-sm:min-h-11"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t("common.back", "Back")}
            </button>
            <button
              type="button"
              disabled={!consent || !enabled || managedBusy}
              onClick={() => void acceptManaged()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-settings px-5 py-2.5 text-sm font-medium text-white shadow-neu-raised-sm transition-all duration-200 ease-soft disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-11"
            >
              {t("settings.managedServices.continue", "Accept and continue")}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className={styles.cards}>
            {/* Managed */}
            <article
              aria-labelledby="database-managed-title"
              onClick={() => setChoice("managed")}
              className={cn(
                styles.card,
                storage?.mode === "managed" && styles.active,
                choice === "managed" && styles.selected
              )}
            >
              {storage?.mode ? (
                <UseBadge
                  active={storage.mode === "managed"}
                  label={t("settings.databaseSetup.inUseNow", "In use now")}
                  idleLabel={t("settings.databaseSetup.notInUse", "Not in use")}
                />
              ) : null}
              <span className={styles.recommended}>
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {t("settings.integrationSetup.recommended", "Recommended")}
              </span>
              <ServiceArtwork />
              <div className={styles.copy}>
                <h4 id="database-managed-title" className={styles.title}>
                  {t("settings.integrationSetup.managedTitle", "Use Hi & Hello Managed Services")}
                </h4>
                <p className={styles.description}>
                  {t(
                    "settings.integrationSetup.managedDesc",
                    "We manage the infrastructure for you. No manual AWS or Pinecone credentials required."
                  )}
                </p>
              </div>
              <ul className={styles.features}>
                <Feature label={t("settings.integrationSetup.fasterSetup", "Faster setup")}>
                  <Zap className="h-5 w-5" />
                </Feature>
                <Feature label={t("settings.integrationSetup.platformManaged", "Platform-managed")}>
                  <Layers className="h-5 w-5" />
                </Feature>
                <Feature label={t("settings.integrationSetup.lessConfig", "Less configuration")}>
                  <Settings className="h-5 w-5" />
                </Feature>
              </ul>
              {storage?.mode === "managed" ? (
                inUseDetails([
                  { label: t("settings.databaseSetup.field.acceptedBy", "Accepted by"), value: storage.consent?.acceptedByEmail ?? "an Admin" },
                  {
                    label: t("settings.databaseSetup.field.acceptedOn", "Accepted on"),
                    value: storage.consent?.acceptedAt ? new Date(storage.consent.acceptedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "",
                  },
                ])
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setChoice("managed");
                    openView("managed");
                  }}
                  aria-pressed={choice === "managed"}
                  className={cn(styles.button, choice === "managed" ? styles.buttonActive : styles.buttonIdle)}
                >
                  {t("settings.integrationSetup.managedCta", "Continue with Managed Services")}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </article>

            {/* Custom */}
            <article
              aria-labelledby="database-custom-title"
              onClick={() => setChoice("custom")}
              className={cn(
                styles.card,
                styles.custom,
                storage?.mode === "custom" && styles.active,
                choice === "custom" && styles.selected
              )}
            >
              {storage?.mode ? (
                <UseBadge
                  active={storage.mode === "custom"}
                  label={t("settings.databaseSetup.inUseNow", "In use now")}
                  idleLabel={t("settings.databaseSetup.notInUse", "Not in use")}
                />
              ) : null}
              <ServiceArtwork custom />
              <div className={styles.copy}>
                <h4 id="database-custom-title" className={styles.title}>
                  {t("settings.integrationSetup.customTitle", "Use Your Own Services")}
                </h4>
                <p className={styles.description}>
                  {t(
                    "settings.integrationSetup.customDesc",
                    "Connect your own AWS and Pinecone accounts for full control over storage and vector search."
                  )}
                </p>
              </div>
              <ul className={styles.features}>
                <Feature label={t("settings.integrationSetup.bringAws", "Bring your own AWS")}>
                  <Image src={AWS_ICON} alt="AWS" width={24} height={24} unoptimized />
                </Feature>
                <Feature label={t("settings.integrationSetup.bringPinecone", "Bring your own Pinecone")}>
                  <Image src={PINECONE_ICON} alt="Pinecone" width={24} height={24} unoptimized />
                </Feature>
                <Feature label={t("settings.integrationSetup.fullControl", "Full control")}>
                  <SlidersHorizontal className="h-5 w-5" />
                </Feature>
              </ul>
              {storage?.mode === "custom" ? (
                inUseDetails(
                  [
                    { label: t("settings.databaseSetup.field.bucket", "S3 bucket"), value: storage.s3Bucket ?? "" },
                    { label: t("settings.databaseSetup.field.index", "Pinecone index"), value: storage.pineconeIndexName ?? "" },
                  ],
                  storage.hasDocuments
                    ? t(
                        "settings.databaseSetup.hasDocuments",
                        "Your Knowledge Base files are in your own services. To use different own services, switch to Hi & Hello Managed Services first."
                      )
                    : undefined
                )
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setChoice("custom");
                    openView("custom");
                  }}
                  aria-pressed={choice === "custom"}
                  className={cn(styles.button, choice === "custom" ? styles.buttonActive : styles.buttonIdle)}
                >
                  {t("settings.integrationSetup.customCta", "Continue with Custom Services")}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </article>
          </div>

          <div className="flex shrink-0 items-center gap-4 rounded-[14px] border border-[#e2e8f0] bg-white px-4 py-3.5 shadow-[0_4px_14px_rgba(21,128,61,0.08)]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-[#e8f7ef] text-[#1d7a52]">
              <RefreshCw size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[#14422e]">{t("settings.integrationSetup.flexibleTitle", "Your configuration stays flexible")}</p>
              <p className="mt-0.5 text-[12.5px] text-[#47685a]">
                {t("settings.integrationSetup.flexibleNote", "You can change your database service later from this page, as your organization's needs evolve.")}
              </p>
            </div>
          </div>
        </>
      )}
      {switchConfirm ? (
        <StorageSwitchConfirmDialog
          counts={switchConfirm}
          busy={managedBusy}
          error={switchError}
          onCancel={() => {
            setSwitchConfirm(null);
            setSwitchError(null);
          }}
          onConfirm={() => void acceptManaged(true)}
        />
      ) : null}
    </div>
  );
}

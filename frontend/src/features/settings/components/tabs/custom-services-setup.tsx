"use client";

import { useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import {
  Check,
  CheckCircle2,
  CircleAlert,
  Cylinder,
  Eye,
  EyeOff,
  Folder,
  KeyRound,
  Layers,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  RefreshCw,
  Save,
  Server,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/language-provider";
import { FormSelect } from "@/components/ui/form-select";
import { readSwitchConfirm, saveCustomStorage, testStorage, type CustomStorageInput, type ServiceCheck, type StorageSettings, type StorageSwitchConfirm } from "@/features/settings/api/storage";
import { errorMessage } from "@/features/settings/api/users";
import { StorageSwitchConfirmDialog } from "./storage-switch-confirm-dialog";
import styles from "./custom-services-setup.module.css";

export interface CustomServicesConfiguration {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  bucketName: string;
  apiKey: string;
  host: string;
  indexName: string;
  namespace: string;
}

export const EMPTY_CUSTOM_CONFIGURATION: CustomServicesConfiguration = {
  accessKeyId: "",
  secretAccessKey: "",
  region: "",
  bucketName: "",
  apiKey: "",
  host: "",
  indexName: "",
  namespace: "",
};

type FieldName = keyof CustomServicesConfiguration;
type FieldErrors = Partial<Record<FieldName, string>>;

const REGIONS = [
  ["us-east-1", "US East (N. Virginia)"],
  ["us-east-2", "US East (Ohio)"],
  ["us-west-1", "US West (N. California)"],
  ["us-west-2", "US West (Oregon)"],
  ["eu-west-1", "Europe (Ireland)"],
  ["eu-west-2", "Europe (London)"],
  ["eu-central-1", "Europe (Frankfurt)"],
  ["ap-south-1", "Asia Pacific (Mumbai)"],
  ["ap-southeast-1", "Asia Pacific (Singapore)"],
  ["ap-southeast-2", "Asia Pacific (Sydney)"],
  ["ap-northeast-1", "Asia Pacific (Tokyo)"],
];

function ConfigurationField({
  name, label, placeholder, icon: Icon, value, onChange, error, secret = false, optional = false, disabled = false,
}: {
  name: FieldName;
  label: string;
  placeholder: string;
  icon: LucideIcon;
  value: string;
  onChange: (name: FieldName, value: string) => void;
  error?: string;
  secret?: boolean;
  optional?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const id = `database-custom-${name}`;
  const inputProps = {
    id,
    name,
    value,
    disabled,
    required: !optional,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${id}-error` : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(name, event.target.value),
  };

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {!optional && <span className={styles.required} aria-hidden="true"> *</span>}
      </label>
      <div className={cn(styles.inputShell, error && styles.invalid)}>
        {name !== "region" && <Icon className={styles.fieldIcon} size={17} strokeWidth={1.8} aria-hidden="true" />}
        {name === "region" ? (
          // The app's own dropdown, not the browser's: it can be styled. The icon sits inside it, so the list is as wide as the field.
          <FormSelect
            id={id}
            value={value}
            onChange={(next) => onChange(name, next)}
            options={REGIONS.map(([code, region]) => ({ value: code, label: `${region} — ${code}` }))}
            ariaLabel={label}
            placeholder={placeholder}
            disabled={disabled}
            tone="graphite"
            leading={<Icon className={styles.selectIcon} size={17} strokeWidth={1.8} aria-hidden="true" />}
            className={cn(styles.input, styles.selectTrigger)}
          />
        ) : (
          <input
            {...inputProps}
            className={styles.input}
            type={secret && !visible ? "password" : "text"}
            placeholder={placeholder}
            // Chrome ignores "off" on password fields and fills saved logins; "new-password" stops it.
            autoComplete={secret ? "new-password" : "off"}
            data-1p-ignore
            data-lpignore="true"
            data-form-type="other"
            spellCheck={false}
            autoCapitalize="none"
          />
        )}
        {secret && (
          <button
            type="button"
            className={styles.visibilityButton}
            disabled={disabled}
            onClick={() => setVisible((current) => !current)}
            aria-label={`${visible ? t("common.hide", "Hide") : t("common.show", "Show")} ${label}`}
            aria-pressed={visible}
            aria-controls={id}
          >
            {visible ? <Eye size={17} aria-hidden="true" /> : <EyeOff size={17} aria-hidden="true" />}
          </button>
        )}
      </div>
      {error && <p id={`${id}-error`} className={styles.fieldError}>{error}</p>}
    </div>
  );
}

/** Which secret each form field is, as the backend names them in `secretFieldsSet`. */
const SECRET_NAMES: Partial<Record<FieldName, string>> = {
  accessKeyId: "aws_access_key_id",
  secretAccessKey: "aws_secret_access_key",
  apiKey: "pinecone_api_key",
};

type Checks = { aws: ServiceCheck | null; pinecone: ServiceCheck | null };
type Notice = { kind: "ok" | "error"; text: string } | null;

export function CustomServicesSetup({ value, onChange, enabled, saved: savedSettings, onSaved }: {
  value: CustomServicesConfiguration;
  onChange: (configuration: CustomServicesConfiguration) => void;
  /** False while the server switch is off: the form is shown but cannot be used. */
  enabled: boolean;
  /** What the server already holds (never the secrets), or null before it has loaded. */
  saved: StorageSettings | null;
  onSaved: (settings: StorageSettings) => void;
}) {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [checks, setChecks] = useState<Checks>({ aws: null, pinecone: null });
  // Set when the server says this save would delete the Knowledge Base kept in Hi & Hello storage and waits for the Admin to confirm.
  const [switchConfirm, setSwitchConfirm] = useState<StorageSwitchConfirm | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const isSaved = (name: FieldName) => {
    const secret = SECRET_NAMES[name];
    return Boolean(secret && savedSettings?.secretFieldsSet.includes(secret));
  };

  const changeField = (name: FieldName, next: string) => {
    onChange({ ...value, [name]: next });
    setErrors((current) => ({ ...current, [name]: undefined }));
    setSaved(false);
    setNotice(null);
    setChecks({ aws: null, pinecone: null });
  };

  const validate = () => {
    const nextErrors: FieldErrors = {};
    for (const name of Object.keys(value) as FieldName[]) {
      if (name !== "namespace" && !value[name].trim() && !isSaved(name)) {
        nextErrors[name] = t("settings.customServices.required", "This field is required.");
      }
    }
    if (value.host.trim()) {
      try {
        const host = new URL(value.host.includes("://") ? value.host.trim() : `https://${value.host.trim()}`);
        if (host.protocol !== "https:" || !host.hostname.includes(".") || /\s/.test(value.host) || host.username || host.password || host.search || host.hash || host.pathname !== "/") {
          nextErrors.host = t("settings.customServices.invalidHost", "Enter a valid Pinecone host, e.g. your-project.svc.pinecone.io.");
        }
      } catch {
        nextErrors.host = t("settings.customServices.invalidHost", "Enter a valid Pinecone host, e.g. your-project.svc.pinecone.io.");
      }
    }
    setErrors(nextErrors);
    const firstError = (Object.keys(nextErrors) as FieldName[])[0];
    if (firstError) {
      (formRef.current?.elements.namedItem(firstError) as HTMLElement | null)?.focus();
      setNotice(null);
      return false;
    }
    return true;
  };

  const toInput = (): CustomStorageInput => ({
    awsAccessKeyId: value.accessKeyId.trim(),
    awsSecretAccessKey: value.secretAccessKey.trim(),
    awsRegion: value.region,
    s3Bucket: value.bucketName.trim(),
    pineconeApiKey: value.apiKey.trim(),
    pineconeHost: value.host.trim(),
    pineconeIndexName: value.indexName.trim(),
    pineconeNamespace: value.namespace.trim() || null,
  });

  const runAction = async (action: "test" | "save", confirmDelete = false) => {
    if (busy || !enabled || !validate()) return;
    setBusy(action);
    setNotice(null);
    setSwitchError(null);
    try {
      if (action === "test") {
        // Really connects to AWS and Pinecone with these details. Nothing is saved.
        const result = await testStorage(toInput());
        setChecks(result);
        setNotice(
          result.aws.ok && result.pinecone.ok
            ? { kind: "ok", text: t("settings.customServices.testPassed", "Both connections work. Press Save Changes to use them.") }
            : { kind: "error", text: t("settings.customServices.testFailed", "A connection failed. Nothing was saved.") },
        );
      } else {
        // The server tests again and saves only if both connections work, so "Saved" always means "connected".
        const result = await saveCustomStorage({ ...toInput(), confirmDelete });
        setSwitchConfirm(null);
        onSaved(result);
        setChecks({ aws: { ok: true, message: "" }, pinecone: { ok: true, message: "" } });
        setSaved(true);
        // The secret keys are not kept in the browser after saving. A blank field means "keep the saved key".
        onChange({ ...value, accessKeyId: "", secretAccessKey: "", apiKey: "" });
        setNotice({ kind: "ok", text: t("settings.customServices.savedLive", "Saved. New files and searches now use your own AWS and Pinecone.") });
      }
    } catch (err) {
      const needsConfirm = action === "save" ? readSwitchConfirm(err) : null;
      if (needsConfirm) {
        setSwitchConfirm(needsConfirm); // nothing was deleted or saved: ask first
      } else if (confirmDelete) {
        setSwitchError(errorMessage(err, t("settings.customServices.requestFailed", "Could not reach the server. Try again.")));
      } else {
        setNotice({ kind: "error", text: errorMessage(err, t("settings.customServices.requestFailed", "Could not reach the server. Try again.")) });
      }
    } finally {
      setBusy(null);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runAction("save");
  };

  const common = { onChange: changeField, disabled: busy !== null || !enabled };
  const field = (name: FieldName, label: string, placeholder: string, icon: LucideIcon, secret = false, optional = false) => {
    const keep = isSaved(name);
    return (
      <ConfigurationField
        key={name}
        {...common}
        name={name}
        label={label}
        placeholder={keep ? t("settings.customServices.keepSaved", "Saved. Leave blank to keep it.") : placeholder}
        icon={icon}
        value={value[name]}
        error={errors[name]}
        secret={secret}
        optional={optional || keep}
      />
    );
  };

  const badge = (check: ServiceCheck | null) => {
    if (busy !== null) return { className: styles.checking, label: t("settings.customServices.checking", "Checking fields") };
    if (check) {
      return check.ok
        ? { className: styles.connected, label: t("settings.customServices.connected", "Connected") }
        : { className: styles.failed, label: t("settings.customServices.failedBadge", "Failed") };
    }
    return savedSettings?.mode === "custom"
      ? { className: styles.connected, label: t("settings.customServices.connected", "Connected") }
      : { className: undefined, label: t("settings.customServices.notConnected", "Not Connected") };
  };
  const awsBadge = badge(checks.aws);
  const pineconeBadge = badge(checks.pinecone);
  const detail = (check: ServiceCheck | null) =>
    check && check.message ? (
      <p className={cn(styles.notice, !check.ok && styles.noticeError)} role={check.ok ? "status" : "alert"}>
        {check.ok ? <CheckCircle2 size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
        <span>{check.message}</span>
      </p>
    ) : null;

  return (
    <>
    <form ref={formRef} className={styles.form} onSubmit={submit} noValidate aria-busy={busy !== null}>
      <div className={styles.panels}>
        <section className={styles.panel} aria-labelledby="database-aws-title">
          <header className={styles.panelHeader}>
            <span className={styles.providerIcon}>
              <Image src="/additional%20icon/Amazon-AWS.svg" alt="" width={42} height={42} unoptimized />
            </span>
            <div className={styles.providerCopy}>
              <h4 id="database-aws-title" className={styles.panelTitle}>{t("settings.customServices.awsTitle", "AWS Configuration")}</h4>
              <p className={styles.panelDescription}>{t("settings.customServices.awsDescription", "Connect your AWS account to use S3 for file storage.")}</p>
            </div>
            <span className={cn(styles.connectionStatus, awsBadge.className)}>
              <span className={styles.statusDot} aria-hidden="true" />
              {awsBadge.label}
            </span>
          </header>
          <div className={styles.fields}>
            {field("accessKeyId", t("settings.customServices.accessKeyId", "Access Key ID"), t("settings.customServices.accessKeyPlaceholder", "Enter AWS Access Key ID"), KeyRound)}
            {field("secretAccessKey", t("settings.customServices.secretAccessKey", "Secret Access Key"), t("settings.customServices.secretKeyPlaceholder", "Enter AWS Secret Access Key"), LockKeyhole, true)}
            {field("region", t("settings.customServices.region", "Region"), t("settings.customServices.regionPlaceholder", "Select AWS Region"), MapPin)}
            {field("bucketName", t("settings.customServices.bucketName", "S3 Bucket Name"), t("settings.customServices.bucketPlaceholder", "Enter S3 Bucket Name"), Cylinder)}
            {detail(checks.aws)}
          </div>
        </section>

        <section className={styles.panel} aria-labelledby="database-pinecone-title">
          <header className={styles.panelHeader}>
            <span className={styles.providerIcon}>
              <Image src="/additional%20icon/Pinecone.svg" alt="" width={38} height={38} unoptimized />
            </span>
            <div className={styles.providerCopy}>
              <h4 id="database-pinecone-title" className={styles.panelTitle}>{t("settings.customServices.pineconeTitle", "Pinecone Configuration")}</h4>
              <p className={styles.panelDescription}>{t("settings.customServices.pineconeDescription", "Connect your Pinecone account for vector search.")}</p>
              <p className={styles.panelDescription}>
                {t(
                  "settings.customServices.pineconeIndexHelp",
                  "Use an index with built-in embedding and a text field called chunk_text. A classic integrated index and a Documents index both work. For a Documents index, declare chunk_text as a text (string) field with embedding, and keep its text stored."
                )}
              </p>
            </div>
            <span className={cn(styles.connectionStatus, pineconeBadge.className)}>
              <span className={styles.statusDot} aria-hidden="true" />
              {pineconeBadge.label}
            </span>
          </header>
          <div className={styles.fields}>
            {field("apiKey", t("settings.customServices.apiKey", "API Key"), t("settings.customServices.apiKeyPlaceholder", "Enter Pinecone API Key"), KeyRound, true)}
            {field("host", t("settings.customServices.host", "Environment / Host"), t("settings.customServices.hostPlaceholder", "e.g., your-project.svc.pinecone.io"), Server)}
            {field("indexName", t("settings.customServices.indexName", "Index Name"), t("settings.customServices.indexPlaceholder", "Enter Index Name"), Layers)}
            {field("namespace", t("settings.customServices.namespace", "Namespace (Optional)"), t("settings.customServices.namespacePlaceholder", "Enter Namespace (e.g., default)"), Folder, false, true)}
            {detail(checks.pinecone)}
          </div>
        </section>
      </div>

      <div className={styles.actions}>
        <button type="button" className={cn(styles.actionButton, styles.testButton)} disabled={busy !== null || !enabled} onClick={() => void runAction("test")}>
          {busy === "test" ? <LoaderCircle size={16} className={styles.spinner} aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
          {busy === "test" ? t("settings.customServices.testing", "Checking...") : t("settings.customServices.test", "Test Connections")}
        </button>
        <div className={styles.feedback} role="status" aria-live="polite" aria-atomic="true">
          {notice && (
            <p className={cn(styles.notice, notice.kind === "error" && styles.noticeError)}>
              {notice.kind === "ok" ? <CheckCircle2 size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
              <span>{notice.text}</span>
            </p>
          )}
        </div>
        <button type="submit" className={cn(styles.actionButton, styles.saveButton)} disabled={busy !== null || !enabled}>
          {busy === "save" ? <LoaderCircle size={16} className={styles.spinner} aria-hidden="true" /> : saved ? <Check size={16} aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
          {busy === "save" ? t("settings.customServices.saving", "Saving...") : saved ? t("settings.customServices.savedButton", "Saved") : t("settings.customServices.save", "Save Changes")}
        </button>
      </div>
    </form>
    {switchConfirm ? (
      <StorageSwitchConfirmDialog
        counts={switchConfirm}
        busy={busy === "save"}
        error={switchError}
        onCancel={() => {
          setSwitchConfirm(null);
          setSwitchError(null);
        }}
        onConfirm={() => void runAction("save", true)}
      />
    ) : null}
    </>
  );
}

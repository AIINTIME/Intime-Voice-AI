"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import {
  Check,
  CheckCircle2,
  ChevronDown,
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
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange(name, event.target.value),
  };

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {!optional && <span className={styles.required} aria-hidden="true"> *</span>}
      </label>
      <div className={cn(styles.inputShell, error && styles.invalid)}>
        <Icon className={styles.fieldIcon} size={17} strokeWidth={1.8} aria-hidden="true" />
        {name === "region" ? (
          <>
            <select {...inputProps} className={cn(styles.input, styles.select, !value && styles.placeholder)}>
              <option value="" disabled>{placeholder}</option>
              {REGIONS.map(([code, region]) => <option key={code} value={code}>{region} — {code}</option>)}
            </select>
            <ChevronDown className={styles.selectChevron} size={16} aria-hidden="true" />
          </>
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

export function CustomServicesSetup({ value, onChange }: {
  value: CustomServicesConfiguration;
  onChange: (configuration: CustomServicesConfiguration) => void;
}) {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const actionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => () => {
    if (actionTimer.current !== null) clearTimeout(actionTimer.current);
  }, []);

  const changeField = (name: FieldName, next: string) => {
    onChange({ ...value, [name]: next });
    setErrors((current) => ({ ...current, [name]: undefined }));
    setSaved(false);
    setNotice("");
  };

  const validate = () => {
    const nextErrors: FieldErrors = {};
    for (const name of Object.keys(value) as FieldName[]) {
      if (name !== "namespace" && !value[name].trim()) {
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
      setNotice("");
      return false;
    }
    return true;
  };

  const runAction = (action: "test" | "save") => {
    if (busy || !validate()) return;
    setBusy(action);
    setNotice("");
    // Frontend preview only: no credentials are sent or persisted to browser storage.
    actionTimer.current = setTimeout(() => {
      setBusy(null);
      if (action === "save") {
        setSaved(true);
        setNotice(t("settings.customServices.saved", "Changes saved for this session."));
      } else {
        setNotice(t("settings.customServices.validated", "Configuration validated. Live connections have not been tested."));
      }
      actionTimer.current = null;
    }, action === "test" ? 900 : 650);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    runAction("save");
  };

  const common = { onChange: changeField, disabled: busy !== null };
  const field = (name: FieldName, label: string, placeholder: string, icon: LucideIcon, secret = false, optional = false) => (
    <ConfigurationField key={name} {...common} name={name} label={label} placeholder={placeholder} icon={icon} value={value[name]} error={errors[name]} secret={secret} optional={optional} />
  );

  return (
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
            <span className={cn(styles.connectionStatus, busy === "test" && styles.checking)}>
              <span className={styles.statusDot} aria-hidden="true" />
              {busy === "test" ? t("settings.customServices.checking", "Checking fields") : t("settings.customServices.notConnected", "Not Connected")}
            </span>
          </header>
          <div className={styles.fields}>
            {field("accessKeyId", t("settings.customServices.accessKeyId", "Access Key ID"), t("settings.customServices.accessKeyPlaceholder", "Enter AWS Access Key ID"), KeyRound)}
            {field("secretAccessKey", t("settings.customServices.secretAccessKey", "Secret Access Key"), t("settings.customServices.secretKeyPlaceholder", "Enter AWS Secret Access Key"), LockKeyhole, true)}
            {field("region", t("settings.customServices.region", "Region"), t("settings.customServices.regionPlaceholder", "Select AWS Region"), MapPin)}
            {field("bucketName", t("settings.customServices.bucketName", "S3 Bucket Name"), t("settings.customServices.bucketPlaceholder", "Enter S3 Bucket Name"), Cylinder)}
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
            </div>
            <span className={cn(styles.connectionStatus, busy === "test" && styles.checking)}>
              <span className={styles.statusDot} aria-hidden="true" />
              {busy === "test" ? t("settings.customServices.checking", "Checking fields") : t("settings.customServices.notConnected", "Not Connected")}
            </span>
          </header>
          <div className={styles.fields}>
            {field("apiKey", t("settings.customServices.apiKey", "API Key"), t("settings.customServices.apiKeyPlaceholder", "Enter Pinecone API Key"), KeyRound, true)}
            {field("host", t("settings.customServices.host", "Environment / Host"), t("settings.customServices.hostPlaceholder", "e.g., your-project.svc.pinecone.io"), Server)}
            {field("indexName", t("settings.customServices.indexName", "Index Name"), t("settings.customServices.indexPlaceholder", "Enter Index Name"), Layers)}
            {field("namespace", t("settings.customServices.namespace", "Namespace (Optional)"), t("settings.customServices.namespacePlaceholder", "Enter Namespace (e.g., default)"), Folder, false, true)}
          </div>
        </section>
      </div>

      <div className={styles.actions}>
        <button type="button" className={cn(styles.actionButton, styles.testButton)} disabled={busy !== null} onClick={() => runAction("test")}>
          {busy === "test" ? <LoaderCircle size={16} className={styles.spinner} aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
          {busy === "test" ? t("settings.customServices.testing", "Checking...") : t("settings.customServices.test", "Test Connections")}
        </button>
        <div className={styles.feedback} role="status" aria-live="polite" aria-atomic="true">
          {notice && <p className={styles.notice}><CheckCircle2 size={16} aria-hidden="true" /><span>{notice}</span></p>}
        </div>
        <button type="submit" className={cn(styles.actionButton, styles.saveButton)} disabled={busy !== null}>
          {busy === "save" ? <LoaderCircle size={16} className={styles.spinner} aria-hidden="true" /> : saved ? <Check size={16} aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
          {busy === "save" ? t("settings.customServices.saving", "Saving...") : saved ? t("settings.customServices.savedButton", "Saved") : t("settings.customServices.save", "Save Changes")}
        </button>
      </div>
    </form>
  );
}

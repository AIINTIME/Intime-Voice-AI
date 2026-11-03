"use client";

import { useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { MAX_ATTACHMENT_BYTES, checkFile, formatBytes } from "@/features/support/api/support";

/** Pick or drop files; shows what's chosen with a running total against the 20MB cap and refuses bad files
 *  immediately (the server enforces the same rules again). `usedBytes` = what the ticket already holds. */
export function AttachmentPicker({
  files,
  onChange,
  usedBytes = 0,
  compact = false,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  usedBytes?: number;
  compact?: boolean;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const total = files.reduce((sum, f) => sum + f.size, 0);

  const add = (incoming: FileList | File[]) => {
    setError(null);
    let running = usedBytes + total;
    const accepted: File[] = [];
    for (const file of Array.from(incoming)) {
      const problem = checkFile(file, running);
      if (problem) {
        setError(problem);
        continue;
      }
      running += file.size;
      accepted.push(file);
    }
    if (accepted.length) onChange([...files, ...accepted]);
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(e.dataTransfer.files);
        }}
        className={cn(
          "flex items-center justify-center gap-2 rounded-xl border border-dashed px-3 text-xs text-ink-muted transition-colors dark:text-ink-dark-muted",
          compact ? "py-2" : "py-5",
          dragging ? "border-accent-blue-400 bg-accent-blue-500/10" : "border-ink/20 dark:border-white/20"
        )}
      >
        <Paperclip size={14} />
        <span>
          {t("campaigns.customerSupport.attach.dropHere", "Drop files here or")}{" "}
          <button type="button" onClick={() => inputRef.current?.click()} className="font-semibold text-accent-blue-600 hover:underline dark:text-accent-blue-400">
            {t("campaigns.customerSupport.attach.browse", "browse")}
          </button>
        </span>
        <span className="opacity-70">
          · {formatBytes(usedBytes + total)} / {formatBytes(MAX_ATTACHMENT_BYTES)}
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = ""; // allow picking the same file again after removing it
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-xs text-status-danger-text dark:text-status-danger">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <ul className="flex flex-col gap-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-ink/5 px-2.5 py-1.5 text-xs text-ink dark:bg-white/10 dark:text-ink-dark">
              <span className="min-w-0 truncate" title={f.name}>
                {f.name} <span className="text-ink-muted dark:text-ink-dark-muted">({formatBytes(f.size)})</span>
              </span>
              <button
                type="button"
                aria-label={t("campaigns.customerSupport.attach.remove", "Remove file")}
                onClick={() => onChange(files.filter((_, idx) => idx !== i))}
                className="shrink-0 text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

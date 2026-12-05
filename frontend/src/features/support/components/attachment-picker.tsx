"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, ImagePlus, Paperclip, Plus, UploadCloud, X } from "lucide-react";
import { AnimatedTrash } from "@/components/ui/animated-trash";
import { ImageViewer } from "@/features/support/components/image-viewer";
import { useT } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { MAX_ATTACHMENT_BYTES, checkFile, formatBytes } from "@/features/support/api/support";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"];
const extensionOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

/** One picked image as a square tile with its own View and Delete buttons. The object URL is released when the tile goes away. */
function ImageTile({ file, onView, onRemove }: { file: File; onView: (src: string, name: string) => void; onRemove: () => void }) {
  const t = useT();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    // Shown on the next frame, so the state is not set inside the effect body itself.
    const frame = requestAnimationFrame(() => setSrc(url));
    return () => {
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return (
    <li className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-xl border border-ink/10 bg-[#F4F8F6]">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local blob preview, not a remote image
          <img src={src} alt={file.name} className="h-full w-full object-cover" />
        ) : null}
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1.5 pt-7">
          <button
            type="button"
            disabled={!src}
            onClick={() => src && onView(src, file.name)}
            aria-label={`${t("support.tickets.view", "View")} ${file.name}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/95 px-2.5 text-[12px] font-semibold text-[#1B7A47] shadow-sm transition-colors hover:bg-white disabled:opacity-60 max-sm:h-10"
          >
            <Eye size={14} aria-hidden="true" />
            {t("support.tickets.view", "View")}
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`${t("campaigns.customerSupport.attach.remove", "Remove file")}: ${file.name}`}
            title={t("campaigns.customerSupport.attach.remove", "Remove file")}
            className="group inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/95 text-[#B42318] shadow-sm transition-colors hover:bg-[#FDECEA] max-sm:h-10 max-sm:w-10"
          >
            <AnimatedTrash size={15} />
          </button>
        </div>
      </div>
      <p className="mt-1.5 truncate text-[12px] font-medium text-ink" title={file.name}>{file.name}</p>
      <p className="text-[11.5px] text-ink-muted">{formatBytes(file.size)}</p>
    </li>
  );
}

/** Pick or drop files; shows what's chosen with a running total against the 20MB cap and refuses bad files
 *  immediately (the server enforces the same rules again). `usedBytes` = what the ticket already holds.
 *  With `imagesOnly` the picks show as a grid of picture tiles, each with View and Delete. */
export function AttachmentPicker({
  files,
  onChange,
  usedBytes = 0,
  compact = false,
  imagesOnly = false,
  maxFiles,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  usedBytes?: number;
  compact?: boolean;
  /** Accept pictures only (png, jpg, jpeg, gif, webp) and show a preview tile for each. */
  imagesOnly?: boolean;
  /** Most files that can be picked. Further files are refused with a message. */
  maxFiles?: number;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [viewing, setViewing] = useState<{ src: string; name: string } | null>(null);

  const total = files.reduce((sum, f) => sum + f.size, 0);

  const add = (incoming: FileList | File[]) => {
    setError(null);
    let running = usedBytes + total;
    const accepted: File[] = [];
    for (const file of Array.from(incoming)) {
      if (imagesOnly && !IMAGE_EXTENSIONS.includes(extensionOf(file.name))) {
        setError(`"${file.name}": ${t("support.tickets.attach.imagesOnly", "only images are allowed")} (${IMAGE_EXTENSIONS.join(", ")}).`);
        continue;
      }
      if (maxFiles !== undefined && files.length + accepted.length >= maxFiles) {
        setError(`${t("support.tickets.attach.maxFiles", "You can attach up to")} ${maxFiles} ${imagesOnly ? t("support.tickets.attach.images", "images") : t("support.tickets.attach.files", "files")}.`);
        break;
      }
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

  const usedAll = usedBytes + total;
  const percent = Math.min(100, Math.round((usedAll / MAX_ATTACHMENT_BYTES) * 100));
  const noun = imagesOnly ? t("support.tickets.attach.images", "images") : t("support.tickets.attach.files", "files");
  const atLimit = maxFiles !== undefined && files.length >= maxFiles;
  const openPicker = () => inputRef.current?.click();

  const browse = (
    <button type="button" onClick={openPicker} className="font-semibold text-[#1B7A47] underline-offset-2 hover:underline">
      {t("campaigns.customerSupport.attach.browse", "browse")}
    </button>
  );
  const hiddenInput = (
    <input
      ref={inputRef}
      type="file"
      multiple
      accept={imagesOnly ? "image/png,image/jpeg,image/gif,image/webp" : undefined}
      className="hidden"
      onChange={(e) => {
        if (e.target.files) add(e.target.files);
        e.target.value = ""; // allow picking the same file again after removing it
      }}
    />
  );
  const dropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      add(e.dataTransfer.files);
    },
  };

  /** How much of the allowance is used: the count and the size on their own line, and a bar under them. */
  const usage = (
    <div>
      <div className="flex items-center justify-between gap-3 text-[12.5px]">
        {maxFiles !== undefined ? (
          <span className="font-semibold text-ink">
            {files.length} <span className="font-normal text-ink-muted">{t("support.tickets.attach.of", "of")} {maxFiles} {noun}</span>
          </span>
        ) : (
          <span />
        )}
        <span className="font-semibold text-ink">
          {formatBytes(usedAll)} <span className="font-normal text-ink-muted">{t("support.tickets.attach.of", "of")} {formatBytes(MAX_ATTACHMENT_BYTES)}</span>
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t("support.tickets.attach.space", "Attachment space used")}>
        <span className={cn("block h-full rounded-full transition-[width]", percent >= 90 ? "bg-[#E5484D]" : "bg-[#1E9E5A]")} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );

  const errorBox = error && (
    <p role="alert" className="rounded-xl border border-[#F3C6C2] bg-[#FDECEA] px-3 py-2 text-[12.5px] font-semibold text-[#B42318]">
      {error}
    </p>
  );

  // Pictures: nothing picked yet shows the big drop box; once there are pictures they become a grid of tiles with an "Add" tile after them.
  if (imagesOnly && !compact) {
    return (
      <div className="flex flex-col gap-3">
        <div {...dropHandlers} className={cn("rounded-2xl border border-dashed bg-white p-4 transition-colors", dragging ? "border-[#1E9E5A] bg-[#DFF4E8]" : "border-ink/20")}>
          {files.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 py-2 text-center">
              {/* The icon is the button: clicking it opens the file dialog. The small plus says "add". */}
              <button
                type="button"
                onClick={openPicker}
                aria-label={t("support.tickets.attach.addImages", "Add images")}
                title={t("support.tickets.attach.addImages", "Add images")}
                className="group relative mb-1 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#DFF4E8] text-[#1E9E5A] shadow-[inset_0_0_0_1px_rgba(30,158,90,0.18)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#CDEFDB] hover:shadow-[0_8px_18px_rgba(30,158,90,0.22),inset_0_0_0_1px_rgba(30,158,90,0.3)] active:translate-y-0 active:scale-95"
              >
                <ImagePlus size={30} strokeWidth={1.8} aria-hidden="true" />
                <span className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#1E9E5A] text-white shadow-[0_2px_6px_rgba(30,158,90,0.45)] ring-2 ring-white transition-transform duration-200 group-hover:rotate-90" aria-hidden="true">
                  <Plus size={14} strokeWidth={3} />
                </span>
              </button>
              <p className="text-[14px] font-semibold text-ink">{t("support.tickets.attach.dropOrClick", "Drop images here or click + to add")}</p>
              <p className="text-[12.5px] text-ink-muted">
                {t("support.tickets.attach.types", "PNG, JPG, GIF or WEBP")}
                {maxFiles !== undefined ? ` · ${t("support.tickets.attach.upTo", "up to")} ${maxFiles} ${noun}` : ""}
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {files.map((f, i) => (
                <ImageTile key={`${f.name}-${f.size}-${f.lastModified}-${i}`} file={f} onView={(src, name) => setViewing({ src, name })} onRemove={() => onChange(files.filter((_, idx) => idx !== i))} />
              ))}
              {!atLimit && (
                <li className="min-w-0">
                  <button
                    type="button"
                    onClick={openPicker}
                    aria-label={t("support.tickets.attach.addMore", "Add more images")}
                    className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#1E9E5A]/50 bg-[#F4FAF7] text-[#1B7A47] transition-colors hover:bg-[#DFF4E8]"
                  >
                    <Plus size={22} aria-hidden="true" />
                    <span className="text-[12px] font-semibold">{t("support.tickets.attach.addMoreShort", "Add more")}</span>
                  </button>
                </li>
              )}
            </ul>
          )}
          {files.length > 0 && <p className="mt-3 text-center text-[12px] text-ink-muted">{t("support.tickets.attach.dropMore", "You can also drop images anywhere in this box.")}</p>}
          <div className="mt-4 border-t border-ink/10 pt-3">{usage}</div>
          {hiddenInput}
        </div>
        {errorBox}
        {viewing && <ImageViewer src={viewing.src} name={viewing.name} onClose={() => setViewing(null)} />}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {compact ? (
        // The short one-line box used under the chat message field.
        <div {...dropHandlers} className={cn("flex items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-2 text-xs text-ink-muted transition-colors", dragging ? "border-[#1E9E5A] bg-[#DFF4E8]" : "border-ink/20")}>
          <Paperclip size={14} aria-hidden="true" />
          <span>
            {t("campaigns.customerSupport.attach.dropHere", "Drop files here or")} {browse}
          </span>
          <span className="opacity-70">
            · {maxFiles !== undefined && `${files.length} / ${maxFiles} · `}
            {formatBytes(usedAll)} / {formatBytes(MAX_ATTACHMENT_BYTES)}
          </span>
          {hiddenInput}
        </div>
      ) : (
        // Any file type: what to do, what is allowed and how much is used, each on its own line.
        <div {...dropHandlers} className={cn("rounded-2xl border border-dashed bg-white px-4 py-5 transition-colors", dragging ? "border-[#1E9E5A] bg-[#DFF4E8]" : "border-ink/20")}>
          <div className="flex flex-col items-center gap-1 text-center">
            <span className="mb-1 flex h-11 w-11 items-center justify-center rounded-xl bg-[#DFF4E8] text-[#1E9E5A]" aria-hidden="true">
              <UploadCloud size={22} strokeWidth={1.9} />
            </span>
            <p className="text-[14px] font-semibold text-ink">{t("campaigns.customerSupport.attach.dropHere", "Drop files here or")} {browse}</p>
            <p className="text-[12.5px] text-ink-muted">{t("support.tickets.attach.anyType", "Images, PDF, text, CSV, JSON, ZIP, Word or Excel")}</p>
          </div>
          <div className="mt-4 border-t border-ink/10 pt-3">{usage}</div>
          {hiddenInput}
        </div>
      )}
      {errorBox}
      {files.length > 0 && (
        <ul className="flex flex-col gap-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-ink/10 bg-[#F4F8F6] p-2 pl-3 pr-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-ink" title={f.name}>{f.name}</span>
                <span className="block text-[12px] text-ink-muted">{formatBytes(f.size)}</span>
              </span>
              <button
                type="button"
                aria-label={`${t("campaigns.customerSupport.attach.remove", "Remove file")}: ${f.name}`}
                onClick={() => onChange(files.filter((_, idx) => idx !== i))}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-[#FDECEA] hover:text-[#B42318] max-sm:h-10 max-sm:w-10"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

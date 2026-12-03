"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Crop, ImagePlus, Trash2, TriangleAlert } from "lucide-react";
import type { Area } from "react-easy-crop";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/States";
import { CropDialog } from "@/components/image-crop/CropDialog";
import type { CropFrame } from "@/components/image-crop/CropDialog";
import { cropToFile, describeFit, loadImage } from "@/components/image-crop/cropImage";

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export type { CropFrame };

interface ImageUploadProps {
  /** Current image URL (a site path like /uploads/x.png or an https URL), or empty. */
  value?: string | null;
  /** Called with the new URL after a successful upload, or null when removed. */
  onChange: (url: string | null) => void;
  /** Told when an upload starts and ends, so a form can wait for it. */
  onBusyChange?: (busy: boolean) => void;
  label?: string;
  error?: string;
  hint?: string;
  className?: string;
  /**
   * The frame the shop shows this image in. When set, a picked photo opens a crop step first,
   * the preview here uses the same frame, and a photo of another shape is flagged.
   */
  crop?: CropFrame;
}

interface CropSession {
  src: string;
  /** The picked file, or null when re-cropping the saved image. */
  file: File | null;
  type: string;
  existing: boolean;
}

/** Uploads to POST /upload (PNG, JPEG, WebP or GIF up to 4MB) and reports the stored URL. */
export function ImageUpload({ value, onChange, onBusyChange, label, error, hint = "PNG, JPEG, WebP or GIF, up to 4MB", className, crop }: ImageUploadProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [session, setSession] = useState<CropSession | null>(null);
  const [cropError, setCropError] = useState<string | null>(null);
  const [shape, setShape] = useState<{ src: string; cut: string | null } | null>(null);
  // The uncropped photo behind the current image, so "Adjust crop" can reach past an earlier crop.
  const original = useRef<{ url: string; file: File; src: string } | null>(null);

  useEffect(
    () => () => {
      if (original.current) URL.revokeObjectURL(original.current.src);
    },
    []
  );

  const upload = async (file: File): Promise<string | null> => {
    setBusy(true);
    onBusyChange?.(true);
    try {
      const form = new FormData();
      form.append("image", file);
      const res = await api.post("/upload", form);
      if (!res.url) throw new Error("Upload did not return an image URL");
      return res.url as string;
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const rememberOriginal = (url: string, file: File, src: string) => {
    if (original.current && original.current.src !== src) URL.revokeObjectURL(original.current.src);
    original.current = { url, file, src };
  };

  const closeSession = useCallback(() => {
    setSession((s) => {
      // Keep the blob URL when it now backs "Adjust crop"; free it otherwise.
      if (s?.file && original.current?.src !== s.src) URL.revokeObjectURL(s.src);
      return null;
    });
    setCropError(null);
  }, []);

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    setLocalError(null);
    if (!TYPES.includes(file.type)) return setLocalError("Choose a PNG, JPEG, WebP or GIF image");
    if (file.size > MAX_BYTES) return setLocalError("Image must be 4MB or smaller");

    if (crop) {
      setSession({ src: URL.createObjectURL(file), file, type: file.type, existing: false });
      return;
    }
    try {
      const url = await upload(file);
      if (url) onChange(url);
    } catch (err) {
      setLocalError(errorMessage(err, "Upload failed. Please try again."));
    }
  };

  const applyCrop = async (area: Area) => {
    if (!session) return;
    setCropError(null);
    try {
      const img = await loadImage(session.src);
      const name = session.file?.name ?? "image";
      const cropped = await cropToFile(img, area, session.type, name);
      const url = await upload(cropped);
      if (!url) return;
      if (session.file) rememberOriginal(url, session.file, session.src);
      else if (original.current) original.current.url = url;
      onChange(url);
      closeSession();
    } catch (err) {
      setCropError(errorMessage(err, "The photo could not be cropped. Please try again."));
    }
  };

  const keepOriginal = async () => {
    if (!session) return;
    if (session.existing || !session.file) return closeSession();
    setCropError(null);
    try {
      const url = await upload(session.file);
      if (!url) return;
      rememberOriginal(url, session.file, session.src);
      onChange(url);
      closeSession();
    } catch (err) {
      setCropError(errorMessage(err, "Upload failed. Please try again."));
    }
  };

  const adjust = () => {
    if (!value) return;
    const o = original.current;
    if (o && o.url === value) setSession({ src: o.src, file: o.file, type: o.file.type, existing: true });
    else setSession({ src: value, file: null, type: /\.png($|\?)/i.test(value) ? "image/png" : /\.webp($|\?)/i.test(value) ? "image/webp" : "image/jpeg", existing: true });
  };

  // Flag a saved photo whose shape differs from the shop frame (it would be cut there).
  const checkShape = (img: HTMLImageElement) => {
    if (!crop || !img.naturalWidth) return;
    const fit = describeFit(img.naturalWidth, img.naturalHeight, crop.aspect);
    setShape({ src: img.getAttribute("src") ?? "", cut: fit.cut });
  };
  const mismatch = value && shape?.src === value ? shape.cut : null;

  const shownError = localError || error;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wider text-ink/70">
          {label}
        </label>
      )}
      <div className={cn("flex items-center gap-4 rounded-md border border-dashed bg-white p-3", shownError ? "border-danger" : "border-sand")}>
        <div
          className={cn("flex h-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-parchment text-gold-dark", !crop && "w-20")}
          style={crop ? { aspectRatio: String(crop.aspect) } : undefined}
          title={crop && value ? `How it looks in the shop (${crop.ratioLabel})` : undefined}
        >
          {busy && !session ? (
            <>
              <span role="status" className="sr-only">
                Uploading…
              </span>
              <Skeleton className="h-full w-full rounded-none" />
            </>
          ) : value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="h-full w-full object-cover" onLoad={(e) => checkShape(e.currentTarget)} />
          ) : (
            <ImagePlus className="h-7 w-7" aria-hidden />
          )}
        </div>
        <div className="flex flex-col items-start gap-2">
          <input ref={input} id={id} type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <label htmlFor={id} className={cn("inline-flex h-8 cursor-pointer items-center rounded-md border border-gold px-3 text-xs font-medium text-gold-dark hover:bg-parchment", busy && "pointer-events-none opacity-50")}>
              {value ? "Replace image" : "Choose image"}
            </label>
            {crop && value && !busy && (
              <button type="button" onClick={adjust} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-gold-dark hover:bg-parchment">
                <Crop className="h-3.5 w-3.5" aria-hidden /> Adjust crop
              </button>
            )}
            {value && !busy && (
              <button type="button" onClick={() => onChange(null)} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-danger hover:bg-danger/10">
                <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
              </button>
            )}
          </div>
          <p className="text-xs text-ink/55">{hint}</p>
          {crop && value && mismatch && (
            <p className="flex items-center gap-1 text-xs text-gold-dark">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Not {crop.ratioLabel}: the shop will cut off {mismatch}.
            </p>
          )}
        </div>
      </div>
      {shownError && (
        <p role="alert" className="text-xs text-danger">
          {shownError}
        </p>
      )}
      {session && crop && (
        <CropDialog src={session.src} frame={crop} existing={session.existing} busy={busy} error={cropError} onCancel={closeSession} onCrop={applyCrop} onUseOriginal={keepOriginal} />
      )}
    </div>
  );
}

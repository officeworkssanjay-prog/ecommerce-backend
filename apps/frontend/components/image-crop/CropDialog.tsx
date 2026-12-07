"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import Cropper from "react-easy-crop";
import type { Area, MediaSize, Point } from "react-easy-crop";
import { Maximize, Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { describeFit } from "./cropImage";

export interface CropFrame {
  /** Width ÷ height of the frame the shop shows this image in, e.g. 4 / 5. */
  aspect: number;
  /** Shown to the admin, e.g. "4:5". */
  ratioLabel: string;
  /** What the main preview is, e.g. "Product card". */
  frameName: string;
}

interface Props {
  src: string;
  frame: CropFrame;
  /** True when cropping a photo already saved (then "use original" means keep it). */
  existing?: boolean;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  /** Pixel area of the source image to keep. It can reach past the edges when the whole photo is fitted. */
  onCrop: (area: Area) => void;
  onUseOriginal: () => void;
}

/** Shows `src` cut to `area` (percentages of the image) inside a box of the given aspect ratio. */
function CroppedPreview({ src, area, aspect, className }: { src: string; area: Area | null; aspect: number; className?: string }) {
  const style: CSSProperties | undefined = area
    ? {
        position: "absolute",
        width: `${(100 / area.width) * 100}%`,
        height: `${(100 / area.height) * 100}%`,
        left: `${(-area.x / area.width) * 100}%`,
        top: `${(-area.y / area.height) * 100}%`,
        maxWidth: "none",
      }
    : undefined;
  return (
    <div className={cn("relative overflow-hidden bg-parchment", className)} style={{ aspectRatio: String(aspect) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {area && <img src={src} alt="" style={style} draggable={false} />}
    </div>
  );
}

/** A square shop thumbnail shows the middle of the framed photo (object-cover). */
function SquarePreview({ src, area, aspect }: { src: string; area: Area | null; aspect: number }) {
  // The framed photo, scaled to cover the square and centred, exactly like object-cover does.
  const wide = aspect >= 1;
  const inner: CSSProperties = wide
    ? { position: "absolute", height: "100%", width: `${aspect * 100}%`, left: `${((1 - aspect) / 2) * 100}%`, top: 0 }
    : { position: "absolute", width: "100%", height: `${(100 / aspect)}%`, top: `${((1 - 1 / aspect) / 2) * 100}%`, left: 0 };
  return (
    <div className="relative aspect-square w-16 overflow-hidden rounded bg-parchment">
      <div style={inner}>
        <CroppedPreview src={src} area={area} aspect={aspect} className="!h-full w-full" />
      </div>
    </div>
  );
}

const MAX_ZOOM = 4;

/** Crop a photo to the frame the shop uses, with live previews of where it will appear. */
export function CropDialog({ src, frame, existing, busy, error, onCancel, onCrop, onUseOriginal }: Props) {
  const titleId = useId();
  const zoomId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [media, setMedia] = useState<MediaSize | null>(null);
  const [areaPct, setAreaPct] = useState<Area | null>(null);
  const [areaPx, setAreaPx] = useState<Area | null>(null);

  // Zoom below 1 shrinks the photo inside the frame; this is the zoom where the whole photo just fits.
  const fitZoom = media ? Math.min(1, media.naturalWidth / media.naturalHeight / frame.aspect, frame.aspect / (media.naturalWidth / media.naturalHeight)) : 1;
  const fit = media ? describeFit(media.naturalWidth, media.naturalHeight, frame.aspect) : null;

  // This dialog can open on top of another one: it handles Escape first so only this one closes.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!busy) onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      previous?.focus?.();
    };
  }, [busy, onCancel]);

  const onAreaChange = useCallback((pct: Area, px: Area) => {
    setAreaPct(pct);
    setAreaPx(px);
  }, []);

  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(fitZoom, z));
  const fitWhole = () => {
    setZoom(fitZoom);
    setCrop({ x: 0, y: 0 });
  };
  const fill = () => {
    setZoom(1);
    setCrop({ x: 0, y: 0 });
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-ink-deep/70 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="flex max-h-[95vh] w-full max-w-4xl flex-col rounded-t-xl bg-cream shadow-card outline-none sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-sand px-5 py-4">
          <h2 id={titleId} className="font-serif text-xl text-ink">
            Crop photo
          </h2>
          <button type="button" onClick={onCancel} disabled={busy} aria-label="Close" className="rounded p-1 text-ink/60 hover:bg-parchment disabled:opacity-50">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-5 overflow-y-auto px-5 py-4 md:grid-cols-[1fr_220px]">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="relative h-[52vh] min-h-[280px] overflow-hidden rounded-md bg-ink-deep">
              <Cropper
                image={src}
                crop={crop}
                zoom={zoom}
                minZoom={fitZoom}
                maxZoom={MAX_ZOOM}
                aspect={frame.aspect}
                restrictPosition={zoom >= 1}
                showGrid
                onCropChange={setCrop}
                onZoomChange={(z) => setZoom(clampZoom(z))}
                onCropAreaChange={onAreaChange}
                onCropComplete={onAreaChange}
                onMediaLoaded={setMedia}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor={zoomId} className="text-xs font-semibold uppercase tracking-wider text-ink/70">
                Zoom
              </label>
              <button type="button" onClick={() => setZoom(clampZoom(zoom - 0.1))} aria-label="Zoom out" className="rounded p-1 text-ink/70 hover:bg-parchment">
                <Minus className="h-4 w-4" />
              </button>
              <input id={zoomId} type="range" min={fitZoom} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => setZoom(clampZoom(Number(e.target.value)))} className="min-w-32 flex-1 accent-gold" />
              <button type="button" onClick={() => setZoom(clampZoom(zoom + 0.1))} aria-label="Zoom in" className="rounded p-1 text-ink/70 hover:bg-parchment">
                <Plus className="h-4 w-4" />
              </button>
              {fitZoom < 1 && (
                <>
                  <Button variant="outline" size="sm" onClick={fitWhole} icon={<Maximize className="h-3.5 w-3.5" aria-hidden />}>
                    Show whole photo
                  </Button>
                  <Button variant="ghost" size="sm" onClick={fill}>
                    Fill frame
                  </Button>
                </>
              )}
            </div>
            <p className="text-xs text-ink/55">Drag the photo to move it. Use the slider or scroll to zoom. Only what is inside the box is kept.</p>
          </div>

          <aside className="flex flex-col gap-4">
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink/70">
                {frame.frameName} ({frame.ratioLabel})
              </p>
              <CroppedPreview src={src} area={areaPct} aspect={frame.aspect} className="w-full rounded" />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink/70">Small thumbnail</p>
              <SquarePreview src={src} area={areaPct} aspect={frame.aspect} />
            </div>
            {media && (
              <p className={cn("rounded-md p-2.5 text-xs", fit?.fits ? "bg-success/10 text-ink/75" : "bg-gold/15 text-ink/80")}>
                Photo is {media.naturalWidth} × {media.naturalHeight} px.{" "}
                {fit?.fits ? `It already matches the ${frame.ratioLabel} frame.` : `Without cropping, the shop would cut off ${fit?.cut}. Choose what to keep, or use "Show whole photo".`}
              </p>
            )}
          </aside>
        </div>

        {error && (
          <p role="alert" className="px-5 pb-2 text-xs text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3 border-t border-sand px-5 py-3">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant="outline" onClick={onUseOriginal} disabled={busy}>
            {existing ? "Keep as it is" : "Upload without cropping"}
          </Button>
          <Button onClick={() => areaPx && onCrop(areaPx)} disabled={!areaPx} loading={busy}>
            {existing ? "Save crop" : "Crop & upload"}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

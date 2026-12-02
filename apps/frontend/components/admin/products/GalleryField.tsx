"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { ImageUpload } from "@/components/ImageUpload";
import { IconButton } from "./IconButton";
import { MAX_PHOTOS, PRODUCT_PHOTO_FRAME, PRODUCT_PHOTO_HINT, errorText } from "./productForm";

interface Props {
  value: string[];
  onChange: (photos: string[]) => void;
  onBusyChange: (busy: boolean) => void;
  /** react-hook-form error of the field: one message, or one per photo. */
  error?: unknown;
}

/** Extra product photos, in the order shoppers see them. The main photo is not part of the list. */
export function GalleryField({ value, onChange, onBusyChange, error }: Props) {
  const root = useRef<HTMLFieldSetElement>(null);
  const [status, setStatus] = useState("");

  // An upload can finish after the list changed, or after the form was closed (then it is dropped).
  const latest = useRef<string[] | null>(value);
  useEffect(() => {
    latest.current = value;
    return () => {
      latest.current = null;
    };
  }, [value]);

  const add = (url: string | null) => {
    const photos = latest.current;
    if (!url || !photos || photos.length >= MAX_PHOTOS || photos.includes(url)) return;
    onChange([...photos, url]);
    setStatus(`Photo ${photos.length + 1} added`);
  };

  /** Moving or removing a photo can disable or remove the pressed button, so focus goes to the nearest usable one. */
  const focusButton = (index: number, action: string) =>
    requestAnimationFrame(() => {
      const photo = root.current?.querySelectorAll("li")[index];
      const target = photo?.querySelector<HTMLElement>(`[data-action="${action}"]:not(:disabled)`) ?? photo?.querySelector<HTMLElement>("button:not(:disabled)");
      (target ?? root.current)?.focus();
    });

  const move = (from: number, to: number) => {
    const photos = [...value];
    [photos[from], photos[to]] = [photos[to], photos[from]];
    onChange(photos);
    setStatus(`Photo moved to position ${to + 1} of ${photos.length}`);
    focusButton(to, to < from ? "earlier" : "later");
  };

  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
    setStatus(`Photo ${index + 1} removed`);
    focusButton(Math.min(index, value.length - 2), "remove");
  };

  const rows = Array.isArray(error) ? error : [];
  const badPhoto = rows.findIndex((row) => errorText(row));
  const message = errorText(error) ?? (badPhoto >= 0 ? `Photo ${badPhoto + 1}: ${errorText(rows[badPhoto])}` : undefined);

  return (
    <fieldset ref={root} tabIndex={-1} className="flex min-w-0 flex-col gap-3 rounded-md border border-sand p-4 outline-none">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-ink/70">Extra photos</legend>
      <p className="text-xs text-ink/55">Shown after the thumbnail on the product page, in this order. Up to {MAX_PHOTOS} photos.</p>

      {value.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {value.map((src, i) => (
            <li key={i} className="overflow-hidden rounded-md border border-sand bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Extra photo ${i + 1}`} className="aspect-[4/5] w-full bg-parchment object-cover" />
              <div className="flex items-center justify-between p-1">
                <IconButton label={`Move photo ${i + 1} earlier`} data-action="earlier" disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton label={`Remove photo ${i + 1}`} data-action="remove" danger onClick={() => remove(i)}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton label={`Move photo ${i + 1} later`} data-action="later" disabled={i === value.length - 1} onClick={() => move(i, i + 1)}>
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}

      {value.length < MAX_PHOTOS ? (
        <ImageUpload label="Add a photo" crop={PRODUCT_PHOTO_FRAME} hint={PRODUCT_PHOTO_HINT} value={null} onChange={add} onBusyChange={onBusyChange} error={message} />
      ) : (
        message && (
          <p role="alert" className="text-xs text-danger">
            {message}
          </p>
        )
      )}
      <span role="status" className="sr-only">
        {status}
      </span>
    </fieldset>
  );
}

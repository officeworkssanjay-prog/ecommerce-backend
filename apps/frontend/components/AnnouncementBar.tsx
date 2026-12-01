"use client";

import { useStore } from "@/context/StoreContext";

/** Slim announcement strip above the header (Admin → Store content). */
export function AnnouncementBar() {
  const { content, fill } = useStore();
  const text = fill(content.announcement.text);
  if (!text) return null;
  return (
    <div className="flex min-h-11 items-center justify-center bg-ink-deep px-4 py-2 text-center font-sans text-xs tracking-wide text-white sm:text-[13px]">
      <p>{text}</p>
    </div>
  );
}

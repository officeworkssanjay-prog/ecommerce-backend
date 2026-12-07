"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { WHATSAPP_LINK_TOKEN, WHATSAPP_PRODUCT_TOKEN } from "@ecommerce/shared-types";
import { useStore } from "@/context/StoreContext";
import { cn } from "@/lib/cn";

/*
 * The product a shopper is looking at, so the message can name it. The product page sets it while it is
 * open; a tiny external store keeps the button (in the root layout) apart from the page's own state.
 */
let topic: string | null = null;
const listeners = new Set<() => void>();
export function setWhatsAppTopic(name: string | null) {
  topic = name;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
// The page address: read on each render (a route change re-renders through usePathname); empty on the server.
const noSubscribe = () => () => {};

/** Pages where the button would get in the way of finishing an order. */
const HIDDEN = [/^\/admin/, /^\/checkout/, /^\/order-confirmation/];
/** Pages with a bar fixed to the bottom on phones: the button sits above it there. */
const RAISED = [/^\/products\/[^/]+/, /^\/cart$/];

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className} fill="currentColor">
      <path d="M16.02 3C8.84 3 3 8.83 3 16c0 2.29.6 4.53 1.75 6.5L3 29l6.68-1.74A12.95 12.95 0 0 0 16.02 29C23.2 29 29 23.17 29 16S23.2 3 16.02 3Zm0 23.63c-2 0-3.95-.54-5.66-1.55l-.4-.24-3.96 1.03 1.06-3.86-.26-.4A10.6 10.6 0 0 1 5.37 16c0-5.87 4.78-10.64 10.65-10.64 5.86 0 10.62 4.77 10.62 10.64 0 5.86-4.76 10.63-10.62 10.63Zm5.83-7.96c-.32-.16-1.89-.93-2.18-1.04-.29-.11-.5-.16-.72.16-.21.32-.82 1.04-1.01 1.25-.19.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.9-1.78-2.22-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.26 3.45 5.47 4.84.76.33 1.36.53 1.83.68.77.24 1.47.21 2.02.13.62-.09 1.89-.77 2.16-1.52.27-.75.27-1.39.19-1.52-.08-.13-.29-.21-.61-.37Z" />
    </svg>
  );
}

/** Floating "Chat on WhatsApp" button (Admin → Store content → Shop pages → WhatsApp button). */
export function WhatsAppButton() {
  const { whatsapp } = useStore().content;
  const pathname = usePathname() ?? "/";
  const product = useSyncExternalStore(subscribe, () => topic, () => null);
  const pageUrl = useSyncExternalStore(noSubscribe, () => window.location.href, () => "");
  if (!whatsapp.show || !whatsapp.number || HIDDEN.some((r) => r.test(pathname))) return null;

  const onProduct = product !== null && /^\/products\/[^/]+/.test(pathname);
  // Replacer functions insert the name and link exactly as they are ("$" has no special meaning).
  const text = onProduct && whatsapp.productMessage ? whatsapp.productMessage.replaceAll(WHATSAPP_PRODUCT_TOKEN, () => product).replaceAll(WHATSAPP_LINK_TOKEN, () => pageUrl) : whatsapp.message;
  // The full message is in the real link, so a middle-click, long-press or copied link keeps it too.
  const href = `https://wa.me/${whatsapp.number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={onProduct ? `Ask about ${product} on WhatsApp (opens in a new tab)` : "Chat with us on WhatsApp (opens in a new tab)"}
      title="Chat on WhatsApp"
      className={cn(
        "group fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25d366] text-white shadow-lg transition-transform hover:scale-105 focus-visible:scale-105 sm:right-6",
        RAISED.some((r) => r.test(pathname)) ? "bottom-24 lg:bottom-6" : "bottom-5 sm:bottom-6"
      )}
    >
      <WhatsAppIcon className="h-8 w-8" />
      <span className="pointer-events-none absolute right-full mr-3 hidden whitespace-nowrap rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 lg:block">
        {onProduct ? "Ask about this piece" : "Chat on WhatsApp"}
      </span>
    </a>
  );
}

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ShoppingBag, X } from "lucide-react";
import { formatPrice } from "@/lib/format";
import type { NewOrderSummary } from "@/lib/types";
import { Button, buttonClasses } from "@/components/ui/Button";
import type { NewOrdersToastData } from "./useNewOrders";
import { ORDERS_REFRESH_EVENT } from "./useNewOrders";

const HIDE_AFTER_MS = 10_000;

/** "Asha Kumari" -> "Asha K." keeps the line short. */
function shortName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

const line = (o: NewOrderSummary) => [`#${o.invoiceId}`, formatPrice(o.amount), shortName(o.customer)].filter(Boolean).join(" · ");

/** Top-right notice for orders that arrived while the admin panel is open (Feedback toasts use the bottom right). */
export function NewOrdersToast({ toast, onClose, onOrdersPage }: { toast: NewOrdersToastData | null; onClose: () => void; onOrdersPage: boolean }) {
  const key = toast?.key;
  useEffect(() => {
    if (key === undefined) return;
    const timer = setTimeout(onClose, HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [key, onClose]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed right-4 top-20 z-[105] w-[min(92vw,22rem)]">
      {toast && (
        <div className="pointer-events-auto flex items-start gap-3 rounded-lg border border-gold/60 bg-white px-4 py-3 text-sm shadow-card">
          <ShoppingBag className="mt-0.5 h-5 w-5 shrink-0 text-gold-dark" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{toast.count === 1 ? "1 new order" : `${toast.count} new orders`}</p>
            {toast.latest.length > 0 && (
              <ul className="mt-0.5 space-y-0.5 text-xs text-ink/65">
                {toast.latest.slice(0, Math.min(toast.count, 3)).map((o) => (
                  <li key={o.id} className="truncate">
                    {line(o)}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2">
              {onOrdersPage ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    window.dispatchEvent(new Event(ORDERS_REFRESH_EVENT));
                    onClose();
                  }}
                >
                  Show
                </Button>
              ) : (
                <Link href="/admin/orders" onClick={onClose} className={buttonClasses("outline", "sm")}>
                  View orders
                </Link>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Dismiss new order notice" className="rounded p-1 text-ink/50 hover:bg-parchment hover:text-ink">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}

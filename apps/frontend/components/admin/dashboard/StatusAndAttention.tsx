import Link from "next/link";
import type { ComponentType } from "react";
import { AlertTriangle, Bell, ChevronRight, Clock, MessageCircle, MessageSquare, PackageX, Star, CheckCircle2, Truck } from "lucide-react";
import { humanize } from "@/lib/format";
import { Badge, orderStatusTone } from "@/components/ui/Badge";
import type { DashboardSummary } from "./types";

const STATUS_ORDER = ["PENDING", "PROCESSED_AND_READY_TO_SHIP", "DROPPED_OFF", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELED"];

/** One row per order status; each opens the order list filtered to it. */
export function StatusBoxes({ counts }: { counts: Record<string, number> }) {
  return (
    <div className="rounded-lg border border-sand bg-white p-5">
      <h3 className="font-serif text-lg text-ink">Orders by status</h3>
      <ul className="mt-3 divide-y divide-sand">
        {STATUS_ORDER.map((s) => (
          <li key={s}>
            <Link href={`/admin/orders?status=${s}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-gold-dark">
              <Badge tone={orderStatusTone(s)}>{humanize(s)}</Badge>
              <span className="flex items-center gap-1 tabular-nums font-medium">
                {(counts[s] ?? 0).toLocaleString("en-IN")}
                <ChevronRight className="h-4 w-4 text-ink/40" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface Item {
  count: number;
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  urgent?: boolean;
}

/** Things waiting on the shop owner. Rows with nothing waiting are hidden; an all-clear shows when the list is empty. */
export function AttentionBox({ a }: { a: DashboardSummary["attention"] }) {
  const items: Item[] = [
    { count: a.stalePending, label: `orders pending for more than ${a.stalePendingHours} hours`, href: "/admin/orders?status=PENDING", icon: Clock, urgent: true },
    { count: a.shippingProblems ?? 0, label: "parcels with a delivery problem", href: "/admin/shipments", icon: Truck, urgent: true },
    { count: a.outOfStock, label: "products out of stock", href: "/admin/products?stock=out", icon: PackageX, urgent: true },
    { count: a.lowStock, label: `products with ${a.lowStockAt} or fewer left`, href: "/admin/products?stock=low", icon: AlertTriangle },
    { count: a.unseenChats, label: "unread chat messages", href: "/admin/chat", icon: MessageCircle },
    { count: a.unreadMessages, label: "unread contact messages", href: "/admin/messages", icon: MessageSquare },
    { count: a.pendingReviews, label: "reviews waiting for approval", href: "/admin/reviews", icon: Star },
    { count: a.pendingComments, label: "blog comments waiting for approval", href: "/admin/comments", icon: MessageSquare },
    { count: a.stockAlerts, label: "shoppers waiting for a restock", href: "/admin/stock-alerts", icon: Bell },
  ].filter((i) => i.count > 0);

  return (
    <div className="rounded-lg border border-sand bg-white p-5">
      <h3 className="font-serif text-lg text-ink">Needs attention</h3>
      {items.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> All clear: nothing is waiting on you.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-sand">
          {items.map((i) => (
            <li key={i.label}>
              <Link href={i.href} className="flex items-center gap-3 py-2 text-sm hover:text-gold-dark">
                <i.icon className={`h-4 w-4 shrink-0 ${i.urgent ? "text-danger" : "text-gold-dark"}`} aria-hidden />
                <span className="flex-1">
                  <span className="font-semibold tabular-nums">{i.count.toLocaleString("en-IN")}</span> {i.label}
                </span>
                <ChevronRight className="h-4 w-4 text-ink/40" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

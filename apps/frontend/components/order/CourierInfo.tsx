import { ExternalLink } from "lucide-react";
import { formatDate } from "@/lib/format";
import type { PublicShipment } from "@/lib/types";
import { ParcelTimeline } from "./ParcelTimeline";

/** Courier and AWB number once the store has booked the parcel, with live tracking when it was booked through Shiprocket. */
export function CourierInfo({ courierName, trackingNumber, shipment }: { courierName?: string | null; trackingNumber?: string | null; shipment?: PublicShipment | null }) {
  const courier = shipment?.courierName ?? courierName;
  const awb = shipment?.awb ?? trackingNumber;
  if (!courier && !awb) return null;
  return (
    <div className="space-y-3 rounded-md bg-parchment/60 px-4 py-3 text-sm text-ink">
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {courier && (
          <div>
            <dt className="text-xs text-ink/60">Courier</dt>
            <dd className="font-semibold">{courier}</dd>
          </div>
        )}
        {awb && (
          <div>
            <dt className="text-xs text-ink/60">Tracking (AWB) number</dt>
            <dd className="select-all break-all font-semibold">{awb}</dd>
          </div>
        )}
        {shipment && (
          <div>
            <dt className="text-xs text-ink/60">Parcel</dt>
            <dd className="font-semibold">{shipment.statusLabel}</dd>
          </div>
        )}
        {shipment?.etd && !shipment.deliveredAt && shipment.status !== "CANCELED" && (
          <div>
            <dt className="text-xs text-ink/60">Expected delivery</dt>
            <dd className="font-semibold">{formatDate(shipment.etd)}</dd>
          </div>
        )}
      </dl>
      {shipment?.trackUrl && (
        <a href={shipment.trackUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-gold-dark underline-offset-2 hover:underline">
          Track on the courier’s site <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
      {shipment && shipment.events.length > 0 && <ParcelTimeline events={shipment.events} max={8} />}
    </div>
  );
}

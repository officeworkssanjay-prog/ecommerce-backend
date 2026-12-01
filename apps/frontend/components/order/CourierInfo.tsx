/** Courier and AWB number, once the store has booked the parcel. */
export function CourierInfo({ courierName, trackingNumber }: { courierName?: string | null; trackingNumber?: string | null }) {
  if (!courierName && !trackingNumber) return null;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2 rounded-md bg-parchment/60 px-4 py-3 text-sm text-ink">
      {courierName && (
        <div>
          <dt className="text-xs text-ink/60">Courier</dt>
          <dd className="font-semibold">{courierName}</dd>
        </div>
      )}
      {trackingNumber && (
        <div>
          <dt className="text-xs text-ink/60">Tracking (AWB) number</dt>
          <dd className="select-all break-all font-semibold">{trackingNumber}</dd>
        </div>
      )}
    </dl>
  );
}

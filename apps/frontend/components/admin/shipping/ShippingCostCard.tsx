"use client";

import { useState } from "react";
import { api, errorMessage, qs } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { ShippingCostReport } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { FormError, Input } from "@/components/ui/Field";

const day = (offsetDays: number) => new Date(Date.now() + 330 * 60_000 - offsetDays * 86_400_000).toISOString().slice(0, 10);

/** What parcels cost the store against what buyers paid for shipping, per courier. */
export function ShippingCostCard() {
  const [from, setFrom] = useState(day(30));
  const [to, setTo] = useState(day(0));
  const [report, setReport] = useState<ShippingCostReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      setReport((await api.get<ShippingCostReport>(`/admin/reports/shipping-cost${qs({ from, to })}`)).data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="ship-cost" className="rounded-lg border border-sand bg-white p-5">
      <h2 id="ship-cost" className="font-serif text-lg text-ink">Shipping cost</h2>
      <p className="mt-1 text-sm text-ink/60">Courier charges (as quoted when booking) against the shipping buyers paid, for parcels booked in these dates.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <Button onClick={() => void load()} loading={busy}>
          Show
        </Button>
      </div>
      <div className="mt-3">
        <FormError message={error} />
      </div>
      {report && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-ink/80">
            {report.shipments} parcel(s): courier charges <strong>{formatMoney(report.cost)}</strong>
            {report.priced < report.shipments ? ` (${report.shipments - report.priced} without a quoted charge)` : ""}, buyers paid <strong>{formatMoney(report.charged)}</strong> for shipping
            {report.returned ? `, ${report.returned} returned` : ""}.
          </p>
          {report.byCourier.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-sand">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Shipping cost per courier</caption>
                <thead className="bg-parchment/60 text-xs uppercase tracking-wider text-ink/60">
                  <tr>
                    <th scope="col" className="px-3 py-2">Courier</th>
                    <th scope="col" className="px-3 py-2 text-right">Parcels</th>
                    <th scope="col" className="px-3 py-2 text-right">Courier charges</th>
                    <th scope="col" className="px-3 py-2 text-right">Buyers paid</th>
                    <th scope="col" className="px-3 py-2 text-right">Returned</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand">
                  {report.byCourier.map((c) => (
                    <tr key={c.courier}>
                      <td className="px-3 py-2">{c.courier}</td>
                      <td className="px-3 py-2 text-right">{c.shipments}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(c.cost)}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(c.charged)}</td>
                      <td className="px-3 py-2 text-right">{c.returned}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

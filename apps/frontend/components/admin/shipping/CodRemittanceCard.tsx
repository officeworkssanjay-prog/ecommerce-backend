"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Upload } from "lucide-react";
import { COD_REMITTANCE_MAX_BYTES, type CodRemittanceResult } from "@ecommerce/shared-types";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { CodPending } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";

/** Cash the courier collected on delivery but has not paid out yet, and the import of Shiprocket's remittance report. */
export function CodRemittanceCard() {
  const { toast } = useFeedback();
  const pending = useApi(async () => (await api.get<CodPending>("/admin/shipments/cod-pending")).data);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CodRemittanceResult | null>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    if (file.size > COD_REMITTANCE_MAX_BYTES) {
      setError("The file must be 2 MB or smaller");
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<CodRemittanceResult>("/admin/shipments/cod-remittance", { csv: await file.text() });
      setResult(res.data);
      toast.success(res.message ?? "Remittance imported");
      pending.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const skipped = result ? [
    ["not found", result.notFound],
    ["not cash on delivery", result.notCod],
    ["not delivered yet", result.notDelivered],
  ] as const : [];

  return (
    <section aria-labelledby="cod-remit" className="rounded-lg border border-sand bg-white p-5">
      <h2 id="cod-remit" className="font-serif text-lg text-ink">COD cash from the courier</h2>
      <p className="mt-1 text-sm text-ink/60">
        Delivered cash-on-delivery parcels whose money Shiprocket has not paid out yet. Download the remittance report from Shiprocket (it needs an <strong>AWB</strong> column; amount and UTR columns are read when present) and upload it here.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <p className="text-sm">
          {pending.data ? (
            <>
              <strong>{pending.data.count}</strong> parcel(s) waiting, about <strong>{formatMoney(pending.data.amount)}</strong>
              {pending.data.count > pending.data.rows.length ? " (oldest 100 counted)" : ""}
            </>
          ) : pending.error ? (
            pending.message
          ) : (
            "Loading…"
          )}
        </p>
        <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" id="cod-remit-file" onChange={(e) => void upload(e.target.files?.[0])} />
        <Button variant="outline" icon={<Upload className="h-4 w-4" aria-hidden />} loading={busy} onClick={() => input.current?.click()}>
          Upload remittance CSV
        </Button>
      </div>
      <div className="mt-3">
        <FormError message={error} />
      </div>
      {result && (
        <div role="status" className="mt-3 space-y-1 text-sm text-ink/80">
          <p>
            Read {result.rows} row(s): {result.matched} marked as paid out{result.alreadyRemitted ? `, ${result.alreadyRemitted} already marked` : ""}.
          </p>
          {skipped.filter(([, list]) => list.length > 0).map(([why, list]) => (
            <p key={why} className="text-ink/60">
              Skipped ({why}): {list.slice(0, 15).join(", ")}
              {list.length > 15 ? ` and ${list.length - 15} more` : ""}
            </p>
          ))}
        </div>
      )}
      {pending.data && pending.data.rows.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-ink/70">Show waiting parcels</summary>
          <ul className="mt-2 divide-y divide-sand">
            {pending.data.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-4 py-1.5">
                <Link href={`/admin/orders?q=${r.order.invoiceId}`} className="font-medium hover:underline">
                  #{r.order.invoiceId}
                </Link>
                <span>{formatMoney(r.order.amount)}</span>
                <span className="font-mono text-ink/60">{r.awb}</span>
                <span className="text-ink/60">delivered {formatDate(r.deliveredAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

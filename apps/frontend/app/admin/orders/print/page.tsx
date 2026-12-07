"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { printBlocker, printUrl, stateCode } from "@/lib/invoice";
import type { PrintType } from "@/lib/invoice";
import type { PrintData } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { Button, buttonClasses } from "@/components/ui/Button";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { AdminPrintSheetSkeleton } from "@/components/admin/AdminSkeletons";
import { Invoice } from "@/components/admin/orders/print/Invoice";
import { ShippingLabel } from "@/components/admin/orders/print/ShippingLabel";

const TYPES: { value: PrintType; label: string }[] = [
  { value: "both", label: "Label + bill (A4)" },
  { value: "label", label: "Label (4×6 in)" },
  { value: "invoice", label: "Bill (A4)" },
];

function PrintView() {
  const params = useSearchParams();
  const router = useRouter();
  const ids = params.get("ids") ?? "";
  const type = TYPES.find((t) => t.value === params.get("type"))?.value ?? "both";
  const { data, loading, message, reload } = useApi(async () => (await api.get<PrintData>(`/admin/orders/print${qs({ ids })}`)).data, [ids], { enabled: ids !== "" });

  const orders = data?.orders ?? [];
  const seller = data?.seller ?? null;
  const blocked = orders.flatMap((o) => {
    const reason = printBlocker(o, type);
    return reason ? [`#${o.invoiceId} (${reason})`] : [];
  });
  const ready = orders.filter((o) => !printBlocker(o, type));
  const requested = new Set(ids.split(",").filter(Boolean)).size;
  const notes: string[] = [];
  if (blocked.length) notes.push(`Not printed: ${blocked.join(", ")}.`);
  if (data && requested > orders.length) notes.push(`${requested - orders.length} of the selected orders could not be found.`);
  if (type !== "invoice") {
    const noAwb = ready.filter((o) => !o.trackingNumber).map((o) => `#${o.invoiceId}`);
    if (noAwb.length) notes.push(`No AWB number yet for ${noAwb.join(", ")}: the barcode shows the order number.`);
  }
  if (type !== "label" && seller?.gstin) {
    const odd = ready.filter((o) => !stateCode(o.orderAddress.state)).map((o) => `#${o.invoiceId}`);
    if (odd.length) notes.push(`Delivery state not recognised for ${odd.join(", ")}: GST is not split into CGST/SGST or IGST.`);
  }

  return (
    <div className="min-h-screen flex-1 bg-cream print:bg-white">
      {/* The page size follows the chosen document; the app's flex wrappers would break page breaks in print. */}
      <style>{`@page { size: ${type === "label" ? "100mm 150mm" : "A4"}; margin: ${type === "label" ? "0" : "8mm"}; }
@media print { html, body, body main { display: block !important; height: auto !important; min-height: 0 !important; background: #fff !important; } }`}</style>

      <div className="sticky top-0 z-10 border-b border-sand bg-white px-4 py-3 sm:px-8 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto font-serif text-xl text-ink">Print orders</h1>
          <div role="group" aria-label="What to print" className="flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={type === t.value}
                onClick={() => router.replace(printUrl(ids.split(","), t.value))}
                className={cn("h-9 rounded-md border px-3 text-sm", type === t.value ? "border-gold bg-gold/15 font-semibold text-ink" : "border-sand text-ink/70 hover:bg-parchment")}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Link href="/admin/orders" className={buttonClasses("ghost")}>
            Back to orders
          </Link>
          <Button icon={<Printer className="h-4 w-4" aria-hidden />} disabled={ready.length === 0} onClick={() => window.print()}>
            Print{ready.length > 1 ? ` ${ready.length} orders` : ""}
          </Button>
        </div>
        {(notes.length > 0 || (data && !seller?.contactAddress)) && (
          <ul role="status" className="mt-2 space-y-0.5 text-sm text-gold-dark">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
            {data && !seller?.contactAddress && (
              <li>
                The store address is empty, so there is no return address. Add it in{" "}
                <Link href="/admin/settings" className="underline">
                  Settings
                </Link>
                .
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="overflow-x-auto p-4 sm:p-8 print:overflow-visible print:p-0">
        {ids === "" ? (
          <EmptyState title="No orders selected" description="Go back to Orders and choose what to print." />
        ) : message && !data ? (
          <ErrorState message={message} onRetry={reload} />
        ) : loading && !data ? (
          <AdminPrintSheetSkeleton label={type === "label"} />
        ) : ready.length === 0 ? (
          <EmptyState title="Nothing to print" />
        ) : (
          ready.map((o) => (
            <div
              key={o.id}
              className={cn(
                "mx-auto mb-6 bg-white shadow-card last:mb-0 print:mb-0 print:shadow-none print:[&:not(:last-child)]:break-after-page",
                type === "label" ? "flow-root h-[150mm] w-[100mm] print:h-[149mm]" : "w-[210mm] p-[8mm] print:w-full print:p-0"
              )}
            >
              {type === "label" && <ShippingLabel order={o} seller={seller} />}
              {type === "invoice" && <Invoice order={o} seller={seller} />}
              {type === "both" && (
                <>
                  <ShippingLabel order={o} seller={seller} wide />
                  <p className="my-[4mm] border-t border-dashed border-black pt-[0.5mm] text-center text-[7pt] text-black">✂ Cut here: label goes on the parcel, bill goes inside</p>
                  <Invoice order={o} seller={seller} />
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function PrintOrdersPage() {
  return (
    <Suspense fallback={<AdminPrintSheetSkeleton />}>
      <PrintView />
    </Suspense>
  );
}

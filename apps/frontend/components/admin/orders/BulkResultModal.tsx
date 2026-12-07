"use client";

import type { BulkOrderStatusResult } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

/** Outcome of a bulk status change that did not fully succeed: counts and why each failed order was skipped. */
export function BulkResultModal({ result, onClose }: { result: BulkOrderStatusResult | null; onClose: () => void }) {
  return (
    <Modal
      open={!!result}
      onClose={onClose}
      title="Some orders were not updated"
      size="md"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {result && (
        <div className="space-y-4">
          <p className="text-sm font-medium text-ink">
            Updated {result.updated} · Unchanged {result.unchanged} · Failed {result.failed.length}
          </p>
          <div className="overflow-x-auto rounded-lg border border-sand bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Orders that were not updated</caption>
              <thead className="bg-parchment/60 text-xs uppercase tracking-wider text-ink/60">
                <tr>
                  <th scope="col" className="px-4 py-2 font-semibold">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-2 font-semibold">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand">
                {result.failed.map((f) => (
                  <tr key={f.id}>
                    <td className="whitespace-nowrap px-4 py-2 font-medium text-ink">{f.invoiceId != null ? `#${f.invoiceId}` : "Unknown"}</td>
                    <td className="px-4 py-2 text-ink/80">{f.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

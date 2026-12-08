"use client";

import { ExportOrdersControls } from "./ExportOrdersControls";

const COLUMNS = [
  "Invoice no",
  "Order date",
  "Customer name",
  "Email",
  "Phone",
  "City",
  "State",
  "Pincode",
  "Items",
  "Subtotal",
  "Shipping",
  "COD fee",
  "Gift wrap",
  "Coupon code",
  "Coupon discount",
  "Prepaid discount",
  "Total",
  "Payment method",
  "Payment status",
  "Order status",
  "Courier",
  "Tracking no",
];

export function OrdersExportPanel() {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-sand bg-white p-5">
        <ExportOrdersControls showFilters />
      </div>
      <p className="text-sm text-ink/60">
        Dates are calendar days in the store&apos;s time zone (Settings), both included. The file opens in Excel and includes every order in the range, cancelled ones too. Up to 366 days per file.
      </p>
      <div className="rounded-lg border border-sand bg-white p-5">
        <h2 className="font-serif text-lg text-ink">Columns in the file</h2>
        <ul className="mt-3 grid gap-x-6 gap-y-1 text-sm text-ink/80 sm:grid-cols-2 lg:grid-cols-4">
          {COLUMNS.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

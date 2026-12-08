"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { PageHeader } from "@/components/admin/AdminKit";
import { AdminPageSkeleton } from "@/components/admin/AdminSkeletons";
import { CodPanel } from "@/components/admin/reports/CodPanel";
import { CustomersPanel } from "@/components/admin/reports/CustomersPanel";
import { GstPanel } from "@/components/admin/reports/GstPanel";
import { OrdersExportPanel } from "@/components/admin/reports/OrdersExportPanel";

const TABS = [
  { key: "orders", label: "Orders export" },
  { key: "gst", label: "GST" },
  { key: "customers", label: "Customers" },
  { key: "cod", label: "Cash on delivery" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function ReportsView() {
  const router = useRouter();
  const params = useSearchParams();
  // The URL is the only source of the tab, so a reload or back/forward always shows the same report.
  const fromUrl = params.get("tab");
  const tab: TabKey = TABS.some((t) => t.key === fromUrl) ? (fromUrl as TabKey) : "orders";

  return (
    <div>
      <PageHeader title="Reports" description="Exports and summaries for accounts, tax and cash on delivery." />
      <div role="tablist" aria-label="Reports" className="mb-6 flex gap-1 overflow-x-auto border-b border-sand">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="report-panel"
            onClick={() => router.replace(`/admin/reports?tab=${t.key}`, { scroll: false })}
            className={cn("-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium", tab === t.key ? "border-gold text-gold-dark" : "border-transparent text-ink/60 hover:text-ink")}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="report-panel" aria-labelledby={`tab-${tab}`}>
        {tab === "orders" && <OrdersExportPanel />}
        {tab === "gst" && <GstPanel />}
        {tab === "customers" && <CustomersPanel />}
        {tab === "cod" && <CodPanel />}
      </div>
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <ReportsView />
    </Suspense>
  );
}

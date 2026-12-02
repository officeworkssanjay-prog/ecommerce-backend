"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { FlashSale, Product } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";
import { AdminFormTableSkeleton } from "@/components/admin/AdminSkeletons";
import { useFeedback } from "@/components/ui/Feedback";
import { DataTable, PageHeader, StatusPill } from "@/components/admin/AdminKit";
import { AddProductModal, EditSaleProductModal, FlashSaleForm } from "@/components/admin/content/FlashSaleForms";
import { RowActions, deleteWithConfirm } from "@/components/admin/content/helpers";

type Item = FlashSale["products"][number];

export default function FlashSalePage() {
  const fb = useFeedback();
  const sale = useApi(async () => (await api.get<FlashSale | null>("/admin/flash-sale")).data);
  const products = useApi(async () => (await api.get<Product[]>("/admin/products")).data);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);

  if (sale.loading && !sale.data) return <AdminFormTableSkeleton />;
  if (sale.error) return <ErrorState message={sale.message} onRetry={sale.reload} />;
  const current = sale.data;

  const columns = [
    {
      key: "product",
      header: "Product",
      skeleton: { image: "h-10 w-10 rounded" },
      render: (i: Item) => (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={i.product.thumbImage} alt="" className="h-10 w-10 rounded object-cover" />
          <span className="font-medium">
            {i.product.name}
            {i.product.status === false && <span className="block text-xs font-normal text-danger">Disabled product: not shown in the sale</span>}
          </span>
        </div>
      ),
    },
    { key: "price", header: "Regular price", render: (i: Item) => formatMoney(Number(i.product.price)) },
    { key: "sale", header: "Sale price", render: (i: Item) => (i.salePrice != null ? <span className="font-semibold">{formatMoney(Number(i.salePrice))}</span> : <span className="text-ink/55">Product&apos;s own price</span>) },
    { key: "home", header: "On home page", render: (i: Item) => <StatusPill active={i.showAtHome} onLabel="Shown" offLabel="Hidden" /> },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (i: Item) => (
        <RowActions
          name={`${i.product.name} from flash sale`}
          onEdit={() => setEditing(i)}
          onDelete={() =>
            deleteWithConfirm(fb, { path: `/admin/flash-sale/products/${i.id}`, title: "Remove from flash sale?", message: `${i.product.name} will no longer be part of the flash sale.`, success: "Product removed", onDone: sale.reload })
          }
        />
      ),
    },
  ];

  return (
    <div className="content-reveal space-y-6">
      <PageHeader
        title="Flash sale"
        description={current ? `Ends ${formatDateTime(current.endDate)}` : "No flash sale exists yet."}
        actions={
          current && (
            <>
              <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setAdding(true)} disabled={products.loading || !!products.error}>
                Add product
              </Button>
            </>
          )
        }
      />
      <FlashSaleForm key={current?.id ?? "new"} sale={current} onSaved={sale.reload} />
      {current && (
        <>
          {products.error && <ErrorState message={products.message} onRetry={products.reload} />}
          <DataTable columns={columns} rows={current.products} emptyTitle="No products in the flash sale" emptyDescription="Add products to feature them during the sale." />
        </>
      )}
      {editing && (
        <EditSaleProductModal
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            sale.reload();
          }}
        />
      )}
      {adding && current && (
        <AddProductModal
          flashSaleId={current.id}
          products={products.data ?? []}
          existing={current.products.map((p) => p.product.id)}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            sale.reload();
          }}
        />
      )}
    </div>
  );
}

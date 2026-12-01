"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CornerDownRight, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import type { MenuItem, MenuLocation } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";
import { useFeedback } from "@/components/ui/Feedback";
import { DataTable, PageHeader, StatusPill } from "@/components/admin/AdminKit";
import { MenuItemForm } from "./MenuItemForm";
import { RowActions, deleteWithConfirm, patchRecord } from "./helpers";

type Editing = { record: MenuItem | null; parentId: string | null };

/** Edits one storefront menu: header items with dropdowns, or footer columns with links. */
export function MenuManager({ location, title, description, children }: { location: MenuLocation; title: string; description: string; children?: ReactNode }) {
  const fb = useFeedback();
  const router = useRouter();
  const { data, loading, error, message, reload } = useApi(async () => (await api.get<MenuItem[]>("/admin/menu-items")).data);
  const [editing, setEditing] = useState<Editing | null>(null);

  // The storefront menus are rendered by the root layout: refresh it so in-app links to the store show the change.
  const changed = () => {
    reload();
    router.refresh();
  };

  const items = (data ?? []).filter((i) => i.location === location);
  const top = items.filter((i) => !i.parentId);
  const childrenOf = (id: string) => items.filter((i) => i.parentId === id);
  const rows = top.flatMap((t) => [t, ...childrenOf(t.id)]);
  const nextSerial = (parentId: string | null) => Math.max(0, ...items.filter((i) => (i.parentId ?? null) === parentId).map((i) => i.serial)) + 1;
  const topLabel = location === "HEADER" ? "menu item" : "column";

  const columns = [
    {
      key: "label",
      header: "Label",
      render: (i: MenuItem) =>
        i.parentId ? (
          <span className="flex items-center gap-2 pl-4">
            <CornerDownRight className="h-3.5 w-3.5 text-ink/40" aria-hidden />
            {i.label}
          </span>
        ) : (
          <span className={i.highlight ? "font-semibold text-danger" : "font-semibold"}>{i.label}</span>
        ),
    },
    { key: "url", header: "Link", render: (i: MenuItem) => <span className="break-all font-mono text-xs text-ink/60">{i.url || "–"}</span> },
    { key: "serial", header: "Order" },
    {
      key: "status",
      header: "Status",
      render: (i: MenuItem) => (
        <button
          type="button"
          aria-label={`${i.status ? "Disable" : "Enable"} ${i.label}`}
          onClick={() => patchRecord(fb, `/admin/menu-items/${i.id}`, { status: !i.status }, i.status ? "Hidden from the store" : "Shown in the store", changed)}
        >
          <StatusPill active={i.status} />
        </button>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (i: MenuItem) => (
        <div className="flex justify-end gap-1">
          {!i.parentId && (
            <Button variant="ghost" size="sm" aria-label={`Add link under ${i.label}`} icon={<Plus className="h-3.5 w-3.5" aria-hidden />} onClick={() => setEditing({ record: null, parentId: i.id })}>
              Add link
            </Button>
          )}
          <RowActions
            name={i.label}
            onEdit={() => setEditing({ record: i, parentId: null })}
            onDelete={() => {
              if (childrenOf(i.id).length > 0) {
                fb.toast.error(`"${i.label}" still has links under it. Delete or move them first, or disable it.`);
                return;
              }
              void deleteWithConfirm(fb, { path: `/admin/menu-items/${i.id}`, title: `Delete "${i.label}"?`, message: "It will be removed from the storefront.", success: "Deleted", onDone: changed });
            }}
          />
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={
          <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setEditing({ record: null, parentId: null })}>
            New {topLabel}
          </Button>
        }
      />
      {error ? (
        <ErrorState message={message} onRetry={reload} />
      ) : (
        <DataTable columns={columns} rows={rows} loading={loading && !data} emptyTitle="Nothing here yet" emptyDescription={`Add the first ${topLabel}.`} />
      )}
      {children}
      {editing && (
        <MenuItemForm
          location={location}
          record={editing.record}
          parentId={editing.parentId}
          parents={top.filter((t) => t.id !== editing.record?.id)}
          hasChildren={editing.record ? childrenOf(editing.record.id).length > 0 : false}
          nextSerial={nextSerial(editing.parentId)}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}
    </div>
  );
}

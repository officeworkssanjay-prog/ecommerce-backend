"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { api, qs } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import type { ActivityActor, ActivityRow, AuditEntityType } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { ErrorState } from "@/components/ui/States";
import { DataTable, PageHeader } from "@/components/admin/AdminKit";
import type { Column } from "@/components/admin/AdminKit";
import { AdminPageSkeleton } from "@/components/admin/AdminSkeletons";
import { SearchBox } from "@/components/admin/SearchBox";
import { ChangesList } from "@/components/admin/activity/ChangesList";

/** Same list as AUDIT_ENTITY_TYPES in @ecommerce/shared-types. */
const AUDIT_ENTITY_TYPES: AuditEntityType[] = [
  "order", "product", "category", "subcategory", "childcategory", "brand", "coupon", "slider",
  "shipping_rule", "pincode", "menu_item", "blog_category", "blog", "blog_comment", "review",
  "message", "advertisement", "flash_sale", "user", "settings", "content", "footer",
];

const PAGES: Partial<Record<AuditEntityType, string>> = {
  category: "/admin/categories",
  subcategory: "/admin/categories",
  childcategory: "/admin/categories",
  brand: "/admin/brands",
  coupon: "/admin/coupons",
  slider: "/admin/sliders",
  shipping_rule: "/admin/shipping",
  pincode: "/admin/pincodes",
  menu_item: "/admin/menu",
  blog: "/admin/blogs",
  blog_category: "/admin/blogs",
  blog_comment: "/admin/comments",
  review: "/admin/reviews",
  message: "/admin/messages",
  advertisement: "/admin/advertisements",
  flash_sale: "/admin/flash-sale",
  settings: "/admin/settings",
  content: "/admin/content",
  footer: "/admin/footer",
};
const SEARCHABLE: Partial<Record<AuditEntityType, string>> = { order: "/admin/orders", product: "/admin/products", user: "/admin/users" };

/** Where a row leads: orders, products and users open searched for the item, while it still exists. */
function linkFor(row: ActivityRow): string | null {
  const searchable = SEARCHABLE[row.entityType];
  if (searchable) return row.ref ? `${searchable}${qs({ q: row.ref })}` : null;
  return PAGES[row.entityType] ?? null;
}

const verb = (action: string) => humanize(action.slice(action.indexOf(".") + 1));

interface Filters {
  entityType: string;
  actorId: string;
  q: string;
  from: string;
  to: string;
}
const NO_FILTERS: Filters = { entityType: "", actorId: "", q: "", from: "", to: "" };

function ActivityView() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // A new SearchBox instance on "Clear filters" empties its text too.
  const [searchKey, setSearchKey] = useState(0);
  // The page belongs to the filters it was picked under; any filter change starts again at page 1.
  const filterKey = JSON.stringify(filters);
  const [paging, setPaging] = useState({ filterKey, page: 1 });
  if (paging.filterKey !== filterKey) setPaging({ filterKey, page: 1 });
  const page = paging.filterKey === filterKey ? paging.page : 1;
  const setPage = (p: number) => setPaging({ filterKey, page: p });
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const filtered = filterKey !== JSON.stringify(NO_FILTERS);

  const list = useApi(() => api.get<ActivityRow[]>(`/admin/activity${qs({ ...filters, page })}`), [filters, page]);
  const actors = useApi(async () => (await api.get<ActivityActor[]>("/admin/activity/actors")).data);
  const rows = list.data?.data;
  const pages = list.data?.pagination?.totalPages ?? 1;
  // Query errors are keyed "query.<field>" by the validate middleware.
  const dateError = ["query.to", "query.from", "to", "from"].map((f) => list.error?.fieldError(f)).find(Boolean);

  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const columns: Column<ActivityRow>[] = [
    { key: "when", header: "When", className: "whitespace-nowrap", render: (r) => formatDateTime(r.createdAt) },
    {
      key: "who",
      header: "Who",
      render: (r) => (
        <div>
          <div>{r.actorName}</div>
          {r.actorId === null && r.actorName !== "System" && <div className="text-xs text-ink/50">(deleted account)</div>}
        </div>
      ),
    },
    {
      key: "what",
      header: "What",
      render: (r) => (
        <div className="flex flex-col items-start gap-1">
          <Badge tone="gold">{humanize(r.entityType)}</Badge>
          <span className="text-xs text-ink/55">{verb(r.action)}</span>
        </div>
      ),
    },
    {
      key: "summary",
      header: "Summary",
      render: (r) => {
        const href = linkFor(r);
        return href ? (
          <Link href={href} className="text-ink underline decoration-gold/50 underline-offset-2 hover:text-gold-dark">
            {r.summary}
          </Link>
        ) : (
          r.summary
        );
      },
    },
    {
      key: "changes",
      header: "Changes",
      className: "min-w-[16rem]",
      render: (r) => {
        const n = r.changes ? Object.keys(r.changes).length : 0;
        if (!r.changes || n === 0) return <span className="text-ink/40">—</span>;
        const expanded = open.has(r.id);
        const panelId = `changes-${r.id}`;
        return (
          <div>
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={expanded}
              aria-controls={expanded ? panelId : undefined}
              icon={expanded ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => toggle(r.id)}
            >
              {expanded ? "Hide changes" : `Show changes (${n})`}
            </Button>
            {expanded && <ChangesList id={panelId} changes={r.changes} />}
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader title="Activity log" description="Who changed what in the admin panel." />
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <Select aria-label="Filter by area" value={filters.entityType} onChange={(e) => set({ entityType: e.target.value })} className="w-48">
          <option value="">All areas</option>
          {AUDIT_ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {humanize(t)}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter by person" value={filters.actorId} onChange={(e) => set({ actorId: e.target.value })} className="w-48" disabled={actors.loading && !actors.data}>
          <option value="">Everyone</option>
          {(actors.data ?? []).map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <SearchBox key={searchKey} label="Search summary or person" onSearch={(text) => set({ q: text })} />
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <label htmlFor="activity-from" className="text-sm text-ink/70">
              From
            </label>
            <Input id="activity-from" type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} aria-invalid={dateError ? true : undefined} aria-describedby={dateError ? "activity-date-error" : undefined} className="w-40" />
            <label htmlFor="activity-to" className="text-sm text-ink/70">
              To
            </label>
            <Input id="activity-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} aria-invalid={dateError ? true : undefined} aria-describedby={dateError ? "activity-date-error" : undefined} className="w-40" />
          </div>
          {dateError && (
            <p id="activity-date-error" role="alert" className="text-xs text-danger">
              {dateError}
            </p>
          )}
        </div>
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => {
              setFilters(NO_FILTERS);
              setSearchKey((k) => k + 1);
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      <div aria-live="polite">
        {list.message && !dateError ? (
          <ErrorState message={list.message} onRetry={list.reload} />
        ) : (
          <DataTable
            columns={columns}
            rows={dateError ? [] : rows}
            loading={list.loading && !list.data}
            emptyTitle={dateError ? "Fix the dates to see activity" : filtered ? "No activity matches these filters" : "No activity yet"}
            server={{ page: list.data?.pagination?.page ?? page, totalPages: dateError ? 1 : pages, onPage: setPage }}
          />
        )}
      </div>
    </div>
  );
}

export default function AdminActivityPage() {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <ActivityView />
    </Suspense>
  );
}

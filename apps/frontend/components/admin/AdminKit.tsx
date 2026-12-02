"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Pagination } from "@/components/ui/Pagination";
import { SearchBox } from "./SearchBox";
import { cn } from "@/lib/cn";
import { EmptyState, Skeleton } from "@/components/ui/States";

/** Title row for an admin page: heading on the left, primary actions on the right. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="font-serif text-2xl text-ink">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink/60">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  /** Cell renderer. Defaults to row[key]. */
  render?: (row: T) => ReactNode;
  className?: string;
  /**
   * Loading placeholder for a cell that shows a picture: the picture's size classes (e.g. "h-12 w-12"),
   * and whether text sits beside it (default true). Other cells get a text bar.
   */
  skeleton?: { image: string; text?: boolean };
}

const PAGE_SIZE = 25;

/**
 * Responsive table with loading skeleton and empty state. Long lists are split into pages. With `searchText`
 * a search field filters the rows. Lists paged by the API pass `server` instead.
 */
export function DataTable<T extends { id: string }>({
  columns,
  rows,
  loading,
  emptyTitle = "Nothing here yet",
  emptyDescription,
  emptyAction,
  searchText,
  searchLabel = "Search",
  server,
}: {
  columns: Column<T>[];
  rows: T[] | null | undefined;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  searchText?: (row: T) => string;
  searchLabel?: string;
  server?: { page: number; totalPages: number; onPage: (page: number) => void };
}) {
  const [query, setQuery] = useState("");
  const [localPage, setLocalPage] = useState(1);
  const needle = query.toLowerCase();
  const matches = searchText && needle ? (rows ?? []).filter((r) => searchText(r).toLowerCase().includes(needle)) : (rows ?? []);
  const totalPages = server ? server.totalPages : Math.ceil(matches.length / PAGE_SIZE);
  const page = server ? server.page : Math.min(localPage, Math.max(1, totalPages)); // the list may have become shorter
  const shown = server ? matches : matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Rows already on screen stay visible during a refresh.
  const showSkeleton = loading && (rows?.length ?? 0) === 0;
  return (
    <div className="space-y-4">
      {searchText && showSkeleton && <Skeleton className="h-10 w-full sm:w-72" />}
      {searchText && (rows?.length ?? 0) > 0 && (
        <SearchBox
          label={searchLabel}
          onSearch={(q) => {
            setQuery(q);
            setLocalPage(1);
          }}
        />
      )}
      <div aria-busy={showSkeleton || undefined} className="overflow-x-auto rounded-lg border border-sand bg-white">
        {showSkeleton && (
          <span role="status" className="sr-only">
            Loading…
          </span>
        )}
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-parchment/60 text-xs uppercase tracking-wider text-ink/60">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("px-4 py-3 font-semibold", c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-sand">
            {showSkeleton
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-3">
                        {c.skeleton ? (
                          <div className="flex items-center gap-3">
                            <Skeleton className={cn("shrink-0", c.skeleton.image)} />
                            {c.skeleton.text !== false && <Skeleton className="h-4 w-full max-w-[10rem]" />}
                          </div>
                        ) : (
                          <Skeleton className="h-4 w-full max-w-[10rem]" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              : shown.map((row) => (
                  <tr key={row.id} className="content-reveal hover:bg-cream/70">
                    {columns.map((c) => (
                      <td key={c.key} className={cn("px-4 py-3 align-middle text-ink", c.className)}>
                        {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
        {!loading && shown.length === 0 && (query ? <EmptyState title="Nothing matches your search" /> : <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />)}
      </div>
      <Pagination page={page} totalPages={totalPages} onChange={server ? server.onPage : setLocalPage} />
    </div>
  );
}

/** On/off pill used for the status columns. */
export function StatusPill({ active, onLabel = "Active", offLabel = "Disabled" }: { active: boolean; onLabel?: string; offLabel?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", active ? "bg-success/15 text-success" : "bg-ink/10 text-ink/60")}>
      {active ? onLabel : offLabel}
    </span>
  );
}

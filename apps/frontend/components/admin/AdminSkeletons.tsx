import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/States";
import { FieldSkeleton, SkeletonRegion } from "@/components/ui/Skeletons";

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

function HeaderShapes({ action = true }: { action?: boolean }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {action && <Skeleton className="h-10 w-36" />}
    </div>
  );
}

function TableShapes({ rows = 6 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-sand bg-white">
      <div className="bg-parchment/60 px-4 py-3">
        <Skeleton className="h-3 w-1/2" />
      </div>
      {times(rows).map((i) => (
        <div key={i} className="grid grid-cols-4 gap-6 border-t border-sand px-4 py-4">
          {times(4).map((j) => (
            <Skeleton key={j} className="h-4 w-full" />
          ))}
        </div>
      ))}
    </div>
  );
}

function FormShapes({ fields }: { fields: number }) {
  return (
    <div className="rounded-lg border border-sand bg-white p-5">
      <Skeleton className="h-6 w-40" />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {times(fields).map((i) => (
          <FieldSkeleton key={i} />
        ))}
      </div>
      <Skeleton className="mt-5 h-10 w-32" />
    </div>
  );
}

/** Heading and table: the shape of most admin pages. */
export function AdminPageSkeleton() {
  return (
    <SkeletonRegion>
      <HeaderShapes />
      <TableShapes />
    </SkeletonRegion>
  );
}

export function AdminStatsSkeleton() {
  return (
    <SkeletonRegion label="Loading dashboard…" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      {times(5).map((i) => (
        <div key={i} className="space-y-3 rounded-lg border border-sand bg-white p-5">
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-5" />
          </div>
          <Skeleton className="h-9 w-28" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function AdminFormSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <SkeletonRegion>
      <FormShapes fields={fields} />
    </SkeletonRegion>
  );
}

/** Heading and several form cards; `columns` places them side by side. */
export function AdminFormsPageSkeleton({ forms = 3, columns = false }: { forms?: number; columns?: boolean }) {
  return (
    <SkeletonRegion>
      <HeaderShapes />
      <div className={cn("grid gap-6", columns ? "lg:grid-cols-2" : "max-w-4xl")}>
        {times(forms).map((i) => (
          <FormShapes key={i} fields={columns ? 2 : 6} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Heading, one form and a table. */
export function AdminFormTableSkeleton() {
  return (
    <SkeletonRegion className="space-y-6">
      <HeaderShapes />
      <FormShapes fields={2} />
      <TableShapes rows={4} />
    </SkeletonRegion>
  );
}

/** Sidebar, top bar and page, shown while the admin session is checked. */
export function AdminShellSkeleton() {
  return (
    <SkeletonRegion label="Checking your access…" className="flex min-h-screen flex-1 bg-cream">
      <div className="hidden h-screen w-64 shrink-0 flex-col border-r border-ink-soft bg-ink-deep lg:flex">
        <div className="flex h-16 items-center border-b border-ink-soft px-6">
          <Skeleton className="h-5 w-36 bg-white/10" />
        </div>
        <div className="space-y-4 px-6 py-6">
          {times(12).map((i) => (
            <Skeleton key={i} className="h-5 w-full bg-white/10" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-16 items-center justify-end gap-4 border-b border-sand bg-white px-4 sm:px-8">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-8 rounded-full" />
        </div>
        <div className="px-4 py-6 sm:px-8 sm:py-8">
          <HeaderShapes />
          <TableShapes />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** Heading and one form card (e.g. the footer settings). */
export function AdminSingleFormPageSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <SkeletonRegion>
      <HeaderShapes action={false} />
      <div className="max-w-4xl">
        <FormShapes fields={fields} />
      </div>
    </SkeletonRegion>
  );
}

/** Dashboard: heading, the five figure cards and the recent orders table. */
function TileShapes({ lines = 2 }: { lines?: number }) {
  return (
    <div className="space-y-3 rounded-lg border border-sand bg-white p-5">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-9 w-32" />
      {times(lines).map((i) => (
        <Skeleton key={i} className={cn("h-3", i === 0 ? "w-20" : "w-40")} />
      ))}
    </div>
  );
}

/** Dashboard headline: three period tiles over three money tiles. */
export function AdminDashboardStatsSkeleton() {
  return (
    <SkeletonRegion label="Loading dashboard…" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {times(3).map((i) => (
          <TileShapes key={i} lines={2} />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {times(3).map((i) => (
          <TileShapes key={i} lines={1} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Side-by-side list panels (status, attention, rankings). */
export function AdminDashboardPanelsSkeleton({ columns = 2 }: { columns?: 2 | 3 }) {
  return (
    <SkeletonRegion className={cn("grid gap-4", columns === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
      {times(columns).map((i) => (
        <div key={i} className="space-y-4 rounded-lg border border-sand bg-white p-5">
          <Skeleton className="h-5 w-40" />
          {times(5).map((j) => (
            <div key={j} className="flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-12" />
            </div>
          ))}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Column chart: heading, controls and a plot of the same height as the real chart. */
export function AdminChartSkeleton() {
  return (
    <SkeletonRegion label="Loading chart…" className="rounded-lg border border-sand bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-8 w-48" />
      </div>
      <div className="mt-4 flex h-64 items-end gap-1.5">
        {times(30).map((i) => (
          <div key={i} className="flex-1" style={{ height: `${25 + ((i * 37) % 70)}%` }}>
            <Skeleton className="h-full w-full rounded-t-md" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

export function AdminDashboardSkeleton() {
  return (
    <div className="space-y-6">
      <HeaderShapes action={false} />
      <AdminDashboardStatsSkeleton />
      <AdminDashboardPanelsSkeleton />
      <AdminChartSkeleton />
    </div>
  );
}

/** Customer chat: heading, then the conversation list beside the message pane. */
export function AdminChatSkeleton() {
  return (
    <SkeletonRegion label="Loading conversations…">
      <HeaderShapes action={false} />
      <div className="overflow-hidden rounded-lg border border-sand bg-white lg:grid lg:h-[calc(100dvh-13.5rem)] lg:min-h-[26rem] lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="divide-y divide-sand lg:border-r lg:border-sand">
          {times(5).map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden flex-col items-center justify-center gap-3 lg:flex">
          <Skeleton className="h-10 w-10" />
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** A printable sheet (invoice or label) while the orders load. */
export function AdminPrintSheetSkeleton({ label = false }: { label?: boolean }) {
  return (
    <SkeletonRegion label="Preparing documents…">
      <div className={cn("mx-auto bg-white shadow-card", label ? "h-[150mm] w-[100mm] p-[5mm]" : "w-[210mm] p-[8mm]")}>
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-3 w-56" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className={label ? "h-16 w-24" : "h-10 w-32"} />
        </div>
        <div className="mt-8 grid grid-cols-2 gap-6">
          {times(2).map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          ))}
        </div>
        <div className="mt-8 space-y-3">
          {times(label ? 2 : 5).map((i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
        <div className="mt-6 ml-auto w-1/2 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      </div>
    </SkeletonRegion>
  );
}

"use client";

import { useState } from "react";
import type { StoreContent } from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useApi } from "@/lib/useApi";
import { ErrorState } from "@/components/ui/States";
import { PageHeader } from "@/components/admin/AdminKit";
import { AdminFormsPageSkeleton } from "@/components/admin/AdminSkeletons";
import { ContentSectionForm } from "@/components/admin/content/ContentSectionForm";
import type { CategoryOption } from "@/components/admin/content/ContentSectionForm";
import { CONTENT_GROUPS } from "@/components/admin/content/contentSections";

export default function AdminContentPage() {
  const { data, loading, message, reload } = useApi(async () => (await api.get<StoreContent>("/admin/content")).data);
  const categories = useApi(async () => (await api.get<CategoryOption[]>("/admin/categories")).data);
  const [tab, setTab] = useState(CONTENT_GROUPS[0].id);
  // Category pickers inside the forms need the list: wait for it too, so they never show empty.
  if ((loading && !data) || (categories.loading && !categories.data)) return <AdminFormsPageSkeleton />;
  if (!data) return <ErrorState message={message} onRetry={reload} />;

  return (
    <div className="content-reveal">
      <PageHeader title="Store content" description="Texts, photos and colours of the store. Every section is saved on its own." />
      <div role="group" aria-label="Part of the store" className="mb-6 flex flex-wrap gap-2">
        {CONTENT_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={tab === g.id}
            onClick={() => setTab(g.id)}
            className={cn("h-9 rounded-md border px-4 text-sm", tab === g.id ? "border-gold bg-gold/15 font-semibold text-ink" : "border-sand bg-white text-ink/70 hover:bg-parchment")}
          >
            {g.label}
          </button>
        ))}
      </div>
      {/* Hidden tabs stay mounted, so unsaved changes are kept while switching. */}
      {CONTENT_GROUPS.map((g) => (
        <div key={g.id} hidden={tab !== g.id}>
          <div className="grid max-w-4xl gap-6">
            {g.sections.map((section) => (
              <ContentSectionForm key={section.key} section={section} value={data[section.key]} categories={categories.data ?? []} onSaved={reload} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

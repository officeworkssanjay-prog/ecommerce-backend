"use client";

import type { StoreContent } from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { ErrorState } from "@/components/ui/States";
import { PageHeader } from "@/components/admin/AdminKit";
import { AdminFormsPageSkeleton } from "@/components/admin/AdminSkeletons";
import { ContentSectionForm } from "@/components/admin/content/ContentSectionForm";
import { CONTENT_SECTIONS } from "@/components/admin/content/contentSections";

export default function AdminContentPage() {
  const { data, loading, message, reload } = useApi(async () => (await api.get<StoreContent>("/admin/content")).data);
  if (loading && !data) return <AdminFormsPageSkeleton />;
  if (!data) return <ErrorState message={message} onRetry={reload} />;

  return (
    <div>
      <PageHeader title="Store content" description="Texts and photos shown on the store. Every section is saved on its own." />
      <div className="grid max-w-4xl gap-6">
        {CONTENT_SECTIONS.map((section) => (
          <ContentSectionForm key={section.key} section={section} value={data[section.key]} onSaved={reload} />
        ))}
      </div>
    </div>
  );
}

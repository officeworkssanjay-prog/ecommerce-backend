"use client";

import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import type { FooterSetting } from "@/lib/types";
import { ErrorState } from "@/components/ui/States";
import { AdminFormSkeleton } from "@/components/admin/AdminSkeletons";
import { MenuManager } from "@/components/admin/content/MenuManager";
import { FooterSettingForm } from "@/components/admin/content/FooterSettingForm";

export default function AdminFooterPage() {
  const { data, loading, error, message, reload } = useApi(async () => (await api.get<FooterSetting | null>("/admin/footer")).data);

  return (
    <MenuManager location="FOOTER" title="Footer" description="Link columns, texts, social links and payment methods at the bottom of the store.">
      <div className="mt-8 max-w-4xl">
        {loading && !data ? <AdminFormSkeleton fields={9} /> : error ? <ErrorState message={message} onRetry={reload} /> : <div className="content-reveal"><FooterSettingForm value={data} onSaved={reload} /></div>}
      </div>
    </MenuManager>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { UpdateFooterSettingSchema } from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import type { FooterSetting } from "@/lib/types";
import { Input, Textarea } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";
import { SettingsCard } from "@/components/admin/settings/SettingsCard";

// The form edits payment methods as one comma-separated string; the schema turns it into a list.
type In = Omit<z.input<typeof UpdateFooterSettingSchema>, "paymentMethods" | "instagramUrl" | "facebookUrl" | "youtubeUrl"> & {
  paymentMethods: string;
  instagramUrl: string;
  facebookUrl: string;
  youtubeUrl: string;
};
type Out = z.output<typeof UpdateFooterSettingSchema>;

export function FooterSettingForm({ value, onSaved }: { value: FooterSetting | null; onSaved: () => void }) {
  const { toast } = useFeedback();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<In, unknown, Out>({
    resolver: zodResolver<In, unknown, Out>(UpdateFooterSettingSchema as unknown as z.ZodType<Out, z.ZodTypeDef, In>),
    defaultValues: {
      brandName: value?.brandName ?? "",
      tagline: value?.tagline ?? "",
      newsletterTitle: value?.newsletterTitle ?? "",
      newsletterText: value?.newsletterText ?? "",
      instagramUrl: value?.instagramUrl ?? "",
      facebookUrl: value?.facebookUrl ?? "",
      youtubeUrl: value?.youtubeUrl ?? "",
      copyright: value?.copyright ?? "",
      paymentMethods: value?.paymentMethods.join(", ") ?? "",
    },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.put("/admin/footer", values);
      toast.success("Footer saved");
      onSaved();
      router.refresh();
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <SettingsCard title="Footer content" description="Leave a field empty to hide it on the store." onSubmit={submit} saving={isSubmitting} error={formError}>
      <Input label="Brand name" required error={errors.brandName?.message} {...register("brandName")} />
      <Input label="Copyright name" hint="Shown after © and the current year" error={errors.copyright?.message} {...register("copyright")} />
      <Textarea label="Tagline" rows={2} className="sm:col-span-2" error={errors.tagline?.message} {...register("tagline")} />
      <Input label="Newsletter heading" error={errors.newsletterTitle?.message} {...register("newsletterTitle")} />
      <Input label="Newsletter text" error={errors.newsletterText?.message} {...register("newsletterText")} />
      <Input label="Instagram link" type="url" placeholder="https://instagram.com/yourpage" error={errors.instagramUrl?.message} {...register("instagramUrl")} />
      <Input label="Facebook link" type="url" placeholder="https://facebook.com/yourpage" error={errors.facebookUrl?.message} {...register("facebookUrl")} />
      <Input label="YouTube link" type="url" placeholder="https://youtube.com/@yourchannel" error={errors.youtubeUrl?.message} {...register("youtubeUrl")} />
      <Input label="Payment methods" hint="Separate with commas, e.g. UPI, VISA, COD" error={errors.paymentMethods?.message} {...register("paymentMethods")} />
    </SettingsCard>
  );
}

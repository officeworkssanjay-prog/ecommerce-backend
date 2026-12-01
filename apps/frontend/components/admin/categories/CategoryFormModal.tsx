"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CreateCategorySchema,
  CreateChildCategorySchema,
  CreateSubCategorySchema,
  UpdateCategorySchema,
  UpdateChildCategorySchema,
  UpdateSubCategorySchema,
} from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import { Button } from "@/components/ui/Button";
import { Checkbox, FormError, Input, Select } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";
import { Modal } from "@/components/ui/Modal";
import { ImageUpload } from "@/components/ImageUpload";

export type CategoryKind = "category" | "sub" | "child";

export interface ParentOption {
  id: string;
  label: string;
}

/** The record being edited (only the fields the form uses). */
export interface CategoryRecord {
  id: string;
  name: string;
  status: boolean;
  icon?: string | null;
  eyebrow?: string | null;
  heading?: string | null;
  tagline?: string | null;
  banner?: string | null;
  categoryId?: string;
  subCategoryId?: string;
}

interface Values {
  name: string;
  status: boolean;
  icon?: string | null;
  eyebrow?: string | null;
  heading?: string | null;
  tagline?: string | null;
  banner?: string | null;
  categoryId?: string;
  subCategoryId?: string;
}

/** Photo and banner of a top-level category. */
const TEXTS = ["icon", "eyebrow", "heading", "tagline", "banner"] as const;
/** Older categories may hold an icon name or emoji instead of a photo. */
const isPhoto = (v?: string | null) => Boolean(v && /^(\/|https:)/.test(v));

const CONFIG = {
  category: { entity: "Category", path: "/admin/categories", create: CreateCategorySchema, update: UpdateCategorySchema },
  sub: { entity: "Sub-category", path: "/admin/sub-categories", create: CreateSubCategorySchema, update: UpdateSubCategorySchema },
  child: { entity: "Child category", path: "/admin/child-categories", create: CreateChildCategorySchema, update: UpdateChildCategorySchema },
} as const;

interface Props {
  open: boolean;
  kind: CategoryKind;
  record: CategoryRecord | null;
  /** Parent choices for sub-categories (categories) and child categories (sub-categories). */
  parents: ParentOption[];
  onClose: () => void;
  onSaved: () => void;
}

export function CategoryFormModal({ open, kind, record, parents, onClose, onSaved }: Props) {
  const { toast } = useFeedback();
  const [formError, setFormError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);
  const uploading = photoBusy || bannerBusy;
  const cfg = CONFIG[kind];
  const parentField = kind === "sub" ? "categoryId" : kind === "child" ? "subCategoryId" : null;

  const schema = record ? cfg.update : cfg.create;
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    // The three schemas share these fields; edit sends every field so the update schema validates the same shape.
    resolver: zodResolver(schema) as unknown as Resolver<Values>,
    defaultValues: { name: "", status: true },
  });

  useEffect(() => {
    if (!open) return;
    reset(
      record
        ? { name: record.name, status: record.status, ...Object.fromEntries(TEXTS.map((k) => [k, record[k] ?? ""])), icon: isPhoto(record.icon) ? record.icon : "", categoryId: record.categoryId, subCategoryId: record.subCategoryId }
        : { name: "", status: true, ...Object.fromEntries(TEXTS.map((k) => [k, ""])), categoryId: "", subCategoryId: "" }
    );
  }, [open, record, reset]);

  const close = () => {
    setFormError(null);
    onClose();
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const body: Record<string, unknown> = { name: values.name, status: values.status };
    if (kind === "category") for (const key of TEXTS) body[key] = values[key] || null;
    if (parentField) body[parentField] = values[parentField];
    try {
      if (record) await api.put(`${cfg.path}/${record.id}`, body);
      else await api.post(cfg.path, body);
      toast.success(`${cfg.entity} ${record ? "updated" : "created"}`);
      onSaved();
      onClose();
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  const formId = `category-form-${kind}`;
  return (
    <Modal
      open={open}
      onClose={close}
      title={`${record ? "Edit" : "Add"} ${cfg.entity.toLowerCase()}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={isSubmitting} disabled={uploading}>
            {uploading ? "Uploading photo…" : record ? "Save changes" : `Create ${cfg.entity.toLowerCase()}`}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />
        {parentField && (
          <Select label={kind === "sub" ? "Category" : "Sub-category"} required {...register(parentField)} error={errors[parentField]?.message}>
            <option value="">Select…</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        )}
        <Input label="Name" required {...register("name")} error={errors.name?.message} />
        {kind === "category" && (
          <>
            <Controller control={control} name="icon" render={({ field }) => <ImageUpload label="Photo" hint="Shown in the round category picture" value={field.value} onChange={field.onChange} onBusyChange={setPhotoBusy} error={errors.icon?.message} />} />
            <Input label="Banner small heading" hint="Empty uses the name" {...register("eyebrow")} error={errors.eyebrow?.message} />
            <Input label="Banner heading" hint="Empty uses the name" {...register("heading")} error={errors.heading?.message} />
            <Input label="Banner text" {...register("tagline")} error={errors.tagline?.message} />
            <Controller control={control} name="banner" render={({ field }) => <ImageUpload label="Banner photo" hint="Empty uses the category photo" value={field.value} onChange={field.onChange} onBusyChange={setBannerBusy} error={errors.banner?.message} />} />
          </>
        )}
        <Checkbox label="Active" {...register("status")} />
      </form>
    </Modal>
  );
}

"use client";

import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { CreateMenuItemSchema } from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import { useApi } from "@/lib/useApi";
import type { Category, MenuItem, MenuLocation } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Checkbox, FormError, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useFeedback } from "@/components/ui/Feedback";

type In = z.input<typeof CreateMenuItemSchema>;
type Out = z.output<typeof CreateMenuItemSchema>;

/** Site pages offered while typing a link; categories are added from the catalogue. */
const PAGES: [string, string][] = [
  ["/", "Home"],
  ["/products", "All products"],
  ["/products?sale=true", "Sale"],
  ["/products?sort=newest", "New arrivals"],
  ["/products?sort=popular", "Bestsellers"],
  ["/flash-sale", "Flash sale"],
  ["/blogs", "Blog"],
  ["/about", "Our story"],
  ["/contact", "Contact"],
  ["/order-track", "Track order"],
  ["/returns", "Returns"],
  ["/shipping", "Shipping"],
  ["/jewellery-care", "Jewellery care"],
  ["/faqs", "FAQs"],
  ["/gift-cards", "Gift cards"],
  ["/careers", "Careers"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
];

interface Props {
  location: MenuLocation;
  record: MenuItem | null;
  /** Preselected parent for a new link. */
  parentId: string | null;
  /** Top-level items this one may be placed under. */
  parents: MenuItem[];
  hasChildren: boolean;
  nextSerial: number;
  onClose: () => void;
  onSaved: () => void;
}

export function MenuItemForm({ location, record, parentId, parents, hasChildren, nextSerial, onClose, onSaved }: Props) {
  const { toast } = useFeedback();
  const listId = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const categories = useApi(async () => (await api.get<Category[]>("/admin/categories")).data, []);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<In, unknown, Out>({
    resolver: zodResolver(CreateMenuItemSchema),
    defaultValues: record
      ? { location, parentId: record.parentId ?? "", label: record.label, url: record.url ?? "", highlight: record.highlight, serial: record.serial, status: record.status }
      : { location, parentId: parentId ?? "", label: "", url: "", highlight: false, serial: nextSerial, status: true },
  });
  const chosenParent = useWatch({ control, name: "parentId" });
  const isColumn = location === "FOOTER" && !chosenParent;
  const entity = isColumn ? "Column" : "Link";

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    const { location: itemLocation, ...changes } = values;
    try {
      if (record) await api.put(`/admin/menu-items/${record.id}`, changes);
      else await api.post("/admin/menu-items", { ...changes, location: itemLocation });
      toast.success(`${entity} ${record ? "updated" : "added"}`);
      onSaved();
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <Modal
      open
      onClose={onClose}
      title={`${record ? "Edit" : "New"} ${entity.toLowerCase()}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="menu-item-form" loading={isSubmitting}>
            {record ? "Save changes" : `Add ${entity.toLowerCase()}`}
          </Button>
        </>
      }
    >
      <form id="menu-item-form" onSubmit={submit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <input type="hidden" {...register("location")} />
        <Input label="Label" required maxLength={40} error={errors.label?.message} {...register("label")} />
        {!isColumn && (
          <>
            <Input
              label="Link"
              required
              list={listId}
              placeholder="/products?category=bangles or https://..."
              hint="Pick a page or category from the list, or type any link"
              error={errors.url?.message}
              {...register("url")}
            />
            <datalist id={listId}>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={`/products?category=${encodeURIComponent(c.slug)}`}>
                  {`Category: ${c.name}`}
                </option>
              ))}
              {PAGES.map(([href, label]) => (
                <option key={href} value={href}>
                  {label}
                </option>
              ))}
            </datalist>
          </>
        )}
        {!hasChildren && (
          <Select label={location === "HEADER" ? "Show inside dropdown" : "Column"} error={errors.parentId?.message} {...register("parentId")}>
            <option value="">{location === "HEADER" ? "None (main menu)" : "None (this is a column heading)"}</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        )}
        <Input label="Display order" type="number" min="0" step="1" hint="Lower numbers show first" error={errors.serial?.message} {...register("serial")} />
        {location === "HEADER" && !chosenParent && <Checkbox label="Highlight in red (e.g. Sale)" {...register("highlight")} />}
        <Checkbox label="Active" {...register("status")} />
      </form>
    </Modal>
  );
}

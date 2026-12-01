"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { UpdateShipmentSchema } from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import type { Order } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { FormError, Input } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";

type In = z.input<typeof UpdateShipmentSchema>;
type Out = z.output<typeof UpdateShipmentSchema>;

/** Courier and AWB number printed on the label. */
export function ShipmentForm({ order, onSaved }: { order: Order; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<In, unknown, Out>({
    resolver: zodResolver(UpdateShipmentSchema),
    defaultValues: { courierName: order.courierName ?? "", trackingNumber: order.trackingNumber ?? "" },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.put(`/admin/orders/${order.id}/shipment`, values);
      toast.success("Courier details saved");
      onSaved();
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <FormError message={formError} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Courier" placeholder="e.g. Delhivery" error={errors.courierName?.message} {...register("courierName")} />
        <Input label="AWB / tracking number" error={errors.trackingNumber?.message} {...register("trackingNumber")} />
      </div>
      <div>
        <Button type="submit" variant="outline" loading={isSubmitting}>
          Save courier details
        </Button>
      </div>
    </form>
  );
}

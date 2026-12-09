"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { UpdateShippingSettingSchema } from "@ecommerce/shared-types";
import { api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import type { ShippingSettings } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Checkbox, Input, Select } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";
import { SettingsCard } from "@/components/admin/settings/SettingsCard";

type In = z.input<typeof UpdateShippingSettingSchema>;
type Out = z.output<typeof UpdateShippingSettingSchema>;

function Ready({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return <Badge tone={ok ? "success" : "gold"}>{ok ? yes : no}</Badge>;
}

/** How parcels are booked: by hand, or through Shiprocket with a pickup address and default box. */
export function ShiprocketSettingsCard({ value, onSaved }: { value: ShippingSettings; onSaved: (next: ShippingSettings) => void }) {
  const { toast } = useFeedback();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<In, unknown, Out>({
    resolver: zodResolver(UpdateShippingSettingSchema),
    defaultValues: {
      provider: value.provider,
      pickupLocation: value.pickupLocation ?? "",
      pickupPincode: value.pickupPincode ?? "",
      defaultWeightGrams: value.defaultWeightGrams,
      packagingWeightGrams: value.packagingWeightGrams,
      defaultLengthCm: Number(value.defaultLengthCm),
      defaultBreadthCm: Number(value.defaultBreadthCm),
      defaultHeightCm: Number(value.defaultHeightCm),
      autoShipOnReady: value.autoShipOnReady,
      checkServiceability: value.checkServiceability,
    },
  });
  const shiprocket = useWatch({ control, name: "provider" }) === "SHIPROCKET";

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const res = await api.put<ShippingSettings>("/admin/shipping/settings", values);
      toast.success("Shipping settings saved");
      onSaved(res.data);
    } catch (err) {
      setFormError(applyServerErrors(err, setError));
    }
  });

  return (
    <SettingsCard
      title="Courier booking"
      description={
        <div className="space-y-2">
          <p>Book parcels by hand (type the courier and AWB on each order), or through Shiprocket: one click gets the AWB, label and pickup, and tracking updates move orders forward on their own.</p>
          <div className="flex flex-wrap gap-2">
            <Ready ok={value.shiprocketConfigured} yes="Shiprocket API user set" no="Shiprocket API user missing on the server" />
            <Ready ok={value.webhookConfigured} yes="Tracking webhook set" no="Webhook token missing" />
            <Ready ok={value.cronConfigured} yes="Daily tracking sync set" no="Cron secret missing" />
          </div>
        </div>
      }
      onSubmit={submit}
      saving={isSubmitting}
      error={formError}
    >
      <Select label="Book parcels" error={errors.provider?.message} {...register("provider")}>
        <option value="MANUAL">By hand (courier and AWB typed on the order)</option>
        <option value="SHIPROCKET" disabled={!value.shiprocketConfigured}>
          Through Shiprocket{value.shiprocketConfigured ? "" : " (set up the API user first)"}
        </option>
      </Select>
      <div />
      {shiprocketConfiguredHint(value)}
      {shiprocket && (
        <>
          <Input
            label="Pickup location name"
            required
            hint="Exactly as saved in Shiprocket > Settings > Pickup addresses (e.g. Primary)"
            error={errors.pickupLocation?.message}
            {...register("pickupLocation")}
          />
          <Input label="Pickup pincode" required inputMode="numeric" maxLength={6} error={errors.pickupPincode?.message} {...register("pickupPincode")} />
          <Input label="Weight per piece (g)" type="number" hint="Used when a product has no weight of its own" error={errors.defaultWeightGrams?.message} {...register("defaultWeightGrams")} />
          <Input label="Box and padding (g)" type="number" hint="Added once to every parcel" error={errors.packagingWeightGrams?.message} {...register("packagingWeightGrams")} />
          <div className="grid grid-cols-3 gap-3 sm:col-span-2">
            <Input label="Box length (cm)" type="number" step="0.1" error={errors.defaultLengthCm?.message} {...register("defaultLengthCm")} />
            <Input label="Breadth (cm)" type="number" step="0.1" error={errors.defaultBreadthCm?.message} {...register("defaultBreadthCm")} />
            <Input label="Height (cm)" type="number" step="0.1" error={errors.defaultHeightCm?.message} {...register("defaultHeightCm")} />
          </div>
          <Checkbox className="sm:col-span-2" label="Book the parcel automatically when an order is marked “Processed and ready to ship”" {...register("autoShipOnReady")} />
          <Checkbox
            className="sm:col-span-2"
            label="Check pincodes with Shiprocket at checkout (delivery days and cash on delivery). Pincodes on your own list still take priority."
            {...register("checkServiceability")}
          />
        </>
      )}
    </SettingsCard>
  );
}

function shiprocketConfiguredHint(value: ShippingSettings) {
  if (value.shiprocketConfigured) return null;
  return (
    <p className="text-xs text-ink/60 sm:col-span-2">
      To use Shiprocket, add <code>SHIPROCKET_EMAIL</code> and <code>SHIPROCKET_PASSWORD</code> (an API user from Shiprocket &gt; Settings &gt; API) to the server environment and restart it.
    </p>
  );
}

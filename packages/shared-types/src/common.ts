import { z } from "zod";

/** Query strings arrive as text; treat "" the same as "not provided". */
export const emptyToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);

export const IdParamSchema = z.object({ id: z.string().uuid("Invalid id") });
export const ProductIdParamSchema = z.object({ productId: z.string().uuid("Invalid product") });
export const SlugParamSchema = z.object({
  slug: z.string().trim().min(1).max(200).regex(/^[a-z0-9-]+$/i, "Invalid slug"),
});

export const PaginationQuerySchema = z.object({
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10000).default(1)),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(60).default(12)),
});

/** A calendar day written as YYYY-MM-DD, checked to be a real date. */
export const isoDay = (label: string) =>
  z
    .string({ required_error: `${label} date is required` })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} date must look like 2026-11-30`)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= "2000-01-01" && v <= "2100-12-31";
    }, `${label} date is not a valid date`);

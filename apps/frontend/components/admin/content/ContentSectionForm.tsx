"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { DEFAULT_STORE_CONTENT, StoreContentSchema } from "@ecommerce/shared-types";
import { ApiError, api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";
import { ImageUpload } from "@/components/ImageUpload";
import { SettingsCard } from "@/components/admin/settings/SettingsCard";
import type { ContentField, ContentSection } from "./contentSections";

type Value = string | boolean;
type Values = Record<string, unknown>;
interface Row {
  key: number;
  values: Record<string, Value>;
}
export interface CategoryOption {
  slug: string;
  name: string;
}

interface FieldProps {
  field: ContentField;
  value: unknown;
  error?: string;
  categories: CategoryOption[];
  onChange: (v: Value) => void;
  onBusy: (busy: boolean) => void;
}

function FieldInput({ field, value, error, categories, onChange, onBusy }: FieldProps) {
  const id = useId();
  const { label, hint } = field;
  const text = typeof value === "string" ? value : "";
  switch (field.type) {
    case "image":
      return <ImageUpload label={label} hint={hint} value={text} error={error} onChange={(url) => onChange(url ?? "")} onBusyChange={onBusy} className="sm:col-span-2" />;
    case "textarea":
      return <Textarea label={label} rows={field.rows} hint={hint} value={text} error={error} onChange={(e) => onChange(e.target.value)} className="sm:col-span-2" />;
    case "checkbox":
      return (
        <div className="sm:col-span-2">
          <Checkbox label={label} checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        </div>
      );
    case "select":
    case "category":
      return (
        <Select label={label} hint={hint} value={text} error={error} onChange={(e) => onChange(e.target.value)}>
          {field.type === "category" ? (
            <>
              <option value="">None</option>
              {text && !categories.some((c) => c.slug === text) && <option value={text}>{text}</option>}
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </>
          ) : (
            field.options?.map((o) => <option key={o}>{o}</option>)
          )}
        </Select>
      );
    case "color":
      return (
        <div className="flex items-start gap-2">
          <input type="color" aria-label={`Pick ${label.toLowerCase()}`} value={/^#[0-9a-f]{6}$/i.test(text) ? text : "#000000"} onChange={(e) => onChange(e.target.value)} className="mt-[22px] h-10 w-12 shrink-0 cursor-pointer rounded-md border border-sand bg-white p-1" />
          <Input id={id} className="min-w-0 flex-1" label={label} hint={hint ?? "#rrggbb"} value={text} error={error} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    default:
      return <Input label={label} hint={hint} value={text} error={error} onChange={(e) => onChange(e.target.value)} />;
  }
}

const toRows = (value: Values): Row[] => ((value.items ?? []) as Record<string, Value>[]).map((v, key) => ({ key, values: v }));

/** One section of the store content with its own save button. */
export function ContentSectionForm({ section, value, categories, onSaved }: { section: ContentSection; value: Values; categories: CategoryOption[]; onSaved: () => void }) {
  const { toast, confirm } = useFeedback();
  const router = useRouter();
  const { list } = section;
  const [values, setValues] = useState<Values>(value);
  const [rows, setRows] = useState<Row[]>(() => toRows(value));
  const nextKey = useRef(1000);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0);
  const onBusy = (busy: boolean) => setUploads((n) => n + (busy ? 1 : -1));

  const setRow = (key: number, name: string, v: Value) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, values: { ...r.values, [name]: v } } : r)));
  const addRow = () => {
    const key = nextKey.current++;
    setRows((prev) => [...prev, { key, values: Object.fromEntries((list?.fields ?? []).map((f) => [f.name, ""])) }]);
  };
  const move = (from: number, to: number) => {
    setErrors({});
    setRows((prev) => {
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };
  const reset = async () => {
    const ok = await confirm({ title: `Reset “${section.title}”?`, message: "The standard values are filled in. Nothing changes on the store until you save.", confirmLabel: "Fill in" });
    if (!ok) return;
    const standard = DEFAULT_STORE_CONTENT[section.key] as Values;
    setErrors({});
    setFormError(null);
    setValues(standard);
    setRows(toRows(standard).map((r) => ({ ...r, key: nextKey.current++ })));
  };

  const submit = async () => {
    setFormError(null);
    setErrors({});
    if (uploads > 0) return setFormError("Please wait until the photo has been uploaded.");
    const parsed = StoreContentSchema.shape[section.key].safeParse({ ...values, ...(list && { items: rows.map((r) => r.values) }) });
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) found[issue.path.join(".")] ??= issue.message;
      setErrors(found);
      return setFormError(found.items ?? "Please fix the highlighted fields.");
    }
    setSaving(true);
    try {
      await api.put("/admin/content", { [section.key]: parsed.data });
      toast.success(`${section.title} saved`);
      onSaved();
      router.refresh();
    } catch (err) {
      const first = err instanceof ApiError ? Object.values(err.errors)[0]?.[0] : undefined;
      setFormError(first ?? errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const iconButton = "rounded p-1.5 text-ink/70 hover:bg-parchment disabled:opacity-30";
  return (
    <SettingsCard title={section.title} description={section.description} onSubmit={() => void submit()} saving={saving} error={formError}>
      {section.fields?.map((f) => (
        <FieldInput key={f.name} field={f} categories={categories} value={values[f.name]} error={errors[f.name]} onBusy={onBusy} onChange={(v) => setValues((prev) => ({ ...prev, [f.name]: v }))} />
      ))}
      {list && (
        <div className="flex flex-col gap-3 sm:col-span-2">
          {rows.map((row, i) => {
            const rowId = String(row.values.id ?? "");
            const name = list.fixed?.[rowId] ?? `${list.noun} ${i + 1}`;
            return (
              <div key={row.key} role="group" aria-label={name} className="rounded-md border border-sand bg-cream/40 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink/60">{name}</span>
                  {(!list.fixed || list.sortable) && (
                    <span className="flex gap-1">
                      <button type="button" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => move(i, i - 1)} className={iconButton}>
                        <ChevronUp className="h-4 w-4" aria-hidden />
                      </button>
                      <button type="button" aria-label={`Move ${name} down`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)} className={iconButton}>
                        <ChevronDown className="h-4 w-4" aria-hidden />
                      </button>
                      {!list.fixed && (
                        <button
                          type="button"
                          aria-label={`Remove ${name}`}
                          onClick={() => {
                            setErrors({});
                            setRows((prev) => prev.filter((r) => r.key !== row.key));
                          }}
                          className="rounded p-1.5 text-danger hover:bg-danger/10"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </span>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {list.fields
                    .filter((f) => !f.only || f.only.includes(rowId))
                    .map((f) => (
                      <FieldInput key={f.name} field={f} categories={categories} value={row.values[f.name]} error={errors[`items.${i}.${f.name}`]} onBusy={onBusy} onChange={(v) => setRow(row.key, f.name, v)} />
                    ))}
                </div>
              </div>
            );
          })}
          {!list.fixed && (
            <div>
              <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" aria-hidden />} disabled={rows.length >= list.max} onClick={addRow}>
                Add {list.noun}
              </Button>
            </div>
          )}
        </div>
      )}
      {section.resettable && (
        <div className="sm:col-span-2">
          <Button variant="ghost" size="sm" icon={<RotateCcw className="h-4 w-4" aria-hidden />} onClick={() => void reset()}>
            Standard values
          </Button>
        </div>
      )}
    </SettingsCard>
  );
}

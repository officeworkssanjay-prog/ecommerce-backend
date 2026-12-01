"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { StoreContentSchema } from "@ecommerce/shared-types";
import { ApiError, api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Field";
import { useFeedback } from "@/components/ui/Feedback";
import { ImageUpload } from "@/components/ImageUpload";
import { SettingsCard } from "@/components/admin/settings/SettingsCard";
import type { ContentField, ContentSection } from "./contentSections";

type Values = Record<string, unknown>;
interface Row {
  key: number;
  values: Record<string, string>;
}

function FieldInput({ field, value, error, label, onChange, onBusy }: { field: ContentField; value: string; error?: string; label: string; onChange: (v: string) => void; onBusy: (busy: boolean) => void }) {
  if (field.type === "image") return <ImageUpload label={label} value={value} error={error} onChange={(url) => onChange(url ?? "")} onBusyChange={onBusy} className="sm:col-span-2" />;
  if (field.type === "textarea") return <Textarea label={label} rows={field.rows} hint={field.hint} value={value} error={error} onChange={(e) => onChange(e.target.value)} className="sm:col-span-2" />;
  return <Input label={label} hint={field.hint} value={value} error={error} onChange={(e) => onChange(e.target.value)} />;
}

/** One section of the store content with its own save button. */
export function ContentSectionForm({ section, value, onSaved }: { section: ContentSection; value: Values; onSaved: () => void }) {
  const { toast } = useFeedback();
  const router = useRouter();
  const { list } = section;
  const [values, setValues] = useState<Values>(value);
  const [rows, setRows] = useState<Row[]>(() => ((value.items ?? []) as Record<string, string>[]).map((v, key) => ({ key, values: v })));
  const nextKey = useRef(rows.length);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0);
  const onBusy = (busy: boolean) => setUploads((n) => n + (busy ? 1 : -1));

  const setRow = (key: number, name: string, v: string) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, values: { ...r.values, [name]: v } } : r)));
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

  return (
    <SettingsCard title={section.title} description={section.description} onSubmit={() => void submit()} saving={saving} error={formError}>
      {section.fields?.map((f) => (
        <FieldInput key={f.name} field={f} label={f.label} value={String(values[f.name] ?? "")} error={errors[f.name]} onBusy={onBusy} onChange={(v) => setValues((prev) => ({ ...prev, [f.name]: v }))} />
      ))}
      {list && (
        <div className="flex flex-col gap-3 sm:col-span-2">
          {rows.map((row, i) => (
            <div key={row.key} role="group" aria-label={`${list.noun} ${i + 1}`} className="rounded-md border border-sand bg-cream/40 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink/60">
                  {list.noun} {i + 1}
                </span>
                <span className="flex gap-1">
                  <button type="button" aria-label={`Move ${list.noun} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, i - 1)} className="rounded p-1.5 text-ink/70 hover:bg-parchment disabled:opacity-30">
                    <ChevronUp className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label={`Move ${list.noun} ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)} className="rounded p-1.5 text-ink/70 hover:bg-parchment disabled:opacity-30">
                    <ChevronDown className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${list.noun} ${i + 1}`}
                    onClick={() => {
                      setErrors({});
                      setRows((prev) => prev.filter((r) => r.key !== row.key));
                    }}
                    className="rounded p-1.5 text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {list.fields.map((f) => (
                  <FieldInput key={f.name} field={f} label={f.label} value={row.values[f.name] ?? ""} error={errors[`items.${i}.${f.name}`]} onBusy={onBusy} onChange={(v) => setRow(row.key, f.name, v)} />
                ))}
              </div>
            </div>
          ))}
          <div>
            <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" aria-hidden />} disabled={rows.length >= list.max} onClick={addRow}>
              Add {list.noun}
            </Button>
          </div>
        </div>
      )}
    </SettingsCard>
  );
}

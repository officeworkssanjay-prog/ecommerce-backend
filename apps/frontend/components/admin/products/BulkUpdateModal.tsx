"use client";

import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Download, Upload } from "lucide-react";
import { ApiError, api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { downloadFile } from "@/lib/download";
import { formatMoney } from "@/lib/format";
import type { BulkProductField, BulkProductsApplyResult, BulkProductsPreview, BulkValue } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { useFeedback } from "@/components/ui/Feedback";
import { FormError } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/States";
import { DataTable } from "@/components/admin/AdminKit";
import type { Column } from "@/components/admin/AdminKit";
import { BULK_CSV_MAX_BYTES, readCsvFile } from "./readCsvFile";

const FIELD_LABELS: Record<BulkProductField | "sku", string> = {
  sku: "SKU",
  name: "Name",
  price: "Price",
  offerPrice: "Offer price",
  qty: "Stock",
  status: "Status",
};

function showValue(field: BulkProductField, value: BulkValue): string {
  if (field === "offerPrice" && value === null) return "No offer";
  if (value === null || value === "") return "—";
  if (field === "price" || field === "offerPrice") return formatMoney(Number(value));
  if (field === "status") return value === true || value === "true" ? "Active" : "Hidden";
  return String(value);
}

interface ChangeLine {
  id: string;
  row: number;
  sku: string;
  name: string;
  field: BulkProductField;
  from: BulkValue;
  to: BulkValue;
}

const changeColumns: Column<ChangeLine>[] = [
  { key: "row", header: "Row" },
  { key: "sku", header: "SKU", render: (c) => <span className="font-mono text-xs">{c.sku}</span> },
  { key: "name", header: "Product", render: (c) => <span className="line-clamp-2">{c.name}</span> },
  { key: "field", header: "Field", render: (c) => FIELD_LABELS[c.field] },
  {
    key: "change",
    header: "Current → New",
    render: (c) => (
      <span className="whitespace-nowrap">
        <span className="text-ink/55">{showValue(c.field, c.from)}</span>
        <span aria-hidden> → </span>
        <span className="sr-only"> to </span>
        <span className="font-semibold">{showValue(c.field, c.to)}</span>
      </span>
    ),
  },
];

function Tile({ label, value, danger }: { label: string; value: ReactNode; danger?: boolean }) {
  return (
    <div className={cn("rounded-lg border bg-white p-4", danger ? "border-danger/40" : "border-sand")}>
      <div className={cn("font-serif text-2xl", danger ? "text-danger" : "text-ink")}>{value}</div>
      <div className="text-sm text-ink/60">{label}</div>
    </div>
  );
}

const count = (n: number) => n.toLocaleString("en-IN");

/**
 * Bulk price/stock/status/name update: download the catalogue as CSV, edit it in a spreadsheet, upload it,
 * check the preview, then apply. Mount it only while open, so every opening starts fresh.
 */
export function BulkUpdateModal({ onClose, onApplied }: { onClose: () => void; onApplied: () => void }) {
  const { confirm, toast } = useFeedback();
  const fileInput = useRef<HTMLInputElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<BulkProductsPreview | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);

  const download = async () => {
    setDownloading(true);
    try {
      await downloadFile("/admin/products/bulk.csv", "products.csv");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  const runPreview = async (text: string) => {
    setPreviewing(true);
    setFileError(null);
    setConflict(null);
    setApplyError(null);
    try {
      const { data } = await api.post<BulkProductsPreview>("/admin/products/bulk/preview", { csv: text });
      setCsv(text);
      setPreview(data);
    } catch (err) {
      const message = err instanceof ApiError ? (err.fieldError("csv") ?? err.message) : errorMessage(err);
      if (preview) setApplyError(message);
      else setFileError(message);
    } finally {
      setPreviewing(false);
    }
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    setFileName(file.name);
    if (file.size > BULK_CSV_MAX_BYTES) {
      setFileError("The file must be 2 MB or smaller");
      return;
    }
    let text: string;
    try {
      text = await readCsvFile(file);
    } catch {
      setFileError("Could not read this file. Choose it again.");
      return;
    }
    if (!text.trim()) {
      setFileError("The file is empty");
      return;
    }
    await runPreview(text);
  };

  const backToStart = () => {
    setPreview(null);
    setCsv(null);
    setConflict(null);
    setApplyError(null);
    setFileName("");
  };

  const apply = async () => {
    if (!preview || !csv) return;
    const n = preview.changed.length;
    const ok = await confirm({
      title: `Update ${n} product${n === 1 ? "" : "s"}?`,
      message: "All changes are saved together; if any fails, none are saved.",
      confirmLabel: "Update",
    });
    if (!ok) return;
    setApplying(true);
    setConflict(null);
    setApplyError(null);
    try {
      const { data } = await api.post<BulkProductsApplyResult>("/admin/products/bulk/apply", { csv, token: preview.token });
      toast.success(`Updated ${data.updated} product${data.updated === 1 ? "" : "s"}`);
      onApplied();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setConflict(err.message);
      else setApplyError(errorMessage(err));
    } finally {
      setApplying(false);
    }
  };

  const lines: ChangeLine[] = (preview?.changed ?? []).flatMap((p) =>
    p.changes.map((c) => ({ id: `${p.sku}:${c.field}`, row: p.row, sku: p.sku, name: p.name, field: c.field, from: c.from, to: c.to }))
  );
  const canApply = !!preview && preview.errorCount === 0 && preview.changed.length > 0;

  const footer = preview ? (
    <>
      <Button variant="ghost" onClick={backToStart} disabled={applying || previewing}>
        Choose another file
      </Button>
      <Button onClick={() => void apply()} disabled={!canApply || previewing} loading={applying}>
        Apply {preview.changed.length} change{preview.changed.length === 1 ? "" : "s"}
      </Button>
    </>
  ) : (
    <Button variant="ghost" onClick={onClose}>
      Close
    </Button>
  );

  return (
    <Modal open onClose={onClose} title="Bulk update products" size="xl" footer={footer}>
      {!preview ? (
        <div className="space-y-5">
          <ol className="list-inside list-decimal space-y-1 text-sm text-ink/75">
            <li>Download the current list.</li>
            <li>Edit prices, offer prices, stock, status or names in Excel. Keep the SKU column as is.</li>
            <li>Save as CSV UTF-8 and upload it. Products without a SKU are not in the file.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" icon={<Download className="h-4 w-4" aria-hidden />} loading={downloading} onClick={() => void download()}>
              Download CSV
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ""; // choosing the same file again still triggers a change
                void pickFile(file);
              }}
            />
            <Button
              icon={<Upload className="h-4 w-4" aria-hidden />}
              loading={previewing}
              onClick={() => fileInput.current?.click()}
              aria-describedby={fileError ? "bulk-file-error" : undefined}
            >
              Upload edited CSV
            </Button>
            {previewing && (
              <span role="status" className="text-sm text-ink/60">
                Checking {fileName || "the file"}…
              </span>
            )}
          </div>
          {fileError && (
            <p id="bulk-file-error" role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
              {fileName && <span className="font-semibold">{fileName}: </span>}
              {fileError}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label="Rows" value={count(preview.totalRows)} />
            <Tile label="Will change" value={count(preview.changed.length)} />
            <Tile label="Unchanged" value={count(preview.unchangedCount)} />
            <Tile label="Errors" value={count(preview.errorCount)} danger={preview.errorCount > 0} />
          </div>

          {conflict && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
              <span>{conflict}</span>
              <Button size="sm" variant="outline" loading={previewing} onClick={() => csv && void runPreview(csv)}>
                Preview again
              </Button>
            </div>
          )}
          <FormError message={applyError} />

          {preview.errorCount > 0 && (
            <section aria-labelledby="bulk-errors-title" className="space-y-2">
              <div className="flex items-center gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-medium text-danger">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                <h3 id="bulk-errors-title">Fix these rows in the file and upload it again</h3>
              </div>
              <div className="max-h-72 overflow-auto rounded-lg border border-sand bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-parchment text-xs uppercase tracking-wider text-ink/60">
                    <tr>
                      <th scope="col" className="px-4 py-2 font-semibold">Row</th>
                      <th scope="col" className="px-4 py-2 font-semibold">SKU</th>
                      <th scope="col" className="px-4 py-2 font-semibold">Column</th>
                      <th scope="col" className="px-4 py-2 font-semibold">Problem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand">
                    {preview.errors.map((e, i) => (
                      <tr key={`${e.row}:${e.field ?? ""}:${i}`}>
                        <td className="px-4 py-2">{e.row}</td>
                        <td className="px-4 py-2 font-mono text-xs">{e.sku || "—"}</td>
                        <td className="px-4 py-2">{e.field ? FIELD_LABELS[e.field] : "—"}</td>
                        <td className="px-4 py-2 text-danger">{e.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.errorCount > preview.errors.length && (
                <p className="text-xs text-ink/60">
                  Showing first {count(preview.errors.length)} of {count(preview.errorCount)}
                </p>
              )}
            </section>
          )}

          {lines.length > 0 ? (
            <section aria-labelledby="bulk-changes-title" className="space-y-2">
              <h3 id="bulk-changes-title" className="font-serif text-lg text-ink">
                Changes
              </h3>
              <DataTable columns={changeColumns} rows={lines} />
            </section>
          ) : (
            preview.errorCount === 0 && <EmptyState title="Nothing to change" description="The file matches the current products." />
          )}
        </div>
      )}
    </Modal>
  );
}

import { Response } from "express";

export type CsvValue = string | number | boolean | null | undefined;

const BOM = String.fromCharCode(0xfeff);

// Spreadsheet apps run a cell starting with these as a formula (CSV injection).
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(v: CsvValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : "";
  const s = FORMULA_START.test(v) ? `'${v}` : v;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Cells joined with "," and terminated by CRLF. */
export function csvRow(values: CsvValue[]): string {
  return values.map(csvCell).join(",") + "\r\n";
}

/** Resolves once the socket can take more data, or the client has gone. */
function drained(res: Response): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      res.off("drain", done);
      res.off("close", done);
      resolve();
    };
    res.on("drain", done);
    res.on("close", done);
  });
}

/**
 * Streams a CSV download batch by batch. The first batch is read before any header is sent,
 * so an early database error still becomes a normal JSON error response.
 */
export async function streamCsv(res: Response, filename: string, header: string[], batches: AsyncIterable<CsvValue[][]>): Promise<void> {
  const it = batches[Symbol.asyncIterator]();
  let next = await it.next();

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  res.status(200);

  try {
    // The BOM makes Excel read the file as UTF-8 (₹, accented names).
    let ok = res.write(BOM + csvRow(header));
    while (!next.done) {
      // The buffer may have emptied while the next batch was loading; "drain" would not fire again then.
      if (!ok && res.writableNeedDrain && !res.destroyed) await drained(res);
      if (res.destroyed) break;
      if (next.value.length) ok = res.write(next.value.map(csvRow).join(""));
      next = await it.next();
    }
    if (res.destroyed) {
      await it.return?.();
      return;
    }
  } catch (err) {
    // Headers are already out: a cut connection tells the client the file is incomplete, a clean end would not.
    res.destroy(err as Error);
    return;
  }
  res.end();
}

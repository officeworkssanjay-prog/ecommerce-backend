import { Response } from "express";
import { AppError } from "./errors";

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

const CELL_END = new Set([44, 13, 10]); // , CR LF

/**
 * RFC 4180 reader: "," between fields, "..." quotes a field ("" is a quote inside it), CRLF / LF / CR end a record.
 * Records whose cells are all blank are skipped. Undoes csvCell's formula guard so download -> upload round-trips.
 */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let i = 0;
  const n = src.length;

  const endCell = () => {
    record.push(cell.length > 1 && cell[0] === "'" && FORMULA_START.test(cell[1]) ? cell.slice(1) : cell);
    cell = "";
  };
  const endRecord = () => {
    endCell();
    if (record.some((c) => c.trim() !== "")) records.push(record);
    record = [];
  };

  while (i < n) {
    const ch = src[i];
    if (ch === '"' && cell === "") {
      // Quoted field: read up to the closing quote in slices rather than char by char.
      let start = ++i;
      for (;;) {
        const q = src.indexOf('"', i);
        if (q < 0) throw AppError.badRequest("The file is not a valid CSV (a quote is not closed)");
        cell += src.slice(start, q);
        if (src[q + 1] === '"') {
          cell += '"';
          i = start = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
    } else if (ch === ",") {
      endCell();
      i++;
    } else if (ch === "\r" || ch === "\n") {
      endRecord();
      i += ch === "\r" && src[i + 1] === "\n" ? 2 : 1;
    } else {
      let j = i + 1;
      while (j < n && !CELL_END.has(src.charCodeAt(j))) j++;
      cell += src.slice(i, j);
      i = j;
    }
  }
  if (cell !== "" || record.length) endRecord();
  return records;
}

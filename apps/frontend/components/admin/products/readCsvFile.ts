/** Same limit as BULK_PRODUCTS_MAX_BYTES in @ecommerce/shared-types (the server checks it again). */
export const BULK_CSV_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Reads a CSV as text. Excel's "CSV UTF-8" decodes as UTF-8; its plain "CSV" is Windows-1252, so that is the
 * fallback. Either way the server only ever receives valid text.
 */
export async function readCsvFile(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

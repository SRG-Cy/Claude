/**
 * CSV export helpers. Spreadsheet programs run any cell that starts with = + - @ (or a tab / carriage
 * return) as a formula, so a payment named `=HYPERLINK(...)` becomes an attack when the file is opened.
 * Text cells are therefore prefixed with an apostrophe in that case (the OWASP-recommended guard).
 */
export function csvText(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Numbers are written bare so spreadsheets treat them as numbers (a refund such as -5 is a number, not a formula). */
export function csvNumber(n: number): string {
  return Number.isFinite(n) ? String(n) : '""';
}

/** Excel needs a byte-order mark to read UTF-8 (₹, €, accents) correctly. */
export const CSV_BOM = "\uFEFF";

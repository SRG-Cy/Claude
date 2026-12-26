import type { PlannerState } from "./types";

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

/** The whole spending list as a CSV file's text (header first, safe against spreadsheet formulas). */
export function spendingCsv(s: PlannerState, toMajor: (minor: number, currency: PlannerState["homeCurrency"]) => number): string {
  const head = ["Date", "Description", "Budget", "Amount", "Currency"].map(csvText).join(",");
  const rows = s.transactions.map((t) => [csvText(t.date), csvText(t.name), csvText(t.category), csvNumber(toMajor(t.amount.minor, t.amount.currency)), csvText(t.amount.currency)].join(","));
  return CSV_BOM + [head, ...rows].join("\n");
}

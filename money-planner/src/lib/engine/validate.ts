import { parseISO, toISO } from "./dates";

/** A real calendar date in YYYY-MM-DD form. Rejects "2026-02-31", "garbage", and the empty string. */
export function isValidISODate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseISO(s);
  return !Number.isNaN(d.getTime()) && toISO(d) === s;
}

export const MAX_MAJOR = 1_000_000_000;

/**
 * Parse an amount typed by a person: "4.50", "4,50", "1,234.56", "1.234,56", "$12", "₹1,00,000", " 12 ".
 * Returns the number, or null if it is not a plain positive amount. Never returns NaN or Infinity.
 */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[\s$€₹]|usd|eur|inr|rs\.?/gi, "");
  let n: string | null = null;
  if (/^\d+$/.test(t)) n = t;
  else if (/^0[.,]\d+$/.test(t) || /^[1-9]\d*\.\d+$/.test(t)) n = t.replace(",", "."); // 0,5  0.005  4.50
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) n = t.replace(/,/g, ""); // 1,234.56  1,234  (also covers 12,345,678)
  else if (/^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(t)) n = t.replace(/,/g, ""); // 1,00,000 (Indian grouping)
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) n = t.replace(/\./g, "").replace(",", "."); // 1.234,56  1.234.567
  else if (/^[1-9]\d*,\d+$/.test(t)) n = t.replace(",", "."); // 4,50  12,5  (decimal comma)
  if (n === null) return null;
  const v = Number(n);
  return Number.isFinite(v) && v > 0 && v <= MAX_MAJOR ? v : null;
}

export type Check<T> = { ok: true; value: T } | { ok: false; error: string };

export function checkName(name: string, max = 40): Check<string> {
  const v = name.trim().replace(/\s+/g, " ");
  if (!v) return { ok: false, error: "Give it a name." };
  if (v.length > max) return { ok: false, error: `Keep the name under ${max} characters.` };
  return { ok: true, value: v };
}

export function checkAmount(text: string, what = "amount"): Check<number> {
  const n = parseAmount(text);
  return n === null ? { ok: false, error: `Enter a ${what} above zero, like 12.50.` } : { ok: true, value: n };
}

export function checkDate(text: string): Check<string> {
  return isValidISODate(text) ? { ok: true, value: text } : { ok: false, error: "Pick a real date." };
}

export function checkApr(text: string): Check<number> {
  if (text.trim() === "") return { ok: true, value: 0 };
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? { ok: true, value: n } : { ok: false, error: "Interest must be between 0 and 100." };
}

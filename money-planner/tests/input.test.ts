import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isValidISODate, parseAmount, checkName, checkApr, checkDate, MAX_MAJOR } from "../src/lib/engine/validate";
import { parseQuickAdd } from "../src/lib/engine/quickAdd";
import type { CurrencyCode } from "../src/lib/engine/types";

describe("isValidISODate", () => {
  it("accepts real dates, including leap day", () => {
    for (const d of ["2026-12-24", "2028-02-29", "2000-01-01"]) expect(isValidISODate(d)).toBe(true);
  });
  it("rejects impossible, malformed and non-string input", () => {
    for (const d of ["2026-02-31", "2027-02-29", "2026-13-01", "2026-00-10", "2026-1-5", "garbage", "", "2026-12-24T00:00", " 2026-12-24"]) expect(isValidISODate(d)).toBe(false);
    for (const d of [null, undefined, 20261224, {}, []]) expect(isValidISODate(d)).toBe(false);
  });
  it("never throws on arbitrary strings", () => fc.assert(fc.property(fc.string(), (s) => { isValidISODate(s); }), { numRuns: 500 }));
});

describe("parseAmount", () => {
  const ok: [string, number][] = [
    ["4.50", 4.5], ["4,50", 4.5], ["12", 12], ["$12", 12], ["€12,50", 12.5], ["₹250", 250], [" 12 ", 12], ["USD 5", 5], ["12 eur", 12],
    ["1,234.56", 1234.56], ["1.234,56", 1234.56], ["1,234", 1234], ["1.234.567", 1234567], ["₹1,00,000", 100000], ["0,5", 0.5], ["0.005", 0.005], ["1,2345", 1.2345],
  ];
  for (const [t, n] of ok) it(`reads ${JSON.stringify(t)} as ${n}`, () => expect(parseAmount(t)).toBeCloseTo(n, 6));
  const bad = ["", "abc", "-5", "0", "0.00", "1e5", "NaN", "Infinity", "12abc", "1..2", "12.", ".5", "--1", "1,2,3x", String(MAX_MAJOR + 1), "9".repeat(30)];
  for (const t of bad) it(`rejects ${JSON.stringify(t)}`, () => expect(parseAmount(t)).toBeNull());
  it("never returns NaN, Infinity, zero or a negative number for any input", () =>
    fc.assert(fc.property(fc.string(), (s) => { const n = parseAmount(s); expect(n === null || (Number.isFinite(n) && n > 0 && n <= MAX_MAJOR)).toBe(true); }), { numRuns: 1000 }));
  it("round-trips ordinary 2-decimal amounts", () =>
    fc.assert(fc.property(fc.integer({ min: 1, max: 99_999_999 }), (cents) => parseAmount((cents / 100).toFixed(2)) === Number((cents / 100).toFixed(2))), { numRuns: 500 }));
});

describe("field checks", () => {
  it("names are trimmed, collapsed and bounded", () => {
    expect(checkName("  Big   trip ")).toEqual({ ok: true, value: "Big trip" });
    expect(checkName("   ").ok).toBe(false);
    expect(checkName("x".repeat(41)).ok).toBe(false);
  });
  it("interest is 0-100, blank means 0, junk is rejected", () => {
    expect(checkApr("")).toEqual({ ok: true, value: 0 });
    expect(checkApr("19,5")).toEqual({ ok: true, value: 19.5 });
    for (const t of ["-1", "101", "abc", "NaN", "Infinity"]) expect(checkApr(t).ok).toBe(false);
  });
  it("dates must be real", () => { expect(checkDate("2026-02-31").ok).toBe(false); expect(checkDate("2026-02-28").ok).toBe(true); });
});

const ctx: { today: string; defaultCurrency: CurrencyCode; categories: string[] } = { today: "2026-12-24", defaultCurrency: "USD", categories: ["Food", "Fun", "Transport", "Home", "Gifts", "Clothes"] };
const q = (t: string, c = ctx) => { const r = parseQuickAdd(t, c); if (!r.ok) throw new Error(r.error); return r.value; };

describe("quick add", () => {
  it("coffee $4.50 -> Food, today, $4.50", () => expect(q("coffee $4.50")).toMatchObject({ name: "Coffee", category: "Food", amount: { minor: 450, currency: "USD" }, date: "2026-12-24" }));
  it("handles the amount first or last, with or without a symbol", () => {
    expect(q("$7 bus").amount.minor).toBe(700);
    expect(q("bus 7").amount.minor).toBe(700);
    expect(q("5.50 cinema fun")).toMatchObject({ category: "Fun", amount: { minor: 550 } });
  });
  it("an explicit budget word wins over the keyword and is dropped from the name", () => {
    expect(q("uber 23 transport")).toMatchObject({ name: "Uber", category: "Transport" });
    expect(q("pizza 20 fun")).toMatchObject({ category: "Fun" });
    expect(q("Food 12")).toMatchObject({ name: "Food", category: "Food" });
  });
  it("dates: yesterday, weekday names, ISO, month-day, and never the future", () => {
    expect(q("lunch 12 yesterday").date).toBe("2026-12-23");
    expect(q("lunch 12 day before yesterday").date).toBe("2026-12-22");
    expect(q("taxi 15 friday").date).toBe("2026-12-18"); // today is Thursday 24th: last friday
    expect(q("taxi 15 thursday").date).toBe("2026-12-17"); // same weekday = a week ago, not today
    expect(q("taxi 15 on 2026-12-01").date).toBe("2026-12-01");
    expect(q("dinner 30 dec 3").date).toBe("2026-12-03");
    expect(q("dinner 30 3 dec").date).toBe("2026-12-03");
    expect(q("dinner 30 dec 28").date).toBe("2025-12-28"); // 28 Dec has not happened yet this year
    expect(q("lunch 12 yesterday").name).toBe("Lunch");
    expect(parseQuickAdd("lunch 12 2026-12-30", ctx).ok).toBe(false);
  });
  it("a date number is not mistaken for the amount", () => {
    expect(q("dinner 30 dec 3").amount.minor).toBe(3000);
    expect(q("dec 3 dinner 30").amount.minor).toBe(3000);
  });
  it("currency from symbol or code overrides the default; the default applies otherwise", () => {
    expect(q("lunch €12").amount).toEqual({ minor: 1200, currency: "EUR" });
    expect(q("auto ₹250").amount).toEqual({ minor: 25000, currency: "INR" });
    expect(q("lunch 12 eur").amount.currency).toBe("EUR");
    expect(q("lunch 12 inr").amount.currency).toBe("INR");
    expect(q("lunch 12", { ...ctx, defaultCurrency: "INR" }).amount.currency).toBe("INR");
    expect(q("rent 1,00,000 ₹").amount.minor).toBe(10000000);
  });
  it("unknown category is null (ask), not a guess, and a keyword for a missing budget is null too", () => {
    expect(q("netflix 15.99").category).toBeNull();
    expect(q("coffee 4", { ...ctx, categories: ["Fun"] }).category).toBeNull();
  });
  it("names: 'gift for mum 60' keeps its words, an empty name falls back", () => {
    expect(q("gift for mum 60")).toMatchObject({ name: "Gift for mum", category: "Gifts" });
    expect(q("12", ctx).name).toBe("Spending");
    expect(q("$12 food", ctx).name).toBe("Food");
  });
  it("rejects: nothing, no amount, zero, junk, future date, absurd length", () => {
    for (const t of ["", "   ", "coffee", "coffee zero", "coffee 0", "coffee -4", "x".repeat(121)]) expect(parseQuickAdd(t, ctx).ok).toBe(false);
    expect(parseQuickAdd("coffee 4 feb 31", ctx).ok).toBe(true); // an impossible date is ignored text, the amount still parses
  });
  it("rounds to a whole minor unit and rejects amounts that round to zero", () => {
    expect(q("tip 1.005").amount.minor).toBe(101);
    expect(parseQuickAdd("tip 0.004", ctx).ok).toBe(false);
  });
  it("never throws and always returns a valid result for arbitrary text", () =>
    fc.assert(fc.property(fc.string({ maxLength: 150 }), (t) => {
      const r = parseQuickAdd(t, ctx);
      if (r.ok) { expect(Number.isInteger(r.value.amount.minor) && r.value.amount.minor > 0).toBe(true); expect(isValidISODate(r.value.date)).toBe(true); expect(r.value.date <= ctx.today).toBe(true); expect(r.value.name.length).toBeGreaterThan(0); }
    }), { numRuns: 1500 }));
});

import { csvNumber, csvText } from "../src/lib/engine/csv";
describe("csv export is safe to open in a spreadsheet", () => {
  it("neutralises formula starters in text cells", () => {
    for (const bad of ["=1+1", "+1", "-1", "@SUM(A1)", "\t=x", "\r=x", '=HYPERLINK("http://x","y")']) expect(csvText(bad).startsWith(`"'`)).toBe(true);
  });
  it("leaves ordinary text alone and doubles quotes", () => {
    expect(csvText("Coffee")).toBe('"Coffee"');
    expect(csvText('say "hi"')).toBe('"say ""hi"""');
    expect(csvText("a=b")).toBe('"a=b"');
  });
  it("writes numbers bare, including refunds, and never NaN", () => {
    expect(csvNumber(4.5)).toBe("4.5");
    expect(csvNumber(-5)).toBe("-5");
    expect(csvNumber(NaN)).toBe('""');
  });
  it("any text keeps its one-cell shape: quoted, and no unescaped quote inside", () => {
    fc.assert(fc.property(fc.string(), (t) => {
      const c = csvText(t);
      return c.startsWith('"') && c.endsWith('"') && !c.slice(1, -1).replace(/""/g, "").includes('"') && !/^"[=+\-@\t\r]/.test(c);
    }), { numRuns: 2000 });
  });
});

import { backupSummary, parseBackup } from "../src/lib/store/backup";
import { demoState as sampleState } from "./fixtures/demoSample";
describe("restoring a backup", () => {
  const good = sampleState("2026-12-24");
  it("accepts what 'Download everything' writes, and a bare state", () => {
    const a = parseBackup(JSON.stringify({ exportedOn: "2026-12-24", state: good }, null, 2));
    expect(a.ok && a.value).toEqual(good);
    const b = parseBackup(JSON.stringify(good));
    expect(b.ok && b.value).toEqual(good);
    expect(backupSummary(good)).toMatch(/payments, .* bills, 3 goals, 3 debts and 6 budgets, in USD/);
  });
  it("refuses everything else, whole, with a plain message", () => {
    for (const bad of ["", "not json", "null", "[]", "{}", "42", '{"state":null}', '{"state":{"homeCurrency":"USD"}}', JSON.stringify({ state: { ...good, bank: 1.5 } }), JSON.stringify({ state: { ...good, startedOn: "2026-13-45" } }), JSON.stringify({ state: { ...good, transactions: [{ id: 1 }] } })]) {
      const r = parseBackup(bad);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(10);
    }
    expect(parseBackup("x".repeat(5_000_001)).ok).toBe(false);
  });
  it("a state saved before startedOn existed still loads", () => {
    const { startedOn, ...old } = good; void startedOn;
    expect(parseBackup(JSON.stringify({ state: old })).ok).toBe(true);
  });
  it("survives random garbage without throwing", () => {
    fc.assert(fc.property(fc.string(), (t) => { parseBackup(t); return true; }), { numRuns: 2000 });
    fc.assert(fc.property(fc.jsonValue(), (v) => { const r = parseBackup(JSON.stringify(v)); return r.ok === false || typeof r.value === "object"; }), { numRuns: 2000 });
  });
});

import { CSV_BOM, spendingCsv } from "../src/lib/engine/csv";
import { toMajor } from "../src/lib/currency/money";
describe("gaps found by mutation testing: backup size and the spending CSV", () => {
  it("a huge file is refused for its size even when its contents would be valid", () => {
    const big = JSON.stringify({ state: sampleState("2026-12-24"), pad: "x".repeat(5_000_000) });
    const r = parseBackup(big);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/too big/);
  });
  it("the spending CSV starts with a byte-order mark, has a header, one row per payment, and amounts in major units", () => {
    const s = { ...sampleState("2026-12-24"), transactions: [
      { id: "1", date: "2026-12-24", name: "Coffee", category: "Food", amount: { minor: 450, currency: "USD" as const }, homeMinor: 450 },
      { id: "2", date: "2026-12-23", name: "=cmd|' /C calc'!A0", category: "Fun", amount: { minor: 1200, currency: "EUR" as const }, homeMinor: 1333 },
    ] };
    const text = spendingCsv(s, toMajor);
    expect(text.startsWith(CSV_BOM + '"Date","Description","Budget","Amount","Currency"')).toBe(true);
    const lines = text.slice(1).split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('"2026-12-24","Coffee","Food",4.5,"USD"');
    expect(lines[2]).toBe(`"2026-12-23","'=cmd|' /C calc'!A0","Fun",12,"EUR"`);
  });
});

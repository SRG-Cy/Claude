import { describe, expect, it } from "vitest";
import { convert, convertMinor, formatMinor, money, type Rates } from "../src/lib/currency/money";
import { fetchRates, getRates, makeTransaction, rebase, withManualRate, DAY_MS, type RateStore } from "../src/lib/currency/rates";

const rates = (over: Partial<Rates["rates"]> = {}, fetchedAt = 0): Rates => ({
  base: "USD", asOf: "2026-12-24", fetchedAt, source: "test",
  rates: { USD: 1, EUR: 0.85, INR: 85, ...over },
});

describe("conversion", () => {
  it("converts in minor units with rounding, both directions", () => {
    expect(convertMinor(10000, "USD", "INR", rates())).toBe(850000); // $100 -> ₹8,500
    expect(convertMinor(850000, "INR", "USD", rates())).toBe(10000);
    expect(convertMinor(8500, "EUR", "INR", rates())).toBe(850000); // €85 -> ₹8,500 via cross rate
    expect(convertMinor(333, "USD", "EUR", rates())).toBe(283); // 2.8305 -> 2.83
    expect(convert(money(1, "EUR"), "EUR", rates())).toEqual({ minor: 100, currency: "EUR" });
  });
  it("rejects a missing or zero rate", () => {
    expect(() => convertMinor(100, "USD", "INR", rates({ INR: 0 }))).toThrow();
  });
  it("formats with each currency's own grouping", () => {
    expect(formatMinor(10000000, "INR")).toBe("₹1,00,000.00");
    expect(formatMinor(123456, "USD")).toBe("$1,234.56");
    expect(formatMinor(123456, "EUR")).toContain("1.234,56");
    expect(formatMinor(4200, "USD", { compact: true })).toBe("$42");
  });
});

describe("entered amounts stay as typed; home value is locked", () => {
  it("a later rate change does not touch an existing transaction", () => {
    const t = makeTransaction({ id: "1", date: "2026-12-24", name: "Lunch", category: "Food", amount: money(12, "EUR") }, "INR", rates());
    expect(t.amount).toEqual({ minor: 1200, currency: "EUR" });
    expect(t.homeMinor).toBe(120000); // ₹1,200 at 85 INR per 0.85 EUR
    const later = rates({ INR: 90 });
    const t2 = makeTransaction({ id: "2", date: "2026-12-25", name: "Lunch", category: "Food", amount: money(12, "EUR") }, "INR", later);
    expect(t2.homeMinor).toBeGreaterThan(t.homeMinor);
    expect(t.homeMinor).toBe(120000);
  });
});

const okJson = (body: unknown) => async () => ({ ok: true, json: async () => body });

describe("rate fetching and cache", () => {
  const frank = { date: "2026-12-24", rates: { EUR: 0.85, INR: 85 } };
  it("reads the primary provider", async () => {
    const r = await fetchRates("USD", okJson(frank), 5);
    expect(r).toMatchObject({ base: "USD", asOf: "2026-12-24", fetchedAt: 5, source: "frankfurter" });
    expect(r.rates).toEqual({ USD: 1, EUR: 0.85, INR: 85 });
  });
  it("falls back to the second provider when the first fails", async () => {
    const f = async (url: string) =>
      url.includes("frankfurter") ? { ok: false, json: async () => ({}) } : { ok: true, json: async () => ({ result: "success", time_last_update_utc: "Thu, 24 Dec 2026 00:02:31 +0000", rates: { USD: 1, EUR: 0.85, INR: 85 } }) };
    expect((await fetchRates("USD", f, 0)).source).toBe("open.er-api.com");
  });
  it("rejects a response missing a currency", async () => {
    await expect(fetchRates("USD", okJson({ date: "x", rates: { EUR: 0.85 } }), 0)).rejects.toThrow();
  });
  const mem = (r: Rates | null = null): RateStore & { v: Rates | null } => ({ v: r, get() { return this.v; }, set(x) { this.v = x; } });
  it("uses fresh cache without fetching", async () => {
    const store = mem(rates({}, 1000));
    const out = await getRates("USD", store, async () => { throw new Error("no network"); }, 1000 + DAY_MS - 1);
    expect(out.stale).toBe(false);
  });
  it("refreshes an old cache", async () => {
    const store = mem(rates({}, 0));
    const out = await getRates("USD", store, okJson(frank), DAY_MS + 1);
    expect(out.stale).toBe(false);
    expect(store.v?.fetchedAt).toBe(DAY_MS + 1);
  });
  it("offline: returns the old rates marked stale, rebased if the base changed", async () => {
    const store = mem(rates({}, 0));
    const out = await getRates("EUR", store, async () => { throw new Error("offline"); }, 5 * DAY_MS);
    expect(out.stale).toBe(true);
    expect(out.rates.base).toBe("EUR");
    expect(out.rates.rates.INR).toBeCloseTo(100, 6); // 85 / 0.85
  });
  it("throws if offline with nothing cached", async () => {
    await expect(getRates("USD", mem(), async () => { throw new Error("offline"); }, 0)).rejects.toThrow();
  });
  it("a manual rate overrides one pair", () => {
    const r = withManualRate(rates(), "EUR", "INR", 95);
    expect(convertMinor(100, "EUR", "INR", r)).toBe(9500);
    expect(r.source).toBe("test+manual");
    expect(rebase(rates(), "USD")).toEqual(rates());
  });
});

import { describe, expect, it } from "vitest";
import { convert, convertMinor, formatMinor, money, toMinor, type Rates } from "../src/lib/currency/money";
import { fetchRates, getRates, makeTransaction, PROVIDERS, rebase, withManualRate, DAY_MS, type RateStore } from "../src/lib/currency/rates";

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
    expect(formatMinor(123456, "EUR")).toBe("€1,234.56");
    expect(formatMinor(123456, "EUR", { locale: "de-DE" })).toContain("1.234,56"); // a caller can still ask for local style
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
  it("a cache exactly one day old is refreshed", async () => {
    const store = mem(rates({}, 1000));
    const out = await getRates("USD", store, okJson(frank), 1000 + DAY_MS);
    expect(store.v?.fetchedAt).toBe(1000 + DAY_MS);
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

describe("rounding (found by testing: refunds and half-cents)", () => {
  const half = rates({ EUR: 0.5 });
  it("rounds halves away from zero, so a refund exactly mirrors the purchase", () => {
    expect(convertMinor(3, "USD", "EUR", half)).toBe(2); // 1.5 -> 2
    expect(convertMinor(-3, "USD", "EUR", half)).toBe(-2); // -1.5 -> -2 (was -1)
    expect(convertMinor(1, "USD", "EUR", half)).toBe(1);
    expect(convertMinor(-1, "USD", "EUR", half)).toBe(-1); // was -0
  });
  it("never returns negative zero", () => {
    expect(Object.is(convertMinor(-1, "USD", "EUR", rates({ EUR: 0.1 })), 0)).toBe(true);
    expect(Object.is(toMinor(-0.001, "USD"), 0)).toBe(true);
  });
  it("typed half-cents round the way people expect, despite binary floats", () => {
    expect(toMinor(1.005, "USD")).toBe(101); // was 100
    expect(toMinor(0.285, "USD")).toBe(29); // was 28
    expect(toMinor(4.35, "USD")).toBe(435);
    expect(toMinor(-1.005, "USD")).toBe(-101);
    expect(toMinor(8.345, "USD")).toBe(835);
  });
});

describe("bad provider data is rejected, never cached", () => {
  const body = (rates: unknown, extra = {}) => okJson({ date: "2026-12-24", result: "success", time_last_update_utc: "Thu, 24 Dec 2026 00:00:00 +0000", rates, ...extra });
  const one = [PROVIDERS[0]]; // test each failure against a single provider
  const cases: [string, () => Promise<{ ok: boolean; json(): Promise<unknown> }>][] = [
    ["fetch throws", async () => { throw new Error("offline"); }],
    ["HTTP 500", async () => ({ ok: false, json: async () => ({}) })],
    ["body is not JSON", async () => ({ ok: true, json: async () => { throw new SyntaxError("bad json"); } })],
    ["body is null", okJson(null)],
    ["no rates key", okJson({ date: "x" })],
    ["rates are strings", body({ EUR: "0.85", INR: "85" })],
    ["rate is NaN", body({ EUR: NaN, INR: 85 })],
    ["rate is Infinity", body({ EUR: 0.85, INR: Infinity })],
    ["rate is zero", body({ EUR: 0, INR: 85 })],
    ["rate is negative", body({ EUR: 0.85, INR: -85 })],
    ["one currency missing", body({ EUR: 0.85 })],
  ];
  for (const [name, f] of cases)
    it(name, async () => { await expect(fetchRates("USD", f, 0, one)).rejects.toThrow(); });

  it("er-api reporting an error result is rejected", async () => {
    await expect(fetchRates("USD", okJson({ result: "error", rates: {} }), 0, [PROVIDERS[1]])).rejects.toThrow();
  });
  it("both providers failing rejects, and a bad response never overwrites a good cache", async () => {
    const good = rates({}, 0);
    const store: RateStore & { v: Rates | null } = { v: good, get() { return this.v; }, set(x) { this.v = x; } };
    const out = await getRates("USD", store, okJson({ rates: { EUR: NaN } }), 3 * DAY_MS);
    expect(out.stale).toBe(true);
    expect(store.v).toBe(good);
  });
  it("a rate that fetches fine but is wildly off is still accepted (no plausibility check): documented gap", async () => {
    const r = await fetchRates("USD", body({ EUR: 0.85, INR: 8500 }), 0, one);
    expect(r.rates.INR).toBe(8500);
  });
});

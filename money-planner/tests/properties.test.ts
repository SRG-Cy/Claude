import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, addMonthsClamped, daysBetween, daysInMonth, localISODate, nextPayday, parseISO, paydaysAfter, periodStart } from "../src/lib/engine/dates";
import { billOccurrences, debtPayoff, overview, projectBalance } from "../src/lib/engine/planner";
import type { Debt, Frequency, PaySchedule, PlannerState } from "../src/lib/engine/types";
import { convertMinor, formatMinor, toMajor, type Rates } from "../src/lib/currency/money";
import { makeTransaction } from "../src/lib/currency/rates";
import { sampleState } from "../src/lib/seed/sample";

const RUNS = { numRuns: 400 };
const day = fc.integer({ min: 0, max: 365 * 60 }).map((n) => addDays("2000-01-01", n));
const freq = fc.constantFrom<Frequency>("weekly", "biweekly", "monthly");
const monthEnd = fc.integer({ min: 0, max: 700 }).map((n) => addMonthsClamped("2000-01-31", n, 31));
const schedule = fc.record({ anchor: fc.oneof(day, monthEnd), frequency: freq, income: fc.constant(0) });

describe("dates (property)", () => {
  it("addDays and daysBetween are inverses", () =>
    fc.assert(fc.property(day, fc.integer({ min: -5000, max: 5000 }), (d, n) => daysBetween(d, addDays(d, n)) === n), RUNS));

  it("paydaysAfter: strictly increasing, all after `after`, first == nextPayday, nothing skipped", () =>
    fc.assert(
      fc.property(schedule, day, (s, after) => {
        const p = paydaysAfter(s, after, 6);
        expect(p).toHaveLength(6);
        expect(p[0]).toBe(nextPayday(s, after));
        for (let i = 0; i < p.length; i++) {
          expect(p[i] > after).toBe(true);
          if (i) expect(p[i] > p[i - 1]).toBe(true);
        }
        const gaps = p.slice(1).map((d, i) => daysBetween(p[i], d));
        if (s.frequency === "weekly") expect(gaps.every((g) => g === 7)).toBe(true);
        if (s.frequency === "biweekly") expect(gaps.every((g) => g === 14)).toBe(true);
        if (s.frequency === "monthly") expect(gaps.every((g) => g >= 28 && g <= 31)).toBe(true);
        // nothing skipped: the payday just before p[0] must be <= after
        const start = periodStart(s, after);
        expect(start <= after).toBe(true);
        expect(start < p[0]).toBe(true);
      }),
      RUNS,
    ));

  it("monthly paydays land on the anchor day, or the month's last day when it is shorter", () =>
    fc.assert(
      fc.property(schedule.filter((s) => s.frequency === "monthly"), day, (s, after) => {
        const want = parseISO(s.anchor).getUTCDate();
        for (const d of paydaysAfter(s, after, 8)) {
          const dt = parseISO(d);
          expect(dt.getUTCDate()).toBe(Math.min(want, daysInMonth(dt.getUTCFullYear(), dt.getUTCMonth())));
        }
      }),
      RUNS,
    ));

  it("regression: an anchor years in the future still finds the first payday after `after`", () => {
    const s: PaySchedule = { anchor: "2031-10-28", frequency: "monthly", income: 0 };
    expect(paydaysAfter(s, "2020-06-14", 2)).toEqual(["2020-06-28", "2020-07-28"]);
    expect(periodStart(s, "2020-06-14")).toBe("2020-05-28");
    const t: PaySchedule = { anchor: "2031-11-05", frequency: "monthly", income: 0 };
    expect(nextPayday(t, "2021-06-30")).toBe("2021-07-05");
  });

  it("recurring bills: dates ascending, inside the window, on the due day (clamped)", () =>
    fc.assert(
      fc.property(day, day, fc.integer({ min: 0, max: 400 }), (due, from, span) => {
        const to = addDays(from, span);
        const occ = billOccurrences({ id: "x", name: "x", amount: 1, dueDate: due, recurring: true, paidOn: [] }, from, to).map((o) => o.date);
        const want = parseISO(due).getUTCDate();
        occ.forEach((d, i) => {
          expect(d >= from && d <= to && d >= due).toBe(true);
          if (i) expect(d > occ[i - 1]).toBe(true);
          const dt = parseISO(d);
          expect(dt.getUTCDate()).toBe(Math.min(want, daysInMonth(dt.getUTCFullYear(), dt.getUTCMonth())));
        });
      }),
      RUNS,
    ));
});

describe("local date helper", () => {
  const at = (iso: string, tz: string) => {
    const old = process.env.TZ;
    process.env.TZ = tz;
    try { return { local: localISODate(new Date(iso)), utc: new Date(iso).toISOString().slice(0, 10) }; }
    finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; }
  };
  it("India is already tomorrow when UTC is still today", () => {
    expect(at("2026-12-24T20:00:00Z", "Asia/Kolkata")).toEqual({ local: "2026-12-25", utc: "2026-12-24" });
  });
  it("US Pacific is still yesterday when UTC has rolled over", () => {
    expect(at("2026-12-25T03:00:00Z", "America/Los_Angeles")).toEqual({ local: "2026-12-24", utc: "2026-12-25" });
  });
  it("Berlin, and a DST changeover day", () => {
    expect(at("2026-12-31T23:30:00Z", "Europe/Berlin").local).toBe("2027-01-01");
    expect(at("2027-03-28T00:30:00Z", "Europe/Berlin").local).toBe("2027-03-28");
  });
});

const rates = (inr: number, eur: number): Rates => ({ base: "USD", asOf: "x", fetchedAt: 0, source: "t", rates: { USD: 1, EUR: eur, INR: inr } });
const rateArb = fc.record({ inr: fc.double({ min: 50, max: 150, noNaN: true }), eur: fc.double({ min: 0.5, max: 1.5, noNaN: true }) });

describe("currency (property)", () => {
  it("round trip loses at most a few minor units", () =>
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e11 }), rateArb, (m, r) => {
        const rt = rates(r.inr, r.eur);
        const there = convertMinor(m, "USD", "INR", rt);
        const back = convertMinor(there, "INR", "USD", rt);
        expect(Math.abs(back - m)).toBeLessThanOrEqual(Math.ceil(r.inr) / 100 + 1);
      }),
      RUNS,
    ));
  it("direct EUR->INR matches a hop through USD, up to the rounding of the middle hop", () =>
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e11 }), rateArb, (m, r) => {
        const rt = rates(r.inr, r.eur);
        const direct = convertMinor(m, "EUR", "INR", rt);
        const via = convertMinor(convertMinor(m, "EUR", "USD", rt), "USD", "INR", rt);
        // the intermediate USD amount is rounded to whole cents, and each cent is worth `inr` paise: that is
        // the only error allowed. (The app never chains conversions; this shows why it must not.)
        expect(Math.abs(direct - via)).toBeLessThanOrEqual(Math.ceil(r.inr / 2) + 2);
      }),
      RUNS,
    ));
  it("is monotonic, zero maps to zero, and the result is an integer", () =>
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e10 }), fc.integer({ min: 0, max: 1e10 }), rateArb, (a, b, r) => {
        const rt = rates(r.inr, r.eur);
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(convertMinor(lo, "USD", "INR", rt)).toBeLessThanOrEqual(convertMinor(hi, "USD", "INR", rt));
        expect(convertMinor(0, "EUR", "INR", rt)).toBe(0);
        expect(Number.isInteger(convertMinor(hi, "EUR", "INR", rt))).toBe(true);
      }),
      RUNS,
    ));
  it("refunds convert symmetrically: convert(-x) == -convert(x)", () =>
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e9 }), rateArb, (m, r) => {
        const rt = rates(r.inr, r.eur);
        expect(convertMinor(-m, "USD", "INR", rt) + convertMinor(m, "USD", "INR", rt)).toBe(0);
      }),
      RUNS,
    ));
  it("formatting keeps every digit of the amount", () =>
    fc.assert(
      fc.property(fc.integer({ min: -1e11, max: 1e11 }), fc.constantFrom("USD", "EUR", "INR" as const), (m, c) => {
        const digits = formatMinor(m, c as "USD").replace(/\D/g, "");
        expect(digits).toBe(String(Math.abs(m)).padStart(3, "0"));
        expect(toMajor(m, c as "USD")).toBeCloseTo(m / 100, 6);
      }),
      RUNS,
    ));
  it("makeTransaction keeps the entered amount and does not mutate its input", () =>
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e9 }), fc.constantFrom("USD", "EUR", "INR" as const), rateArb, (m, c, r) => {
        const input = Object.freeze({ id: "1", date: "2026-12-24", name: "x", category: "Food", amount: Object.freeze({ minor: m, currency: c as "USD" }) });
        const t = makeTransaction(input, "INR", rates(r.inr, r.eur));
        expect(t.amount).toEqual({ minor: m, currency: c });
        expect(t.homeMinor).toBe(convertMinor(m, c as "USD", "INR", rates(r.inr, r.eur)));
      }),
      RUNS,
    ));
});

const stateArb: fc.Arbitrary<PlannerState> = fc
  .record({
    bank: fc.integer({ min: -100000, max: 5000000 }),
    bills: fc.array(fc.record({ amount: fc.integer({ min: 0, max: 300000 }), off: fc.integer({ min: -30, max: 60 }), recurring: fc.boolean(), paid: fc.boolean() }), { maxLength: 8 }),
    goals: fc.array(fc.record({ target: fc.integer({ min: 0, max: 500000 }), saved: fc.integer({ min: 0, max: 600000 }), per: fc.integer({ min: 0, max: 50000 }) }), { maxLength: 4 }),
    debts: fc.array(fc.record({ balance: fc.integer({ min: 0, max: 900000 }), apr: fc.integer({ min: 0, max: 40 }), per: fc.integer({ min: 0, max: 50000 }) }), { maxLength: 4 }),
    pay: schedule,
    income: fc.integer({ min: 0, max: 900000 }),
  })
  .map((x) => {
    const base = sampleState();
    const today = "2026-12-24";
    return {
      ...base,
      bank: x.bank,
      pay: { ...x.pay, income: x.income },
      bills: x.bills.map((b, i) => ({ id: "b" + i, name: "b" + i, amount: b.amount, dueDate: addDays(today, b.off), recurring: b.recurring, paidOn: b.paid ? [addDays(today, b.off)] : [] })),
      goals: x.goals.map((g, i) => ({ id: "g" + i, name: "g", target: g.target, saved: g.saved, perPayday: g.per })),
      debts: x.debts.map((d, i) => ({ id: "d" + i, name: "d", balance: d.balance, apr: d.apr, perPayday: d.per })),
    };
  });

const deepFreeze = <T,>(o: T): T => { if (o && typeof o === "object") { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };

describe("planner invariants (property)", () => {
  it("overview and projection never throw, never mutate state, and add up", () =>
    fc.assert(
      fc.property(stateArb, (s) => {
        const today = "2026-12-24";
        deepFreeze(s);
        const o = overview(s, today);
        expect(o.safeToSpend).toBe(o.bank - o.billsDue - o.goalsHold - o.debtsHold);
        expect(o.daysLeft).toBeGreaterThanOrEqual(1);
        expect(o.payday > today).toBe(true);
        expect(Number.isInteger(o.perDay)).toBe(true);
        if (o.safeToSpend >= 0) expect(o.perDay * o.daysLeft).toBeLessThanOrEqual(o.safeToSpend);
        else expect(o.status).toBe("over");
        expect(o.billsDue).toBeGreaterThanOrEqual(0);
        expect(o.goalsHold).toBeGreaterThanOrEqual(0);
        expect(o.debtsHold).toBeGreaterThanOrEqual(0);
        const { points, lowest } = projectBalance(s, today);
        expect(points).toHaveLength(o.daysLeft + 1);
        expect(points[0].date).toBe(today);
        expect(points.at(-1)?.date).toBe(o.payday);
        expect(Math.min(...points.map((p) => p.balance))).toBe(lowest.balance);
        points.forEach((p, i) => i && expect(p.date).toBe(addDays(points[i - 1].date, 1)));
      }),
      RUNS,
    ));

  it("marking a bill paid never lowers safe-to-spend", () =>
    fc.assert(
      fc.property(stateArb, fc.nat(7), (s, i) => {
        const today = "2026-12-24";
        const before = overview(s, today).safeToSpend;
        const bills = s.bills.map((b, k) => (k === i % Math.max(1, s.bills.length) ? { ...b, paidOn: [b.dueDate] } : b));
        expect(overview({ ...s, bills }, today).safeToSpend).toBeGreaterThanOrEqual(before);
      }),
      RUNS,
    ));
});

describe("debt payoff (property)", () => {
  const debt = fc.record({ balance: fc.integer({ min: 1, max: 2000000 }), apr: fc.integer({ min: 0, max: 40 }), perPayday: fc.integer({ min: 1, max: 200000 }) }).map((d): Debt => ({ id: "d", name: "d", ...d }));
  const sim = (d: Debt, n: number) => { let b = d.balance; for (let i = 0; i < n; i++) b = b + (b * d.apr) / 1200 - d.perPayday; return b; };

  it("finishes exactly when a hand simulation says it does", () =>
    fc.assert(
      fc.property(debt, (d) => {
        const r = debtPayoff(d);
        if (r.paydays === null) { expect(d.perPayday <= (d.balance * d.apr) / 1200 || sim(d, 1200) > 0).toBe(true); return; }
        expect(sim(d, r.paydays)).toBeLessThanOrEqual(1e-6);
        expect(r.paydays === 1 || sim(d, r.paydays - 1) > 0).toBe(true);
        if (d.apr === 0) { expect(r.interest).toBe(0); expect(r.paydays).toBe(Math.ceil(d.balance / d.perPayday)); }
        expect(r.interest).toBeGreaterThanOrEqual(0);
      }),
      RUNS,
    ));
  it("paying more never takes longer or costs more interest", () =>
    fc.assert(
      fc.property(debt, fc.integer({ min: 1, max: 50000 }), (d, extra) => {
        const a = debtPayoff(d);
        const b = debtPayoff({ ...d, perPayday: d.perPayday + extra });
        if (a.paydays !== null) { expect(b.paydays).not.toBeNull(); expect(b.paydays!).toBeLessThanOrEqual(a.paydays); expect(b.interest).toBeLessThanOrEqual(a.interest + 1); }
      }),
      RUNS,
    ));
  it("zero balance is already done", () => expect(debtPayoff({ id: "d", name: "d", balance: 0, apr: 19, perPayday: 100 })).toEqual({ paydays: 0, interest: 0 }));
});

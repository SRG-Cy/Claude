import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../src/lib/engine/dates";
import { budgetUsage, overview, projectBalance, rollover } from "../src/lib/engine/planner";
import { periodStart } from "../src/lib/engine/dates";
import type { PlannerState } from "../src/lib/engine/types";
import { convertMinor, money, type Rates } from "../src/lib/currency/money";
import { reduce, type Action } from "../src/lib/store/reducer";
import { isPlannerState } from "../src/lib/store/storage";
import { debtLines, monthlyReport } from "../src/lib/engine/insights";
import { demoState as sampleState } from "./fixtures/demoSample";
import { demoState } from "./fixtures/demoSample";

const rates = (inr = 90, eur = 0.9): Rates => ({ base: "USD", asOf: "x", fetchedAt: 0, source: "t", rates: { USD: 1, EUR: eur, INR: inr } });

describe("reports on every calendar day for three years", () => {
  it("the sample's report is well-formed on any date: six ordered months ending now, exact arithmetic, nothing NaN", () => {
    const bad: string[] = [];
    for (let i = 0; i < 1096; i++) {
      const today = addDays("2026-01-01", i);
      const s = sampleState(today);
      const r = monthlyReport(s, today);
      const months = r.map((m) => m.month);
      const sorted = [...months].sort();
      const ok = r.length === 6 && months.join() === sorted.join() && months.at(-1) === today.slice(0, 7)
        && r.every((m) => m.kept === m.income - m.bills - m.spending && [m.income, m.bills, m.spending].every((n) => Number.isInteger(n) && n >= 0) && (m.share === null || Number.isFinite(m.share)) && m.income % 300000 === 0);
      // history must never leak into the headline numbers
      const o = overview(s, today);
      if (!ok || o.safeToSpend !== 59400 || o.perDay !== 4242) bad.push(`${today}: ${r.length} months, safe ${o.safeToSpend}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe("every calendar day for three years", () => {
  it("the relative sample gives the same answer on any date (month ends, leap day, year ends, DST)", () => {
    const bad: string[] = [];
    for (let i = 0; i < 1096; i++) {
      const today = addDays("2026-01-01", i);
      const s = demoState(today);
      const o = overview(s, today);
      const { lowest, points } = projectBalance(s, today);
      const used = budgetUsage(s, periodStart(s.pay, today), today).used;
      const ok = o.safeToSpend === 59400 && o.perDay === 4242 && o.daysLeft === 14 && o.overdue === 0 && lowest.balance === 104400 && points.length === 15 && used === 52600 && o.status === "on_track";
      if (!ok) bad.push(`${today}: safe ${o.safeToSpend} perDay ${o.perDay} days ${o.daysLeft} lowest ${lowest.balance} used ${used} ${o.status}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
  it("weekly and biweekly pay also stay finite and consistent on every day", () => {
    for (const frequency of ["weekly", "biweekly"] as const) {
      for (let i = 0; i < 400; i++) {
        const today = addDays("2027-01-01", i);
        const s = { ...demoState(today), pay: { anchor: addDays(today, 3), frequency, income: 300000 } };
        const o = overview(s, today);
        expect(Number.isInteger(o.safeToSpend) && Number.isInteger(o.perDay)).toBe(true);
        expect(o.daysLeft).toBe(3);
        expect(projectBalance(s, today).points).toHaveLength(4);
      }
    }
  });
  it("a payday on the 29th/30th/31st rolls over correctly through February", () => {
    for (const day of [29, 30, 31]) {
      let s: PlannerState = { ...demoState("2027-01-15"), pay: { anchor: `2027-01-${day}`, frequency: "monthly", income: 100000 }, goals: [], debts: [], bills: [] };
      const start = s.bank;
      s = rollover(s, "2027-03-02");
      expect(s.bank - start).toBe(100000 * 2); // Jan 2x and Feb (clamped to the 28th) both paid, March not yet
      s = rollover(s, `2027-03-${String(day).padStart(2, "0")}`);
      expect(s.bank - start).toBe(100000 * 3);
    }
  });
});

const arbId = (ids: string[]) => (ids.length ? fc.constantFrom(...ids, "missing") : fc.constant("missing"));
const arbAction = (s: PlannerState): fc.Arbitrary<Action> => {
  const cats = [...s.budgets.map((b) => b.category), "Nope"];
  const cur = fc.constantFrom("USD", "EUR", "INR" as const) as fc.Arbitrary<"USD" | "EUR" | "INR">;
  const amt = fc.integer({ min: 0, max: 5_000_000 });
  const day = fc.integer({ min: -60, max: 400 }).map((n) => addDays("2026-12-24", n));
  return fc.oneof(
    fc.record({ type: fc.constant("addTransaction" as const), id: fc.uuid(), date: day, name: fc.string({ minLength: 1, maxLength: 12 }), category: fc.constantFrom(...cats), amount: fc.record({ minor: fc.integer({ min: 1, max: 5_000_000 }), currency: cur }), rates: fc.constant(rates()) }),
    fc.record({ type: fc.constant("removeTransaction" as const), id: arbId(s.transactions.map((t) => t.id)) }),
    fc.record({ type: fc.constant("setTransactionCategory" as const), id: arbId(s.transactions.map((t) => t.id)), category: fc.constantFrom(...cats) }),
    fc.record({ type: fc.constant("addBill" as const), bill: fc.record({ id: fc.uuid(), name: fc.string({ minLength: 1, maxLength: 8 }), amount: amt, dueDate: day, recurring: fc.boolean() }), alreadyPaid: fc.boolean() }),
    fc.record({ type: fc.constant("removeBill" as const), id: arbId(s.bills.map((b) => b.id)) }),
    fc.record({ type: fc.constant("setBillPaid" as const), id: arbId(s.bills.map((b) => b.id)), date: day, paid: fc.boolean() }),
    fc.record({ type: fc.constant("addGoal" as const), goal: fc.record({ id: fc.uuid(), name: fc.string({ minLength: 1, maxLength: 8 }), target: amt, saved: amt, perPayday: amt }) }),
    fc.record({ type: fc.constant("removeGoal" as const), id: arbId(s.goals.map((g) => g.id)) }),
    fc.record({ type: fc.constant("contributeGoal" as const), id: arbId(s.goals.map((g) => g.id)), amount: fc.integer({ min: -10, max: 9_000_000 }) }),
    fc.record({ type: fc.constant("nudgeGoal" as const), id: arbId(s.goals.map((g) => g.id)), delta: fc.integer({ min: -99999, max: 99999 }) }),
    fc.record({ type: fc.constant("addBudget" as const), category: fc.string({ minLength: 1, maxLength: 8 }), limit: amt }),
    fc.record({ type: fc.constant("removeBudget" as const), category: fc.constantFrom(...cats) }),
    fc.record({ type: fc.constant("nudgeBudget" as const), category: fc.constantFrom(...cats), delta: fc.integer({ min: -99999, max: 99999 }) }),
    fc.record({ type: fc.constant("moveBudget" as const), from: fc.constantFrom(...cats), to: fc.constantFrom(...cats), amount: fc.integer({ min: -5, max: 9_000_000 }) }),
    fc.record({ type: fc.constant("addDebt" as const), debt: fc.record({ id: fc.uuid(), name: fc.string({ minLength: 1, maxLength: 8 }), balance: amt, apr: fc.double({ min: 0, max: 60, noNaN: true }), perPayday: amt }) }),
    fc.record({ type: fc.constant("removeDebt" as const), id: arbId(s.debts.map((d) => d.id)) }),
    fc.record({ type: fc.constant("nudgeDebt" as const), id: arbId(s.debts.map((d) => d.id)), delta: fc.integer({ min: -99999, max: 99999 }) }),
    fc.record({ type: fc.constant("payDebt" as const), id: arbId(s.debts.map((d) => d.id)), amount: fc.integer({ min: -10, max: 9_000_000 }) }),
    fc.record({ type: fc.constant("setBank" as const), bank: fc.integer({ min: -9_000_000, max: 9_000_000 }) }),
    fc.record({ type: fc.constant("setDisplay" as const), currency: cur }),
    fc.record({ type: fc.constant("changeHome" as const), currency: cur, rates: fc.integer({ min: 60, max: 120 }).map((n) => rates(n)) }),
    fc.record({ type: fc.constant("rollover" as const), today: day }),
  ) as fc.Arbitrary<Action>;
};

describe("state machine: any sequence of any actions", () => {
  it("always leaves a state that storage accepts and the engine can read, with finite whole-number results", () => {
    fc.assert(fc.property(fc.gen(), (g) => {
      let s = demoState("2026-12-24");
      let today = "2026-12-24";
      for (let step = 0; step < 40; step++) {
        const a = g(arbAction, s);
        const before = s;
        s = reduce(s, a);
        if (a.type === "rollover" && a.today > today) today = a.today;
        if (!isPlannerState(s)) throw new Error(`state became invalid after ${a.type}: ${JSON.stringify(a).slice(0, 200)}`);
        if (JSON.stringify(before) === JSON.stringify(s) && a.type === "setBank") continue;
        const o = overview(s, today);
        for (const n of [o.safeToSpend, o.perDay, o.billsDue, o.goalsHold, o.debtsHold, o.daysLeft]) if (!Number.isInteger(n)) throw new Error(`non-integer ${n} after ${a.type}`);
        const { points } = projectBalance(s, today);
        for (const r of monthlyReport(s, today)) if (![r.income, r.bills, r.spending, r.kept].every(Number.isInteger) || (r.share !== null && !Number.isFinite(r.share))) throw new Error(`bad report row after ${a.type}: ${JSON.stringify(r)}`);
        for (const l of debtLines(s, today)) if (l.paydays !== null && (!Number.isInteger(l.paydays) || l.paydays < 0 || !l.payoffDate)) throw new Error(`bad debt line after ${a.type}`);
        if (points.some((p) => !Number.isInteger(p.balance))) throw new Error(`non-integer balance after ${a.type}`);
        if (s.goals.some((g) => g.saved < 0 || g.perPayday < 0) || s.budgets.some((b) => b.limit < 0) || s.debts.some((d) => d.balance < 0)) throw new Error(`negative amount after ${a.type}`);
      }
    }), { numRuns: 100 });
  }, 120_000);
});

describe("switching home currency repeatedly", () => {
  it("measure the drift of a round trip USD -> INR -> USD at a fixed rate", () => {
    const s0 = demoState("2026-12-24");
    let s = s0;
    for (let i = 0; i < 20; i++) {
      s = reduce(s, { type: "changeHome", currency: "INR", rates: rates(83.1234) });
      s = reduce(s, { type: "changeHome", currency: "USD", rates: rates(83.1234) });
    }
    const drift = (a: number, b: number) => Math.abs(a - b);
    expect(drift(s.bank, s0.bank)).toBeLessThanOrEqual(1); // fixed rate: at most a cent after 20 round trips
    expect(drift(s.bills[0].amount, s0.bills[0].amount)).toBeLessThanOrEqual(1);
  });
  it("and what a day of rate movement does: converting at a different rate and back changes the amount", () => {
    const s0 = demoState("2026-12-24");
    const a = reduce(s0, { type: "changeHome", currency: "INR", rates: rates(83) });
    const b = reduce(a, { type: "changeHome", currency: "USD", rates: rates(85) });
    expect(b.bank).not.toBe(s0.bank); // expected: you converted at one rate and back at another. The UI must warn.
    expect(convertMinor(s0.bank, "USD", "INR", rates(83))).toBe(a.bank);
    void money;
  });
});

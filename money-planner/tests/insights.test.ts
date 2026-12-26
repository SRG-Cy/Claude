import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../src/lib/engine/dates";
import { debtFirst, debtLines, debtWhatIf, goalWhatIf, monthBreakdown, monthlyReport, netWorth, rating, trackingStart } from "../src/lib/engine/insights";
import { debtPayoff, overview, budgetUsage } from "../src/lib/engine/planner";
import { periodStart } from "../src/lib/engine/dates";
import type { Debt, PlannerState } from "../src/lib/engine/types";
import { demoState as sampleState } from "./fixtures/demoSample";
import { reduce } from "../src/lib/store/reducer";
import { isPlannerState } from "../src/lib/store/storage";
import { demoState } from "./fixtures/demoSample";

const debt = (over: Partial<Debt> = {}): Debt => ({ id: "d", name: "D", balance: 100000, apr: 12, perPayday: 10000, ...over });

describe("debt payoff against the closed-form loan formula (independent oracle)", () => {
  // n = ceil( -ln(1 - r*B/P) / ln(1+r) ) payments clear a balance B at periodic rate r with payment P
  const formula = (B: number, apr: number, P: number, ppy: number) => {
    const r = apr / 100 / ppy;
    if (r === 0) return Math.ceil(B / P);
    if (P <= r * B) return null;
    return Math.ceil(-Math.log(1 - (r * B) / P) / Math.log(1 + r));
  };
  it("agrees with the formula on random loans (allowing the borderline case where float rounding flips the ceiling)", () => {
    fc.assert(fc.property(fc.integer({ min: 1000, max: 5_000_000 }), fc.oneof(fc.constant(0), fc.double({ min: 0.01, max: 40, noNaN: true })), fc.integer({ min: 100, max: 500_000 }), fc.constantFrom(12, 26, 52), (B, apr, P, ppy) => {
      const got = debtPayoff({ id: "x", name: "x", balance: B, apr, perPayday: P }, ppy).paydays;
      const want = formula(B, apr, P, ppy);
      if (want !== null && want > 1200) return got === null; // the engine stops at 1,200 paydays (100 years of monthly pay) and calls that "never"
      if (want === null || got === null) return want === got;
      return Math.abs(got - want) <= 1;
    }), { numRuns: 3000 });
  });
  it("known loan: $1,000 at 12% a year, $100 a month, takes 11 payments", () => {
    expect(debtPayoff(debt({ balance: 100000, apr: 12, perPayday: 10000 }), 12).paydays).toBe(11);
  });
  it("0% interest is just balance / payment, rounded up, with no interest", () => {
    const p = debtPayoff(debt({ balance: 24000, apr: 0, perPayday: 4000 }), 12);
    expect(p).toEqual({ paydays: 6, interest: 0 });
    expect(debtPayoff(debt({ balance: 24100, apr: 0, perPayday: 4000 }), 12).paydays).toBe(7);
  });
  it("a payment that only covers the interest never pays off", () => {
    expect(debtPayoff(debt({ balance: 120000, apr: 12, perPayday: 1000 }), 12).paydays).toBeNull(); // interest is exactly 1,200/12*... = 1,200 > 1,000
  });
  it("says why a debt has no payoff date: the interest is not covered, or it would take over a hundred years", () => {
    const s = demoState("2026-12-24");
    const mk = (d: Debt) => debtLines({ ...s, debts: [d] }, "2026-12-24")[0];
    expect(mk(debt({ balance: 120000, apr: 12, perPayday: 1000 })).never).toBe("interest");
    expect(mk(debt({ balance: 120001, apr: 0, perPayday: 100 })).never).toBe("too-long");
    expect(mk(debt({ balance: 100000, apr: 12, perPayday: 10000 })).never).toBeNull();
  });
  it("an empty debt is paid off now", () => {
    expect(debtPayoff(debt({ balance: 0 }), 12).paydays).toBe(0);
  });
});

describe("what-if", () => {
  it("paying more never makes a debt later or costlier", () => {
    fc.assert(fc.property(fc.integer({ min: 1000, max: 3_000_000 }), fc.oneof(fc.constant(0), fc.double({ min: 0.01, max: 35, noNaN: true })), fc.integer({ min: 500, max: 300_000 }), fc.integer({ min: 0, max: 200_000 }), (B, apr, P, extra) => {
      const w = debtWhatIf({ id: "x", name: "x", balance: B, apr, perPayday: P }, extra, 12);
      if (w.base.paydays !== null && w.alt.paydays === null) return false; // more money cannot break a working plan
      if (w.paydaysSooner !== null && w.paydaysSooner < 0) return false;
      if (w.interestSaved !== null && w.interestSaved < -1) return false;
      if (extra === 0 && w.base.paydays !== null && (w.paydaysSooner !== 0 || w.interestSaved !== 0)) return false;
      return true;
    }), { numRuns: 3000 });
  });
  it("a stuck debt can be rescued by paying more, and then there is no 'sooner' to compare", () => {
    const w = debtWhatIf(debt({ balance: 120000, apr: 12, perPayday: 1000 }), 20000, 12);
    expect(w.base.paydays).toBeNull(); expect(w.alt.paydays).not.toBeNull(); expect(w.paydaysSooner).toBeNull(); expect(w.interestSaved).toBeNull();
  });
  it("goal: saving more reaches the goal sooner, never later", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 100_000 }), fc.integer({ min: 0, max: 100_000 }), (target, saved, per, extra) => {
      const w = goalWhatIf({ id: "g", name: "g", target, saved: Math.min(saved, target), perPayday: per }, extra);
      return (w.sooner === null || w.sooner >= 0) && (w.base === null || w.alt !== null);
    }), { numRuns: 2000 });
    expect(goalWhatIf({ id: "g", name: "g", target: 100000, saved: 0, perPayday: 10000 }, 10000)).toEqual({ base: 10, alt: 5, sooner: 5 });
    expect(goalWhatIf({ id: "g", name: "g", target: 100000, saved: 0, perPayday: 0 }, 10000)).toEqual({ base: null, alt: 10, sooner: null });
  });
});

describe("which debt goes first", () => {
  it("highest interest first, then the smaller balance; none when all are paid", () => {
    const a = debt({ id: "a", apr: 6, balance: 5000 }), b = debt({ id: "b", apr: 19, balance: 9000 }), c = debt({ id: "c", apr: 19, balance: 2000 }), z = debt({ id: "z", apr: 30, balance: 0 });
    expect(debtFirst([a, b, c, z])!.id).toBe("c");
    expect(debtFirst([z])).toBeNull();
    expect(debtFirst([])).toBeNull();
  });
  it("the sample: the credit card (19%) goes first", () => {
    expect(debtFirst(demoState("2026-12-24").debts)!.name).toBe("Credit card");
  });
});

describe("debt lines use the pay frequency and give real dates", () => {
  it("the payoff date is the n-th payday from today", () => {
    const s = demoState("2026-12-24");
    const lines = debtLines(s, "2026-12-24");
    const sofa = lines.find((l) => l.debt.name === "Sofa")!;
    expect(sofa.paydays).toBe(6); // $240 at $40 a payday
    expect(sofa.payoffDate).toBe("2027-06-07"); // the sample's payday is today + 14 = Jan 7, so the sixth is Jun 7
    expect(sofa.interest).toBe(0);
  });
  it("weekly pay compounds weekly, not monthly: the same $90 a payday clears the card sooner and costs less interest", () => {
    const s = { ...demoState("2026-12-24"), pay: { anchor: "2026-12-30", frequency: "weekly" as const, income: 70000 } };
    const monthly = debtLines(demoState("2026-12-24"), "2026-12-24").find((l) => l.debt.name === "Credit card")!;
    const weekly = debtLines(s, "2026-12-24").find((l) => l.debt.name === "Credit card")!;
    expect(weekly.interest).toBeLessThan(monthly.interest); // would be equal if the pay frequency were ignored
    expect(weekly.paydays!).toBeLessThanOrEqual(monthly.paydays!);
  });
});

describe("reducer: debts", () => {
  const base = demoState("2026-12-24");
  it("extra payment moves money from the bank to the debt, capped at what is owed", () => {
    const s1 = reduce(base, { type: "payDebt", id: "d3", amount: 10000 }); // Sofa owes 24,000... pay 100.00
    expect(s1.debts.find((d) => d.id === "d3")!.balance).toBe(24000 - 10000);
    expect(s1.bank).toBe(base.bank - 10000);
    const s2 = reduce(base, { type: "payDebt", id: "d3", amount: 999_999 });
    expect(s2.debts.find((d) => d.id === "d3")!.balance).toBe(0);
    expect(s2.bank).toBe(base.bank - 24000);
    expect(reduce(base, { type: "payDebt", id: "d3", amount: -5 })).toBe(base);
    expect(reduce(base, { type: "payDebt", id: "nope", amount: 5 })).toBe(base);
  });
  it("nudging never goes below zero; adding twice with one id adds once; removing works", () => {
    expect(reduce(base, { type: "nudgeDebt", id: "d3", delta: -999999 }).debts.find((d) => d.id === "d3")!.perPayday).toBe(0);
    const add = { type: "addDebt" as const, debt: debt({ id: "new" }) };
    expect(reduce(reduce(base, add), add).debts.filter((d) => d.id === "new")).toHaveLength(1);
    expect(reduce(base, { type: "removeDebt", id: "d1" }).debts.map((d) => d.id)).toEqual(["d2", "d3"]);
  });
  it("money is conserved: bank + goals - debts changes only by what was paid", () => {
    fc.assert(fc.property(fc.integer({ min: -100, max: 9_000_000 }), fc.constantFrom("d1", "d2", "d3", "x"), (amount, id) => {
      const net = (s: PlannerState) => s.bank - s.debts.reduce((n, d) => n + d.balance, 0);
      return net(reduce(base, { type: "payDebt", id, amount })) === net(base); // paying a debt from the bank leaves net position unchanged
    }), { numRuns: 1000 });
  });
});

describe("monthly report", () => {
  const today = "2026-12-24";
  const s = sampleState(today);
  it("the app's sample has six months of history and a valid shape", () => {
    expect(isPlannerState(s)).toBe(true);
    const r = monthlyReport(s, today);
    expect(r.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  });
  it("history never changes the sample's headline numbers", () => {
    const o = overview(s, today);
    expect([o.safeToSpend, o.perDay]).toEqual([59400, 4242]);
    expect(budgetUsage(s, periodStart(s.pay, today), today).used).toBe(52600);
  });
  it("income is one pay per payday in the month; kept = income - bills - spending; share = kept/income", () => {
    for (const m of monthlyReport(s, today)) {
      expect(m.kept).toBe(m.income - m.bills - m.spending);
      expect(m.share).toBe(m.income > 0 ? m.kept / m.income : null);
      expect(m.income % 300000).toBe(0);
    }
  });
  it("months before tracking began are never shown, and a brand new account has just this month", () => {
    const fresh: PlannerState = { ...demoState(today), startedOn: today, transactions: [], bills: [] };
    expect(monthlyReport(fresh, today).map((m) => m.month)).toEqual(["2026-12"]);
    const old: PlannerState = { ...fresh, startedOn: undefined, transactions: [{ id: "t", date: "2026-09-10", name: "x", category: "Food", amount: { minor: 500, currency: "USD" }, homeMinor: 500 }] };
    expect(trackingStart(old)).toBe("2026-09-10");
    expect(monthlyReport(old, today).map((m) => m.month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
  });
  it("by hand: three months, known pay, spending and a paid bill", () => {
    const hand: PlannerState = {
      ...demoState("2026-12-24"), startedOn: "2026-10-01", pay: { anchor: "2026-10-15", frequency: "monthly", income: 100000 },
      transactions: [
        { id: "1", date: "2026-10-20", name: "a", category: "Food", amount: { minor: 20000, currency: "USD" }, homeMinor: 20000 },
        { id: "2", date: "2026-11-02", name: "b", category: "Food", amount: { minor: 30000, currency: "USD" }, homeMinor: 30000 },
        { id: "3", date: "2026-11-30", name: "c", category: "Fun", amount: { minor: 5000, currency: "USD" }, homeMinor: 5000 },
        { id: "4", date: "2026-12-05", name: "d", category: "Fun", amount: { minor: 70000, currency: "USD" }, homeMinor: 70000 },
      ],
      bills: [{ id: "b", name: "Rent", amount: 40000, dueDate: "2026-11-01", recurring: true, paidOn: ["2026-11-01"] }],
    };
    expect(monthlyReport(hand, "2026-12-24")).toEqual([
      { month: "2026-10", income: 100000, bills: 0, spending: 20000, kept: 80000, share: 0.8 },
      { month: "2026-11", income: 100000, bills: 40000, spending: 35000, kept: 25000, share: 0.25 },
      { month: "2026-12", income: 100000, bills: 0, spending: 70000, kept: 30000, share: 0.3 },
    ]);
  });
  it("breakdown adds up to the month's spending and lists bills paid", () => {
    for (const m of monthlyReport(s, today)) {
      const b = monthBreakdown(s, m.month, today);
      expect(b.categories.reduce((n, c) => n + c.total, 0)).toBe(m.spending);
      expect(b.bills).toBe(m.bills);
    }
  });
  it("weekly pay: about four or five paydays a month, and no month is skipped over a year", () => {
    const w: PlannerState = { ...demoState(today), startedOn: "2026-06-01", pay: { anchor: "2026-06-05", frequency: "weekly", income: 50000 } };
    const r = monthlyReport(w, today);
    expect(r.length).toBe(7 > 6 ? 6 : 7);
    for (const m of r.slice(0, -1)) expect([4, 5]).toContain(m.income / 50000);
  });
  it("rating bands", () => {
    expect([rating(0.24), rating(0.2), rating(0.15), rating(0.05), rating(0), rating(-0.01), rating(null)]).toEqual(["Strong", "Strong", "Okay", "Thin", "Thin", "Overspent", "No pay yet"]);
  });
});

describe("net worth", () => {
  it("own = bank + goal savings, owe = debts, net is the difference; an overdrawn bank counts as owed", () => {
    const s = demoState("2026-12-24");
    const n = netWorth(s);
    expect(n.own).toBe(129400 + 54000 + 42000 + 51000);
    expect(n.owe).toBe(124000 + 360000 + 24000);
    expect(n.net).toBe(n.own - n.owe);
    expect(netWorth({ ...s, bank: -5000, goals: [], debts: [] })).toEqual({ own: 0, owe: 5000, net: -5000 });
  });
  it("paying a debt from the bank leaves net worth unchanged", () => {
    const s = demoState("2026-12-24");
    expect(netWorth(reduce(s, { type: "payDebt", id: "d1", amount: 50000 })).net).toBe(netWorth(s).net);
  });
});

describe("gaps found by mutation testing", () => {
  const mkTx = (id: string, date: string) => ({ id, date, name: id, category: "Food", amount: { minor: 500, currency: "USD" as const }, homeMinor: 500 });
  it("a negative 'extra' counts as zero, never as paying less", () => {
    expect(debtWhatIf(debt(), -5000, 12)).toEqual(debtWhatIf(debt(), 0, 12));
    const g = { id: "g", name: "g", target: 100000, saved: 0, perPayday: 10000 };
    expect(goalWhatIf(g, -5000)).toEqual(goalWhatIf(g, 0));
  });
  it("the report does not count a payday that has not happened yet", () => {
    // today is the 10th, payday is the 15th of the same month
    const s: PlannerState = { ...demoState("2026-12-10"), startedOn: "2026-10-01", pay: { anchor: "2026-10-15", frequency: "monthly", income: 100000 }, transactions: [], bills: [] };
    expect(monthlyReport(s, "2026-12-10").map((m) => m.income)).toEqual([100000, 100000, 0]);
    expect(monthlyReport(s, "2026-12-14").at(-1)!.income).toBe(0);
    expect(monthlyReport(s, "2026-12-15").at(-1)!.income).toBe(100000); // the day it arrives, it counts
  });
  it("tracking starts at the EARLIEST record, whether it is a payment or a paid bill", () => {
    const s: PlannerState = { ...demoState("2026-12-24"), startedOn: undefined, transactions: [mkTx("a", "2026-11-20"), mkTx("b", "2026-09-05"), mkTx("c", "2026-10-01")], bills: [] };
    expect(trackingStart(s)).toBe("2026-09-05");
    const withBill = { ...s, bills: [{ id: "x", name: "Rent", amount: 100, dueDate: "2026-08-01", recurring: false, paidOn: ["2026-08-02"] }] };
    expect(trackingStart(withBill)).toBe("2026-08-02");
    expect(trackingStart({ ...s, transactions: [], bills: [] })).toBe(s.lastRollover);
  });
});

void addDays;

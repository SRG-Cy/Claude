import { describe, expect, it } from "vitest";
import { addMonthsClamped, nextPayday, paydaysAfter, periodStart } from "../src/lib/engine/dates";
import { billOccurrences, billsBetween, budgetUsage, debtPayoff, goalPaydays, goalReadyDate, overview, periodsPerYear, projectBalance } from "../src/lib/engine/planner";
import { SAMPLE_TODAY, sampleState } from "../src/lib/seed/sample";

describe("dates", () => {
  it("clamps month ends and recovers the anchor day", () => {
    expect(addMonthsClamped("2026-01-31", 1, 31)).toBe("2026-02-28");
    expect(addMonthsClamped("2026-01-31", 2, 31)).toBe("2026-03-31");
    expect(addMonthsClamped("2028-01-31", 1, 31)).toBe("2028-02-29"); // leap year
  });
  it("monthly payday on the 31st walks through short months", () => {
    const s = { anchor: "2026-01-31", frequency: "monthly" as const, income: 0 };
    expect(paydaysAfter(s, "2026-02-01", 3)).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
  });
  it("a payday that is today counts as already received", () => {
    const s = { anchor: "2027-01-07", frequency: "monthly" as const, income: 0 };
    expect(nextPayday(s, "2027-01-07")).toBe("2027-02-07");
    expect(nextPayday(s, "2027-01-06")).toBe("2027-01-07");
  });
  it("handles biweekly and weekly cadences, before and after the anchor", () => {
    const bi = { anchor: "2026-12-04", frequency: "biweekly" as const, income: 0 };
    expect(paydaysAfter(bi, "2026-12-24", 2)).toEqual(["2027-01-01", "2027-01-15"]);
    expect(nextPayday({ ...bi, anchor: "2027-03-05" }, "2026-12-24")).toBe("2026-12-25");
    expect(periodStart({ anchor: "2027-01-07", frequency: "monthly", income: 0 }, "2026-12-24")).toBe("2026-12-07");
  });
});

describe("overview (matches the reference demo)", () => {
  const s = sampleState();
  const o = overview(s, SAMPLE_TODAY);
  it("safe to spend is bank - bills - goals - debts", () => {
    expect(o.payday).toBe("2027-01-07");
    expect(o.daysLeft).toBe(14);
    expect(o.billsDue).toBe(25000); // $250 before payday; rent is after
    expect(o.goalsHold).toBe(20000);
    expect(o.debtsHold).toBe(25000);
    expect(o.safeToSpend).toBe(59400); // $594
  });
  it("daily allowance floors to whole minor units: about $42", () => {
    expect(o.perDay).toBe(4242);
  });
  it("is on track when spending is behind the calendar", () => {
    expect(o.status).toBe("on_track");
  });
});

describe("edge cases", () => {
  it("a bill dated on payday is not deducted from this period's safe amount", () => {
    const s = sampleState();
    s.bills = [{ id: "x", name: "Rent", amount: 98000, dueDate: "2027-01-07", recurring: false, paidOn: [] }];
    expect(overview(s, SAMPLE_TODAY).billsDue).toBe(0);
  });
  it("an empty period only holds back goals and debts", () => {
    const s = sampleState();
    s.bills = [];
    expect(overview(s, SAMPLE_TODAY).safeToSpend).toBe(129400 - 20000 - 25000);
  });
  it("goals and debts bigger than the balance give a negative, 'over' result", () => {
    const s = sampleState();
    s.bank = 10000;
    const o = overview(s, SAMPLE_TODAY);
    expect(o.safeToSpend).toBeLessThan(0);
    expect(o.status).toBe("over");
  });
  it("paid bills stop counting", () => {
    const s = sampleState();
    s.bills[0].paidOn = ["2026-12-26"];
    expect(overview(s, SAMPLE_TODAY).billsDue).toBe(25000 - 2800);
  });
  it("a finished goal or debt holds back only what is left", () => {
    const s = sampleState();
    s.goals[2].saved = 59000; // $10 left of $600
    s.debts[2].balance = 1500;
    const o = overview(s, SAMPLE_TODAY);
    expect(o.goalsHold).toBe(10000 + 6000 + 1000);
    expect(o.debtsHold).toBe(9000 + 12000 + 1500);
  });
  it("monthly bills repeat on their day, clamped in short months", () => {
    const b = { id: "m", name: "Gym", amount: 1, dueDate: "2026-01-31", recurring: true, paidOn: [] };
    expect(billsBetween([b], "2026-02-01", "2026-03-31").map((o) => o.date)).toEqual(["2026-02-28", "2026-03-31"]);
  });
});

describe("projection and budgets", () => {
  const s = sampleState();
  it("lowest balance is $1,044 the day the last bill lands", () => {
    const { lowest, points } = projectBalance(s, SAMPLE_TODAY);
    expect(lowest).toEqual({ date: "2027-01-06", balance: 104400 });
    expect(points[0]).toEqual({ date: SAMPLE_TODAY, balance: 129400 });
    expect(points.at(-1)?.balance).toBe(104400 + 300000); // payday adds the $3,000
    expect(points).toHaveLength(15);
  });
  it("budget usage totals $526 of $1,120", () => {
    const { used, categories } = budgetUsage(s, "2026-12-07", SAMPLE_TODAY);
    expect(used).toBe(52600);
    expect(categories.reduce((n, c) => n + c.limit, 0)).toBe(112000);
    expect(categories.find((c) => c.category === "Gifts")).toMatchObject({ left: 2000, pct: 80 });
  });
});

describe("goals and debts", () => {
  const s = sampleState();
  it("goal timelines", () => {
    expect(goalPaydays(s.goals[0])).toBe(4); // $360 left at $100
    expect(goalPaydays(s.goals[2])).toBe(3); // $90 left at $40
    expect(goalReadyDate(s.goals[2], s, SAMPLE_TODAY)).toBe("2027-03-07");
    expect(goalPaydays({ ...s.goals[0], perPayday: 0 })).toBeNull();
    expect(goalPaydays({ ...s.goals[0], saved: s.goals[0].target })).toBe(0);
  });
  it("interest-free debt pays off in whole paydays", () => {
    expect(debtPayoff(s.debts[2])).toEqual({ paydays: 6, interest: 0 });
  });
  it("interest makes a debt take longer, and a payment below interest never finishes", () => {
    const card = debtPayoff(s.debts[0]);
    expect(card.paydays).toBeGreaterThan(Math.ceil(124000 / 9000));
    expect(card.interest).toBeGreaterThan(0);
    expect(debtPayoff({ ...s.debts[0], perPayday: 100 }).paydays).toBeNull();
  });
});

describe("boundaries (found by mutation testing)", () => {
  const tx = (id: string, date: string) => ({ id, date, name: id, category: "Food", amount: { minor: 100, currency: "USD" as const }, homeMinor: 100 });
  it("budget windows include both the first and last day, and exclude the days outside", () => {
    const s = sampleState();
    s.transactions = [tx("before", "2026-12-06"), tx("first", "2026-12-07"), tx("last", "2026-12-24"), tx("after", "2026-12-25")];
    const { used } = budgetUsage(s, "2026-12-07", "2026-12-24");
    expect(used).toBe(200); // first + last only
  });
  it("a one-off bill counts on the first and last day of the window, not outside it", () => {
    const b = (d: string) => ({ id: "x", name: "x", amount: 1, dueDate: d, recurring: false, paidOn: [] });
    const w = (d: string) => billOccurrences(b(d), "2026-12-24", "2027-01-06").length;
    expect([w("2026-12-23"), w("2026-12-24"), w("2027-01-06"), w("2027-01-07")]).toEqual([0, 1, 1, 0]);
  });
  it("a recurring bill due today is included in today's overview", () => {
    const s = sampleState();
    s.bills = [{ id: "x", name: "Today", amount: 5000, dueDate: SAMPLE_TODAY, recurring: true, paidOn: [] }];
    expect(overview(s, SAMPLE_TODAY).billsDue).toBe(5000);
  });
  it("a payment exactly equal to the monthly interest never pays the debt off, and reports no interest", () => {
    // $1,200 at 12% APR = $12/month interest on... 1200_00 * 0.01 = 12_00 minor
    expect(debtPayoff({ id: "d", name: "d", balance: 120000, apr: 12, perPayday: 1200 })).toEqual({ paydays: null, interest: 0 });
    expect(debtPayoff({ id: "d", name: "d", balance: 120000, apr: 12, perPayday: 1201 }).paydays).not.toBeNull();
  });
  it("debt interest follows the pay frequency when the caller passes it", () => {
    const d = { id: "d", name: "d", balance: 100000, apr: 20, perPayday: 5000 };
    expect(periodsPerYear("monthly")).toBe(12);
    expect(periodsPerYear("biweekly")).toBe(26);
    expect(periodsPerYear("weekly")).toBe(52);
    const monthly = debtPayoff(d, 12);
    const weekly = debtPayoff(d, 52);
    // same amount per payday, but weekly periods accrue a quarter as much interest each
    expect(weekly.paydays!).toBeLessThan(monthly.paydays!);
    expect(weekly.interest).toBeLessThan(monthly.interest);
  });
});

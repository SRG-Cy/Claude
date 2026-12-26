// TEST FIXTURE. A frozen copy of the sample data that reproduces the reference demo's numbers
// ($594 safe to spend, about $42 a day, $1,044 lowest balance, $526 of $1,120 budgeted spend).
// Tests use this, not the app's own sample (src/lib/seed/sample.ts), so the app's sample data can be
// replaced with original data without touching the tests. The names and figures here are for tests only
// and must never be shipped in the app.
import { addDays } from "../../src/lib/engine/dates";
import type { Bill, PlannerState, Transaction } from "../../src/lib/engine/types";

export const SAMPLE_TODAY = "2026-12-24";

const c = (dollars: number) => Math.round(dollars * 100);

/**
 * Sample data that mirrors the reference demo, in USD, with every date relative to `today` so it is
 * always current: payday in 14 days, $594 safe to spend, about $42 a day.
 */
export function demoState(today: string = SAMPLE_TODAY): PlannerState {
  const at = (n: number) => addDays(today, n);
  const bill = (id: string, name: string, dollars: number, off: number): Bill => ({
    id, name, amount: c(dollars), dueDate: at(off), recurring: true, paidOn: [],
  });
  const tx = (id: string, off: number, name: string, category: string, dollars: number): Transaction => ({
    id, date: at(off), name, category, amount: { minor: c(dollars), currency: "USD" }, homeMinor: c(dollars),
  });
  return {
    homeCurrency: "USD",
    displayCurrency: "USD",
    bank: c(1294),
    pay: { anchor: at(14), frequency: "monthly", income: c(3000) },
    lastRollover: today,
    bills: [
      bill("b1", "Phone", 28, 2),
      bill("b2", "Music", 11, 3),
      bill("b3", "Electricity", 64, 6),
      bill("b4", "Internet", 40, 9),
      bill("b5", "Gym", 32, 12),
      bill("b6", "Insurance", 75, 13),
      bill("b7", "Rent", 980, 19),
    ],
    goals: [
      { id: "g1", name: "Lisbon trip", target: c(900), saved: c(540), perPayday: c(100) },
      { id: "g2", name: "New laptop", target: c(1400), saved: c(420), perPayday: c(60) },
      { id: "g3", name: "Rainy day", target: c(600), saved: c(510), perPayday: c(40) },
    ],
    debts: [
      { id: "d1", name: "Credit card", balance: c(1240), apr: 19, perPayday: c(90) },
      { id: "d2", name: "Car loan", balance: c(3600), apr: 6, perPayday: c(120) },
      { id: "d3", name: "Sofa", balance: c(240), apr: 0, perPayday: c(40) },
    ],
    budgets: [
      { category: "Food", limit: c(420) },
      { category: "Fun", limit: c(150) },
      { category: "Transport", limit: c(140) },
      { category: "Home", limit: c(190) },
      { category: "Gifts", limit: c(100) },
      { category: "Clothes", limit: c(120) },
    ],
    transactions: [
      tx("t1", 0, "Weekly groceries", "Food", 239),
      tx("t2", -1, "Cinema for two", "Fun", 68),
      tx("t3", -2, "Train pass", "Transport", 67),
      tx("t4", -3, "Desk lamp", "Home", 54),
      tx("t5", -4, "Scarf for Ana", "Gifts", 80),
      tx("t6", -6, "Winter socks", "Clothes", 18),
    ],
  };
}

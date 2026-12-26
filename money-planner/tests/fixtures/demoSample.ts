// TEST FIXTURE. A frozen copy of the sample data that reproduces the reference demo's numbers
// ($594 safe to spend, about $42 a day, $1,044 lowest balance, $526 of $1,120 budgeted spend), with five months of history.
// Tests use this, not the app's own sample (src/lib/seed/sample.ts), so the app's sample data can be replaced with
// original data without touching the tests. The names and figures here are for tests only and must never be shipped in the app.
import { addDays, addMonthsClamped } from "../../src/lib/engine/dates";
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
  // Five earlier months so Reports has something to show. They all fall before the current pay period, so
  // they never change safe-to-spend, the budgets or the balance chart.
  const startedOn = `${addMonthsClamped(today, -5).slice(0, 7)}-01`;
  const spend = [[1180, 410, 88, 142, 260], [1090, 372, 120, 96, 0], [1235, 445, 64, 180, 90], [1010, 358, 70, 125, 0], [1150, 399, 150, 110, 75]];
  const past: Transaction[] = [];
  const pastBills: Bill[] = [];
  for (let m = 1; m <= 5; m++) {
    const base = addMonthsClamped(today, -m);
    const dayOf = (d: number) => `${base.slice(0, 7)}-${String(d).padStart(2, "0")}`;
    const [, food, fun, transport, gifts] = spend[m - 1];
    const row = (k: string, d: number, name: string, category: string, dollars: number) => dollars > 0 ? past.push({ id: `h${m}${k}`, date: dayOf(d), name, category, amount: { minor: c(dollars), currency: "USD" }, homeMinor: c(dollars) }) : 0;
    row("a", 6, "Groceries", "Food", food); row("b", 14, "Dinner out", "Fun", fun); row("c", 18, "Fuel and fares", "Transport", transport); row("d", 22, "Presents", "Gifts", gifts);
    pastBills.push({ id: `hb${m}`, name: "Rent", amount: c(980), dueDate: dayOf(1), recurring: false, paidOn: [dayOf(1)] });
    pastBills.push({ id: `hc${m}`, name: "Other bills", amount: c(250), dueDate: dayOf(3), recurring: false, paidOn: [dayOf(3)] });
  }
  // keep history strictly before the current pay period (it starts one month before the next payday)
  const periodStart = addMonthsClamped(at(14), -1);
  const before = <T extends { date?: string; dueDate?: string }>(xs: T[]) => xs.filter((x) => (x.date ?? x.dueDate ?? "") < periodStart);
  return {
    homeCurrency: "USD",
    displayCurrency: "USD",
    bank: c(1294),
    pay: { anchor: at(14), frequency: "monthly", income: c(3000) },
    lastRollover: today,
    startedOn,
    bills: [
      bill("b1", "Phone", 28, 2),
      bill("b2", "Music", 11, 3),
      bill("b3", "Electricity", 64, 6),
      bill("b4", "Internet", 40, 9),
      bill("b5", "Gym", 32, 12),
      bill("b6", "Insurance", 75, 13),
      bill("b7", "Rent", 980, 19),
      ...before(pastBills),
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
      ...before(past),
    ].sort((x, y) => y.date.localeCompare(x.date)), // newest first, as the app keeps it
  };
}

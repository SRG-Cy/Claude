import { addDays, addMonthsClamped } from "../engine/dates";
import type { Bill, PlannerState, Transaction } from "../engine/types";

export const SAMPLE_TODAY = "2026-12-24";

const c = (dollars: number) => Math.round(dollars * 100);

/**
 * Example data for "Try it with sample data", in USD. Every date is relative to `today`, so it is always current:
 * payday in 11 days, $880 to spend until then, exactly $80 a day. All names and figures are invented.
 */
export function sampleState(today: string = SAMPLE_TODAY): PlannerState {
  const at = (n: number) => addDays(today, n);
  const bill = (id: string, name: string, dollars: number, off: number): Bill => ({
    id, name, amount: c(dollars), dueDate: at(off), recurring: true, paidOn: [],
  });
  const tx = (id: string, off: number, name: string, category: string, dollars: number): Transaction => ({
    id, date: at(off), name, category, amount: { minor: c(dollars), currency: "USD" }, homeMinor: c(dollars),
  });
  // Five earlier months so Reports has something to show. They all fall before the current pay period, so
  // they never change the daily number, the budgets or the balance chart.
  const startedOn = `${addMonthsClamped(today, -5).slice(0, 7)}-01`;
  // [month back, food, fun, transport, gifts]
  const spend = [[1, 352, 96, 118, 55], [2, 331, 84, 109, 0], [3, 389, 131, 124, 70], [4, 318, 72, 98, 0], [5, 366, 108, 112, 45]];
  const past: Transaction[] = [];
  const pastBills: Bill[] = [];
  for (const [m, food, fun, transport, gifts] of spend) {
    const base = addMonthsClamped(today, -m);
    const dayOf = (d: number) => `${base.slice(0, 7)}-${String(d).padStart(2, "0")}`;
    const row = (k: string, d: number, name: string, category: string, dollars: number) => dollars > 0 ? past.push({ id: `h${m}${k}`, date: dayOf(d), name, category, amount: { minor: c(dollars), currency: "USD" }, homeMinor: c(dollars) }) : 0;
    row("a", 5, "Supermarket", "Food", food); row("b", 13, "Weekend out", "Fun", fun); row("c", 17, "Fuel and bus", "Transport", transport); row("d", 23, "Gifts", "Gifts", gifts);
    pastBills.push({ id: `hb${m}`, name: "Rent", amount: c(900), dueDate: dayOf(1), recurring: false, paidOn: [dayOf(1)] });
    pastBills.push({ id: `hc${m}`, name: "Other bills", amount: c(210), dueDate: dayOf(3), recurring: false, paidOn: [dayOf(3)] });
  }
  // keep history strictly before the current pay period (it starts one month before the next payday)
  const periodStart = addMonthsClamped(at(11), -1);
  const before = <T extends { date?: string; dueDate?: string }>(xs: T[]) => xs.filter((x) => (x.date ?? x.dueDate ?? "") < periodStart);
  return {
    homeCurrency: "USD",
    displayCurrency: "USD",
    bank: c(1470),
    pay: { anchor: at(11), frequency: "monthly", income: c(2800) },
    lastRollover: today,
    startedOn,
    bills: [
      bill("b1", "Mobile plan", 32, 1),
      bill("b2", "Streaming", 13, 4),
      bill("b3", "Power", 71, 7),
      bill("b4", "Broadband", 45, 8),
      bill("b5", "Fitness club", 29, 10),
      bill("b6", "Car insurance", 64, 12),
      bill("b7", "Rent", 900, 13),
      ...before(pastBills),
    ],
    goals: [
      { id: "g1", name: "Beach holiday", target: c(1200), saved: c(480), perPayday: c(80) },
      { id: "g2", name: "New bike", target: c(650), saved: c(390), perPayday: c(50) },
      { id: "g3", name: "Safety net", target: c(1000), saved: c(760), perPayday: c(40) },
    ],
    debts: [
      { id: "d1", name: "Store card", balance: c(860), apr: 22, perPayday: c(70) },
      { id: "d2", name: "Student loan", balance: c(5400), apr: 4.5, perPayday: c(110) },
      { id: "d3", name: "Dental plan", balance: c(300), apr: 0, perPayday: c(50) },
    ],
    budgets: [
      { category: "Food", limit: c(380) },
      { category: "Fun", limit: c(120) },
      { category: "Transport", limit: c(130) },
      { category: "Home", limit: c(160) },
      { category: "Gifts", limit: c(80) },
      { category: "Clothes", limit: c(110) },
    ],
    transactions: [
      tx("t1", 0, "Supermarket shop", "Food", 142),
      tx("t2", -1, "Concert tickets", "Fun", 55),
      tx("t3", -2, "Bus top-up", "Transport", 40),
      tx("t4", -3, "Light bulbs", "Home", 23),
      tx("t5", -4, "Birthday gift", "Gifts", 37),
      tx("t6", -6, "Rain jacket", "Clothes", 59),
      ...before(past),
    ].sort((x, y) => y.date.localeCompare(x.date)), // newest first, as the app keeps it
  };
}

import type { Bill, PlannerState, Transaction } from "../engine/types";

export const SAMPLE_TODAY = "2026-12-24";

const c = (dollars: number) => Math.round(dollars * 100);

const bill = (id: string, name: string, dollars: number, dueDate: string): Bill => ({
  id, name, amount: c(dollars), dueDate, recurring: true, paidOn: [],
});

const tx = (id: string, date: string, name: string, category: string, dollars: number): Transaction => ({
  id, date, name, category, amount: { minor: c(dollars), currency: "USD" }, homeMinor: c(dollars),
});

/** Mirrors the reference demo, in USD: $594 safe to spend, about $42 a day. */
export function sampleState(): PlannerState {
  return {
    homeCurrency: "USD",
    displayCurrency: "USD",
    bank: c(1294),
    pay: { anchor: "2027-01-07", frequency: "monthly", income: c(3000) },
    bills: [
      bill("b1", "Phone", 28, "2026-12-26"),
      bill("b2", "Music", 11, "2026-12-27"),
      bill("b3", "Electricity", 64, "2026-12-30"),
      bill("b4", "Internet", 40, "2027-01-02"),
      bill("b5", "Gym", 32, "2027-01-05"),
      bill("b6", "Insurance", 75, "2027-01-06"),
      bill("b7", "Rent", 980, "2027-01-12"),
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
      tx("t1", "2026-12-24", "Weekly groceries", "Food", 239),
      tx("t2", "2026-12-23", "Cinema for two", "Fun", 68),
      tx("t3", "2026-12-22", "Train pass", "Transport", 67),
      tx("t4", "2026-12-21", "Desk lamp", "Home", 54),
      tx("t5", "2026-12-20", "Scarf for Ana", "Gifts", 80),
      tx("t6", "2026-12-18", "Winter socks", "Clothes", 18),
    ],
  };
}

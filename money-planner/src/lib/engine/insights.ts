import { addDays, addMonthsClamped, paydaysAfter } from "./dates";
import { billOccurrences, debtPayoff, goalPaydays, periodsPerYear, type DebtPlan } from "./planner";
import type { Debt, Goal, ISODate, PlannerState } from "./types";

/* ---------- debts ---------- */

export interface DebtLine {
  debt: Debt;
  /** Paydays until the balance reaches zero. null = never (the payment does not cover the interest). */
  paydays: number | null;
  payoffDate: ISODate | null;
  /** Why there is no payoff date: the payment does not even cover the interest, or it would take over 100 years. */
  never: "interest" | "too-long" | null;
  /** Total interest still to be paid at the current payment. */
  interest: number;
}

/** The date of the n-th payday from today (n = 0 means today). */
export function paydayNumber(s: PlannerState, today: ISODate, n: number): ISODate {
  return n <= 0 ? today : paydaysAfter(s.pay, today, n)[n - 1];
}

export function debtLines(s: PlannerState, today: ISODate): DebtLine[] {
  const ppy = periodsPerYear(s.pay.frequency);
  return s.debts.map((debt) => {
    const plan = debtPayoff(debt, ppy);
    const n = plan.paydays;
    const payoffDate = n === null ? null : paydayNumber(s, today, n);
    const never = n !== null ? null : debt.apr > 0 && debt.perPayday <= debt.balance * (debt.apr / 100 / ppy) ? "interest" : "too-long";
    return { debt, paydays: n, payoffDate, never, interest: plan.interest };
  });
}

/** The debt to put spare money on first: highest interest rate (it costs the most), then the smaller balance. */
export function debtFirst(debts: Debt[]): Debt | null {
  const open = debts.filter((d) => d.balance > 0);
  if (open.length === 0) return null;
  return [...open].sort((a, b) => b.apr - a.apr || a.balance - b.balance || a.id.localeCompare(b.id))[0];
}

export interface WhatIf {
  base: DebtPlan;
  alt: DebtPlan;
  /** Paydays sooner debt-free. null when either plan never pays off. */
  paydaysSooner: number | null;
  /** Interest avoided. null when the current plan never pays off (its interest has no end). */
  interestSaved: number | null;
}

/** What paying `extra` more each payday would do to one debt. */
export function debtWhatIf(d: Debt, extra: number, ppy = 12): WhatIf {
  const base = debtPayoff(d, ppy);
  const alt = debtPayoff({ ...d, perPayday: d.perPayday + Math.max(0, extra) }, ppy);
  return {
    base, alt,
    paydaysSooner: base.paydays !== null && alt.paydays !== null ? base.paydays - alt.paydays : null,
    interestSaved: base.paydays !== null ? base.interest - alt.interest : null,
  };
}

/* ---------- goals ---------- */

/** Paydays sooner a goal is reached if `extra` more is saved each payday. null when either never gets there. */
export function goalWhatIf(g: Goal, extra: number): { base: number | null; alt: number | null; sooner: number | null } {
  const base = goalPaydays(g);
  const alt = goalPaydays({ ...g, perPayday: g.perPayday + Math.max(0, extra) });
  return { base, alt, sooner: base !== null && alt !== null ? base - alt : null };
}

/* ---------- reports ---------- */

export interface MonthRow {
  month: string; // YYYY-MM
  income: number;
  bills: number;
  spending: number;
  /** Pay left after bills and spending, before goals and debt payments. Can be negative. */
  kept: number;
  /** kept / income, or null when no pay arrived that month. */
  share: number | null;
}

const monthStart = (m: string) => `${m}-01`;
const monthEnd = (m: string) => addDays(addMonthsClamped(monthStart(m), 1), -1);

/** The first day the data covers: startedOn, else the earliest dated record, else the last payday processed. */
export function trackingStart(s: PlannerState): ISODate {
  if (s.startedOn) return s.startedOn;
  const dates = [...s.transactions.map((t) => t.date), ...s.bills.flatMap((b) => b.paidOn)];
  return dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : s.lastRollover;
}

/** The most recent `months` calendar months (never before tracking began), oldest first, ending with the current month. */
export function monthlyReport(s: PlannerState, today: ISODate, months = 6): MonthRow[] {
  const startDay = trackingStart(s);
  const current = today.slice(0, 7);
  const list: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonthsClamped(monthStart(current), -i).slice(0, 7);
    if (monthEnd(m) >= startDay) list.push(m);
  }
  if (list.length === 0) return [];
  const rangeFrom = startDay > monthStart(list[0]) ? startDay : monthStart(list[0]);
  const paydays = paydaysAfter(s.pay, addDays(rangeFrom, -1), 400).filter((d) => d <= today);
  return list.map((m) => {
    const from = monthStart(m), to = monthEnd(m);
    const income = paydays.filter((d) => d >= from && d <= to).length * s.pay.income;
    const bills = s.bills.reduce((n, b) => n + billOccurrences(b, from, to).filter((o) => o.paid && o.date <= today).length * b.amount, 0);
    const spending = s.transactions.filter((t) => t.date >= from && t.date <= to && t.date <= today).reduce((n, t) => n + t.homeMinor, 0);
    const kept = income - bills - spending;
    return { month: m, income, bills, spending, kept, share: income > 0 ? kept / income : null };
  });
}

export type Rating = "Strong" | "Okay" | "Thin" | "Overspent" | "No pay yet";
export function rating(share: number | null): Rating {
  if (share === null) return "No pay yet";
  return share >= 0.2 ? "Strong" : share >= 0.1 ? "Okay" : share >= 0 ? "Thin" : "Overspent";
}

/** Spending in one month by budget, biggest first, plus the bills paid in it. */
export function monthBreakdown(s: PlannerState, month: string, today: ISODate): { categories: { category: string; total: number }[]; bills: number } {
  const from = monthStart(month), to = monthEnd(month);
  const sums = new Map<string, number>();
  for (const t of s.transactions) if (t.date >= from && t.date <= to && t.date <= today) sums.set(t.category, (sums.get(t.category) ?? 0) + t.homeMinor);
  const bills = s.bills.reduce((n, b) => n + billOccurrences(b, from, to).filter((o) => o.paid && o.date <= today).length * b.amount, 0);
  return { categories: [...sums.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total || a.category.localeCompare(b.category)), bills };
}

/** What you hold (bank if positive, plus goal savings) against what you owe (debts, plus an overdrawn bank). */
export function netWorth(s: PlannerState): { own: number; owe: number; net: number } {
  const own = Math.max(0, s.bank) + s.goals.reduce((n, g) => n + g.saved, 0);
  const owe = s.debts.reduce((n, d) => n + Math.max(0, d.balance), 0) + Math.max(0, -s.bank);
  return { own, owe, net: own - owe };
}

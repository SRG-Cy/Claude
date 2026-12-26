import { addDays, daysBetween, addMonthsClamped, nextPayday, paydaysAfter, periodStart, parseISO } from "./dates";
import type { Bill, Budget, Debt, Goal, ISODate, PlannerState } from "./types";

export interface BillOccurrence {
  bill: Bill;
  date: ISODate;
  paid: boolean;
}

/** Occurrences of one bill with from <= date <= to. */
export function billOccurrences(bill: Bill, from: ISODate, to: ISODate): BillOccurrence[] {
  const out: BillOccurrence[] = [];
  const push = (date: ISODate) => out.push({ bill, date, paid: bill.paidOn.includes(date) });
  if (!bill.recurring) {
    if (bill.dueDate >= from && bill.dueDate <= to) push(bill.dueDate);
    return out;
  }
  const anchorDay = parseISO(bill.dueDate).getUTCDate();
  for (let k = 0; k < 600; k++) {
    const d = addMonthsClamped(bill.dueDate, k, anchorDay);
    if (d > to) break;
    if (d >= from) push(d);
  }
  return out;
}

export function billsBetween(bills: Bill[], from: ISODate, to: ISODate): BillOccurrence[] {
  return bills
    .flatMap((b) => billOccurrences(b, from, to))
    .sort((a, b) => a.date.localeCompare(b.date) || a.bill.name.localeCompare(b.bill.name));
}

export interface Overview {
  today: ISODate;
  payday: ISODate;
  daysLeft: number;
  bank: number;
  billsDue: number;
  /** Part of `billsDue` that is already past its date and still unpaid. */
  overdue: number;
  goalsHold: number;
  debtsHold: number;
  safeToSpend: number;
  perDay: number;
  status: "on_track" | "tight" | "over";
}

/**
 * safe = bank - unpaid bills due before payday - goal contributions - debt payments.
 * Bills are due strictly BEFORE payday; a bill dated on payday is paid from the new pay.
 */
export function overview(s: PlannerState, today: ISODate): Overview {
  const payday = nextPayday(s.pay, today);
  const daysLeft = Math.max(1, daysBetween(today, payday));
  // Unpaid bills from the start of this pay period count, including ones whose date has already passed.
  const unpaid = billsBetween(s.bills, periodStart(s.pay, today), addDays(payday, -1)).filter((o) => !o.paid);
  const billsDue = unpaid.reduce((t, o) => t + o.bill.amount, 0);
  const overdue = unpaid.filter((o) => o.date < today).reduce((t, o) => t + o.bill.amount, 0);
  const goalsHold = s.goals.reduce((t, g) => t + Math.min(g.perPayday, Math.max(0, g.target - g.saved)), 0);
  const debtsHold = s.debts.reduce((t, d) => t + Math.min(d.perPayday, d.balance), 0);
  const safeToSpend = s.bank - billsDue - goalsHold - debtsHold;
  const perDay = Math.floor(safeToSpend / daysLeft);
  return {
    today, payday, daysLeft, bank: s.bank, billsDue, overdue, goalsHold, debtsHold, safeToSpend, perDay,
    status: paceStatus(s, today, payday, safeToSpend),
  };
}

export function paceStatus(s: PlannerState, today: ISODate, payday: ISODate, safe: number): Overview["status"] {
  if (safe < 0) return "over";
  const start = periodStart(s.pay, today);
  const len = Math.max(1, daysBetween(start, payday));
  const timeFrac = Math.min(1, Math.max(0, daysBetween(start, today) / len));
  const used = budgetUsage(s, start, today).used;
  const total = s.budgets.reduce((t, b) => t + b.limit, 0);
  if (total === 0) return "on_track";
  return used / total > timeFrac ? "tight" : "on_track";
}

export interface CategoryUsage {
  category: string;
  limit: number;
  spent: number;
  left: number;
  pct: number;
}

export function budgetUsage(s: PlannerState, from: ISODate, to: ISODate): { used: number; categories: CategoryUsage[] } {
  const inPeriod = s.transactions.filter((t) => t.date >= from && t.date <= to);
  const categories = s.budgets.map((b: Budget) => {
    const spent = inPeriod.filter((t) => t.category === b.category).reduce((n, t) => n + t.homeMinor, 0);
    return { category: b.category, limit: b.limit, spent, left: b.limit - spent, pct: b.limit ? Math.round((spent / b.limit) * 100) : 0 };
  });
  return { used: categories.reduce((n, c) => n + c.spent, 0), categories };
}

export interface ProjectionPoint { date: ISODate; balance: number }

/** Day-by-day bank balance from today to payday (inclusive). Unpaid bills leave on their date; payday adds income. */
export function projectBalance(s: PlannerState, today: ISODate): { points: ProjectionPoint[]; lowest: ProjectionPoint } {
  const payday = nextPayday(s.pay, today);
  // Overdue unpaid bills leave the account today.
  const occ = billsBetween(s.bills, periodStart(s.pay, today), payday)
    .filter((o) => !o.paid)
    .map((o) => (o.date < today ? { ...o, date: today } : o));
  const points: ProjectionPoint[] = [];
  let bal = s.bank;
  for (let d = today; d <= payday; d = addDays(d, 1)) {
    bal -= occ.filter((o) => o.date === d).reduce((n, o) => n + o.bill.amount, 0);
    if (d === payday) bal += s.pay.income;
    points.push({ date: d, balance: bal });
  }
  const lowest = points.reduce((m, p) => (p.balance < m.balance ? p : m), points[0]);
  return { points, lowest };
}

/** Paydays until a goal is full at its current contribution; null if it never will be. */
export function goalPaydays(g: Goal): number | null {
  const need = Math.max(0, g.target - g.saved);
  if (need === 0) return 0;
  return g.perPayday > 0 ? Math.ceil(need / g.perPayday) : null;
}

export function goalReadyDate(g: Goal, s: PlannerState, today: ISODate): ISODate | null {
  const n = goalPaydays(g);
  if (n === null) return null;
  return n === 0 ? today : paydaysAfter(s.pay, today, n)[n - 1];
}

export interface DebtPlan { paydays: number | null; interest: number }

/** Simulate paying `perPayday` each payday. Interest accrues once per period at apr/periods-per-year. */
export function debtPayoff(d: Debt, periodsPerYear = 12): DebtPlan {
  let bal = d.balance;
  let interest = 0;
  const rate = d.apr / 100 / periodsPerYear;
  for (let n = 1; n <= 1200; n++) {
    if (bal <= 0) return { paydays: n - 1, interest: Math.round(interest) };
    const i = bal * rate;
    if (d.perPayday <= i && rate > 0) return { paydays: null, interest: Math.round(interest) }; // never pays off
    interest += i;
    bal = bal + i - d.perPayday;
    if (bal <= 0) return { paydays: n, interest: Math.round(interest) };
  }
  return { paydays: null, interest: Math.round(interest) };
}

export function periodsPerYear(f: PlannerState["pay"]["frequency"]): number {
  return f === "monthly" ? 12 : f === "biweekly" ? 26 : 52;
}

/**
 * Process every payday in (lastRollover, today]: income arrives, each goal and debt gets its contribution
 * from the bank. Safe to call on every app start; does nothing if no payday has passed. Capped so an app
 * left closed for years cannot freeze the page.
 */
export function rollover(s: PlannerState, today: ISODate): PlannerState {
  if (s.lastRollover >= today) return s;
  const ppy = periodsPerYear(s.pay.frequency);
  const due: ISODate[] = [];
  for (const d of paydaysAfter(s.pay, s.lastRollover, 240)) {
    if (d > today) break;
    due.push(d);
  }
  let bank = s.bank;
  let goals = s.goals;
  let debts = s.debts;
  for (let i = 0; i < due.length; i++) {
    bank += s.pay.income;
    goals = goals.map((g) => {
      const c = Math.min(g.perPayday, Math.max(0, g.target - g.saved));
      bank -= c;
      return { ...g, saved: g.saved + c };
    });
    debts = debts.map((d) => {
      const interest = Math.round((d.balance * d.apr) / 100 / ppy);
      const pay = Math.min(d.perPayday, d.balance + interest);
      bank -= pay;
      return { ...d, balance: d.balance + interest - pay };
    });
  }
  return { ...s, bank, goals, debts, lastRollover: today };
}

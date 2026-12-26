import { addDays, daysBetween, periodStart } from "./dates";
import { billsBetween } from "./planner";
import type { ISODate, PlannerState } from "./types";

export type ReminderKind = "soon" | "today" | "overdue";

export interface Reminder {
  /** One bill on one date; stable, so "already told you" can be remembered. */
  key: string;
  billId: string;
  name: string;
  /** Home-currency minor units. */
  amount: number;
  date: ISODate;
  kind: ReminderKind;
  /** Whole days from today: negative when overdue, 0 today. */
  daysAway: number;
}

export const MAX_DAYS_BEFORE = 14;
const RANK: Record<ReminderKind, number> = { soon: 0, today: 1, overdue: 2 };

/**
 * Unpaid bills that are overdue, due today, or due within `daysBefore` days. "Overdue" looks back to the start of the
 * current pay period, the same window the safe-to-spend number uses, so the two never disagree about what is owed.
 */
export function dueReminders(s: PlannerState, today: ISODate, daysBefore: number): Reminder[] {
  const ahead = Number.isFinite(daysBefore) ? Math.min(MAX_DAYS_BEFORE, Math.max(0, Math.floor(daysBefore))) : 0;
  return billsBetween(s.bills, periodStart(s.pay, today), addDays(today, ahead))
    .filter((o) => !o.paid)
    .map((o) => {
      const daysAway = daysBetween(today, o.date);
      return { key: `${o.bill.id}:${o.date}`, billId: o.bill.id, name: o.bill.name, amount: o.bill.amount, date: o.date, kind: (daysAway < 0 ? "overdue" : daysAway === 0 ? "today" : "soon") as ReminderKind, daysAway };
    });
}

/** What was last announced for each bill occurrence. */
export type Notified = Record<string, ReminderKind>;

/**
 * Reminders worth a notification now: ones never announced, and ones that have got more urgent since (soon -> today ->
 * overdue). The same thing is never announced twice, however often the app is opened.
 */
export function pendingNotifications(reminders: Reminder[], notified: Notified): Reminder[] {
  return reminders.filter((r) => {
    const seen = notified[r.key];
    return seen === undefined || RANK[r.kind] > RANK[seen];
  });
}

/** The record after announcing `sent`, with entries for dates long past dropped so it cannot grow forever. */
export function markNotified(notified: Notified, sent: Reminder[], today: ISODate): Notified {
  const next: Notified = {};
  for (const [k, v] of Object.entries(notified)) {
    const date = k.slice(k.lastIndexOf(":") + 1);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && daysBetween(date, today) <= 60) next[k] = v;
  }
  for (const r of sent) next[r.key] = r.kind;
  return next;
}

/** "Phone is due today", "Music is due tomorrow", "Gym was due 3 days ago". */
export function reminderText(r: Reminder): string {
  if (r.kind === "today") return `${r.name} is due today`;
  if (r.kind === "overdue") return r.daysAway === -1 ? `${r.name} was due yesterday` : `${r.name} was due ${-r.daysAway} days ago`;
  return r.daysAway === 1 ? `${r.name} is due tomorrow` : `${r.name} is due in ${r.daysAway} days`;
}

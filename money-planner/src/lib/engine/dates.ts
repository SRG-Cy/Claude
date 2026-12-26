import type { Frequency, ISODate, PaySchedule } from "./types";

const DAY = 86_400_000;

export function parseISO(d: ISODate): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function toISO(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  return toISO(new Date(parseISO(d).getTime() + n * DAY));
}

export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / DAY);
}

export function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/** `n` months after `d`, keeping `anchorDay` where the month is long enough, else the last day. */
export function addMonthsClamped(d: ISODate, n: number, anchorDay?: number): ISODate {
  const dt = parseISO(d);
  const day = anchorDay ?? dt.getUTCDate();
  const total = dt.getUTCFullYear() * 12 + dt.getUTCMonth() + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  return toISO(new Date(Date.UTC(y, m, Math.min(day, daysInMonth(y, m)))));
}

const STEP: Record<Exclude<Frequency, "monthly">, number> = { weekly: 7, biweekly: 14 };

/** Every payday in (after, upTo], in order. "after" is exclusive: a payday that is today is already received. */
export function paydaysAfter(s: PaySchedule, after: ISODate, count: number): ISODate[] {
  const out: ISODate[] = [];
  if (s.frequency === "monthly") {
    const anchorDay = parseISO(s.anchor).getUTCDate();
    let k = Math.floor(daysBetween(s.anchor, after) / 31) - 1; // start near, then walk
    while (out.length < count) {
      const d = addMonthsClamped(s.anchor, k, anchorDay);
      if (d > after) out.push(d);
      k++;
    }
    return out;
  }
  const step = STEP[s.frequency];
  let k = Math.floor(daysBetween(s.anchor, after) / step);
  for (;;) {
    const d = addDays(s.anchor, k * step);
    if (d > after) {
      out.push(d);
      if (out.length >= count) return out;
    }
    k++;
  }
}

export function nextPayday(s: PaySchedule, today: ISODate): ISODate {
  return paydaysAfter(s, today, 1)[0];
}

/** Start of the pay period that contains `today` (the previous payday). */
export function periodStart(s: PaySchedule, today: ISODate): ISODate {
  const next = nextPayday(s, today);
  if (s.frequency === "monthly") return addMonthsClamped(next, -1, parseISO(s.anchor).getUTCDate());
  return addDays(next, -STEP[s.frequency]);
}

import { addDays, addMonthsClamped, paydaysAfter, periodStart, nextPayday, daysBetween } from "../src/lib/engine/dates";
import { billOccurrences } from "../src/lib/engine/planner";

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const base = "2020-01-01";
const date = () => addDays(base, int(0, 365 * 12)); // 2020..2032 incl. leap years
const cases: unknown[] = [];
for (let i = 0; i < 4000; i++) {
  const frequency = (["weekly", "biweekly", "monthly", "monthly", "monthly"] as const)[int(0, 4)];
  // bias toward month-end anchors, the risky ones
  const anchor = rnd() < 0.4 ? addMonthsClamped(date(), 0, 31) : date();
  const after = date();
  const s = { anchor, frequency, income: 0 };
  const pd = paydaysAfter(s, after, 5);
  const bill = { id: "b", name: "b", amount: 1, dueDate: date(), recurring: true, paidOn: [] as string[] };
  const to = addDays(after, int(0, 400));
  cases.push({ anchor, frequency, after, paydays: pd, next: nextPayday(s, after), start: periodStart(s, after),
    addMonths: [anchor, int(-30, 30), addMonthsClamped(anchor, 0)], billDue: bill.dueDate, billFrom: after, billTo: to,
    billDates: billOccurrences(bill, after, to).map((o) => o.date), dd: [after, to, daysBetween(after, to)] });
}
console.log(JSON.stringify(cases));

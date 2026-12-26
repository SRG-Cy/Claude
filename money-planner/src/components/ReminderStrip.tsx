"use client";
import Link from "next/link";
import { dueReminders, reminderText } from "../lib/engine/reminders";
import { useApp } from "../lib/store/AppProvider";
import { useReminderPrefs } from "../lib/store/useReminderPrefs";
import { Card } from "./ui";

/** Bills that are overdue, due today or due soon, at the top of the Overview. Hidden when there are none or it is turned off. */
export default function ReminderStrip() {
  const { state, today, fmt } = useApp();
  const { enabled, daysBefore } = useReminderPrefs();
  const due = enabled ? dueReminders(state, today, daysBefore) : [];
  if (!due.length) return null;
  const late = due.some((r) => r.kind === "overdue");
  return (
    <Card title="Bills needing attention" className="md:col-span-2" action={<Link href="/bills" className="link text-sm underline">Go to bills</Link>}>
      <ul aria-label="Bill reminders" className="space-y-1.5">
        {due.map((r) => (
          <li key={r.key} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className={r.kind === "overdue" ? "font-semibold text-red-700 dark:text-red-300" : r.kind === "today" ? "font-semibold" : ""}>{reminderText(r)}</span>
            <span className="tabular-nums text-zinc-600 dark:text-zinc-400">{fmt(r.amount)}</span>
          </li>
        ))}
      </ul>
      {late && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Overdue bills are already held back from your safe-to-spend number.</p>}
    </Card>
  );
}

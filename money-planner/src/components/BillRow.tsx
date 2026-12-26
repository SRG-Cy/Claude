"use client";
import { useApp } from "../lib/store/AppProvider";
import type { BillOccurrence } from "../lib/engine/planner";
import { Btn, fmtDate } from "./ui";

export default function BillRow({ o, today, withRemove }: { o: BillOccurrence; today: string; withRemove?: boolean }) {
  const { fmt, dispatch } = useApp();
  const late = !o.paid && o.date < today;
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <div>
        <p className="font-medium">{o.bill.name}{o.bill.recurring ? "" : " (once)"}</p>
        <p className={`text-sm ${late ? "text-red-700 dark:text-red-300" : "text-zinc-600 dark:text-zinc-400"}`}>
          {o.paid ? `Paid · was due ${fmtDate(o.date)}` : late ? `Overdue since ${fmtDate(o.date)}` : o.date === today ? "Today" : fmtDate(o.date)}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <span className="tabular-nums">{fmt(o.bill.amount)}</span>
        <Btn variant="ghost" aria-label={o.paid ? `Undo, ${o.bill.name} paid` : `Mark paid, ${o.bill.name}`}
          onClick={() => dispatch({ type: "setBillPaid", id: o.bill.id, date: o.date, paid: !o.paid })}>{o.paid ? "Undo" : "Mark paid"}</Btn>
        {withRemove && <Btn variant="danger" aria-label={`Delete ${o.bill.name}`} onClick={() => dispatch({ type: "removeBill", id: o.bill.id })}>Delete</Btn>}
      </div>
    </li>
  );
}

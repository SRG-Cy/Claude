"use client";
import { useApp } from "../lib/store/AppProvider";
import type { BillOccurrence } from "../lib/engine/planner";
import { Btn, fmtDate } from "./ui";

export default function BillRow({ o, today, withRemove }: { o: BillOccurrence; today: string; withRemove?: boolean }) {
  const { fmt, dispatch } = useApp();
  const late = !o.paid && o.date < today;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
      <div className="min-w-0 max-w-full">
        <p className="font-medium break-words [overflow-wrap:anywhere]">{o.bill.name}{o.bill.recurring ? "" : " (once)"}</p>
        <p className={`text-sm ${late ? "text-red-700 dark:text-red-300" : "text-zinc-600 dark:text-zinc-400"}`}>
          {o.paid ? `Paid · was due ${fmtDate(o.date)}` : late ? `Overdue since ${fmtDate(o.date)}` : o.date === today ? "Today" : fmtDate(o.date)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular-nums">{fmt(o.bill.amount)}</span>
        <Btn variant="ghost" once aria-label={o.paid ? `Undo, ${o.bill.name} paid` : `Mark paid, ${o.bill.name}`}
          onClick={() => dispatch({ type: "setBillPaid", id: o.bill.id, date: o.date, paid: !o.paid })}>{o.paid ? "Undo" : "Mark paid"}</Btn>
        {withRemove && <Btn variant="danger" aria-label={`Delete ${o.bill.name}`} onClick={() => dispatch({ type: "removeBill", id: o.bill.id })}>Delete</Btn>}
      </div>
    </li>
  );
}

"use client";
import { useState } from "react";
import BillRow from "@/components/BillRow";
import { Btn, Card, Field, inputCls, fmtDate, uid } from "@/components/ui";
import { addDays, paydaysAfter, periodStart } from "@/lib/engine/dates";
import { billsBetween, overview, projectBalance } from "@/lib/engine/planner";
import { checkAmount, checkDate, checkName } from "@/lib/engine/validate";
import { useApp } from "@/lib/store/AppProvider";

export default function Bills() {
  const { state: s, today, fmt, dispatch, toHome } = useApp();
  const [name, setName] = useState(""); const [amount, setAmount] = useState(""); const [date, setDate] = useState(addDays(today, 7));
  const [repeat, setRepeat] = useState(true); const [paid, setPaid] = useState(true);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const o = overview(s, today);
  const { lowest } = projectBalance(s, today);
  const start = periodStart(s.pay, today);
  const [, nextNext] = paydaysAfter(s.pay, today, 2); // show this period and the next one, not months of repeats
  const occ = billsBetween(s.bills, start, addDays(nextNext, -1));
  const overdue = occ.filter((x) => !x.paid && x.date < today);
  const before = occ.filter((x) => !x.paid && x.date >= today && x.date < o.payday);
  const after = occ.filter((x) => !x.paid && x.date >= o.payday);
  const done = occ.filter((x) => x.paid && x.date >= start && x.date < o.payday);
  const past = date < today;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const n = checkName(name), a = checkAmount(amount, "amount"), d = checkDate(date);
    const home = a.ok ? toHome(a.value) : null;
    const e2: Record<string, string> = {};
    if (!n.ok) e2.name = n.error;
    if (!a.ok) e2.amount = a.error; else if (home === null) e2.amount = "Exchange rates are unavailable, so I cannot convert that yet.";
    if (!d.ok) e2.date = d.error;
    setErrs(e2);
    if (Object.keys(e2).length || !n.ok || !d.ok || home === null) return;
    dispatch({ type: "addBill", bill: { id: uid(), name: n.value, amount: home, dueDate: d.value, recurring: repeat }, alreadyPaid: past && paid });
    setName(""); setAmount("");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-3xl font-semibold">{o.billsDue === 0 ? "No bills left before payday." : `${fmt(o.billsDue, { compact: true })} of bills left. ${lowest.balance >= 0 ? "Your balance covers them." : `You are short by ${fmt(-lowest.balance, { compact: true })}.`}`}</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Lowest balance before payday: {fmt(lowest.balance, { compact: true })} on {fmtDate(lowest.date)}. Payday adds {fmt(s.pay.income, { compact: true })} on {fmtDate(o.payday)}.</p>

      <Card title="Add a bill">
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-3" noValidate>
          <Field label="Bill name" error={errs.name}><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Water" maxLength={40} /></Field>
          <Field label={`Amount (${s.displayCurrency})`} error={errs.amount}><input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="36" /></Field>
          <Field label="Due date" error={errs.date}><input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repeat every month</label>
          {past && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Already paid</label>}
          <div className="sm:col-span-3"><Btn type="submit">Add bill</Btn></div>
        </form>
      </Card>

      {overdue.length > 0 && <Card title="Overdue"><ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{overdue.map((x) => <BillRow key={x.bill.id + x.date} o={x} today={today} withRemove />)}</ul></Card>}
      <Card title={`Before payday (${before.length})`}>
        {before.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">Nothing due before payday.</p> : <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{before.map((x) => <BillRow key={x.bill.id + x.date} o={x} today={today} withRemove />)}</ul>}
      </Card>
      <Card title={`After payday (${after.length})`}>
        {after.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">Nothing yet.</p> : <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{after.map((x) => <BillRow key={x.bill.id + x.date} o={x} today={today} withRemove />)}</ul>}
      </Card>
      {done.length > 0 && <Card title={`Paid this period (${done.length})`}><ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{done.map((x) => <BillRow key={x.bill.id + x.date} o={x} today={today} />)}</ul></Card>}
    </div>
  );
}

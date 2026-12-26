"use client";
import { useState } from "react";
import { Bar, Btn, Card, Field, STEP, inputCls, nice, toneFor } from "@/components/ui";
import { paydaysAfter, periodStart, addDays } from "@/lib/engine/dates";
import { billsBetween, budgetUsage, overview } from "@/lib/engine/planner";
import { checkAmount, checkName } from "@/lib/engine/validate";
import { useApp } from "@/lib/store/AppProvider";

export default function Budgets() {
  const { state: s, today, fmt, dispatch, toHome } = useApp();
  const o = overview(s, today);
  const usage = budgetUsage(s, periodStart(s.pay, today), today);
  const step = toHome(STEP[s.displayCurrency]) ?? 0;
  const dStep = nice(STEP[s.displayCurrency], s.displayCurrency);
  const [name, setName] = useState(""); const [limit, setLimit] = useState(""); const [errs, setErrs] = useState<Record<string, string>>({});
  const [from, setFrom] = useState(s.budgets[0]?.category ?? ""); const [to, setTo] = useState(s.budgets[1]?.category ?? ""); const [mv, setMv] = useState(""); const [mvErr, setMvErr] = useState<string | null>(null);

  // what next payday has to cover: next period's bills, goals and debts, then the budgets
  const [p1, p2] = paydaysAfter(s.pay, today, 2);
  const nextBills = billsBetween(s.bills, p1, addDays(p2, -1)).reduce((n, x) => n + x.bill.amount, 0);
  const totalLimit = s.budgets.reduce((n, b) => n + b.limit, 0);
  const free = s.pay.income - nextBills - s.goals.reduce((n, g) => n + g.perPayday, 0) - s.debts.reduce((n, d) => n + d.perPayday, 0) - totalLimit;
  const left = usage.categories.reduce((n, c) => n + Math.max(0, c.left), 0);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const n = checkName(name, 24), l = checkAmount(limit, "limit");
    const e2: Record<string, string> = {};
    if (!n.ok) e2.name = n.error; else if (s.budgets.some((b) => b.category.toLowerCase() === n.value.toLowerCase())) e2.name = "You already have a budget with that name.";
    const home = l.ok ? toHome(l.value) : null;
    if (!l.ok) e2.limit = l.error; else if (home === null) e2.limit = "Exchange rates are unavailable, so I cannot convert that yet.";
    setErrs(e2);
    if (Object.keys(e2).length || !n.ok || home === null) return;
    dispatch({ type: "addBudget", category: n.value, limit: home }); setName(""); setLimit("");
  };
  const move = (e: React.FormEvent) => {
    e.preventDefault();
    const a = checkAmount(mv, "amount"); const home = a.ok ? toHome(a.value) : null;
    if (from === to) return setMvErr("Pick two different budgets.");
    if (!a.ok) return setMvErr(a.error);
    if (home === null) return setMvErr("Exchange rates are unavailable, so I cannot convert that yet.");
    const have = s.budgets.find((b) => b.category === from)?.limit ?? 0;
    if (home > have) return setMvErr(`${from} only has ${fmt(have, { compact: true })} to give.`);
    setMvErr(null); dispatch({ type: "moveBudget", from, to, amount: home }); setMv("");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-3xl font-semibold">{fmt(left, { compact: true })} left in your budgets.</h1>
      <p className="text-zinc-600 dark:text-zinc-400">{o.daysLeft} days until payday. {free >= 0 ? `${fmt(free, { compact: true })} of your next pay is still free after bills, goals, debts and budgets.` : `Your next pay is short by ${fmt(-free, { compact: true })} once bills, goals, debts and budgets are covered.`}</p>

      <Card title="All budgets">
        {usage.categories.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">No budgets yet. Add one below.</p> : (
          <ul className="space-y-4">
            {usage.categories.map((c) => (
              <li key={c.category}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 font-medium break-words [overflow-wrap:anywhere]">{c.category}</span>
                  <span className="flex flex-wrap items-center gap-1 text-sm">
                    <span className="mr-2 tabular-nums text-zinc-600 dark:text-zinc-400">{c.left >= 0 ? `${fmt(c.left, { compact: true })} left` : `${fmt(-c.left, { compact: true })} over`} of {fmt(c.limit, { compact: true })}</span>
                    <Btn variant="ghost" aria-label={`Take ${dStep} off ${c.category}`} onClick={() => dispatch({ type: "nudgeBudget", category: c.category, delta: -step })}>−</Btn>
                    <Btn variant="ghost" aria-label={`Add ${dStep} to ${c.category}`} onClick={() => dispatch({ type: "nudgeBudget", category: c.category, delta: step })}>+</Btn>
                    <Btn variant="danger" aria-label={`Delete ${c.category} budget`} onClick={() => dispatch({ type: "removeBudget", category: c.category })}>Delete</Btn>
                  </span>
                </div>
                <Bar pct={c.pct} tone={toneFor(c.pct)} label={`${c.category} budget used`} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Shift money between budgets">
        <form onSubmit={move} className="grid gap-3 sm:grid-cols-4" noValidate>
          <Field label="From"><select className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)}>{s.budgets.map((b) => <option key={b.category}>{b.category}</option>)}</select></Field>
          <Field label="To"><select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>{s.budgets.map((b) => <option key={b.category}>{b.category}</option>)}</select></Field>
          <Field label={`Amount (${s.displayCurrency})`} error={mvErr}><input className={inputCls} inputMode="decimal" value={mv} onChange={(e) => setMv(e.target.value)} placeholder="20" /></Field>
          <div className="flex items-end"><Btn type="submit">Move</Btn></div>
        </form>
      </Card>

      <Card title="Add a budget">
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-3" noValidate>
          <Field label="Name" error={errs.name}><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Pets" maxLength={24} /></Field>
          <Field label={`Limit per pay period (${s.displayCurrency})`} error={errs.limit}><input className={inputCls} inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="60" /></Field>
          <div className="flex items-end"><Btn type="submit">Add budget</Btn></div>
        </form>
      </Card>
    </div>
  );
}

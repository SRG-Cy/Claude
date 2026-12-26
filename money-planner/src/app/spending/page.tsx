"use client";
import { useState } from "react";
import QuickAdd from "@/components/QuickAdd";
import { Btn, Card, fmtDate, inputCls } from "@/components/ui";
import { formatMinor } from "@/lib/currency/money";
import { daysBetween, periodStart } from "@/lib/engine/dates";
import { useApp } from "@/lib/store/AppProvider";

export default function Spending() {
  const { state: s, today, fmt, dispatch } = useApp();
  const [q, setQ] = useState(""); const [cat, setCat] = useState<string | null>(null);
  const start = periodStart(s.pay, today);
  const inPeriod = s.transactions.filter((t) => t.date >= start && t.date <= today);
  const total = inPeriod.reduce((n, t) => n + t.homeMinor, 0);
  const todayTotal = s.transactions.filter((t) => t.date === today).reduce((n, t) => n + t.homeMinor, 0);
  const days = Math.max(1, daysBetween(start, today) + 1);
  const sums = new Map<string, number>();
  for (const t of inPeriod) sums.set(t.category, (sums.get(t.category) ?? 0) + t.homeMinor);
  const byCat = [...sums.entries()].sort((x, y) => y[1] - x[1]);
  const shown = s.transactions.filter((t) => (!cat || t.category === cat) && (!q.trim() || t.name.toLowerCase().includes(q.trim().toLowerCase())));
  const cats = [...new Set([...s.budgets.map((b) => b.category), ...s.transactions.map((t) => t.category)])];

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-3xl font-semibold">{fmt(total, { compact: true })} spent this pay period.</h1>
      <p className="text-zinc-600 dark:text-zinc-400">{fmt(todayTotal, { compact: true })} today · about {fmt(Math.round(total / days), { compact: true })} a day since {fmtDate(start)}{byCat[0] ? ` · most on ${byCat[0][0]}` : ""}</p>
      <Card title="Add spending"><QuickAdd /></Card>
      <Card title="All payments">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input className={`${inputCls} max-w-56`} type="search" aria-label="Search payments" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          {byCat.map(([c, n]) => <Btn key={c} variant={cat === c ? "solid" : "ghost"} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c} {fmt(n, { compact: true })}</Btn>)}
        </div>
        {cat && <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">The list shows {cat} only.</p>}
        {shown.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">{s.transactions.length === 0 ? "No payments yet. Try “coffee 4.50” above." : "Nothing matches."}</p> : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {shown.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 max-w-full">
                  <p className="font-medium break-words [overflow-wrap:anywhere]">{t.name}</p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">{daysBetween(t.date, today) === 0 ? "Today" : daysBetween(t.date, today) === 1 ? "Yesterday" : fmtDate(t.date)}{t.amount.currency !== s.homeCurrency ? ` · paid ${formatMinor(t.amount.minor, t.amount.currency)}` : ""}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label={`Budget for ${t.name}`} className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700" value={t.category} onChange={(e) => dispatch({ type: "setTransactionCategory", id: t.id, category: e.target.value })}>
                    {cats.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <span className="w-24 text-right tabular-nums">{fmt(t.homeMinor)}</span>
                  <Btn variant="danger" aria-label={`Remove ${t.name}`} onClick={() => dispatch({ type: "removeTransaction", id: t.id })}>Remove</Btn>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

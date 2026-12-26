"use client";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import BillRow from "@/components/BillRow";
import QuickAdd from "@/components/QuickAdd";
import { Bar, Btn, Card, TAP, fmtDate, nice, toneFor } from "@/components/ui";
import { addDays, daysBetween, periodStart } from "@/lib/engine/dates";
import { billsBetween, budgetUsage, goalReadyDate, overview, projectBalance } from "@/lib/engine/planner";
import { useApp } from "@/lib/store/AppProvider";

const LABEL = { on_track: "On track", tight: "Spending a bit fast", over: "Over" } as const;
const CHIP = { on_track: "bg-emerald-100 text-emerald-900", tight: "bg-amber-100 text-amber-900", over: "bg-red-100 text-red-900" } as const;

export default function Overview() {
  const { state: s, today, fmt, dispatch, toHome } = useApp();
  const o = overview(s, today);
  const { points, lowest } = projectBalance(s, today);
  const start = periodStart(s.pay, today);
  const usage = budgetUsage(s, start, today);
  const coming = billsBetween(s.bills, start, addDays(o.payday, -1)).filter((x) => !x.paid);
  const whole = (n: number) => fmt(Math.floor(n / 100) * 100, { compact: true });
  const tap = toHome(TAP[s.displayCurrency]);
  // only the days BEFORE payday: the jump on payday would flatten the part that matters. Home minor units; the tooltip formats them.
  const chart = points.slice(0, -1).map((p) => ({ d: fmtDate(p.date), v: p.balance }));

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 p-4 md:grid-cols-2 [&>*]:min-w-0">
      <div className="space-y-4 md:col-span-2">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Payday in {o.daysLeft} {o.daysLeft === 1 ? "day" : "days"} · {fmtDate(o.payday)}</p>
        <h1 className="text-4xl font-semibold">{o.safeToSpend < 0 ? "You are over by " : "You can spend "}{o.safeToSpend < 0 ? fmt(-o.safeToSpend, { compact: true }) : `${whole(o.perDay)} a day`}.</h1>
      </div>

      <Card title="Safe to spend">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-5xl font-semibold tabular-nums" data-testid="safe">{fmt(o.safeToSpend, { compact: true })}</p>
          <span className={`rounded-full px-3 py-0.5 text-xs ${CHIP[o.status]}`}>{LABEL[o.status]}</span>
        </div>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">until payday, {fmtDate(o.payday)}</p>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><dt className="text-zinc-600 dark:text-zinc-400">Bank</dt><dd className="tabular-nums">{fmt(o.bank, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">Bills</dt><dd className="tabular-nums">−{fmt(o.billsDue, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">Goals</dt><dd className="tabular-nums">−{fmt(o.goalsHold, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">Debts</dt><dd className="tabular-nums">−{fmt(o.debtsHold, { compact: true })}</dd></div>
        </dl>
        {o.overdue > 0 && <p role="status" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-200">{fmt(o.overdue, { compact: true })} of bills are overdue. Mark them paid below once you have paid them.</p>}
      </Card>

      <Card title="Add spending"><QuickAdd /></Card>

      <Card title="Coming up" action={<Link href="/bills" className="text-sm underline">All bills</Link>}>
        {coming.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">No bills left before payday.</p> : (
          <>
            <p className="mb-1 text-sm text-zinc-600 dark:text-zinc-400">{fmt(o.billsDue, { compact: true })} to pay before payday</p>
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{coming.slice(0, 5).map((x) => <BillRow key={x.bill.id + x.date} o={x} today={today} />)}</ul>
          </>
        )}
      </Card>

      <Card title="Money in the bank">
        <div className="h-44" role="img" aria-label={`Bank balance until payday. Lowest ${fmt(lowest.balance, { compact: true })} on ${fmtDate(lowest.date)}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ left: 0, right: 8, top: 4 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
              <XAxis dataKey="d" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={30} />
              <YAxis hide domain={[(min: number) => Math.min(0, min), "dataMax"]} />
              <Tooltip formatter={(v) => fmt(Number(v))} labelStyle={{ color: "#111" }} />
              <Area type="stepAfter" dataKey="v" stroke="#059669" fill="#05966933" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Lowest {fmt(lowest.balance, { compact: true })} on {fmtDate(lowest.date)}</p>
      </Card>

      <Card title="Budgets" action={<Link href="/budgets" className="text-sm underline">Manage</Link>}>
        <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">{fmt(usage.categories.reduce((n, c) => n + Math.max(0, c.left), 0), { compact: true })} left of {fmt(usage.categories.reduce((n, c) => n + c.limit, 0), { compact: true })}</p>
        <ul className="space-y-3">
          {usage.categories.slice(0, 6).map((c) => (
            <li key={c.category}>
              <div className="mb-1 flex justify-between text-sm"><span>{c.category}</span><span className="tabular-nums text-zinc-600 dark:text-zinc-400">{fmt(c.spent, { compact: true })} / {fmt(c.limit, { compact: true })}</span></div>
              <Bar pct={c.pct} tone={toneFor(c.pct)} label={`${c.category} budget used`} />
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Goals" action={<Link href="/goals" className="text-sm underline">All goals</Link>}>
        {s.goals.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">No goals yet.</p> : (
          <ul className="space-y-3">
            {s.goals.map((g) => {
              const ready = goalReadyDate(g, s, today);
              return (
                <li key={g.id}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">{g.name} <span className="text-zinc-600 dark:text-zinc-400">{fmt(g.saved, { compact: true })} of {fmt(g.target, { compact: true })}{ready && g.saved < g.target ? ` · ready ${fmtDate(ready)}` : ""}</span></span>
                    {tap !== null && g.saved < g.target && <Btn variant="ghost" aria-label={`Add ${nice(TAP[s.displayCurrency], s.displayCurrency)} to ${g.name}`} onClick={() => dispatch({ type: "contributeGoal", id: g.id, amount: tap })}>Add {nice(TAP[s.displayCurrency], s.displayCurrency)}</Btn>}
                  </div>
                  <Bar pct={g.target ? (g.saved / g.target) * 100 : 0} label={`${g.name} saved`} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title="Latest" action={<Link href="/spending" className="text-sm underline">View all</Link>}>
        {s.transactions.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">Nothing yet. Try “coffee 4.50” above.</p> : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {s.transactions.slice(0, 5).map((t) => (
              <li key={t.id} className="flex justify-between gap-2 py-2"><span className="min-w-0 break-words [overflow-wrap:anywhere]">{t.name} <span className="text-sm text-zinc-600 dark:text-zinc-400">· {t.category} · {daysBetween(t.date, today) === 0 ? "Today" : fmtDate(t.date)}</span></span><span className="tabular-nums">{fmt(t.homeMinor)}</span></li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

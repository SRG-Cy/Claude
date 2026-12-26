"use client";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import BillRow from "@/components/BillRow";
import QuickAdd from "@/components/QuickAdd";
import ReminderStrip from "@/components/ReminderStrip";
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
  const periodLen = Math.max(1, daysBetween(start, o.payday));
  const elapsed = Math.min(periodLen, Math.max(0, daysBetween(start, today)));
  const coming = billsBetween(s.bills, start, addDays(o.payday, -1)).filter((x) => !x.paid);
  const whole = (n: number) => fmt(Math.floor(n / 100) * 100, { compact: true });
  const tap = toHome(TAP[s.displayCurrency]);
  // only the days BEFORE payday: the jump on payday would flatten the part that matters. Home minor units; the tooltip formats them.
  const chart = points.slice(0, -1).map((p) => ({ d: fmtDate(p.date), v: p.balance }));

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 p-4 md:grid-cols-2 md:items-start [&>*]:min-w-0">
      <div className="space-y-2 md:col-span-2">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Payday in {o.daysLeft} {o.daysLeft === 1 ? "day" : "days"} · {fmtDate(o.payday)}</p>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{o.safeToSpend < 0 ? `You are over by ${fmt(-o.safeToSpend, { compact: true })}.` : `You have ${whole(o.perDay)} a day to spend.`}</h1>
      </div>

      <ReminderStrip />

      <section aria-label="Where your money goes" className="stack-scene self-start">
        <div className="stack">
          <div className="layer layer-back">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px] font-semibold"><span>In the bank</span><span className="tabular-nums font-bold">{fmt(o.bank, { compact: true })}</span></div>
          </div>
          <div className="layer layer-mid">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px] font-semibold"><span>Held back for bills, goals, debts</span><span className="tabular-nums font-bold">{fmt(o.billsDue + o.goalsHold + o.debtsHold, { compact: true })}</span></div>
          </div>
          <div className="layer layer-front">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Yours to spend until payday</p>
              <span className={`rounded-full px-3 py-0.5 text-xs font-semibold ${CHIP[o.status]}`}>{LABEL[o.status]}</span>
            </div>
            <p className="mt-1 text-5xl font-bold tabular-nums tracking-tight sm:text-6xl" data-testid="safe">{fmt(o.safeToSpend, { compact: true })}</p>
            <p className="mt-3 inline-block rounded-full bg-[rgba(27,19,0,0.14)] px-3.5 py-1.5 text-sm font-bold">{o.safeToSpend < 0 ? "Nothing free to spend yet" : `${whole(o.perDay)} a day for ${o.daysLeft} ${o.daysLeft === 1 ? "day" : "days"}`}</p>
          </div>
        </div>
      </section>

      <Card title="How it adds up">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><dt className="text-zinc-600 dark:text-zinc-400">Bank</dt><dd className="text-base font-semibold tabular-nums">{fmt(o.bank, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">Bills</dt><dd className="text-base font-semibold tabular-nums">−{fmt(o.billsDue, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">Goals</dt><dd className="text-base font-semibold tabular-nums">−{fmt(o.goalsHold, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">Debts</dt><dd className="text-base font-semibold tabular-nums">−{fmt(o.debtsHold, { compact: true })}</dd></div>
        </dl>
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-sm text-zinc-600 dark:text-zinc-400"><span>Payday in {o.daysLeft} {o.daysLeft === 1 ? "day" : "days"}</span><span>Day {Math.min(periodLen, elapsed + 1)} of {periodLen}</span></div>
          <Bar pct={(elapsed / periodLen) * 100} label="Pay period progress" />
        </div>
        {o.overdue > 0 && <p role="status" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-200">{fmt(o.overdue, { compact: true })} of bills are overdue. Mark them paid below once you have paid them.</p>}
      </Card>

      <Card title="Add spending"><QuickAdd /></Card>

      <Card title="Bills before payday" action={<Link href="/bills" className="text-sm underline">All bills</Link>}>
        {coming.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">No bills left before payday.</p> : (
          <>
            <p className="mb-1 text-sm text-zinc-600 dark:text-zinc-400">{fmt(o.billsDue, { compact: true })} to pay before payday</p>
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{coming.slice(0, 5).map((x) => <BillRow key={x.bill.id + x.date} o={x} today={today} />)}</ul>
          </>
        )}
      </Card>

      <Card title="Balance until payday">
        <div className="chart h-44" role="img" aria-label={`Bank balance until payday. Lowest ${fmt(lowest.balance, { compact: true })} on ${fmtDate(lowest.date)}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ left: 0, right: 8, top: 4 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="d" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={30} />
              <YAxis hide domain={[(min: number) => Math.min(0, min), "dataMax"]} />
              <Tooltip formatter={(v) => fmt(Number(v))} contentStyle={{ background: "var(--surface-b)", border: "1px solid var(--border)", borderRadius: 14, color: "var(--text)" }} labelStyle={{ color: "var(--text)" }} itemStyle={{ color: "var(--text)" }} />
              <Area type="stepAfter" dataKey="v" stroke="var(--chart-line)" strokeWidth={2.5} fill="var(--chart-fill)" />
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

      <Card title="Recent spending" action={<Link href="/spending" className="text-sm underline">View all</Link>}>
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

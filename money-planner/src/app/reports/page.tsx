"use client";
import { useState } from "react";
import { Bar, Btn, Card, fmtMonth } from "@/components/ui";
import { Bar as RBar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { monthBreakdown, monthlyReport, netWorth, rating } from "@/lib/engine/insights";
import { spendingCsv } from "@/lib/engine/csv";
import { toMajor } from "@/lib/currency/money";
import { useApp } from "@/lib/store/AppProvider";
import { useTheme } from "@/components/useTheme";

// chart series colours, 3:1 or better against the card in each theme
const SERIES = { dark: { IN: "#ffc24d", OUT: "#8f95f0" }, light: { IN: "#b45309", OUT: "#4f46e5" } } as const;

export default function Reports() {
  const { state: s, today, fmt } = useApp();
  const { IN, OUT } = SERIES[useTheme()];
  const rows = monthlyReport(s, today, 6);
  const [chosen, setChosen] = useState<string | null>(null);
  const month = rows.find((r) => r.month === chosen)?.month ?? rows.at(-1)?.month ?? today.slice(0, 7);
  const sel = rows.find((r) => r.month === month);
  const cur = today.slice(0, 7);
  // headline: the last COMPLETE month. The current month is only mentioned (as "so far") when nothing earlier has pay in it,
  // because a month in progress has bills still to come and always looks better than it will end up.
  const doneMonth = [...rows].reverse().find((r) => r.month < cur && r.income > 0);
  const last = doneMonth ?? rows.find((r) => r.month === cur && r.income > 0);
  const partial = !doneMonth && !!last;
  const detail = monthBreakdown(s, month, today);
  const nw = netWorth(s);
  const top = Math.max(1, ...detail.categories.map((c) => c.total), detail.bills);
  const data = rows.map((r) => ({ m: fmtMonth(r.month, "short"), "Pay in": r.income, "Bills and spending": r.bills + r.spending }));
  const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);

  const download = () => {
    const blob = new Blob([spendingCsv(s, toMajor)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "spending.csv"; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-3xl font-semibold">{last ? (partial ? `You have kept ${pct(last.share)} of your pay so far this month.` : `You kept ${pct(last.share)} of your pay in ${fmtMonth(last.month)}.`) : "Reports fill in as you use the app."}</h1>
      {last ? (
        <p className="text-zinc-600 dark:text-zinc-400">{rating(last.share)}. {fmt(last.income, { compact: true })} came in, {fmt(last.bills, { compact: true })} went to bills and {fmt(last.spending, { compact: true })} to spending.</p>
      ) : (
        <p className="text-zinc-600 dark:text-zinc-400">Once a payday has passed and you have recorded some spending, this page shows how much of your pay you keep.</p>
      )}

      <Card title="Pay in and money out">
        <div role="img" aria-label={`Bar chart of pay in and money out for the last ${rows.length} months. The table below has the same numbers.`} className="chart h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} accessibilityLayer={false}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="m" tickLine={false} axisLine={false} fontSize={12} />
              <Tooltip formatter={(v) => fmt(Number(v))} cursor={{ fillOpacity: 0.08 }} contentStyle={{ background: "var(--surface-b)", border: "1px solid var(--border)", borderRadius: 14, fontSize: 13, color: "var(--text)" }} labelStyle={{ color: "var(--text)" }} itemStyle={{ color: "var(--text)" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
              <RBar dataKey="Pay in" fill={IN} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <RBar dataKey="Bills and spending" fill={OUT} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="Month by month">
        {rows.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">Nothing recorded yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <caption className="sr-only">Pay, bills, spending and the share of pay kept, by month. Choose a month to see where its money went.</caption>
              <thead className="text-zinc-600 dark:text-zinc-400"><tr><th scope="col" className="py-2 font-medium">Month</th><th scope="col" className="py-2 text-right font-medium">Pay in</th><th scope="col" className="py-2 text-right font-medium">Bills</th><th scope="col" className="py-2 text-right font-medium">Spending</th><th scope="col" className="py-2 text-right font-medium">Kept</th></tr></thead>
              <tbody>
                {[...rows].reverse().map((r) => (
                  <tr key={r.month} className={`border-t border-zinc-200 dark:border-zinc-800 ${r.month === month ? "bg-zinc-50 dark:bg-zinc-900" : ""}`}>
                    <th scope="row" className="py-2 font-normal"><button type="button" aria-pressed={r.month === month} className="underline" onClick={() => setChosen(r.month)}>{fmtMonth(r.month)}</button>{r.month === cur && <span className="ml-2 text-xs text-zinc-600 dark:text-zinc-400">so far</span>}</th>
                    <td className="py-2 text-right tabular-nums">{fmt(r.income, { compact: true })}</td>
                    <td className="py-2 text-right tabular-nums">{fmt(r.bills, { compact: true })}</td>
                    <td className="py-2 text-right tabular-nums">{fmt(r.spending, { compact: true })}</td>
                    <td className="py-2 text-right tabular-nums">{fmt(r.kept, { compact: true })} · {pct(r.share)}{r.share !== null && <span className="ml-1 text-zinc-600 dark:text-zinc-400">{rating(r.share)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">Kept is pay left after bills and spending, before goals and debt payments. Pay is counted from when you started, using your current pay amount.</p>
      </Card>

      <Card title={`Where ${fmtMonth(month)} went`}>
        {detail.categories.length === 0 && detail.bills === 0 ? <p className="text-zinc-600 dark:text-zinc-400">No spending or paid bills in this month.</p> : (
          <ul className="space-y-3">
            {detail.bills > 0 && (
              <li><div className="flex justify-between text-sm"><span>Bills paid</span><span className="tabular-nums">{fmt(detail.bills, { compact: true })}</span></div><Bar pct={(detail.bills / top) * 100} label="Bills paid, share of the biggest line" /></li>
            )}
            {detail.categories.map((c) => (
              <li key={c.category}><div className="flex justify-between text-sm"><span className="min-w-0 break-words [overflow-wrap:anywhere]">{c.category}</span><span className="tabular-nums">{fmt(c.total, { compact: true })}</span></div><Bar pct={(c.total / top) * 100} label={`${c.category}, share of the biggest line`} /></li>
            ))}
          </ul>
        )}
        {sel && sel.share !== null && <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">{sel.month === cur ? `You have kept ${pct(sel.share)} of your pay so far this month (${rating(sel.share)}), and more bills may still come out.` : `You kept ${pct(sel.share)} of your pay that month (${rating(sel.share)}).`}</p>}
      </Card>

      <Card title="Own and owe">
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div><dt className="text-zinc-600 dark:text-zinc-400">You own</dt><dd className="text-lg font-semibold tabular-nums">{fmt(nw.own, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">You owe</dt><dd className="text-lg font-semibold tabular-nums">{fmt(nw.owe, { compact: true })}</dd></div>
          <div><dt className="text-zinc-600 dark:text-zinc-400">Net</dt><dd className="text-lg font-semibold tabular-nums">{fmt(nw.net, { compact: true })}</dd></div>
        </dl>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Own is the bank plus what is saved in goals. Owe is your debts.</p>
      </Card>

      <div><Btn variant="ghost" onClick={download}>Download spending (CSV)</Btn></div>
    </div>
  );
}

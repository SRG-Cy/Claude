import { overview, projectBalance } from "@/lib/engine/planner";
import { formatMinor } from "@/lib/currency/money";
import { SAMPLE_TODAY, sampleState } from "@/lib/seed/sample";

const LABEL = { on_track: "On track", tight: "Tight", over: "Over" } as const;

export default function Overview() {
  const s = sampleState();
  const o = overview(s, SAMPLE_TODAY);
  const { lowest } = projectBalance(s, SAMPLE_TODAY);
  const f = (n: number) => formatMinor(n, s.homeCurrency, { compact: true });
  return (
    <section className="mx-auto max-w-2xl p-6">
      <p className="text-sm text-zinc-500 dark:text-zinc-400">Sample data · {o.daysLeft} days to payday ({o.payday})</p>
      <h1 className="mt-2 text-4xl font-semibold">You can spend {f(Math.floor(o.perDay / 100) * 100)} a day.</h1>
      <div className="mt-6 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <span className="text-sm text-zinc-500 dark:text-zinc-400">Safe to spend</span>
          <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-xs text-emerald-800">{LABEL[o.status]}</span>
        </div>
        <p className="mt-1 text-5xl font-semibold">{f(o.safeToSpend)}</p>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><dt className="text-zinc-500 dark:text-zinc-400">Bank</dt><dd>{f(o.bank)}</dd></div>
          <div><dt className="text-zinc-500 dark:text-zinc-400">Bills</dt><dd>−{f(o.billsDue)}</dd></div>
          <div><dt className="text-zinc-500 dark:text-zinc-400">Goals</dt><dd>−{f(o.goalsHold)}</dd></div>
          <div><dt className="text-zinc-500 dark:text-zinc-400">Debts</dt><dd>−{f(o.debtsHold)}</dd></div>
        </dl>
      </div>
      <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">Lowest balance before payday: {f(lowest.balance)} on {lowest.date}</p>
    </section>
  );
}

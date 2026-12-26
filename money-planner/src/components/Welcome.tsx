"use client";
import { useState } from "react";
import { CURRENCIES, CURRENCY_CODES, toMinor } from "../lib/currency/money";
import { addDays } from "../lib/engine/dates";
import type { CurrencyCode, Frequency } from "../lib/engine/types";
import { checkAmount, checkDate } from "../lib/engine/validate";
import { sampleState } from "../lib/seed/sample";
import { emptyState } from "../lib/store/reducer";
import { useApp } from "../lib/store/AppProvider";
import { Btn, Field, inputCls } from "./ui";

export default function Welcome() {
  const { today, startFresh } = useApp();
  const [cur, setCur] = useState<CurrencyCode>("USD");
  const [bank, setBank] = useState("");
  const [income, setIncome] = useState("");
  const [payday, setPayday] = useState(addDays(today, 14));
  const [freq, setFreq] = useState<Frequency>("monthly");
  const [errs, setErrs] = useState<Record<string, string>>({});

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    const b = bank.trim() === "0" ? { ok: true as const, value: 0 } : checkAmount(bank, "balance");
    const i = checkAmount(income, "pay amount");
    const d = checkDate(payday);
    if (!b.ok) e2.bank = b.error;
    if (!i.ok) e2.income = i.error;
    if (!d.ok) e2.payday = d.error;
    else if (d.value <= today) e2.payday = "Pick your next payday, a date after today.";
    setErrs(e2);
    if (Object.keys(e2).length) return;
    startFresh(emptyState(today, {
      homeCurrency: cur, displayCurrency: cur,
      bank: toMinor((b as { value: number }).value, cur),
      pay: { anchor: d.ok ? d.value : today, frequency: freq, income: toMinor((i as { value: number }).value, cur) },
    }));
  };

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="text-3xl font-bold tracking-tight">One number: what you can spend today.</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Spendable keeps back your bills, goals and debts, and shows what is left to spend each day until payday. Everything stays in this browser.</p>
      <div className="card mt-6">
      <form onSubmit={go} className="space-y-4" noValidate>
        <Field label="Your currency">
          <select className={inputCls} value={cur} onChange={(e) => setCur(e.target.value as CurrencyCode)}>
            {CURRENCY_CODES.map((c) => <option key={c} value={c}>{c} · {CURRENCIES[c].name}</option>)}
          </select>
        </Field>
        <Field label="Your account balance now" error={errs.bank}><input className={inputCls} inputMode="decimal" value={bank} onChange={(e) => setBank(e.target.value)} placeholder="1,500" /></Field>
        <Field label="How much you get paid" error={errs.income}><input className={inputCls} inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="2,800" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Next payday" error={errs.payday}><input className={inputCls} type="date" value={payday} onChange={(e) => setPayday(e.target.value)} /></Field>
          <Field label="How often">
            <select className={inputCls} value={freq} onChange={(e) => setFreq(e.target.value as Frequency)}>
              <option value="monthly">Every month</option><option value="biweekly">Every 2 weeks</option><option value="weekly">Every week</option>
            </select>
          </Field>
        </div>
        <Btn type="submit" className="w-full py-2.5">Set up my planner</Btn>
      </form>
      <p className="my-4 text-center text-sm text-zinc-500 dark:text-zinc-400">or</p>
      <Btn variant="ghost" className="w-full py-2.5" onClick={() => startFresh(sampleState(today))}>Try it with sample data</Btn>
      </div>
    </div>
  );
}

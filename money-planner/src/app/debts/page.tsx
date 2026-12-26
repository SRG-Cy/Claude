"use client";
import { useState } from "react";
import { Btn, Card, Field, Slider, STEP, TAP, fmtDateY, inputCls, nice, uid } from "@/components/ui";
import { debtFirst, debtLines, debtWhatIf, paydayNumber } from "@/lib/engine/insights";
import { periodsPerYear } from "@/lib/engine/planner";
import { checkAmount, checkApr, checkName } from "@/lib/engine/validate";
import { useApp } from "@/lib/store/AppProvider";

export default function Debts() {
  const { state: s, today, fmt, dispatch, toHome } = useApp();
  const lines = debtLines(s, today);
  const first = debtFirst(s.debts);
  const owed = s.debts.reduce((n, d) => n + Math.max(0, d.balance), 0);
  const perPayday = s.debts.reduce((n, d) => n + Math.min(d.perPayday, Math.max(0, d.balance)), 0);
  const allDone = lines.length > 0 && lines.every((l) => l.paydays !== null);
  const free = allDone ? lines.map((l) => l.payoffDate!).sort().at(-1) : undefined;
  const step = toHome(STEP[s.displayCurrency]) ?? 0, tap = toHome(TAP[s.displayCurrency]) ?? 0;
  const dStep = nice(STEP[s.displayCurrency], s.displayCurrency), dTap = nice(TAP[s.displayCurrency], s.displayCurrency);
  const ppy = periodsPerYear(s.pay.frequency);

  // what-if
  const [pick, setPick] = useState<string>("");
  const [extra, setExtra] = useState(0); // major units of the display currency
  const target = s.debts.find((d) => d.id === pick && d.balance > 0) ?? first ?? null;
  const extraHome = toHome(extra) ?? 0;
  const w = target && extra > 0 ? debtWhatIf(target, extraHome, ppy) : null;
  const sliderMax = STEP[s.displayCurrency] * 10, sliderStep = STEP[s.displayCurrency] / 2;

  // add form
  const [name, setName] = useState(""); const [bal, setBal] = useState(""); const [apr, setApr] = useState(""); const [per, setPer] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const n = checkName(name), b = checkAmount(bal, "balance"), r = checkApr(apr), p = checkAmount(per, "payment");
    const B = b.ok ? toHome(b.value) : null, P = p.ok ? toHome(p.value) : null;
    const e2: Record<string, string> = {};
    if (!n.ok) e2.name = n.error; if (!b.ok) e2.bal = b.error; if (!r.ok) e2.apr = r.error; if (!p.ok) e2.per = p.error;
    if ((b.ok && B === null) || (p.ok && P === null)) e2.bal = "Exchange rates are unavailable, so I cannot convert that yet.";
    setErrs(e2);
    if (Object.keys(e2).length || !n.ok || !r.ok || B === null || P === null) return;
    dispatch({ type: "addDebt", debt: { id: uid(), name: n.value, balance: B, apr: r.value, perPayday: P } });
    setName(""); setBal(""); setApr(""); setPer("");
  };

  const wTarget = target ? lines.find((l) => l.debt.id === target.id) : undefined;
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-3xl font-semibold">{s.debts.length === 0 ? "No debts." : owed === 0 ? "You are debt-free." : first ? `${first.name} goes first.` : "Your debts"}</h1>
      {owed > 0 && <p className="text-zinc-600 dark:text-zinc-400">{fmt(owed, { compact: true })} owed. {fmt(perPayday, { compact: true })} goes to debts each payday{free ? `, and you are debt-free by ${fmtDateY(free, today)}` : ", but at least one is not on track to be paid off"}.</p>}
      {first && owed > 0 && s.debts.filter((d) => d.balance > 0).length > 1 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{first.apr > 0 ? `${first.name} charges the most interest (${first.apr}% a year), so spare money saves the most there.` : "None of them charge interest, so clearing the smallest first leaves you with fewer bills sooner."}</p>
      )}

      <Card title="All debts">
        {s.debts.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">Add a debt below to see when it will be paid off.</p> : (
          <ul className="space-y-5">
            {lines.map((l) => {
              const d = l.debt;
              return (
                <li key={d.id}>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <div className="min-w-0 max-w-full">
                      <p className="font-medium break-words [overflow-wrap:anywhere]">{d.name}{first?.id === d.id && s.debts.filter((x) => x.balance > 0).length > 1 ? <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-normal text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Pay first</span> : null}</p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">{fmt(d.balance, { compact: true })} owed · {d.apr}% a year · {fmt(d.perPayday, { compact: true })} a payday</p>
                      <p className={`text-sm ${l.paydays === null ? "text-red-700 dark:text-red-300" : "text-zinc-600 dark:text-zinc-400"}`}>
                        {d.balance <= 0 ? "Paid off." : l.paydays !== null && l.payoffDate ? `Paid off ${fmtDateY(l.payoffDate, today)} (${l.paydays} ${l.paydays === 1 ? "payday" : "paydays"}) · ${fmt(l.interest, { compact: true })} interest` : l.never === "interest" ? "This payment does not even cover the interest, so the debt only grows." : "At this payment it would take over a hundred years."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-sm">
                      <Btn variant="ghost" aria-label={`Pay ${dStep} less each payday on ${d.name}`} onClick={() => dispatch({ type: "nudgeDebt", id: d.id, delta: -step })}>−</Btn>
                      <Btn variant="ghost" aria-label={`Pay ${dStep} more each payday on ${d.name}`} onClick={() => dispatch({ type: "nudgeDebt", id: d.id, delta: step })}>+</Btn>
                      {d.balance > 0 && <Btn variant="ghost" aria-label={`Pay ${dTap} now towards ${d.name}`} onClick={() => dispatch({ type: "payDebt", id: d.id, amount: tap })}>Pay {dTap} now</Btn>}
                      <Btn variant="danger" aria-label={`Delete ${d.name}`} onClick={() => dispatch({ type: "removeDebt", id: d.id })}>Delete</Btn>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {target && (
        <Card title="What if you paid more?">
          <div className="space-y-3">
            {s.debts.filter((d) => d.balance > 0).length > 1 && (
              <Field label="Debt to try it on"><select className={inputCls} value={target.id} onChange={(e) => setPick(e.target.value)}>{s.debts.filter((d) => d.balance > 0).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            )}
            <Slider label={`Extra each payday on ${target.name}`} value={extra} max={sliderMax} step={sliderStep} onChange={setExtra} text={`${nice(extra, s.displayCurrency)} more`} />
            <p className="min-h-12" aria-live="polite">
              {!w ? "Move the slider to see what paying more each payday would do."
                : w.alt.paydays === null ? "Still not enough to pay it off."
                : w.base.paydays === null ? `Debt-free in ${w.alt.paydays} ${w.alt.paydays === 1 ? "payday" : "paydays"}, ${fmtDateY(paydayNumber(s, today, w.alt.paydays), today)}. Without the extra it would never be paid off.`
                : w.paydaysSooner === 0 && !w.interestSaved ? "No difference at this amount."
                : `${target.name} is paid off ${w.paydaysSooner} ${w.paydaysSooner === 1 ? "payday" : "paydays"} sooner, ${fmtDateY(paydayNumber(s, today, w.alt.paydays), today)} instead of ${fmtDateY(wTarget?.payoffDate ?? today, today)}, and you pay ${fmt(w.interestSaved ?? 0, { compact: true })} less interest.`}
            </p>
          </div>
        </Card>
      )}

      <Card title="Add a debt">
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-2" noValidate>
          <Field label="Debt" error={errs.name}><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Store card" maxLength={40} /></Field>
          <Field label={`Amount owed (${s.displayCurrency})`} error={errs.bal}><input className={inputCls} inputMode="decimal" value={bal} onChange={(e) => setBal(e.target.value)} placeholder="900" /></Field>
          <Field label="Interest a year, % (optional)" error={errs.apr}><input className={inputCls} inputMode="decimal" value={apr} onChange={(e) => setApr(e.target.value)} placeholder="19" /></Field>
          <Field label={`Pay each payday (${s.displayCurrency})`} error={errs.per}><input className={inputCls} inputMode="decimal" value={per} onChange={(e) => setPer(e.target.value)} placeholder="60" /></Field>
          <div className="sm:col-span-2"><Btn type="submit">Add debt</Btn></div>
        </form>
      </Card>
    </div>
  );
}

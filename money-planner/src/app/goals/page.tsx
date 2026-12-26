"use client";
import { useState } from "react";
import { Bar, Btn, Card, Field, STEP, TAP, fmtDate, inputCls, nice, uid } from "@/components/ui";
import { goalPaydays, goalReadyDate } from "@/lib/engine/planner";
import { checkAmount, checkName } from "@/lib/engine/validate";
import { useApp } from "@/lib/store/AppProvider";

export default function Goals() {
  const { state: s, today, fmt, dispatch, toHome } = useApp();
  const [name, setName] = useState(""); const [target, setTarget] = useState(""); const [saved, setSaved] = useState(""); const [per, setPer] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const step = toHome(STEP[s.displayCurrency]) ?? 0;
  const tap = toHome(TAP[s.displayCurrency]) ?? 0;
  const dStep = nice(STEP[s.displayCurrency], s.displayCurrency), dTap = nice(TAP[s.displayCurrency], s.displayCurrency);
  const left = s.goals.reduce((n, g) => n + Math.max(0, g.target - g.saved), 0);
  const perPayday = s.goals.reduce((n, g) => n + Math.min(g.perPayday, Math.max(0, g.target - g.saved)), 0);
  const last = s.goals.map((g) => goalReadyDate(g, s, today)).filter((d): d is string => !!d).sort().at(-1);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const n = checkName(name), t = checkAmount(target, "target");
    const sv = saved.trim() === "" ? { ok: true as const, value: 0 } : saved.trim() === "0" ? { ok: true as const, value: 0 } : checkAmount(saved, "amount saved");
    const p = per.trim() === "" || per.trim() === "0" ? { ok: true as const, value: 0 } : checkAmount(per, "amount per payday");
    const e2: Record<string, string> = {};
    if (!n.ok) e2.name = n.error;
    const T = t.ok ? toHome(t.value) : null, S = sv.ok ? toHome(sv.value) : null, P = p.ok ? toHome(p.value) : null;
    if (!t.ok) e2.target = t.error;
    if (!sv.ok) e2.saved = sv.error;
    if (!p.ok) e2.per = p.error;
    if ((t.ok && T === null) || (sv.ok && sv.value > 0 && S === null) || (p.ok && p.value > 0 && P === null)) e2.target = "Exchange rates are unavailable, so I cannot convert that yet.";
    if (T !== null && S !== null && S > T) e2.saved = "Saved so far cannot be more than the target.";
    setErrs(e2);
    if (Object.keys(e2).length || !n.ok || T === null) return;
    dispatch({ type: "addGoal", goal: { id: uid(), name: n.value, target: T, saved: S ?? 0, perPayday: P ?? 0 } });
    setName(""); setTarget(""); setSaved(""); setPer("");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-3xl font-semibold">{s.goals.length === 0 ? "No goals yet." : left === 0 ? "All your goals are reached." : `${fmt(left, { compact: true })} left to save.`}</h1>
      {s.goals.length > 0 && left > 0 && <p className="text-zinc-600 dark:text-zinc-400">{fmt(perPayday, { compact: true })} goes to goals each payday{last ? `. Everything is reached by ${fmtDate(last)}` : ""}.</p>}

      <Card title="All goals">
        {s.goals.length === 0 ? <p className="text-zinc-600 dark:text-zinc-400">Add your first goal below.</p> : (
          <ul className="space-y-5">
            {s.goals.map((g) => {
              const ready = goalReadyDate(g, s, today); const n = goalPaydays(g);
              const full = g.saved >= g.target;
              return (
                <li key={g.id}>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium break-words [overflow-wrap:anywhere]">{g.name}</p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">{fmt(g.saved, { compact: true })} of {fmt(g.target, { compact: true })} · {full ? "Reached" : ready && n !== null ? `ready ${fmtDate(ready)} (${n} ${n === 1 ? "payday" : "paydays"})` : "no payday contribution set"}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-sm">
                      <span className="mr-1 text-zinc-600 dark:text-zinc-400">{fmt(g.perPayday, { compact: true })} a payday</span>
                      <Btn variant="ghost" aria-label={`Save ${dStep} less for ${g.name}`} onClick={() => dispatch({ type: "nudgeGoal", id: g.id, delta: -step })}>−</Btn>
                      <Btn variant="ghost" aria-label={`Save ${dStep} more for ${g.name}`} onClick={() => dispatch({ type: "nudgeGoal", id: g.id, delta: step })}>+</Btn>
                      {!full && <Btn variant="ghost" aria-label={`Add ${dTap} to ${g.name}`} onClick={() => dispatch({ type: "contributeGoal", id: g.id, amount: tap })}>Add {dTap}</Btn>}
                      <Btn variant="danger" aria-label={`Delete ${g.name}`} onClick={() => dispatch({ type: "removeGoal", id: g.id })}>Delete</Btn>
                    </div>
                  </div>
                  <Bar pct={g.target ? (g.saved / g.target) * 100 : 0} label={`${g.name} saved`} />
                </li>
              );
            })}
          </ul>
        )}
        {s.goals.length > 0 && <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">Deleting a goal returns what you saved in it to the bank.</p>}
      </Card>

      <Card title="Add a goal">
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-2" noValidate>
          <Field label="Goal" error={errs.name}><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="New bike" maxLength={40} /></Field>
          <Field label={`Target (${s.displayCurrency})`} error={errs.target}><input className={inputCls} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="800" /></Field>
          <Field label="Saved so far (optional)" error={errs.saved}><input className={inputCls} inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} placeholder="0" /></Field>
          <Field label="Save each payday (optional)" error={errs.per}><input className={inputCls} inputMode="decimal" value={per} onChange={(e) => setPer(e.target.value)} placeholder="20" /></Field>
          <div className="sm:col-span-2"><Btn type="submit">Add goal</Btn></div>
        </form>
      </Card>
    </div>
  );
}

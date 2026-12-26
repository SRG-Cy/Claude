"use client";
import { useState } from "react";
import { parseQuickAdd, type QuickAdd as Parsed } from "../lib/engine/quickAdd";
import { useApp } from "../lib/store/AppProvider";
import { Btn, inputCls, uid } from "./ui";

export default function QuickAdd() {
  const { state, today, dispatch, ratesFor } = useApp();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<Parsed | null>(null); // parsed, but needs a category
  const [done, setDone] = useState<{ id: string; msg: string } | null>(null);
  const categories = state.budgets.map((b) => b.category);

  const commit = (p: Parsed, category: string) => {
    const rates = ratesFor(p.amount.currency);
    if (!rates) return setError("Exchange rates are unavailable, so I cannot add a payment in another currency yet. Try again in a moment.");
    const id = uid();
    dispatch({ type: "addTransaction", id, date: p.date, name: p.name, category, amount: p.amount, rates });
    setDone({ id, msg: `Added ${p.name} to ${category}.` });
    setText(""); setAsk(null); setError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setDone(null);
    const r = parseQuickAdd(text, { today, defaultCurrency: state.displayCurrency, categories });
    if (!r.ok) { setAsk(null); return setError(r.error); }
    setError(null);
    if (r.value.category) commit(r.value, r.value.category);
    else if (!categories.length) setError("Add a budget first, so there is somewhere to put this.");
    else setAsk(r.value);
  };

  return (
    <form onSubmit={submit} className="space-y-2" aria-label="Quick add">
      <div className="flex gap-2">
        <input aria-label="Add spending" className={inputCls} placeholder="Type a spend, like lunch 12.50" value={text} maxLength={120}
          onChange={(e) => { setText(e.target.value); setError(null); }} autoComplete="off" />
        <Btn type="submit">Add</Btn>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {ask && (
        <div className="text-sm">
          <p className="mb-1 text-zinc-600 dark:text-zinc-400">Which budget is {ask.name}?</p>
          <div className="flex flex-wrap gap-2">{categories.map((c) => <Btn key={c} variant="ghost" onClick={() => commit(ask, c)}>{c}</Btn>)}</div>
        </div>
      )}
      <p aria-live="polite" className="min-h-5 text-sm text-emerald-800 dark:text-emerald-300">
        {done && <>{done.msg} <button type="button" className="underline" onClick={() => { dispatch({ type: "removeTransaction", id: done.id }); setDone(null); }}>Undo</button></>}
      </p>
    </form>
  );
}

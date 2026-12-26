"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { CURRENCY_CODES } from "../lib/currency/money";
import type { CurrencyCode } from "../lib/engine/types";
import { useApp } from "../lib/store/AppProvider";
import { fmtDate } from "./ui";
import Nav from "./Nav";
import Welcome from "./Welcome";

export default function Shell({ children }: { children: ReactNode }) {
  const { status, state, dispatch, ratesInfo, refreshRates, saveFailed } = useApp();
  if (status === "loading") return <main className="flex-1 p-6 text-zinc-500 dark:text-zinc-400" aria-busy="true">Loading…</main>;
  if (status === "welcome") return <main className="flex-1"><Welcome /></main>;
  const cross = state.displayCurrency !== state.homeCurrency;
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <Link href="/" className="font-semibold">Money Planner</Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <label className="flex items-center gap-1">
            <span className="sr-only">Show amounts in</span>
            <select aria-label="Show amounts in" className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700" value={state.displayCurrency}
              onChange={(e) => dispatch({ type: "setDisplay", currency: e.target.value as CurrencyCode })}>
              {CURRENCY_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <span className="text-zinc-600 dark:text-zinc-400" aria-live="polite">
            {ratesInfo.loading ? "Updating rates…" : ratesInfo.error ? ratesInfo.error : cross || ratesInfo.asOf ? `Rates ${fmtDate(ratesInfo.asOf)}${ratesInfo.stale ? " (offline, last known)" : ""}` : ""}
          </span>
          <button type="button" onClick={refreshRates} className="underline" aria-label="Refresh exchange rates">Refresh</button>
          <Link href="/settings" className="underline">Settings</Link>
        </div>
      </header>
      {saveFailed && <p role="alert" className="mx-4 mt-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">Your browser would not save the latest change (private mode or full storage). Download your data from Settings so nothing is lost.</p>}
      <Nav />
      <main className="flex-1">{children}</main>
    </>
  );
}

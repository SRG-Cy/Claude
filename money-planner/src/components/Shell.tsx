"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { CURRENCY_CODES } from "../lib/currency/money";
import type { CurrencyCode } from "../lib/engine/types";
import { useApp } from "../lib/store/AppProvider";
import { fmtDate } from "./ui";
import Nav from "./Nav";
import ReminderNotifier from "./ReminderNotifier";
import ThemeToggle from "./ThemeToggle";
import Welcome from "./Welcome";

export default function Shell({ children }: { children: ReactNode }) {
  const { status, state, dispatch, ratesInfo, refreshRates, saveFailed } = useApp();
  if (status === "loading") return <main className="flex-1 p-6 text-zinc-500 dark:text-zinc-400" aria-busy="true">Loading…</main>;
  if (status === "welcome") return <main className="flex-1"><Welcome /></main>;
  const cross = state.displayCurrency !== state.homeCurrency;
  return (
    <>
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4">
        <Link href="/" className="order-1 flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-xl text-[#1b1300]" style={{ background: "linear-gradient(145deg,var(--accent-hi),var(--accent))", boxShadow: "0 8px 16px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,255,.6)" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M16.5 7.5c-1-1.4-2.6-2-4.5-2-2.6 0-4 1.2-4 3 0 4.2 9 2.2 9 6.5 0 1.9-1.7 3.2-4.5 3.2-2 0-3.8-.7-4.8-2" /></svg>
          </span>
          Spendable
        </Link>
        <div className="order-3 flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:order-2 sm:w-auto">
          <label className="flex items-center gap-1">
            <span className="sr-only">Show amounts in</span>
            <select aria-label="Show amounts in" className="input !w-auto !rounded-full !py-1.5 font-semibold" value={state.displayCurrency}
              onChange={(e) => dispatch({ type: "setDisplay", currency: e.target.value as CurrencyCode })}>
              {CURRENCY_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <span className="text-zinc-600 dark:text-zinc-400" aria-live="polite">
            {ratesInfo.loading ? "Updating rates…" : ratesInfo.error ? ratesInfo.error : cross || ratesInfo.asOf ? `Rates ${fmtDate(ratesInfo.asOf)}${ratesInfo.stale ? " (offline, last known)" : ""}` : ""}
          </span>
          <button type="button" onClick={refreshRates} className="link underline" aria-label="Refresh exchange rates">Refresh</button>
          <Link href="/settings" className="link underline">Settings</Link>
        </div>
        <div className="order-2 ml-auto sm:order-3 sm:ml-0"><ThemeToggle /></div>
      </header>
      {saveFailed && <p role="alert" className="mx-4 mt-2 rounded-2xl bg-amber-100 px-3 py-2 text-sm text-amber-900">Your browser would not save the latest change (private mode or full storage). Download your data from Settings so nothing is lost.</p>}
      <Nav />
      <ReminderNotifier />
      <main className="flex-1 pb-32">{children}</main>
    </>
  );
}

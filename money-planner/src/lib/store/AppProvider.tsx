"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { CURRENCY_CODES, convertMinor, formatMinor, toMinor, type Rates } from "../currency/money";
import { getRates, withManualRate, rebase, type RateStore } from "../currency/rates";
import { localISODate } from "../engine/dates";
import type { CurrencyCode, ISODate, PlannerState } from "../engine/types";
import { reduce, type Action } from "./reducer";
import { loadState, RATES_KEY, saveState, STATE_KEY } from "./storage";

export interface RatesInfo { asOf: string; source: string; stale: boolean; loading: boolean; error: string | null }

interface Ctx {
  status: "loading" | "welcome" | "ready";
  state: PlannerState;
  today: ISODate;
  dispatch: (a: Action) => void;
  /** Home-currency minor units -> text in the display currency. */
  fmt: (homeMinor: number, opts?: { compact?: boolean }) => string;
  /** Text a person typed in the display currency -> home minor units (null if rates are missing). */
  toHome: (major: number) => number | null;
  /** Rates for locking a transaction's home value; null only if currencies differ and no rates exist. */
  ratesFor: (from: CurrencyCode) => Rates | null;
  ratesInfo: RatesInfo;
  refreshRates: () => void;
  saveFailed: boolean;
  startFresh: (s: PlannerState) => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error("useApp outside AppProvider"); return c; };

const placeholder: PlannerState = {
  homeCurrency: "USD", displayCurrency: "USD", bank: 0, pay: { anchor: "2000-01-01", frequency: "monthly", income: 0 },
  transactions: [], bills: [], goals: [], debts: [], budgets: [], lastRollover: "2000-01-01",
};

const ratesStore = (): RateStore => ({
  get() {
    try {
      const r = JSON.parse(localStorage.getItem(RATES_KEY) ?? "null") as Rates | null;
      const ok = r && CURRENCY_CODES.includes(r.base) && typeof r.fetchedAt === "number" && CURRENCY_CODES.every((c) => Number.isFinite(r.rates?.[c]) && r.rates[c] > 0);
      return ok ? r : null;
    } catch { return null; }
  },
  set(r) { try { localStorage.setItem(RATES_KEY, JSON.stringify(r)); } catch { /* cache is optional */ } },
});

type Meta = { status: Ctx["status"]; today: ISODate; saveFailed: boolean };
type MetaAction = { type: "boot"; today: ISODate; hasSaved: boolean } | { type: "ready" } | { type: "day"; today: ISODate } | { type: "saved"; ok: boolean };
function metaReduce(m: Meta, a: MetaAction): Meta {
  switch (a.type) {
    case "boot": return { ...m, today: a.today, status: a.hasSaved ? "ready" : "welcome" };
    case "ready": return { ...m, status: "ready" };
    case "day": return { ...m, today: a.today };
    case "saved": return m.saveFailed === !a.ok ? m : { ...m, saveFailed: !a.ok };
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [meta, metaDispatch] = useReducer(metaReduce, { status: "loading", today: "2000-01-01", saveFailed: false });
  const { status, today, saveFailed } = meta;
  const [state, rawDispatch] = useReducer(reduce, placeholder);
  const [fetched, setFetched] = useState<{ key: string; base: Rates | null; stale: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const todayRef = useRef<ISODate>("2000-01-01");
  const ready = status === "ready";

  // 1. first load. The server cannot read localStorage, so this has to happen after mount.
  useEffect(() => {
    const t = localISODate();
    todayRef.current = t;
    const saved = loadState(localStorage);
    if (saved) { rawDispatch({ type: "replace", state: saved }); rawDispatch({ type: "rollover", today: t }); }
    metaDispatch({ type: "boot", today: t, hasSaved: !!saved });
  }, []);

  // 2. the date can change while the app is open (midnight, laptop wake): roll over then
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      const t = localISODate();
      if (t === todayRef.current) return;
      todayRef.current = t;
      metaDispatch({ type: "day", today: t });
      rawDispatch({ type: "rollover", today: t });
    };
    const id = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); };
  }, [ready]);

  // 2b. another tab changed the saved data: show it, so two open tabs never overwrite each other.
  // (Saving the identical text again does not fire another event, so the tabs cannot bounce it back and forth.)
  useEffect(() => {
    if (!ready) return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== localStorage || e.key !== STATE_KEY) return;
      if (e.newValue === null) { window.location.reload(); return; } // the other tab erased everything
      const next = loadState(localStorage);
      if (next) rawDispatch({ type: "replace", state: next });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [ready]);

  // 3. save every change
  useEffect(() => { if (ready) metaDispatch({ type: "saved", ok: saveState(localStorage, state) }); }, [state, ready]);

  // 4. exchange rates, in the home currency, cached for a day. "Loading" is derived, never set in the effect.
  const home = state.homeCurrency;
  const key = `${home}:${tick}`;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    getRates(home, ratesStore(), (u) => fetch(u), Date.now())
      .then(({ rates, stale }) => { if (live) setFetched({ key, base: rates, stale }); })
      .catch(() => { if (live) setFetched({ key, base: null, stale: false }); });
    return () => { live = false; };
  }, [ready, home, key]);
  const base = fetched?.base ?? null;
  const current = fetched?.key === key;
  const info: RatesInfo = {
    asOf: base?.asOf ?? "", source: base?.source ?? "", stale: !!fetched?.stale && current,
    loading: ready && !current, error: current && !base ? "Exchange rates are unavailable right now." : null,
  };

  const rates = useMemo<Rates | null>(() => {
    if (!base) return null;
    const r = rebase(base, home);
    const m = state.manualRate;
    return m ? withManualRate(r, m.from, m.to, m.perOne) : r;
  }, [base, home, state.manualRate]);

  // a display currency we cannot convert to (rates missing) falls back to home, so numbers are never silently wrong
  const display = state.displayCurrency !== home && !rates ? home : state.displayCurrency;
  const effective = useMemo(() => (display === state.displayCurrency ? state : { ...state, displayCurrency: display }), [state, display]);
  const fmt = useCallback((n: number, o?: { compact?: boolean }) => {
    if (display === home || !rates) return formatMinor(n, home, o);
    return formatMinor(convertMinor(n, home, display, rates), display, o);
  }, [display, home, rates]);
  const toHome = useCallback((major: number) => {
    const m = toMinor(major, display);
    if (display === home) return m;
    return rates ? convertMinor(m, display, home, rates) : null;
  }, [display, home, rates]);
  const ratesFor = useCallback((from: CurrencyCode) => (from === home ? rates ?? identity(home) : rates), [home, rates]);

  const dispatch = useCallback((a: Action) => rawDispatch(a), []);
  const startFresh = useCallback((s: PlannerState) => { rawDispatch({ type: "replace", state: s }); metaDispatch({ type: "ready" }); }, []);
  const refreshRates = useCallback(() => { try { localStorage.removeItem(RATES_KEY); } catch { /* cache is optional */ } setTick((t) => t + 1); }, []);

  const value = useMemo<Ctx>(() => ({ status, state: effective, today, dispatch, fmt, toHome, ratesFor, ratesInfo: info, refreshRates, saveFailed, startFresh }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `info` is rebuilt from the values listed here
    [status, effective, today, dispatch, fmt, toHome, ratesFor, fetched, current, ready, refreshRates, saveFailed, startFresh]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

function identity(c: CurrencyCode): Rates {
  return { base: c, asOf: "", fetchedAt: 0, source: "none", rates: { USD: 1, EUR: 1, INR: 1, [c]: 1 } as Record<CurrencyCode, number> };
}

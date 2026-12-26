import { CURRENCY_CODES, type Rates } from "./money";
import type { CurrencyCode, Money, Transaction } from "../engine/types";
import { convertMinor } from "./money";

export const DAY_MS = 86_400_000;

type Fetcher = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

interface Provider {
  name: string;
  url(base: CurrencyCode): string;
  parse(j: unknown, base: CurrencyCode): { asOf: string; rates: Partial<Record<CurrencyCode, number>> };
}

// Daily reference rates. Google Finance has no public API, so these stand in for it.
export const PROVIDERS: Provider[] = [
  {
    name: "frankfurter",
    url: (b) => `https://api.frankfurter.dev/v1/latest?base=${b}&symbols=${CURRENCY_CODES.filter((c) => c !== b).join(",")}`,
    parse: (j) => {
      const o = j as { date: string; rates: Record<string, number> };
      return { asOf: o.date, rates: o.rates };
    },
  },
  {
    name: "open.er-api.com",
    url: (b) => `https://open.er-api.com/v6/latest/${b}`,
    parse: (j) => {
      const o = j as { result?: string; time_last_update_utc?: string; rates: Record<string, number> };
      if (o.result && o.result !== "success") throw new Error("provider error");
      const d = o.time_last_update_utc ? new Date(o.time_last_update_utc) : new Date();
      return { asOf: d.toISOString().slice(0, 10), rates: o.rates };
    },
  },
];

export async function fetchRates(
  base: CurrencyCode,
  fetcher: Fetcher,
  now: number,
  providers: Provider[] = PROVIDERS,
): Promise<Rates> {
  let lastErr: unknown;
  for (const p of providers) {
    try {
      const res = await fetcher(p.url(base));
      if (!res.ok) throw new Error(`${p.name} HTTP error`);
      const { asOf, rates } = p.parse(await res.json(), base);
      const full = { [base]: 1 } as Record<CurrencyCode, number>;
      for (const c of CURRENCY_CODES) {
        if (c === base) continue;
        const v = rates[c];
        if (!(typeof v === "number" && Number.isFinite(v) && v > 0)) throw new Error(`${p.name} missing ${c}`);
        full[c] = v;
      }
      return { base, asOf, fetchedAt: now, rates: full, source: p.name };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("rates unavailable");
}

export interface RateStore {
  get(): Rates | null;
  set(r: Rates): void;
}

/**
 * Cached rates, refreshed when older than `maxAgeMs`. On network failure the last cached rates are
 * returned with `stale: true`. Throws only if there is no cache at all.
 */
export async function getRates(
  base: CurrencyCode,
  store: RateStore,
  fetcher: Fetcher,
  now: number,
  maxAgeMs = DAY_MS,
): Promise<{ rates: Rates; stale: boolean }> {
  const cached = store.get();
  if (cached && cached.base === base && now - cached.fetchedAt < maxAgeMs) return { rates: cached, stale: false };
  try {
    const fresh = await fetchRates(base, fetcher, now);
    store.set(fresh);
    return { rates: fresh, stale: false };
  } catch (e) {
    if (cached) return { rates: rebase(cached, base), stale: true };
    throw e;
  }
}

/** Express cached rates against a different base (cross rates), so a base switch still works offline. */
export function rebase(r: Rates, base: CurrencyCode): Rates {
  if (r.base === base) return r;
  const k = r.rates[base];
  const rates = {} as Record<CurrencyCode, number>;
  for (const c of CURRENCY_CODES) rates[c] = r.rates[c] / k;
  return { ...r, base, rates };
}

/** Use the user's own rate for one pair (e.g. their bank's), keeping the others. */
export function withManualRate(r: Rates, from: CurrencyCode, to: CurrencyCode, perOne: number): Rates {
  if (!(perOne > 0) || from === to) return r;
  const rf = r.rates[from];
  return { ...r, rates: { ...r.rates, [to]: perOne * rf }, source: `${r.source}+manual` };
}

/**
 * Build a transaction. `homeMinor` is locked here using the rate at entry time and is never recomputed,
 * so later rate changes cannot alter history. The original `amount` is kept exactly as typed.
 */
export function makeTransaction(
  t: { id: string; date: string; name: string; category: string; amount: Money },
  home: CurrencyCode,
  rates: Rates,
): Transaction {
  return { ...t, homeMinor: convertMinor(t.amount.minor, t.amount.currency, home, rates) };
}

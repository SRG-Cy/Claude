import type { CurrencyCode, Money } from "../engine/types";

export const CURRENCIES: Record<CurrencyCode, { decimals: number; locale: string; name: string }> = {
  USD: { decimals: 2, locale: "en-US", name: "US dollar" },
  EUR: { decimals: 2, locale: "en-IE", name: "Euro" },
  INR: { decimals: 2, locale: "en-IN", name: "Indian rupee" },
};

export const CURRENCY_CODES = Object.keys(CURRENCIES) as CurrencyCode[];

/** Rates relative to `base`: rates[X] = how many X per 1 base. rates[base] is 1. */
export interface Rates {
  base: CurrencyCode;
  asOf: string; // ISO date the provider says the rates are for
  fetchedAt: number; // epoch ms when we got them
  rates: Record<CurrencyCode, number>;
  source: string;
}

/** Round half away from zero, after clearing binary float noise (1.005 * 100 is 100.49999999999999). Never -0. */
export function roundHalfAway(x: number): number {
  const r = Math.sign(x) * Math.round(Number(Math.abs(x).toPrecision(14)));
  return r === 0 ? 0 : r;
}

export function toMinor(major: number, c: CurrencyCode): number {
  return roundHalfAway(major * 10 ** CURRENCIES[c].decimals);
}

export function toMajor(minor: number, c: CurrencyCode): number {
  return minor / 10 ** CURRENCIES[c].decimals;
}

export function money(major: number, currency: CurrencyCode): Money {
  return { minor: toMinor(major, currency), currency };
}

/** Convert integer minor units between currencies. Throws if a rate is missing or not positive. */
export function convertMinor(minor: number, from: CurrencyCode, to: CurrencyCode, r: Rates): number {
  if (from === to) return minor;
  const rf = r.rates[from];
  const rt = r.rates[to];
  if (!(rf > 0) || !(rt > 0)) throw new Error(`No rate for ${from}->${to}`);
  return toMinor((toMajor(minor, from) / rf) * rt, to);
}

export function convert(m: Money, to: CurrencyCode, r: Rates): Money {
  return { minor: convertMinor(m.minor, m.currency, to, r), currency: to };
}

export function formatMinor(minor: number, c: CurrencyCode, opts: { locale?: string; compact?: boolean } = {}): string {
  const { decimals, locale } = CURRENCIES[c];
  const whole = minor % 10 ** decimals === 0;
  return new Intl.NumberFormat(opts.locale ?? locale, {
    style: "currency",
    currency: c,
    minimumFractionDigits: whole && opts.compact ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(toMajor(minor, c));
}

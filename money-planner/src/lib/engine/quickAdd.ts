import { addDays, parseISO, toISO } from "./dates";
import type { CurrencyCode, ISODate, Money } from "./types";
import { isValidISODate, parseAmount } from "./validate";
import { toMinor } from "../currency/money";

export interface QuickAdd {
  name: string;
  amount: Money;
  category: string | null; // null = could not tell, ask the person
  date: ISODate;
}

export type QuickAddResult = { ok: true; value: QuickAdd } | { ok: false; error: string };

const KEYWORDS: Record<string, string[]> = {
  Food: ["coffee", "tea", "lunch", "dinner", "breakfast", "groceries", "grocery", "restaurant", "pizza", "burger", "snack", "snacks", "food", "cafe", "bakery", "bread", "milk", "swiggy", "zomato", "takeaway", "brunch"],
  Transport: ["uber", "ola", "taxi", "cab", "bus", "train", "metro", "fuel", "petrol", "diesel", "parking", "toll", "tram", "ticket", "rickshaw", "auto"],
  Fun: ["cinema", "movie", "movies", "concert", "game", "games", "bar", "pub", "museum", "beer", "wine", "party", "club", "theatre", "show"],
  Home: ["lamp", "furniture", "repair", "cleaning", "hardware", "ikea", "plumber", "sofa", "curtains", "tools"],
  Gifts: ["gift", "gifts", "present", "flowers", "birthday", "card"],
  Clothes: ["shirt", "shoes", "socks", "jacket", "jeans", "scarf", "dress", "clothes", "coat", "trousers", "sweater"],
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const CODES: Record<string, CurrencyCode> = { usd: "USD", eur: "EUR", inr: "INR", rs: "INR" };
const SYMBOLS: Record<string, CurrencyCode> = { $: "USD", "€": "EUR", "₹": "INR" };

function pullDate(text: string, today: ISODate): { date: ISODate | null; rest: string } {
  let m: RegExpMatchArray | null;
  if ((m = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)) && isValidISODate(m[1])) return { date: m[1], rest: text.replace(m[0], " ") };
  if ((m = text.match(/\b(day before yesterday)\b/i))) return { date: addDays(today, -2), rest: text.replace(m[0], " ") };
  if ((m = text.match(/\byesterday\b/i))) return { date: addDays(today, -1), rest: text.replace(m[0], " ") };
  if ((m = text.match(/\btoday\b/i))) return { date: today, rest: text.replace(m[0], " ") };
  if ((m = text.match(/\b(?:last\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i))) {
    const want = WEEKDAYS.indexOf(m[1].toLowerCase());
    const have = parseISO(today).getUTCDay();
    const back = ((have - want + 7) % 7) || 7; // "friday" said on a friday means last friday
    return { date: addDays(today, -back), rest: text.replace(m[0], " ") };
  }
  const mon = MONTHS.join("|");
  if ((m = text.match(new RegExp(`\\b(${mon})[a-z]*\\.?\\s+(\\d{1,2})\\b`, "i"))) || (m = text.match(new RegExp(`\\b(\\d{1,2})\\s+(${mon})[a-z]*\\b`, "i")))) {
    const monthTok = (/^\d/.test(m[1]) ? m[2] : m[1]).toLowerCase().slice(0, 3);
    const dayTok = Number(/^\d/.test(m[1]) ? m[1] : m[2]);
    const month = MONTHS.indexOf(monthTok);
    const year = parseISO(today).getUTCFullYear();
    let cand = toISO(new Date(Date.UTC(year, month, dayTok)));
    if (!isValidISODate(cand) || parseISO(cand).getUTCDate() !== dayTok) return { date: null, rest: text }; // e.g. "feb 31"
    if (cand > today) cand = toISO(new Date(Date.UTC(year - 1, month, dayTok))); // a spending date is never in the future
    return { date: cand, rest: text.replace(m[0], " ") };
  }
  return { date: null, rest: text };
}

/**
 * Turn "coffee $4.50", "lunch 12 yesterday", "€12 lunch", "₹250 auto friday", "gift for mum 60" into a payment.
 * `defaultCurrency` is used when the text names none. `categories` are the budgets that exist.
 */
export function parseQuickAdd(input: string, ctx: { today: ISODate; defaultCurrency: CurrencyCode; categories: string[] }): QuickAddResult {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Type what you spent, like coffee 4.50." };
  if (raw.length > 120) return { ok: false, error: "That is too long. Keep it short, like coffee 4.50." };

  const { date, rest } = pullDate(raw, ctx.today);
  if (date && date > ctx.today) return { ok: false, error: "That date is in the future." };

  // amount: optional symbol or code on either side of a number
  const re = /(?:([$€₹])\s*|\b(usd|eur|inr|rs)\.?\s*)?(\d[\d.,]*)(?:\s*(usd|eur|inr|rs)\b|\s*([$€₹]))?/gi;
  const all = [...rest.matchAll(re)].map((m) => ({
    m, n: parseAmount(m[3]), cur: SYMBOLS[m[1] ?? m[5] ?? ""] ?? CODES[(m[2] ?? m[4] ?? "").toLowerCase()],
    negative: rest[(m.index ?? 0) - 1] === "-",
  })).filter((x) => x.n !== null);
  const found = all.filter((x) => !x.negative);
  if (!found.length) return { ok: false, error: all.length ? "Amounts must be above zero." : "I could not find an amount. Try coffee 4.50." };
  const pick = found.find((x) => x.cur) ?? found[0];
  const currency = pick.cur ?? ctx.defaultCurrency;
  const minor = toMinor(pick.n as number, currency);
  if (minor <= 0) return { ok: false, error: "The amount rounds to zero." };

  let words = rest.replace(pick.m[0], " ").replace(/[$€₹]/g, " ").split(/\s+/).filter(Boolean);
  const lower = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // an explicit budget name wins
  let category: string | null = null;
  const explicit = words.findIndex((w) => ctx.categories.some((c) => c.toLowerCase() === lower(w)));
  if (explicit >= 0) {
    category = ctx.categories.find((c) => c.toLowerCase() === lower(words[explicit])) ?? null;
    const left = words.filter((_, i) => i !== explicit);
    if (left.length) words = left; // "uber 23 transport" -> name "uber"; "Food 12" keeps "Food" as the name
  } else {
    for (const w of words) {
      const hit = Object.entries(KEYWORDS).find(([, ks]) => ks.includes(lower(w)));
      if (hit && ctx.categories.includes(hit[0])) { category = hit[0]; break; }
    }
  }
  const name = words.join(" ").replace(/\b(for|on|at)\s*$/i, "").trim();
  const title = (name || category || "Spending");
  return { ok: true, value: { name: title.charAt(0).toUpperCase() + title.slice(1), amount: { minor, currency }, category, date: date ?? ctx.today } };
}

import type { PlannerState } from "../engine/types";
import { isValidISODate } from "../engine/validate";
import { CURRENCY_CODES } from "../currency/money";

export const STATE_KEY = "money_planner_v1";
export const RATES_KEY = "money_planner_rates_v1";
export const VERSION = 1;

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && Math.abs(n) < 1e14;
const isCur = (c: unknown) => typeof c === "string" && (CURRENCY_CODES as string[]).includes(c);
const arr = (x: unknown): x is Record<string, unknown>[] => Array.isArray(x) && x.every((i) => i && typeof i === "object");

/** Strict shape check. Anything that fails is treated as no saved data, never as partial data. */
export function isPlannerState(x: unknown): x is PlannerState {
  if (!x || typeof x !== "object") return false;
  const s = x as Record<string, unknown>;
  if (!isCur(s.homeCurrency) || !isCur(s.displayCurrency) || !isInt(s.bank) || !isValidISODate(s.lastRollover)) return false;
  if (s.startedOn !== undefined && !isValidISODate(s.startedOn)) return false;
  const p = s.pay as Record<string, unknown> | undefined;
  if (!p || !isValidISODate(p.anchor) || !["weekly", "biweekly", "monthly"].includes(p.frequency as string) || !isInt(p.income)) return false;
  if (![s.transactions, s.bills, s.goals, s.debts, s.budgets].every(arr)) return false;
  const ok =
    (s.transactions as Record<string, unknown>[]).every((t) => typeof t.id === "string" && isValidISODate(t.date) && typeof t.name === "string" && typeof t.category === "string" && isInt(t.homeMinor) && !!t.amount && isInt((t.amount as Record<string, unknown>).minor) && isCur((t.amount as Record<string, unknown>).currency)) &&
    (s.bills as Record<string, unknown>[]).every((b) => typeof b.id === "string" && typeof b.name === "string" && isInt(b.amount) && isValidISODate(b.dueDate) && typeof b.recurring === "boolean" && Array.isArray(b.paidOn) && (b.paidOn as unknown[]).every(isValidISODate)) &&
    (s.goals as Record<string, unknown>[]).every((g) => typeof g.id === "string" && typeof g.name === "string" && isInt(g.target) && isInt(g.saved) && isInt(g.perPayday)) &&
    (s.debts as Record<string, unknown>[]).every((d) => typeof d.id === "string" && typeof d.name === "string" && isInt(d.balance) && typeof d.apr === "number" && Number.isFinite(d.apr) && isInt(d.perPayday)) &&
    (s.budgets as Record<string, unknown>[]).every((b) => typeof b.category === "string" && isInt(b.limit));
  return ok;
}

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export function loadState(kv: KV): PlannerState | null {
  try {
    const raw = kv.getItem(STATE_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as { v?: number; state?: unknown };
    return j && j.v === VERSION && isPlannerState(j.state) ? j.state : null;
  } catch {
    return null;
  }
}

/** Returns false (and keeps what was there) if the browser refuses, e.g. private mode or a full disk. */
export function saveState(kv: KV, s: PlannerState): boolean {
  try {
    kv.setItem(STATE_KEY, JSON.stringify({ v: VERSION, state: s }));
    return true;
  } catch {
    return false;
  }
}

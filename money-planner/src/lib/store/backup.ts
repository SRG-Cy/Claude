import type { PlannerState } from "../engine/types";
import type { Check } from "../engine/validate";
import { isPlannerState } from "./storage";

export const MAX_BACKUP_BYTES = 5_000_000;

/**
 * Reads a backup file's text. Accepts what "Download everything" writes ({ exportedOn, state }) or a bare state.
 * Nothing is trusted: the same strict shape check as loading from the browser applies, and anything else is refused whole.
 */
export function parseBackup(text: string): Check<PlannerState> {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: "That file is too big to be a Money Planner backup." };
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { ok: false, error: "That file is not a Money Planner backup (it is not valid JSON)." }; }
  const candidate = j && typeof j === "object" && "state" in j ? (j as { state: unknown }).state : j;
  if (!isPlannerState(candidate)) return { ok: false, error: "That file is not a Money Planner backup, or it is damaged. Nothing was changed." };
  return { ok: true, value: candidate };
}

export const backupSummary = (s: PlannerState) =>
  `${s.transactions.length} payments, ${s.bills.length} bills, ${s.goals.length} goals, ${s.debts.length} debts and ${s.budgets.length} budgets, in ${s.homeCurrency}`;

import { MAX_DAYS_BEFORE, type Notified, type ReminderKind } from "../engine/reminders";

export const REMINDERS_KEY = "spendable_reminders_v1";

export interface ReminderPrefs {
  enabled: boolean;
  /** Tell me about bills due within this many days. */
  daysBefore: number;
  notified: Notified;
}

export const DEFAULT_PREFS: ReminderPrefs = { enabled: true, daysBefore: 3, notified: {} };
const KINDS: ReminderKind[] = ["soon", "today", "overdue"];

/** Whatever is stored is untrusted: anything unusable falls back to the default for that field. */
export function parsePrefs(raw: string | null): ReminderPrefs {
  let j: unknown;
  try { j = raw ? JSON.parse(raw) : null; } catch { return { ...DEFAULT_PREFS, notified: {} }; }
  if (!j || typeof j !== "object" || Array.isArray(j)) return { ...DEFAULT_PREFS, notified: {} };
  const o = j as Record<string, unknown>;
  const days = typeof o.daysBefore === "number" && Number.isInteger(o.daysBefore) && o.daysBefore >= 0 && o.daysBefore <= MAX_DAYS_BEFORE ? o.daysBefore : DEFAULT_PREFS.daysBefore;
  const notified: Notified = {};
  if (o.notified && typeof o.notified === "object" && !Array.isArray(o.notified)) {
    for (const [k, v] of Object.entries(o.notified as Record<string, unknown>)) if (KINDS.includes(v as ReminderKind) && k.length <= 200) notified[k] = v as ReminderKind;
  }
  return { enabled: typeof o.enabled === "boolean" ? o.enabled : DEFAULT_PREFS.enabled, daysBefore: days, notified };
}

export const loadPrefs = (): ReminderPrefs => { try { return parsePrefs(localStorage.getItem(REMINDERS_KEY)); } catch { return { ...DEFAULT_PREFS, notified: {} }; } };
export const savePrefs = (p: ReminderPrefs): void => { try { localStorage.setItem(REMINDERS_KEY, JSON.stringify(p)); } catch { /* private mode or full: reminders still work this session */ } };

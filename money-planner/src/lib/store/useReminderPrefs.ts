"use client";
import { useSyncExternalStore } from "react";
import { DEFAULT_PREFS, REMINDERS_KEY, parsePrefs, savePrefs, type ReminderPrefs } from "./reminderPrefs";

// One shared copy of the reminder settings, so the Settings page, the Overview strip and the notifier always agree,
// in this tab and (through the storage event) in other tabs.
let raw: string | null | undefined;
let snap: ReminderPrefs = DEFAULT_PREFS;
const subs = new Set<() => void>();

export function getPrefs(): ReminderPrefs {
  let r: string | null = null;
  try { r = localStorage.getItem(REMINDERS_KEY); } catch { /* unreadable: keep what we have */ return snap; }
  if (r !== raw) { raw = r; snap = parsePrefs(r); }
  return snap;
}

export function updatePrefs(change: (p: ReminderPrefs) => ReminderPrefs): void {
  const next = change(getPrefs());
  savePrefs(next);
  snap = next;
  try { raw = localStorage.getItem(REMINDERS_KEY); } catch { /* ignore */ }
  subs.forEach((s) => s());
}

const subscribe = (cb: () => void) => {
  subs.add(cb);
  const on = (e: StorageEvent) => { if (e.key === REMINDERS_KEY || e.key === null) cb(); };
  window.addEventListener("storage", on);
  return () => { subs.delete(cb); window.removeEventListener("storage", on); };
};

export const useReminderPrefs = (): ReminderPrefs => useSyncExternalStore(subscribe, getPrefs, () => DEFAULT_PREFS);

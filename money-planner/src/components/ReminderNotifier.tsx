"use client";
import { useEffect } from "react";
import { dueReminders, markNotified, pendingNotifications, reminderText } from "../lib/engine/reminders";
import { useApp } from "../lib/store/AppProvider";
import { getPrefs, updatePrefs, useReminderPrefs } from "../lib/store/useReminderPrefs";

/** Shows a system notification for each bill that has newly come due, once. Renders nothing. */
export default function ReminderNotifier() {
  const { state, today, fmt } = useApp();
  const { enabled, daysBefore } = useReminderPrefs();

  useEffect(() => {
    if (!enabled || typeof Notification === "undefined") return;
    const run = async () => {
      if (Notification.permission !== "granted" || document.visibilityState === "hidden") return;
      const pending = pendingNotifications(dueReminders(state, today, daysBefore), getPrefs().notified);
      if (!pending.length) return;
      // Claim them BEFORE anything is awaited: this effect can run again at once (the state changed, the tab came back),
      // and a second run must see them as already handled, or each bill would be announced twice.
      updatePrefs((p) => ({ ...p, notified: markNotified(p.notified, pending, today) }));
      const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
      const failed: typeof pending = [];
      for (const r of pending) {
        const opts = { body: `${fmt(r.amount)}. Open Spendable to mark it paid.`, tag: r.key, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png" };
        try { if (reg) await reg.showNotification(reminderText(r), opts); else new Notification(reminderText(r), opts); } catch { failed.push(r); }
      }
      // The browser refused some: forget the claim so they are tried again next time rather than silently lost.
      if (failed.length) updatePrefs((p) => { const n = { ...p.notified }; for (const f of failed) delete n[f.key]; return { ...p, notified: n }; });
    };
    run();
    const onVisible = () => { if (document.visibilityState === "visible") run(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, daysBefore, state, today, fmt]);

  return null;
}

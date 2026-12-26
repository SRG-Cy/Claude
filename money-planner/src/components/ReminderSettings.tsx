"use client";
import { useState } from "react";
import { updatePrefs, useReminderPrefs } from "../lib/store/useReminderPrefs";
import { Btn, Card, Field, inputCls } from "./ui";

const DAYS = [0, 1, 2, 3, 5, 7];
type Perm = NotificationPermission | "unsupported";
const perm = (): Perm => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

export default function ReminderSettings() {
  const prefs = useReminderPrefs();
  const [permission, setPermission] = useState<Perm>(perm);
  const [msg, setMsg] = useState<string | null>(null);

  const allow = async () => {
    try { setPermission(await Notification.requestPermission()); } catch { setPermission(perm()); }
  };
  const test = async () => {
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const opts = { body: "Reminders are on. You will see bills like this when they are due.", tag: "spendable-test", icon: "/icons/icon-192.png" };
      if (reg) await reg.showNotification("Spendable reminders", opts); else new Notification("Spendable reminders", opts);
      setMsg("Sent. Look for it in your notifications.");
    } catch { setMsg("Your browser would not show a notification."); }
  };

  return (
    <Card title="Bill reminders">
      <label className="flex items-center gap-3 text-sm font-medium">
        <input type="checkbox" className="h-5 w-5 accent-amber-600 dark:accent-amber-400" checked={prefs.enabled} onChange={(e) => updatePrefs((p) => ({ ...p, enabled: e.target.checked }))} />
        Remind me about bills
      </label>
      {prefs.enabled && (
        <div className="mt-4 max-w-xs">
          <Field label="Tell me about bills due within">
            <select className={inputCls} value={prefs.daysBefore} onChange={(e) => updatePrefs((p) => ({ ...p, daysBefore: Number(e.target.value) }))}>
              {DAYS.map((d) => <option key={d} value={d}>{d === 0 ? "the day they are due" : d === 1 ? "1 day" : `${d} days`}</option>)}
            </select>
          </Field>
        </div>
      )}
      <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
        Bills that are due or overdue show at the top of the Overview. You can also get a notification on this device.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {permission === "unsupported" && <span>This browser does not support notifications.</span>}
        {permission === "default" && <Btn variant="ghost" onClick={allow}>Allow notifications</Btn>}
        {permission === "granted" && <><span>Notifications are allowed.</span><Btn variant="ghost" onClick={test}>Send a test</Btn></>}
        {permission === "denied" && <span>Notifications are blocked. Allow them for this site in your browser settings.</span>}
      </div>
      {msg && <p role="status" className="mt-2 text-sm">{msg}</p>}
      <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">Notifications appear when Spendable is open or running in the background. A phone cannot wake a closed app without an online service, and Spendable keeps everything on your device.</p>
    </Card>
  );
}

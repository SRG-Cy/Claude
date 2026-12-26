"use client";
import { useState } from "react";
import InstallCard from "@/components/InstallCard";
import ReminderSettings from "@/components/ReminderSettings";
import { Btn, Card, Field, fmtDate, inputCls } from "@/components/ui";
import { CURRENCIES, CURRENCY_CODES, toMajor, toMinor } from "@/lib/currency/money";
import { spendingCsv } from "@/lib/engine/csv";
import type { CurrencyCode, Frequency } from "@/lib/engine/types";
import { checkAmount, checkDate } from "@/lib/engine/validate";
import { sampleState } from "@/lib/seed/sample";
import { useApp } from "@/lib/store/AppProvider";
import { backupSummary, parseBackup } from "@/lib/store/backup";
import type { PlannerState } from "@/lib/engine/types";
import { STATE_KEY, RATES_KEY } from "@/lib/store/storage";

export default function Settings() {
  const { state: s, today, dispatch, ratesInfo, ratesFor, startFresh, fmt } = useApp();
  const [home, setHome] = useState<CurrencyCode>(s.homeCurrency);
  const [homeMsg, setHomeMsg] = useState<string | null>(null);
  const [rate, setRate] = useState(s.manualRate ? String(s.manualRate.perOne) : ""); const [rateErr, setRateErr] = useState<string | null>(null);
  const [income, setIncome] = useState(String(toMajor(s.pay.income, s.homeCurrency))); const [anchor, setAnchor] = useState(s.pay.anchor); const [freq, setFreq] = useState<Frequency>(s.pay.frequency);
  const [bank, setBank] = useState(String(toMajor(s.bank, s.homeCurrency))); const [payErr, setPayErr] = useState<Record<string, string>>({}); const [saved, setSaved] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "sample" | "erase">(null);
  const cross = s.displayCurrency !== s.homeCurrency;
  const [restore, setRestore] = useState<PlannerState | null>(null); const [restoreMsg, setRestoreMsg] = useState<string | null>(null);
  const pickBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = ""; // so choosing the same file again still fires
    setRestore(null); setRestoreMsg(null);
    if (!f) return;
    const r = parseBackup(await f.text().catch(() => ""));
    if (r.ok) setRestore(r.value); else setRestoreMsg(r.error);
  };
  const doRestore = () => {
    if (!restore) return;
    dispatch({ type: "replace", state: restore }); dispatch({ type: "rollover", today });
    setRestore(null); setRestoreMsg("Restored. Paydays since the backup was made have been processed.");
  };

  const switchHome = () => {
    const r = ratesFor(s.homeCurrency);
    if (home === s.homeCurrency) return;
    // converting needs a rate for the pair; the provider rates are against the current home currency
    if (!r || r.source === "none") return setHomeMsg("Exchange rates are unavailable, so I cannot convert your money yet.");
    dispatch({ type: "changeHome", currency: home, rates: r });
    setHomeMsg(`Your amounts are now in ${home}. Each one was converted once at today's rate. Payments keep the amount you typed.`);
  };
  const saveRate = (e: React.FormEvent) => {
    e.preventDefault();
    if (rate.trim() === "") { dispatch({ type: "setManualRate", rate: undefined }); return setRateErr(null); }
    const a = checkAmount(rate, "rate");
    if (!a.ok) return setRateErr(a.error);
    setRateErr(null); dispatch({ type: "setManualRate", rate: { from: s.displayCurrency, to: s.homeCurrency, perOne: a.value } });
  };
  const savePay = (e: React.FormEvent) => {
    e.preventDefault();
    const i = checkAmount(income, "pay amount"), d = checkDate(anchor);
    const b = bank.trim() === "0" ? { ok: true as const, value: 0 } : /^-\d/.test(bank.trim()) ? (() => { const x = checkAmount(bank.trim().slice(1), "balance"); return x.ok ? { ok: true as const, value: -x.value } : x; })() : checkAmount(bank, "balance");
    const e2: Record<string, string> = {};
    if (!i.ok) e2.income = i.error; if (!d.ok) e2.anchor = d.error; if (!b.ok) e2.bank = b.error;
    setPayErr(e2); setSaved(null);
    if (Object.keys(e2).length || !i.ok || !d.ok || !b.ok) return;
    dispatch({ type: "setPay", pay: { anchor: d.value, frequency: freq, income: toMinor(i.value, s.homeCurrency) } });
    dispatch({ type: "setBank", bank: toMinor(b.value, s.homeCurrency) });
    setSaved("Saved.");
  };
  const download = () => {
    const blob = new Blob([JSON.stringify({ exportedOn: today, state: s }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `spendable-${today}.json`; a.click(); URL.revokeObjectURL(a.href);
  };
  const csv = () => {
    const blob = new Blob([spendingCsv(s, toMajor)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "spending.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const reset = (kind: "sample" | "erase") => {
    try { localStorage.removeItem(STATE_KEY); localStorage.removeItem(RATES_KEY); } catch {}
    if (kind === "sample") startFresh(sampleState(today)); else window.location.reload();
    setConfirm(null);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-3xl font-semibold">Settings</h1>

      <Card title="Currency">
        <div className="space-y-4">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Field label="Your home currency (what your bank balance, bills and budgets are kept in)">
                <select className={inputCls} value={home} onChange={(e) => { setHome(e.target.value as CurrencyCode); setHomeMsg(null); }}>{CURRENCY_CODES.map((c) => <option key={c} value={c}>{c} · {CURRENCIES[c].name}</option>)}</select>
              </Field>
            </div>
            <Btn disabled={home === s.homeCurrency} onClick={switchHome}>Switch</Btn>
          </div>
          {home !== s.homeCurrency && <p className="text-sm text-zinc-600 dark:text-zinc-400">Switching converts your bank, pay, bills, goals, debts and budgets once, at today&apos;s rate. The amounts you typed for payments are kept.</p>}
          {homeMsg && <p role="status" className="text-sm">{homeMsg}</p>}
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Rates come from {ratesInfo.source || "…"}, dated {ratesInfo.asOf ? fmtDate(ratesInfo.asOf) : "…"}{ratesInfo.stale ? " (offline, last known)" : ""}. They are daily reference rates, so they can differ a little from Google or your bank.</p>
          {cross && (
            <form onSubmit={saveRate} noValidate className="flex items-start gap-2">
              <div className="flex-1">
                <Field label={`Use my own rate: 1 ${s.displayCurrency} = ? ${s.homeCurrency} (leave empty for the market rate)`} error={rateErr}>
                  <input className={inputCls} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
                </Field>
              </div>
              <Btn type="submit" className="mt-6">Save</Btn>
            </form>
          )}
        </div>
      </Card>

      <Card title="Pay and bank">
        <form onSubmit={savePay} className="grid gap-3 sm:grid-cols-2" noValidate>
          <Field label={`Money in the bank (${s.homeCurrency})`} error={payErr.bank}><input className={inputCls} inputMode="decimal" value={bank} onChange={(e) => setBank(e.target.value)} /></Field>
          <Field label={`Each payday (${s.homeCurrency})`} error={payErr.income}><input className={inputCls} inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} /></Field>
          <Field label="A payday date" error={payErr.anchor}><input className={inputCls} type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} /></Field>
          <Field label="How often"><select className={inputCls} value={freq} onChange={(e) => setFreq(e.target.value as Frequency)}><option value="monthly">Every month</option><option value="biweekly">Every 2 weeks</option><option value="weekly">Every week</option></select></Field>
          <div className="sm:col-span-2 flex items-center gap-3"><Btn type="submit">Save</Btn>{saved && <span role="status" className="text-sm text-emerald-800 dark:text-emerald-300">{saved} Bank is now {fmt(s.bank)}.</span>}</div>
        </form>
      </Card>

      <ReminderSettings />

      <InstallCard />

      <Card title="Your data">
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">Everything is saved in this browser only. Download a copy now and then.</p>
        <div className="flex flex-wrap gap-2"><Btn variant="ghost" onClick={download}>Download everything (JSON)</Btn><Btn variant="ghost" onClick={csv}>Download spending (CSV)</Btn></div>
        <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <Field label="Restore from a backup (JSON)"><input type="file" accept=".json,application/json" className={inputCls} onChange={pickBackup} /></Field>
          {restore && (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span>This backup has {backupSummary(restore)}. Restoring replaces everything you have now. Sure?</span>
              <Btn variant="danger" onClick={doRestore}>Yes, restore it</Btn><Btn variant="ghost" onClick={() => setRestore(null)}>Cancel</Btn>
            </div>
          )}
          {restoreMsg && <p role="status" className="mt-3 text-sm">{restoreMsg}</p>}
        </div>
      </Card>

      <Card title="Start over">
        <div className="flex flex-wrap items-center gap-2">
          {confirm === null ? (
            <><Btn variant="ghost" onClick={() => setConfirm("sample")}>Reload the sample data</Btn><Btn variant="danger" onClick={() => setConfirm("erase")}>Erase everything</Btn></>
          ) : (
            <><span role="alert" className="text-sm">{confirm === "sample" ? "This replaces everything you entered with the sample data." : "This permanently erases everything you entered."} Sure?</span>
              <Btn variant="danger" onClick={() => reset(confirm)}>Yes, {confirm === "sample" ? "replace it" : "erase it"}</Btn><Btn variant="ghost" onClick={() => setConfirm(null)}>Cancel</Btn></>
          )}
        </div>
      </Card>
    </div>
  );
}

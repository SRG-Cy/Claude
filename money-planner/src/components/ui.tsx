"use client";
import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import { parseISO } from "../lib/engine/dates";
import { formatMinor, toMinor } from "../lib/currency/money";
import type { CurrencyCode } from "../lib/engine/types";

export const fmtDate = (iso: string) => parseISO(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
/** Like fmtDate, but adds the year when it is not the current one, so "Jun 7" a year away is not misread. */
export const fmtDateY = (iso: string, today: string) => parseISO(iso).toLocaleDateString(undefined, iso.slice(0, 4) === today.slice(0, 4) ? { month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** "November 2026" from "2026-11". */
export const fmtMonth = (m: string, style: "long" | "short" = "long") => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)).toLocaleDateString(undefined, style === "long" ? { month: "long", year: "numeric", timeZone: "UTC" } : { month: "short", timeZone: "UTC" });

/** A comfortable "one tap" amount in each currency, in major units. */
export const STEP: Record<CurrencyCode, number> = { USD: 10, EUR: 10, INR: 500 };
/** A round amount shown in the display currency, e.g. ₹1,000, so buttons never show conversion crumbs like ₹999.90. */
export const nice = (major: number, c: CurrencyCode) => formatMinor(toMinor(major, c), c, { compact: true });
export const TAP: Record<CurrencyCode, number> = { USD: 20, EUR: 20, INR: 1000 };

export function Card({ title, children, action, className = "" }: { title?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between">
          {title && <h2 className="text-sm font-medium text-zinc-600 dark:text-zinc-400">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * `once` ignores the second click of a double-click. After a click the list often re-flows and the next row slides
 * under the pointer, so a fast double-tap would otherwise act on two rows (pay two bills, delete two payments).
 * It is on by default for destructive buttons. Keyboard and screen-reader activation (detail 0) is never affected.
 */
export function Btn({ children, variant = "solid", once, onClick, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "solid" | "ghost" | "danger"; once?: boolean }) {
  const v = { solid: "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200", ghost: "border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800", danger: "border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950" }[variant];
  const guard = once ?? variant === "danger";
  return <button type="button" {...p} onClick={onClick && ((e) => { if (guard && e.detail > 1) return; onClick(e); })} className={`rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-40 ${v} ${p.className ?? ""}`}>{children}</button>;
}

/** A labelled control. The label points at the control by id, so a <select>'s options never leak into its name. */
export function Field({ label, error, children }: { label: string; error?: string | null; children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }> }) {
  const id = useId();
  return (
    <div className="block text-sm">
      <label htmlFor={id} className="mb-1 block text-zinc-600 dark:text-zinc-400">{label}</label>
      {cloneElement(children, { id, "aria-invalid": error ? true : undefined, "aria-describedby": error ? id + "-err" : undefined })}
      {error && <span id={id + "-err"} role="alert" className="mt-1 block text-red-700 dark:text-red-300">{error}</span>}
    </div>
  );
}

export const inputCls = "w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

export function Bar({ pct, tone = "ok", label }: { pct: number; tone?: "ok" | "warn" | "bad"; label: string }) {
  const c = { ok: "bg-emerald-600", warn: "bg-amber-500", bad: "bg-red-600" }[tone];
  return (
    <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" role="progressbar" aria-label={label} aria-valuenow={Math.min(100, Math.max(0, Math.round(pct)))} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full ${c}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

export const toneFor = (pct: number) => (pct >= 100 ? "bad" : pct >= 80 ? "warn" : "ok") as "ok" | "warn" | "bad";

export const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

/** A labelled slider for "what if" questions. The value is read out as text, e.g. "$30 more each payday". */
export function Slider({ label, value, min = 0, max, step, onChange, text }: { label: string; value: number; min?: number; max: number; step: number; onChange: (v: number) => void; text: string }) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-sm">
        <label htmlFor={id} className="text-zinc-600 dark:text-zinc-400">{label}</label>
        <output htmlFor={id} className="font-medium tabular-nums">{text}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} className="h-6 w-full accent-emerald-700 dark:accent-emerald-400" />
    </div>
  );
}

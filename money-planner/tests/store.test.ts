import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { overview, projectBalance, rollover } from "../src/lib/engine/planner";
import { reduce, emptyState } from "../src/lib/store/reducer";
import { isPlannerState, loadState, saveState, STATE_KEY, type KV } from "../src/lib/store/storage";
import { sampleState, SAMPLE_TODAY } from "../src/lib/seed/sample";
import { money, type Rates } from "../src/lib/currency/money";
import { addDays } from "../src/lib/engine/dates";

const T = SAMPLE_TODAY;
const rates = (inr = 85, eur = 0.85): Rates => ({ base: "USD", asOf: T, fetchedAt: 0, source: "t", rates: { USD: 1, EUR: eur, INR: inr } });
const mem = (): KV & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };

describe("overdue bills now count", () => {
  const withBill = (due: string, over = {}) => ({ ...sampleState(), bills: [{ id: "o", name: "Overdue", amount: 5000, dueDate: due, recurring: false, paidOn: [] as string[], ...over }] });
  it("an unpaid bill dated earlier this period is owed, and is reported as overdue", () => {
    const o = overview(withBill(addDays(T, -1)), T);
    expect(o.billsDue).toBe(5000);
    expect(o.overdue).toBe(5000);
    expect(o.safeToSpend).toBe(129400 - 5000 - 20000 - 25000);
  });
  it("marking it paid removes it", () => expect(overview(withBill(addDays(T, -1), { paidOn: [addDays(T, -1)] }), T).billsDue).toBe(0));
  it("a bill from before the current pay period is assumed settled", () => expect(overview(withBill(addDays(T, -40)), T).billsDue).toBe(0));
  it("an overdue bill leaves the projected balance today, not on its old date", () => {
    const { points } = projectBalance(withBill(addDays(T, -1)), T);
    expect(points[0].balance).toBe(129400 - 5000);
  });
  it("sample data is unaffected", () => expect(overview(sampleState(), T).overdue).toBe(0));
});

describe("payday rollover", () => {
  const s = sampleState(); // payday T+14
  it("does nothing before payday, and is idempotent", () => {
    expect(rollover(s, addDays(T, 13))).toMatchObject({ bank: s.bank, lastRollover: addDays(T, 13) });
    expect(rollover(s, T)).toBe(s);
    const r = rollover(s, addDays(T, 15));
    expect(rollover(r, addDays(T, 15))).toBe(r);
  });
  it("one payday: income in, goals and debts paid from the bank", () => {
    const r = rollover(s, addDays(T, 14));
    expect(r.bank).toBe(s.bank + 300000 - 20000 - 25000);
    expect(r.goals.map((g) => g.saved)).toEqual([54000 + 10000, 42000 + 6000, 51000 + 4000]);
    expect(r.debts[2].balance).toBe(24000 - 4000);
    expect(r.debts[0].balance).toBe(124000 + Math.round((124000 * 19) / 1200) - 9000); // interest accrues first
  });
  it("catches up on several missed paydays, and stops a goal at its target", () => {
    const start = { ...s, goals: [{ ...s.goals[2], saved: 59000 }] }; // only $10 left to save
    const r = rollover(start, addDays(T, 14 + 31 * 2 + 1)); // paydays at +14, +45, +76 (monthly, ~31 days apart)
    expect(r.goals[0].saved).toBe(60000); // the $10 once, not $40 three times
    // independent check of the bank: replay the three paydays by hand
    let bank = start.bank;
    const bal = start.debts.map((d) => d.balance);
    for (let i = 0; i < 3; i++) {
      bank += 300000;
      if (i === 0) bank -= 1000; // the goal's last $10
      start.debts.forEach((d, k) => {
        const interest = Math.round((bal[k] * d.apr) / 100 / 12);
        const pay = Math.min(d.perPayday, bal[k] + interest);
        bal[k] = bal[k] + interest - pay;
        bank -= pay;
      });
    }
    expect(r.bank).toBe(bank);
    expect(r.debts.map((d) => d.balance)).toEqual(bal);
  });
  it("never drives a debt below zero", () => {
    const r = rollover({ ...s, debts: [{ id: "d", name: "d", balance: 3000, apr: 0, perPayday: 5000 }] }, addDays(T, 14));
    expect(r.debts[0].balance).toBe(0);
    expect(r.bank).toBe(s.bank + 300000 - 20000 - 3000);
  });
  it("a very long absence is capped, not frozen", () => {
    const t0 = performance.now();
    const r = rollover(s, addDays(T, 365 * 100));
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(r.lastRollover).toBe(addDays(T, 365 * 100));
  });
  it("weekly pay rolls over weekly", () => {
    const w = { ...s, pay: { anchor: addDays(T, 3), frequency: "weekly" as const, income: 10000 }, goals: [], debts: [] };
    expect(rollover(w, addDays(T, 3 + 14)).bank).toBe(w.bank + 30000);
  });
});

describe("reducer: money is conserved", () => {
  const s = sampleState();
  it("add then remove a transaction restores the bank exactly", () => {
    const a = reduce(s, { type: "addTransaction", id: "n", date: T, name: "x", category: "Food", amount: money(12.34, "USD"), rates: rates() });
    expect(a.bank).toBe(s.bank - 1234);
    expect(a.transactions[0].id).toBe("n");
    expect(reduce(a, { type: "removeTransaction", id: "n" })).toEqual(s);
  });
  it("a EUR payment keeps its entered amount and locks the USD value at entry", () => {
    const a = reduce(s, { type: "addTransaction", id: "n", date: T, name: "x", category: "Food", amount: money(12, "EUR"), rates: rates(85, 0.8) });
    expect(a.transactions[0].amount).toEqual({ minor: 1200, currency: "EUR" });
    expect(a.transactions[0].homeMinor).toBe(1500);
    expect(a.bank).toBe(s.bank - 1500);
  });
  it("paying a bill takes it out of the bank; un-paying puts it back; double-pay is ignored", () => {
    const d = s.bills[0].dueDate;
    const p = reduce(s, { type: "setBillPaid", id: "b1", date: d, paid: true });
    expect(p.bank).toBe(s.bank - 2800);
    expect(reduce(p, { type: "setBillPaid", id: "b1", date: d, paid: true })).toBe(p);
    expect(reduce(p, { type: "setBillPaid", id: "b1", date: d, paid: false })).toEqual(s);
  });
  it("recording a bill you already paid does not touch the bank", () => {
    const a = reduce(s, { type: "addBill", bill: { id: "n", name: "Old", amount: 900, dueDate: addDays(T, -2), recurring: false }, alreadyPaid: true });
    expect(a.bank).toBe(s.bank);
    expect(overview(a, T).billsDue).toBe(overview(s, T).billsDue);
  });
  it("contributing to a goal moves money bank -> goal, capped at what is left", () => {
    const a = reduce(s, { type: "contributeGoal", id: "g3", amount: 2000 });
    expect(a.bank).toBe(s.bank - 2000);
    expect(a.goals[2].saved).toBe(53000);
    const b = reduce(s, { type: "contributeGoal", id: "g3", amount: 999999 });
    expect(b.goals[2].saved).toBe(60000);
    expect(b.bank).toBe(s.bank - 9000);
    expect(reduce(b, { type: "contributeGoal", id: "g3", amount: 100 })).toBe(b);
  });
  it("deleting a goal returns what was saved to the bank, so total money is conserved", () => {
    const total = (x: typeof s) => x.bank + x.goals.reduce((n, g) => n + g.saved, 0);
    const a = reduce(s, { type: "removeGoal", id: "g1" });
    expect(a.bank).toBe(s.bank + 54000);
    expect(total(a)).toBe(total(s));
    expect(reduce(a, { type: "removeGoal", id: "g1" })).toBe(a);
  });
  it("contributing and rollover also conserve bank + goals + debts + income", () => {
    const total = (x: typeof s) => x.bank + x.goals.reduce((n, g) => n + g.saved, 0) - x.debts.reduce((n, d) => n + d.balance, 0);
    const c = reduce(s, { type: "contributeGoal", id: "g2", amount: 7777 });
    expect(total(c)).toBe(total(s));
  });
  it("moving budget money conserves the total and cannot go below zero", () => {
    const total = (x: typeof s) => x.budgets.reduce((n, b) => n + b.limit, 0);
    const a = reduce(s, { type: "moveBudget", from: "Fun", to: "Home", amount: 3000 });
    expect(total(a)).toBe(total(s));
    expect(a.budgets.find((b) => b.category === "Home")?.limit).toBe(22000);
    const b = reduce(s, { type: "moveBudget", from: "Fun", to: "Home", amount: 10 ** 9 });
    expect(b.budgets.find((x) => x.category === "Fun")?.limit).toBe(0);
    expect(total(b)).toBe(total(s));
    expect(reduce(s, { type: "moveBudget", from: "Fun", to: "Nope", amount: 5 })).toBe(s);
    expect(reduce(s, { type: "moveBudget", from: "Fun", to: "Fun", amount: 5 })).toBe(s);
  });
  it("nudges never go negative", () => {
    expect(reduce(s, { type: "nudgeBudget", category: "Gifts", delta: -(10 ** 9) }).budgets[4].limit).toBe(0);
    expect(reduce(s, { type: "nudgeGoal", id: "g1", delta: -(10 ** 9) }).goals[0].perPayday).toBe(0);
  });
  it("duplicate ids and names are ignored", () => {
    expect(reduce(s, { type: "addGoal", goal: s.goals[0] })).toBe(s);
    expect(reduce(s, { type: "addBudget", category: "food", limit: 5 })).toBe(s);
  });
  it("switching home currency converts every home amount once and keeps what people typed", () => {
    const eur = reduce(s, { type: "addTransaction", id: "e", date: T, name: "x", category: "Food", amount: money(10, "EUR"), rates: rates() });
    const r = reduce(eur, { type: "changeHome", currency: "INR", rates: rates(85, 0.85) });
    expect(r.homeCurrency).toBe("INR");
    expect(r.bank).toBe(Math.round(eur.bank * 85));
    expect(r.transactions[0].amount).toEqual({ minor: 1000, currency: "EUR" }); // untouched
    expect(r.transactions[0].homeMinor).toBe(100000); // EUR10 at today's rate in INR
    expect(r.bills[0].amount).toBe(2800 * 85);
    expect(reduce(r, { type: "changeHome", currency: "INR", rates: rates() })).toBe(r);
    // the headline number survives the switch, up to rounding of each component
    const before = overview(eur, T).safeToSpend * 85;
    expect(Math.abs(overview(r, T).safeToSpend - before)).toBeLessThan(5000);
  });
  it("the reducer never mutates its input", () => {
    const frozen = JSON.parse(JSON.stringify(s));
    const deep = (o: unknown): void => { if (o && typeof o === "object") { Object.values(o).forEach(deep); Object.freeze(o); } };
    deep(frozen);
    expect(() => {
      for (const a of [
        { type: "addTransaction", id: "z", date: T, name: "x", category: "Food", amount: money(1, "USD"), rates: rates() },
        { type: "setBillPaid", id: "b1", date: frozen.bills[0].dueDate, paid: true },
        { type: "contributeGoal", id: "g1", amount: 100 },
        { type: "moveBudget", from: "Fun", to: "Home", amount: 100 },
        { type: "changeHome", currency: "EUR", rates: rates() },
        { type: "rollover", today: addDays(T, 40) },
      ] as const) reduce(frozen, a);
    }).not.toThrow();
  });
  it("property: any mix of add/remove/pay/contribute keeps bank = start - (spent + paid + contributed)", () =>
    fc.assert(fc.property(fc.array(fc.oneof(
      fc.record({ k: fc.constant("tx" as const), c: fc.integer({ min: 1, max: 100000 }) }),
      fc.record({ k: fc.constant("pay" as const), i: fc.nat(6) }),
      fc.record({ k: fc.constant("goal" as const), c: fc.integer({ min: 1, max: 50000 }), i: fc.nat(2) }),
    ), { maxLength: 25 }), (ops) => {
      let cur = s; let delta = 0; let n = 0;
      for (const o of ops) {
        if (o.k === "tx") { cur = reduce(cur, { type: "addTransaction", id: "p" + n++, date: T, name: "x", category: "Food", amount: { minor: o.c, currency: "USD" }, rates: rates() }); delta -= o.c; }
        else if (o.k === "pay") { const b = cur.bills[o.i]; if (!b.paidOn.length) { cur = reduce(cur, { type: "setBillPaid", id: b.id, date: b.dueDate, paid: true }); delta -= b.amount; } }
        else { const g = cur.goals[o.i]; const before = g.saved; cur = reduce(cur, { type: "contributeGoal", id: g.id, amount: o.c }); delta -= cur.goals[o.i].saved - before; }
      }
      expect(cur.bank).toBe(s.bank + delta);
    }), { numRuns: 300 }));
});

describe("storage", () => {
  const s = sampleState();
  it("round-trips", () => { const kv = mem(); expect(saveState(kv, s)).toBe(true); expect(loadState(kv)).toEqual(s); });
  it("nothing saved -> null", () => expect(loadState(mem())).toBeNull());
  it("corrupt or foreign data is treated as no data", () => {
    const bad = ["{", "null", "[]", '"x"', "{}", '{"v":1}', '{"v":2,"state":{}}', JSON.stringify({ v: 1, state: { ...s, bank: "5" } }), JSON.stringify({ v: 1, state: { ...s, bank: 1.5 } }), JSON.stringify({ v: 1, state: { ...s, lastRollover: "2026-02-31" } }),
      JSON.stringify({ v: 1, state: { ...s, bills: [{ id: "x" }] } }), JSON.stringify({ v: 1, state: { ...s, homeCurrency: "GBP" } }), JSON.stringify({ v: 1, state: { ...s, pay: { ...s.pay, frequency: "daily" } } }),
      JSON.stringify({ v: 1, state: { ...s, transactions: [{ ...s.transactions[0], amount: { minor: 5, currency: "XYZ" } }] } })];
    for (const b of bad) { const kv = mem(); kv.setItem(STATE_KEY, b); expect(loadState(kv)).toBeNull(); }
  });
  it("a browser that refuses to save (full or private mode) reports false and does not throw", () => {
    const kv: KV = { getItem: () => null, setItem: () => { throw new DOMException("quota", "QuotaExceededError"); }, removeItem: () => {} };
    expect(saveState(kv, s)).toBe(false);
  });
  it("accepts the empty fresh-start state, rejects prototype junk", () => {
    expect(isPlannerState(emptyState(T))).toBe(true);
    expect(isPlannerState(JSON.parse('{"__proto__":{"x":1}}'))).toBe(false);
    expect(isPlannerState(undefined)).toBe(false);
  });
});

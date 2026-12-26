import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../src/lib/engine/dates";
import { dueReminders, markNotified, pendingNotifications, reminderText, type Reminder } from "../src/lib/engine/reminders";
import { parsePrefs, DEFAULT_PREFS } from "../src/lib/store/reminderPrefs";
import { demoState, SAMPLE_TODAY } from "./fixtures/demoSample";
import type { PlannerState } from "../src/lib/engine/types";

const T = SAMPLE_TODAY;
const withBills = (bills: PlannerState["bills"]): PlannerState => ({ ...demoState(T), bills });
const bill = (id: string, name: string, date: string, extra: Partial<PlannerState["bills"][number]> = {}) => ({ id, name, amount: 1000, dueDate: date, recurring: false, paidOn: [], ...extra }) as PlannerState["bills"][number];

describe("dueReminders", () => {
  it("classifies overdue, today and soon, and ignores later and paid bills", () => {
    const s = withBills([bill("a", "Gym", addDays(T, -2)), bill("b", "Phone", T), bill("c", "Music", addDays(T, 1)), bill("d", "Net", addDays(T, 3)), bill("e", "Later", addDays(T, 4)), bill("f", "Paid", T, { paidOn: [T] })]);
    const r = dueReminders(s, T, 3);
    expect(r.map((x) => [x.name, x.kind, x.daysAway])).toEqual([["Gym", "overdue", -2], ["Phone", "today", 0], ["Music", "soon", 1], ["Net", "soon", 3]]);
  });
  it("the day window is inclusive and clamped", () => {
    const s = withBills([bill("a", "Edge", addDays(T, 14)), bill("b", "Past", addDays(T, 15))]);
    expect(dueReminders(s, T, 14).map((x) => x.name)).toEqual(["Edge"]);
    expect(dueReminders(s, T, 99).map((x) => x.name)).toEqual(["Edge"]);
    // a nonsense day count behaves as "only today and overdue", never as a wider window
    const today2 = withBills([bill("t", "Today", T), bill("y", "Yest", addDays(T, -1)), bill("n", "Next", addDays(T, 1))]);
    const base = dueReminders(today2, T, 0).map((x) => x.name);
    expect(base).toEqual(["Yest", "Today"]);
    expect(dueReminders(today2, T, -5).map((x) => x.name)).toEqual(base);
    expect(dueReminders(today2, T, Number.NaN).map((x) => x.name)).toEqual(base);
    expect(dueReminders(today2, T, Number.POSITIVE_INFINITY).map((x) => x.name)).toEqual(base);
    expect(dueReminders(today2, T, 0.9).map((x) => x.name)).toEqual(base);
  });
  it("agrees with the overview about what is overdue", () => {
    const s = withBills([bill("a", "Old", addDays(T, -3))]);
    expect(dueReminders(s, T, 0)).toHaveLength(1);
  });
  it("a recurring bill gives one reminder per occurrence in the window", () => {
    const s = withBills([bill("a", "Rent", addDays(T, -60), { recurring: true })]);
    const r = dueReminders(s, T, 14);
    expect(new Set(r.map((x) => x.key)).size).toBe(r.length);
  });
  it("keys are stable per bill and date", () => {
    const s = withBills([bill("a", "Phone", T)]);
    expect(dueReminders(s, T, 3)[0].key).toBe(`a:${T}`);
    expect(dueReminders(s, addDays(T, 1), 3)[0]?.key).toBe(`a:${T}`);
  });
});

describe("pendingNotifications and markNotified", () => {
  const r = (key: string, kind: Reminder["kind"]): Reminder => ({ key, billId: "x", name: "N", amount: 1, date: T, kind, daysAway: 0 });
  it("announces new ones once, and again only when more urgent", () => {
    expect(pendingNotifications([r("a:1", "soon")], {})).toHaveLength(1);
    expect(pendingNotifications([r("a:1", "soon")], { "a:1": "soon" })).toHaveLength(0);
    expect(pendingNotifications([r("a:1", "today")], { "a:1": "soon" })).toHaveLength(1);
    expect(pendingNotifications([r("a:1", "overdue")], { "a:1": "today" })).toHaveLength(1);
    expect(pendingNotifications([r("a:1", "soon")], { "a:1": "overdue" })).toHaveLength(0);
    expect(pendingNotifications([r("a:1", "today")], { "a:1": "today" })).toHaveLength(0);
  });
  it("remembers what it sent, and forgets entries older than 60 days", () => {
    const old = `z:${addDays(T, -61)}`, recent = `y:${addDays(T, -60)}`;
    const n = markNotified({ [old]: "soon", [recent]: "soon", junk: "soon" }, [r(`a:${T}`, "today")], T);
    expect(n).toEqual({ [recent]: "soon", [`a:${T}`]: "today" });
  });
  it("opening the app many times announces each thing once (property)", () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: -3, max: 6 }), { maxLength: 8 }), fc.integer({ min: 1, max: 12 }), (offsets, opens) => {
      const s = withBills(offsets.map((o, i) => bill(`b${i}`, `Bill ${i}`, addDays(T, o))));
      let notified = {}; let sent = 0;
      for (let k = 0; k < opens; k++) { const p = pendingNotifications(dueReminders(s, T, 3), notified); sent += p.length; notified = markNotified(notified, p, T); }
      expect(sent).toBe(dueReminders(s, T, 3).length);
    }), { numRuns: 300 });
  });
});

describe("reminderText", () => {
  const mk = (kind: Reminder["kind"], daysAway: number): Reminder => ({ key: "k", billId: "b", name: "Phone", amount: 1, date: T, kind, daysAway });
  it("reads naturally", () => {
    expect(reminderText(mk("today", 0))).toBe("Phone is due today");
    expect(reminderText(mk("soon", 1))).toBe("Phone is due tomorrow");
    expect(reminderText(mk("soon", 3))).toBe("Phone is due in 3 days");
    expect(reminderText(mk("overdue", -1))).toBe("Phone was due yesterday");
    expect(reminderText(mk("overdue", -4))).toBe("Phone was due 4 days ago");
  });
});

describe("parsePrefs", () => {
  it("defaults on anything unusable", () => {
    for (const raw of [null, "", "{", "null", "[]", "5", '"x"']) expect(parsePrefs(raw)).toEqual(DEFAULT_PREFS);
  });
  it("keeps good fields and repairs bad ones one by one", () => {
    expect(parsePrefs(JSON.stringify({ enabled: false, daysBefore: 7, notified: { "a:2026-01-01": "today" } }))).toEqual({ enabled: false, daysBefore: 7, notified: { "a:2026-01-01": "today" } });
    expect(parsePrefs(JSON.stringify({ enabled: "yes", daysBefore: 99, notified: { a: "bogus", b: "soon" } }))).toEqual({ enabled: true, daysBefore: 3, notified: { b: "soon" } });
    expect(parsePrefs(JSON.stringify({ daysBefore: 2.5 })).daysBefore).toBe(3);
    expect(parsePrefs(JSON.stringify({ daysBefore: 14 })).daysBefore).toBe(14);
    expect(parsePrefs(JSON.stringify({ daysBefore: 15 })).daysBefore).toBe(3);
    expect(parsePrefs(JSON.stringify({ daysBefore: 0 })).daysBefore).toBe(0);
    expect(parsePrefs(JSON.stringify({ daysBefore: -1 })).daysBefore).toBe(3);
    expect(parsePrefs(JSON.stringify({ notified: { ["k".repeat(201)]: "soon", ["k".repeat(200)]: "soon" } })).notified).toEqual({ ["k".repeat(200)]: "soon" });
  });
});

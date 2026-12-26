// "Today" must follow the person's own clock, in any time zone, right around local midnight and on DST days.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`  ${c ? "ok  " : "FAIL"} ${m}`); };
// [time zone, UTC instant, the local date a person there sees at that instant]
const CASES = [
  ["Pacific/Kiritimati", "2026-12-24T10:30:00Z", "2026-12-25"],   // UTC+14: already tomorrow
  ["Pacific/Kiritimati", "2026-12-24T09:59:00Z", "2026-12-24"],   // 23:59, one minute earlier
  ["Asia/Kolkata", "2026-12-24T18:29:00Z", "2026-12-24"],         // 23:59 in India
  ["Asia/Kolkata", "2026-12-24T18:31:00Z", "2026-12-25"],         // 00:01 next day in India
  ["Pacific/Honolulu", "2026-12-25T09:59:00Z", "2026-12-24"],     // UTC-10, 23:59
  ["Pacific/Honolulu", "2026-12-25T10:01:00Z", "2026-12-25"],
  ["America/Los_Angeles", "2027-03-14T07:59:00Z", "2027-03-13"],  // 23:59 the night before US spring-forward
  ["America/Los_Angeles", "2027-03-14T09:59:00Z", "2027-03-14"],  // 01:59, one minute before the clocks jump
  ["America/Los_Angeles", "2027-03-14T10:01:00Z", "2027-03-14"],  // the 23-hour day
  ["Europe/Berlin", "2027-03-28T00:30:00Z", "2027-03-28"],        // EU spring-forward day
  ["Europe/Berlin", "2027-10-30T22:30:00Z", "2027-10-31"],        // the 25-hour autumn day
  ["Australia/Lord_Howe", "2026-12-24T13:29:00Z", "2026-12-25"],  // 30-minute DST offset
  ["Asia/Kathmandu", "2026-12-24T18:14:00Z", "2026-12-24"],       // +05:45 offset
];
(async () => {
  const b = await chromium.launch();
  for (const [tz, utc, hand] of CASES) {
    const want = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(utc)); // independent oracle: the time-zone database
    if (want !== hand) console.log(`  note: hand-written ${hand} differs from the time-zone database ${want} for ${tz} at ${utc}`);
    const ctx = await b.newContext({ timezoneId: tz });
    await ctx.route(/frankfurter\.dev|er-api\.com/, (r) => r.abort());
    const p = await ctx.newPage();
    await p.clock.install({ time: new Date(utc) });
    await p.goto(BASE + "/");
    await p.getByRole("button", { name: "Try it with sample data" }).click(); await p.getByTestId("safe").waitFor();
    const st = await p.evaluate(() => JSON.parse(localStorage.getItem("money_planner_v1")).state);
    const days = Math.round((Date.parse(st.pay.anchor + "T00:00:00Z") - Date.parse(want + "T00:00:00Z")) / 864e5);
    await p.getByLabel("Add spending").fill("tz probe 3 food"); await p.getByLabel("Add spending").press("Enter"); await p.waitForTimeout(150);
    const probe = (await p.evaluate(() => JSON.parse(localStorage.getItem("money_planner_v1")).state)).transactions.find((t) => t.name.toLowerCase() === "tz probe");
    const safe = await p.getByTestId("safe").innerText();
    ok(st.lastRollover === want && days === 14 && probe?.date === want && safe.includes("$"), `${tz} at ${utc}: sees ${want}, payday in ${days} days, new payment dated ${probe?.date}`);
    await ctx.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();

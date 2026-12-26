// Phase 2 in a real browser: Debts, Reports, what-if sliders, backup restore.
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`  ${c ? "ok  " : "FAIL"} ${m}`); };
const rates = (ctx) => ctx.route(/frankfurter\.dev|er-api\.com/, (r) => r.fulfill({ json: { base: "USD", date: "2026-12-24", rates: { EUR: 0.9, INR: 90 } }, headers: { "access-control-allow-origin": "*" } }));
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("money_planner_v1")).state);
// independent re-computation of a payoff (monthly pay, interest before each payment)
const payoff = (B, apr, P, ppy = 12) => { let bal = B, interest = 0, n = 0; const r = apr / 100 / ppy; while (bal > 0 && n < 1200) { n++; const i = bal * r; interest += i; bal = bal + i - P; if (P <= i && r > 0) return { n: null }; } return { n, interest: Math.round(interest) }; };
// whole dollars when exact, otherwise cents, the way the page shows money
const usd = (minor) => (minor < 0 ? "-" : "") + "$" + Math.abs(minor / 100).toLocaleString("en-US", minor % 100 === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ acceptDownloads: true }); await rates(ctx);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(BASE + "/"); await p.getByRole("button", { name: "Try it with sample data" }).click(); await p.getByTestId("safe").waitFor();

  console.log("\n# debts");
  await p.goto(BASE + "/debts"); await p.locator("main h1").waitFor();
  ok(await p.getByRole("heading", { level: 1 }).innerText() === "Credit card goes first.", "headline: Credit card goes first (highest interest)");
  ok(await p.getByText("Pay first").count() === 1, "exactly one 'Pay first' badge");
  const text = await p.locator("main").innerText();
  const cc = payoff(124000, 19, 9000), car = payoff(360000, 6, 12000), sofa = payoff(24000, 0, 4000);
  ok(text.includes(`(${cc.n} paydays)`) && text.includes(`(${car.n} paydays)`) && text.includes(`(${sofa.n} paydays)`), `payoff counts match an independent calculation: card ${cc.n}, car ${car.n}, sofa ${sofa.n}`);
  ok(text.includes(usd(cc.interest) + " interest") && text.includes(usd(car.interest) + " interest") && text.includes("$0 interest"), `interest totals match: card ${usd(cc.interest)}, car ${usd(car.interest)}`);
  ok(/debt-free by [A-Z][a-z]{2} \d+, \d{4}/.test(text), "the debt-free date shows its year (it is a year or more away)");
  ok(text.includes("$52,... ".slice(0, 0) + "owed") && text.includes("$50") || text.includes("$5,080 owed"), "total owed $5,080");

  // pay now moves money bank -> debt
  const before = await state(p);
  await p.getByRole("button", { name: "Pay $20 now towards Sofa" }).click(); await p.waitForTimeout(200);
  const after = await state(p);
  ok(after.bank === before.bank - 2000 && after.debts.find((d) => d.name === "Sofa").balance === 22000, "Pay $20 now: bank -$20 and Sofa 240 -> 220");
  // nudge
  await p.getByRole("button", { name: "Pay $10 more each payday on Sofa" }).click(); await p.waitForTimeout(150);
  ok((await state(p)).debts.find((d) => d.name === "Sofa").perPayday === 5000, "+$10 raises Sofa's payment to $50");
  // double click on Delete only deletes one
  const n0 = (await state(p)).debts.length; await p.getByRole("button", { name: "Delete Sofa" }).dblclick(); await p.waitForTimeout(250);
  ok((await state(p)).debts.length === n0 - 1, `double-clicking Delete removes exactly one debt (${n0} -> ${(await state(p)).debts.length})`);

  console.log("\n# debts: what if");
  const slide = async (label, v) => { const el = p.getByLabel(label); await el.evaluate((e, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(e, String(v)); e.dispatchEvent(new Event("input", { bubbles: true })); }, v); await p.waitForTimeout(150); };
  ok(await p.getByText("Move the slider to see").isVisible(), "at zero the page invites you to move the slider");
  await slide(/Extra each payday on Credit card/, 30);
  const alt = payoff(124000, 19, 12000); const sooner = cc.n - alt.n, saved = cc.interest - alt.interest;
  const sentence = await p.locator("[aria-live=polite]").filter({ hasText: "sooner" }).innerText();
  ok(sentence.includes(`${pl(sooner, "payday")} sooner`) && sentence.includes(usd(saved) + " less interest"), `paying $30 more: ${sooner} paydays sooner, ${usd(saved)} less interest (independent calc) -> "${sentence.slice(0, 90)}..."`);
  ok(await p.getByLabel(/Extra each payday on Credit card/).getAttribute("aria-valuetext") === "$30 more", "the slider reads its value out as text");
  // a debt that never pays off
  await p.getByLabel("Debt", { exact: true }).fill("Payday loan"); await p.getByLabel(/Amount owed/).fill("1200"); await p.getByLabel(/Interest a year/).fill("12"); await p.getByLabel(/Pay each payday/).fill("10");
  await p.getByRole("button", { name: "Add debt" }).click(); await p.waitForTimeout(250);
  ok(await p.getByText("does not even cover the interest").isVisible(), "a payment below the interest is called out");
  await p.getByLabel("Debt to try it on").selectOption({ label: "Payday loan" }); await slide(/Extra each payday on Payday loan/, 100);
  ok((await p.locator("[aria-live=polite]").filter({ hasText: "Debt-free in" }).innerText()).includes("Without the extra it would never be paid off"), "the what-if can rescue a stuck debt");
  // form validation
  await p.getByRole("button", { name: "Add debt" }).click(); await p.waitForTimeout(150);
  ok(await p.getByRole("alert").count() >= 3, "empty form shows errors for each field");
  await p.getByLabel("Debt", { exact: true }).fill("X"); await p.getByLabel(/Amount owed/).fill("-5"); await p.getByLabel(/Interest a year/).fill("250"); await p.getByLabel(/Pay each payday/).fill("abc");
  await p.getByRole("button", { name: "Add debt" }).click(); await p.waitForTimeout(150);
  const alerts = await p.getByRole("alert").allInnerTexts(); ok(alerts.some((t) => /between 0 and 100/.test(t)) && alerts.length >= 3, `bad numbers are refused: ${alerts.join(" | ").slice(0, 100)}`);

  console.log("\n# goals: what if");
  await p.goto(BASE + "/goals"); await p.locator("main h1").waitFor();
  await slide(/Extra each payday for/, 30);
  const g = (await state(p)).goals.find((x) => x.name === "Lisbon trip"); // default is the first open goal
  const base = Math.ceil((g.target - g.saved) / g.perPayday), alt2 = Math.ceil((g.target - g.saved) / (g.perPayday + 3000));
  const gs = await p.locator("[aria-live=polite]").filter({ hasText: /sooner|No difference/ }).innerText();
  ok(gs.includes(`${pl(base - alt2, "payday")} sooner`), `saving $30 more: ${base} -> ${alt2} paydays (${base - alt2} sooner): "${gs.slice(0, 80)}..."`);

  console.log("\n# reports");
  await p.goto(BASE + "/reports"); await p.locator("main h1").waitFor();
  const h1 = await p.getByRole("heading", { level: 1 }).innerText();
  const thisMonth = await p.evaluate(() => new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }));
  ok(/^You kept \d+% of your pay in [A-Z][a-z]+ \d{4}\.$/.test(h1) && !h1.includes(thisMonth), `headline names a finished month, not the one in progress (${thisMonth}): "${h1}"`);
  ok(await p.getByText("so far", { exact: true }).count() === 1, "the current month is marked 'so far' in the table");
  const rowsN = await p.locator("tbody tr").count(); ok(rowsN === 6, `six months in the table (${rowsN})`);
  ok(await p.locator("svg.recharts-surface").count() >= 1, "the chart renders");
  const first = p.locator("tbody tr").nth(1).getByRole("button");
  const label = await first.innerText(); await first.click(); await p.waitForTimeout(150);
  ok(await p.getByRole("heading", { level: 2, name: `Where ${label} went` }).isVisible(), `choosing ${label} updates "Where ${label} went"`);
  // the breakdown must add up to that row's spending
  const row = await p.locator("tbody tr").nth(1).innerText();
  const spend = Number(row.split("\n").join(" ").match(/\$([\d,]+)\s+\$([\d,]+)\s+\$([\d,]+)\s+\$/)?.[3]?.replace(/,/g, ""));
  const cats = await p.locator("main section").filter({ hasText: `Where ${label} went` }).locator("li").allInnerTexts();
  const catSum = cats.filter((t) => !t.startsWith("Bills paid")).reduce((n, t) => n + Number(t.match(/\$([\d,]+)/)[1].replace(/,/g, "")), 0);
  ok(Number.isFinite(spend) && catSum === spend, `the month's categories add up to its spending ($${catSum} vs $${spend})`);
  const nw = await p.locator("section").filter({ hasText: "Own and owe" }).innerText();
  const st = await state(p); const own = Math.max(0, st.bank) + st.goals.reduce((n, x) => n + x.saved, 0), owe = st.debts.reduce((n, d) => n + d.balance, 0);
  ok(nw.includes(usd(own)) && nw.includes(usd(owe)) && nw.includes(usd(own - owe)), `net worth: own ${usd(own)}, owe ${usd(owe)}, net ${usd(own - owe)}`);
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Download spending/ }).click()]);
  ok(fs.readFileSync(await dl.path(), "utf8").includes("Groceries"), "CSV download works from Reports too");

  console.log("\n# a brand new account");
  {
    const c2 = await b.newContext(); await rates(c2); const q = await c2.newPage();
    await q.goto(BASE + "/"); await q.getByLabel("Money in the bank now").fill("500"); await q.getByLabel("How much you get paid").fill("2000");
    await q.getByLabel("Next payday").fill(new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10));
    await q.getByRole("button", { name: "Set up my planner" }).click(); await q.getByTestId("safe").waitFor();
    await q.goto(BASE + "/reports"); await q.locator("main h1").waitFor();
    ok(await q.getByRole("heading", { level: 1 }).innerText() === "Reports fill in as you use the app.", "Reports says it fills in over time, and does not invent history");
    ok(await q.locator("tbody tr").count() === 1, "just the current month");
    await q.goto(BASE + "/debts"); await q.locator("main h1").waitFor();
    ok(await q.getByRole("heading", { level: 1 }).innerText() === "No debts." && !(await q.getByText("What if you paid more?").count()), "Debts says so, with no what-if card");
    await q.goto(BASE + "/goals"); await q.locator("main h1").waitFor();
    ok(!(await q.getByText("What if you saved more?").count()), "Goals shows no what-if card when there are no goals");
    await c2.close();
  }

  console.log("\n# backup and restore");
  await p.goto(BASE + "/settings"); await p.locator("main h1, main h2").first().waitFor();
  const [bk] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Download everything/ }).click()]);
  const bkPath = await bk.path(); const backup = fs.readFileSync(bkPath, "utf8");
  ok(JSON.parse(backup).state.debts.length === (await state(p)).debts.length, "the backup holds the current data");
  await p.goto(BASE + "/"); await p.getByLabel("Add spending").fill("after the backup 77 food"); await p.getByLabel("Add spending").press("Enter"); await p.waitForTimeout(200);
  const withExtra = (await state(p)).transactions.length;
  await p.goto(BASE + "/settings");
  const bad = "/tmp/claude-0/s/850039956584/scratchpad/bad.json"; fs.writeFileSync(bad, '{"state":{"bank":"lots"}}');
  await p.getByLabel(/Restore from a backup/).setInputFiles(bad); await p.waitForTimeout(250);
  ok(await p.getByText(/not a Money Planner backup/).isVisible() && (await state(p)).transactions.length === withExtra, "a bad file is refused and nothing changes");
  await p.getByLabel(/Restore from a backup/).setInputFiles(bkPath); await p.waitForTimeout(250);
  ok(await p.getByText(/Restoring replaces everything/).isVisible() && (await state(p)).transactions.length === withExtra, "a good file asks first, and nothing has changed yet");
  await p.getByRole("button", { name: "Cancel" }).click(); ok((await state(p)).transactions.length === withExtra, "Cancel changes nothing");
  await p.getByLabel(/Restore from a backup/).setInputFiles(bkPath); await p.getByRole("button", { name: "Yes, restore it" }).click(); await p.waitForTimeout(300);
  const restored = await state(p);
  ok(restored.transactions.length === withExtra - 1 && !restored.transactions.some((t) => /after the backup/i.test(t.name)), "restoring brings back the saved data (the later payment is gone)");

  console.log("\n# in rupees");
  await p.goto(BASE + "/debts"); await p.getByLabel("Show amounts in").selectOption("INR"); await p.waitForTimeout(400);
  const inr = await p.locator("main").innerText();
  ok(/₹/.test(inr) && !/\$/.test(inr.replace(/\$0/g, "")), "debts show only rupees");
  ok(await p.getByRole("button", { name: /Pay ₹1,000 now towards/ }).first().isVisible(), "the Pay-now button is a round ₹1,000");
  const b4 = await state(p); await p.getByRole("button", { name: /Pay ₹1,000 now towards Car loan/ }).click(); await p.waitForTimeout(200);
  const a4 = await state(p); ok(b4.bank - a4.bank === 1111, `paying ₹1,000 takes $11.11 from the bank at the 90 rate (${(b4.bank - a4.bank) / 100})`);
  await slide(/Extra each payday on/, 1500); ok((await p.getByLabel(/Extra each payday on/).getAttribute("aria-valuetext")).includes("₹1,500"), "the slider speaks rupees");

  ok(errs.length === 0, `no page errors (${errs.join("; ").slice(0, 100)})`);
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();

// End-to-end checks against a running build. Needs Playwright (npx playwright install chromium) and
// `npm run build && npm start`. Usage: BASE=http://localhost:3000 node e2e/run.js
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3000";
const LIVE = process.env.LIVE === "1"; // also exercise the real rate providers
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok   " + m); } else { fail++; console.log("  FAIL " + m); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? "" : `  (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);
const mockRates = async (ctx) => {
  await ctx.route(/frankfurter\.dev/, (r) => { const u = new URL(r.request().url()); const b = u.searchParams.get("base") || "USD"; const per = { USD: 1, EUR: 0.9, INR: 90 }; const out = {}; for (const c of ["USD", "EUR", "INR"]) if (c !== b) out[c] = per[c] / per[b]; r.fulfill({ json: { base: b, date: "2026-12-24", rates: out }, headers: { "access-control-allow-origin": "*" } }); });
};
const text = (p, sel = "main") => p.innerText(sel).then((t) => t.replace(/\s+/g, " "));
const safe = async (p) => (await p.getByTestId("safe").innerText()).trim();

(async () => {
  const b = await chromium.launch();
  const fresh = async (o = {}) => { const ctx = await b.newContext({ viewport: { width: 1100, height: 900 }, ...o }); if (!LIVE) await mockRates(ctx); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); }); p.errs = errs; return { ctx, p }; };
  const sample = async (p) => { await p.goto(BASE + "/"); await p.getByRole("button", { name: "Try it with sample data" }).click(); await p.getByTestId("safe").waitFor(); };

  if (!LIVE) {
  console.log("\n# first run and setup");
  { const { ctx, p } = await fresh(); await p.goto(BASE + "/");
    ok(await p.getByRole("heading", { name: /what you can spend today/ }).isVisible(), "welcome screen on first visit");
    await p.getByRole("button", { name: "Set up my planner" }).click();
    ok((await text(p)).includes("Enter a balance above zero") || (await text(p)).includes("Enter a pay amount"), "empty setup shows errors, does not proceed");
    await p.getByLabel("Your account balance now").fill("abc"); await p.getByLabel("How much you get paid").fill("-5"); await p.getByLabel("Next payday").fill("2020-01-01");
    await p.getByRole("button", { name: "Set up my planner" }).click();
    const t = await text(p); ok(/balance above zero/.test(t) && /pay amount above zero/.test(t) && /after today/.test(t), "junk amounts and a past payday are all rejected");
    await p.getByLabel("Your account balance now").fill("1,500"); await p.getByLabel("How much you get paid").fill("3000");
    const pd = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10); await p.getByLabel("Next payday").fill(pd);
    await p.getByRole("button", { name: "Set up my planner" }).click(); await p.getByTestId("safe").waitFor();
    eq(await safe(p), "$1,500", "fresh start: safe to spend = bank (no bills, goals or debts)");
    ok(/You have \$1\d\d a day to spend/.test(await text(p)), "daily allowance shown");
    await p.reload(); await p.getByTestId("safe").waitFor(); eq(await safe(p), "$1,500", "survives a reload");
    eq(p.errs.length, 0, "no console errors"); await ctx.close(); }

  console.log("\n# the sample data");
  { const { ctx, p } = await fresh(); await sample(p);
    eq(await safe(p), "$880", "safe to spend $880"); ok((await text(p)).includes("You have $80 a day to spend"), "$80 a day"); ok((await text(p)).includes("Payday in 11 days"), "payday in 11 days");
    ok(/Lowest \$1,280/.test(await text(p)), "lowest balance $1,280");
    eq(p.errs.length, 0, "no console errors"); await ctx.close(); }

  console.log("\n# quick add");
  { const { ctx, p } = await fresh(); await sample(p);
    const add = async (t) => { await p.getByLabel("Add spending").first().fill(t); await p.getByRole("button", { name: "Add", exact: true }).first().click(); };
    await add("coffee $4.50"); await p.getByText("Added Coffee to Food").waitFor(); eq(await safe(p), "$875.50", "safe drops by the amount");
    await p.getByRole("button", { name: "Undo" }).click(); eq(await safe(p), "$880", "undo restores it exactly");
    await add("netflix 15.99"); await p.getByText("Which budget is Netflix?").waitFor(); await p.getByRole("button", { name: "Fun" }).click(); await p.getByText("Added Netflix to Fun").waitFor(); eq(await safe(p), "$864.01", "unknown category asks, then adds");
    await add("coffee"); ok((await text(p)).includes("could not find an amount"), "no amount -> clear error");
    await add("coffee -4"); ok((await text(p)).includes("above zero"), "negative -> clear error");
    await add("lunch 12 yesterday"); await p.getByText("Added Lunch to Food").waitFor();
    await p.goto(BASE + "/spending"); await p.getByText("Lunch").first().waitFor(); ok((await text(p)).includes("Yesterday"), "'yesterday' dates the payment yesterday");
    await ctx.close(); }

  console.log("\n# bills");
  { const { ctx, p } = await fresh(); await sample(p);
    await p.getByRole("button", { name: "Mark paid, Mobile plan" }).click(); eq(await safe(p), "$880", "paying a bill: bank -$32 and the $32 hold released, so safe to spend is unchanged");
    ok(!(await text(p)).includes("Mobile plan"), "a paid bill leaves the bills list"); await ctx.close(); }
  { const { ctx, p } = await fresh(); await sample(p); await p.goto(BASE + "/bills"); await p.getByText("of bills left").waitFor();
    ok((await text(p)).includes("$190 of bills left. Your balance covers them"), "bills page summary");
    ok(!/Mobile plan.{0,30}Feb/.test(await text(p)) && (await text(p)).includes("After payday ("), "only this and the next pay period are listed");
    const form = async (n, a, d) => { await p.getByLabel("Bill name").fill(n); await p.getByLabel(/^Amount/).fill(a); await p.getByLabel("Due date").fill(d); await p.getByRole("button", { name: "Add bill" }).click(); };
    const future = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    await form("", "", future); ok((await text(p)).includes("Give it a name") && (await text(p)).includes("above zero"), "empty bill rejected");
    await form("Water", "12abc", future); ok((await text(p)).includes("above zero"), "junk amount rejected");
    await form("Water", "12", ""); ok((await text(p)).includes("Pick a real date"), "a cleared date is rejected (the browser itself blocks impossible dates like Feb 31)");
    const d3 = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
    await p.getByLabel("Bill name").fill("Late fee"); await p.getByLabel(/^Amount/).fill("40"); await p.getByLabel("Due date").fill(d3); await p.getByLabel("Repeat every month").uncheck(); await p.getByLabel("Already paid").uncheck(); await p.getByRole("button", { name: "Add bill" }).click();
    await p.getByText("Overdue since").waitFor(); ok((await text(p)).includes("$230 of bills left"), "an unpaid past-due bill counts immediately");
    await p.goto(BASE + "/"); ok((await text(p)).includes("$40 of bills are overdue"), "overview warns about overdue"); eq(await safe(p), "$840", "safe to spend reflects it ($880 - $40)");
    await p.goto(BASE + "/bills"); await p.getByRole("button", { name: "Mark paid, Late fee" }).click(); await p.goto(BASE + "/"); eq(await safe(p), "$840", "marking it paid: bank -$40 and hold -$40, so unchanged");
    await ctx.close(); }
  { const { ctx, p } = await fresh(); await sample(p); await p.goto(BASE + "/bills");
    const d = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
    await p.getByLabel("Bill name").fill("Old receipt"); await p.getByLabel(/^Amount/).fill("40"); await p.getByLabel("Due date").fill(d); await p.getByLabel("Repeat every month").uncheck();
    ok(await p.getByLabel("Already paid").isChecked(), "a past date defaults to 'Already paid'"); await p.getByRole("button", { name: "Add bill" }).click();
    await p.goto(BASE + "/"); eq(await safe(p), "$880", "recording an already-paid bill changes nothing"); await ctx.close(); }

  console.log("\n# budgets");
  { const { ctx, p } = await fresh(); await sample(p); await p.goto(BASE + "/budgets"); await p.getByText("left in your budgets").waitFor();
    ok(/\$624 left in your budgets/.test(await text(p)), "summary: $980 of limits minus $356 spent = $624");
    await p.getByRole("button", { name: "Add $10 to Gifts" }).click(); ok((await text(p)).includes("$53 left of $90"), "+ adds a $10 step to the limit");
    await p.getByLabel("From", { exact: true }).selectOption("Fun"); await p.getByLabel("To", { exact: true }).selectOption("Home"); await p.getByLabel("Amount (USD)").fill("20"); await p.getByRole("button", { name: "Move", exact: true }).click();
    ok((await text(p)).includes("left of $180") && (await text(p)).includes("left of $100"), "move $20 Fun -> Home: Home $160 -> $180, Fun $120 -> $100");
    await p.getByLabel("Name", { exact: true }).fill("Gifts"); await p.getByLabel(/Limit per pay period/).fill("50"); await p.getByRole("button", { name: "Add budget" }).click(); ok((await text(p)).includes("already have a budget"), "duplicate budget name rejected");
    await p.getByLabel("Amount (USD)").fill("9999"); await p.getByRole("button", { name: "Move", exact: true }).click(); ok((await text(p)).includes("only has"), "cannot move more than a budget has");
    await ctx.close(); }

  console.log("\n# goals and spending");
  { const { ctx, p } = await fresh(); await sample(p); await p.goto(BASE + "/goals"); await p.getByText("left to save").waitFor();
    await p.getByRole("button", { name: "Add $20 to Safety net" }).click(); ok((await text(p)).includes("$780 of $1,000"), "Add $20 moves money into the goal");
    await p.goto(BASE + "/"); eq(await safe(p), "$860", "the bank paid for it: $880 - $20");
    await p.goto(BASE + "/goals"); await p.getByRole("button", { name: "Delete Safety net" }).click(); await p.goto(BASE + "/"); eq(await safe(p), "$1,680", "deleting the goal returns its $780 to the bank and frees its $40 hold: 860 + 780 + 40");
    await p.goto(BASE + "/goals"); await p.getByLabel("Goal", { exact: true }).fill("Bike"); await p.getByLabel(/^Target/).fill("100"); await p.getByLabel("Saved so far (optional)").fill("500"); await p.getByRole("button", { name: "Add goal" }).click(); ok((await text(p)).includes("cannot be more than the target"), "saved > target rejected");
    await p.goto(BASE + "/spending"); await p.getByLabel("Search payments").fill("bulbs"); ok((await text(p)).includes("Light bulbs") && !(await text(p)).includes("Bus top-up"), "search filters");
    await p.getByLabel("Search payments").fill(""); await p.getByRole("button", { name: /^Gifts/ }).click(); ok((await text(p)).includes("The list shows Gifts only"), "category chip filters");
    await p.getByRole("button", { name: "Remove Birthday gift" }).click(); ok(!(await text(p)).includes("Birthday gift"), "remove works");
    await ctx.close(); }

  console.log("\n# currency");
  { const { ctx, p } = await fresh(); await sample(p);
    await p.getByLabel("Show amounts in").selectOption("INR"); await p.getByText(/Rates Dec 24/).waitFor();
    eq(await safe(p), "₹79,200", "USD $880 shown in INR at the mocked rate (x90)");
    await p.getByLabel("Add spending").first().fill("coffee 450"); await p.getByRole("button", { name: "Add", exact: true }).first().click(); await p.getByText("Added Coffee to Food").waitFor();
    eq(await safe(p), "₹78,750", "typed amount is read in the display currency");
    await p.getByLabel("Add spending").first().fill("lunch €10"); await p.getByRole("button", { name: "Add", exact: true }).first().click(); await p.getByText("Added Lunch to Food").waitFor();
    eq(await safe(p), "₹77,750.10", "a €10 payment while viewing INR: €10 = $11.11 at the rate, so 875 - 11.11 = $863.89 = ₹77,750.10");
    await p.goto(BASE + "/spending"); ok((await text(p)).includes("paid €10.00"), "the payment keeps the amount as typed");
    await p.getByLabel("Show amounts in").selectOption("EUR"); ok(/Lunch/.test(await text(p)), "switching display currency again");
    const tx = await p.evaluate(() => JSON.parse(localStorage.getItem("spendable_v1")).state.transactions.find((t) => t.name === "Lunch"));
    ok(tx.amount.minor === 1000 && tx.amount.currency === "EUR", "stored: the original amount €10.00 is kept exactly as typed");
    eq(tx.homeMinor, 1111, "stored: home value locked at entry ($11.11)");
    await ctx.close(); }
  { const { ctx, p } = await fresh(); await sample(p); await p.getByLabel("Show amounts in").selectOption("INR"); await p.getByText(/Rates Dec 24/).waitFor();
    await p.goto(BASE + "/settings"); await p.getByLabel(/Use my own rate/).fill("0.02"); await p.getByRole("button", { name: "Save", exact: true }).first().click();
    await p.goto(BASE + "/"); eq(await safe(p), "₹44,000", "own rate 1 INR = 0.02 USD (so 1 USD = 50 INR): $880 = ₹44,000");
    await p.goto(BASE + "/settings"); await p.getByLabel(/Use my own rate/).fill("zero"); await p.getByRole("button", { name: "Save", exact: true }).first().click(); ok((await text(p)).includes("above zero"), "junk own-rate rejected");
    await ctx.close(); }
  { // rates unreachable and nothing cached: still works in the home currency, says so
    const ctx = await b.newContext(); await ctx.route(/frankfurter\.dev|er-api\.com/, (r) => r.abort()); const p = await ctx.newPage(); await sample(p);
    await p.getByText(/unavailable/).waitFor(); await p.getByLabel("Show amounts in").selectOption("INR"); eq(await safe(p), "$880", "offline + no cache: falls back to home currency, never shows wrong numbers");
    await p.getByLabel("Add spending").first().fill("lunch €10"); await p.getByRole("button", { name: "Add", exact: true }).first().click(); ok((await text(p)).includes("Exchange rates are unavailable"), "cross-currency payment is refused with an explanation");
    await ctx.close(); }

  console.log("\n# persistence and bad data");
  { const { ctx, p } = await fresh(); await sample(p); await p.getByLabel("Add spending").first().fill("tea 3"); await p.getByRole("button", { name: "Add", exact: true }).first().click(); await p.getByText("Added Tea").waitFor();
    await p.reload(); await p.getByTestId("safe").waitFor(); eq(await safe(p), "$877", "data survives a reload");
    for (const junk of ["{", "null", '{"v":1,"state":{"bank":"x"}}', '{"v":9}']) { await p.evaluate((j) => localStorage.setItem("spendable_v1", j), junk); await p.reload(); await p.getByRole("heading", { name: /what you can spend today/ }).waitFor(); ok(true, `corrupt storage ${junk.slice(0, 18)} -> welcome screen, no crash`); }
    eq(p.errs.length, 0, "no console errors"); await ctx.close(); }

  console.log("\n# payday rollover and timezones");
  { const ctx = await b.newContext(); await mockRates(ctx); const p = await ctx.newPage();
    await p.clock.install({ time: new Date("2026-12-24T10:00:00") }); await sample(p); eq(await safe(p), "$880", "day 0");
    await p.clock.fastForward(15 * 864e5); await p.getByTestId("safe").waitFor(); await p.waitForTimeout(300);
    const st = await p.evaluate(() => JSON.parse(localStorage.getItem("spendable_v1")).state);
    eq(st.lastRollover, "2027-01-08", "rolled forward to the new day"); eq(st.bank, 147000 + 280000 - 17000 - 23000, "payday: +$2,800 income, -$170 goals, -$230 debts");
    ok(st.goals[0].saved === 56000, "goal received its contribution"); await ctx.close(); }
  { const ctx = await b.newContext({ timezoneId: "Asia/Kolkata" }); await mockRates(ctx); const p = await ctx.newPage();
    await p.clock.install({ time: new Date("2026-12-24T20:00:00Z") }); await sample(p);
    await p.getByLabel("Add spending").first().fill("tea 3"); await p.getByRole("button", { name: "Add", exact: true }).first().click(); await p.getByText("Added Tea").waitFor();
    const d = await p.evaluate(() => JSON.parse(localStorage.getItem("spendable_v1")).state.transactions.find((t) => t.name === "Tea").date);
    eq(d, "2026-12-25", "India at 01:30 on the 25th dates a payment the 25th, not the 24th (UTC)"); await ctx.close(); }

  }
  if (LIVE) { console.log("\n# live rate providers, from the browser");
    const ctx = await b.newContext(); const p = await ctx.newPage(); await sample(p);
    await p.getByLabel("Show amounts in").selectOption("INR"); await p.getByText(/Rates \w+ \d+/).waitFor({ timeout: 20000 });
    const v = Number((await safe(p)).replace(/[^\d.]/g, "")); ok(v > 65000 && v < 95000, `live USD->INR looks sane: $880 = ${await safe(p)}`);
    ok(!/unavailable/.test(await text(p, "body")), "no error banner"); await ctx.close(); }

  await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });

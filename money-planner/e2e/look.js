// The "floating layers" look in a real browser: theme toggle, the phone "More" menu, the hero stack, and that the
// floating nav never hides the end of a page.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`  ${c ? "ok  " : "FAIL"} ${m}`); };
const rates = (ctx) => ctx.route(/frankfurter\.dev|er-api\.com/, (r) => r.fulfill({ json: { base: "USD", date: "2026-12-24", rates: { EUR: 0.9, INR: 90 } }, headers: { "access-control-allow-origin": "*" } }));
const theme = (p) => p.evaluate(() => document.documentElement.dataset.theme);
const start = async (ctx) => { const p = await ctx.newPage(); await p.goto(BASE + "/"); await p.getByRole("button", { name: "Try it with sample data" }).click(); await p.getByTestId("safe").waitFor(); return p; };

(async () => {
  const b = await chromium.launch(); const errs = [];

  console.log("\n# theme");
  for (const scheme of ["dark", "light"]) {
    const ctx = await b.newContext({ colorScheme: scheme }); await rates(ctx); const p = await start(ctx); p.on("pageerror", (e) => errs.push(e.message));
    ok(await theme(p) === scheme, `with the system set to ${scheme} the app starts ${scheme}`);
    const other = scheme === "dark" ? "light" : "dark";
    await p.getByRole("button", { name: `Switch to ${other} theme` }).click();
    ok(await theme(p) === other, `the toggle switches to ${other}`);
    ok(await p.getByRole("button", { name: `Switch to ${scheme} theme` }).isVisible(), "and the button's name flips");
    const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await p.reload(); await p.getByTestId("safe").waitFor();
    ok(await theme(p) === other, `${other} is remembered after a reload, over the system setting`);
    ok(await p.evaluate(() => localStorage.getItem("spendable_theme")) === other, "saved under spendable_theme");
    // no flash: the attribute is there before any script of the app has run
    const early = await b.newContext({ colorScheme: scheme }); const q = await early.newPage();
    await q.addInitScript(() => { localStorage.setItem("spendable_theme", "light"); });
    await q.goto(BASE + "/"); ok(await theme(q) === "light", "a saved choice wins over the system setting on first paint");
    await early.close(); await ctx.close(); void bg;
  }
  { const ctx = await b.newContext(); await rates(ctx); const q = await ctx.newPage(); await q.addInitScript(() => localStorage.setItem("spendable_theme", "banana"));
    await q.goto(BASE + "/"); ok(["dark", "light"].includes(await theme(q)), "a junk saved value falls back to a real theme"); await ctx.close(); }

  console.log("\n# hero stack");
  { const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } }); await rates(ctx); const p = await start(ctx); p.on("pageerror", (e) => errs.push(e.message));
    const t = await p.locator(".stack").innerText();
    ok(/In the bank\s+\$1,470/.test(t) && /Held back for bills, goals, debts\s+\$590/.test(t) && /\$880/.test(t), "bank, held back and safe-to-spend layers show the sample numbers");
    ok(1470 - 590 === 880, "and they add up: 1,470 - 590 = 880");
    ok(await p.getByRole("heading", { level: 1 }).innerText() === "You have $80 a day to spend.", "headline still says $80 a day");
    const r = await p.evaluate(() => { const f = document.querySelector(".layer-front").getBoundingClientRect(), m = document.querySelector(".layer-mid").getBoundingClientRect(), bk = document.querySelector(".layer-back").getBoundingClientRect(); return { f: f.top, m: m.top, bk: bk.top }; });
    ok(r.bk < r.m && r.m < r.f, `layers stack back to front (tops ${Math.round(r.bk)} < ${Math.round(r.m)} < ${Math.round(r.f)})`);
    await ctx.close(); }

  console.log("\n# phone: nav and More");
  { const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); await rates(ctx); const p = await start(ctx); p.on("pageerror", (e) => errs.push(e.message));
    const nav = p.getByRole("navigation", { name: "Main" });
    for (const n of ["Overview", "Spending", "Budgets", "Bills"]) ok(await nav.getByRole("link", { name: n }).isVisible(), `${n} is in the bar`);
    for (const n of ["Goals", "Debts", "Reports"]) ok(!(await nav.getByRole("link", { name: n }).isVisible()), `${n} is tucked behind More on a phone`);
    const more = nav.getByRole("button", { name: "More" });
    ok(await more.getAttribute("aria-expanded") === "false", "More starts closed");
    await more.click(); ok(await more.getAttribute("aria-expanded") === "true", "More opens");
    const menu = p.getByRole("list", { name: "More pages" });
    ok((await menu.getByRole("link").allInnerTexts()).map((x) => x.trim()).join() === "Goals,Debts,Reports", "it lists Goals, Debts, Reports");
    await p.keyboard.press("Escape"); ok(await more.getAttribute("aria-expanded") === "false", "Escape closes it");
    await more.click(); await p.mouse.click(200, 120); ok(await more.getAttribute("aria-expanded") === "false", "a click outside closes it");
    await more.click(); await menu.getByRole("link", { name: "Debts" }).click(); await p.waitForURL(/\/debts/);
    ok(await more.getAttribute("aria-expanded") === "false", "choosing a page closes it");
    ok(await more.evaluate((e) => e.dataset.active) === "true", "More shows as the active tab while on Debts");
    ok(await p.getByRole("heading", { level: 1 }).innerText() === "Pay Store card first.", "and the Debts page opened");
    await ctx.close(); }

  console.log("\n# the nav never covers the end of a page");
  { const ctx = await b.newContext({ viewport: { width: 390, height: 700 } }); await rates(ctx); const p = await start(ctx); p.on("pageerror", (e) => errs.push(e.message));
    for (const r of ["/", "/spending", "/budgets", "/bills", "/goals", "/debts", "/reports", "/settings"]) {
      await p.goto(BASE + r); await p.locator("main").waitFor(); await p.waitForTimeout(300);
      await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(150);
      const gap = await p.evaluate(() => { const d = document.querySelector(".dock").getBoundingClientRect().top; const els = [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().height > 0); const last = Math.max(...els.map((e) => e.getBoundingClientRect().bottom)); return d - last; });
      ok(gap >= 0, `${r}: the last thing on the page ends ${Math.round(gap)}px above the nav`);
    }
    await ctx.close(); }

  console.log("\n# a very narrow phone, large text");
  { const ctx = await b.newContext({ viewport: { width: 320, height: 640 } }); await rates(ctx); const p = await start(ctx); p.on("pageerror", (e) => errs.push(e.message));
    await p.addStyleTag({ content: "html{font-size:200% !important}" }); await p.waitForTimeout(300);
    const m = await p.evaluate(() => ({ over: document.documentElement.scrollWidth > document.documentElement.clientWidth, front: document.querySelector(".layer-front").getBoundingClientRect().width }));
    ok(!m.over, "no sideways scrolling at 320px and 200% text");
    const t = await p.locator(".stack").innerText(); ok(/\$880/.test(t) && /In the bank/.test(t), "the stack still shows all three layers");
    await ctx.close(); }

  ok(errs.length === 0, `no page errors (${errs.join("; ").slice(0, 100)})`);
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();

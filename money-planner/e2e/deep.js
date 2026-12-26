// Deeper browser checks: hostile input, two tabs, big data, tiny screens, full storage, double clicks.
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`  ${c ? "ok  " : "FAIL"} ${m}`); };
const mockRates = (ctx) => ctx.route(/frankfurter\.dev|er-api\.com/, (r) => r.fulfill({ json: { base: "USD", date: "2026-12-24", rates: { EUR: 0.9, INR: 90 } }, headers: { "access-control-allow-origin": "*" } }));
const sample = async (p) => { await p.goto(BASE + "/"); await p.getByRole("button", { name: "Try it with sample data" }).click(); await p.getByTestId("safe").waitFor(); };
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("spendable_v1") || "null")?.state);
const quick = async (p, text) => { await p.getByLabel("Add spending").fill(text); await p.getByLabel("Add spending").press("Enter"); await p.waitForTimeout(150); };

(async () => {
  const b = await chromium.launch();

  console.log("\n# hostile text is shown as text and never runs");
  {
    const ctx = await b.newContext(); await mockRates(ctx); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); let dialogs = 0; p.on("dialog", (d) => { dialogs++; d.dismiss(); });
    await sample(p);
    const evil = `<img src=x onerror=alert(1)><script>alert(2)</script>`;
    await quick(p, `${evil} 5 food`);
    await p.goto(BASE + "/spending"); await p.waitForTimeout(400);
    ok(await p.locator("img[src='x']").count() === 0, "no injected <img> element exists");
    ok(await p.locator("main script").count() === 0, "no injected <script> element exists");
    ok(dialogs === 0 && errs.length === 0, `no alert dialog, no page errors (${dialogs} dialogs, ${errs.length} errors)`);
    await p.goto(BASE + "/bills"); await p.getByLabel("Bill name").fill(evil); await p.getByLabel(/Amount/).fill("5"); await p.getByRole("button", { name: "Add bill" }).click(); await p.waitForTimeout(300);
    ok(dialogs === 0 && await p.locator("main img[src='x']").count() === 0, "hostile bill name is inert");
    await ctx.close();
  }

  console.log("\n# CSV export cannot run formulas in Excel");
  {
    const ctx = await b.newContext({ acceptDownloads: true }); await mockRates(ctx); const p = await ctx.newPage();
    await sample(p);
    for (const t of ['=HYPERLINK("http://evil.example","click") 5 food', "+1+1 6 food", "@SUM(A1) 7 food", "-2+3 8 food"]) await quick(p, t);
    await p.goto(BASE + "/settings");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Export spending/ }).click()]);
    const raw = fs.readFileSync(await dl.path(), "utf8"); ok(raw.charCodeAt(0) === 0xfeff, "CSV starts with a byte-order mark so Excel reads ₹ and €"); const text = raw.replace(/^\uFEFF/, "");
    const risky = text.split("\n").slice(1).map((l) => (l.match(/^"([^"]*(?:""[^"]*)*)","([^"]*(?:""[^"]*)*)"/) || [])[2]).filter((n) => n && /^[=+\-@\t\r]/.test(n));
    ok(risky.length === 0, `no CSV cell starts with = + - @ (found ${risky.length}${risky.length ? ": " + risky[0].slice(0, 30) : ""})`);
    ok(/^"Date","Description","Budget","Amount","Currency"/.test(text), "CSV has the expected header");
    await ctx.close();
  }

  console.log("\n# two tabs at once");
  {
    const ctx = await b.newContext(); await mockRates(ctx);
    const a = await ctx.newPage(), c = await ctx.newPage();
    await sample(a); await c.goto(BASE + "/"); await c.getByTestId("safe").waitFor();
    await quick(a, "from tab A 11 food"); await a.waitForTimeout(300);
    await quick(c, "from tab B 22 food"); await c.waitForTimeout(300);
    const names = (await state(a)).transactions.map((t) => t.name);
    ok(names.some((n) => /from tab a/i.test(n)) && names.some((n) => /from tab b/i.test(n)), `both tabs' payments survive (stored: ${names.filter((n) => /tab/.test(n)).join(", ") || "neither"})`);
    await c.reload(); await c.getByTestId("safe").waitFor();
    const aShows = await a.getByText("from tab B").count().catch(() => 0);
    await a.goto(BASE + "/spending"); await a.waitForTimeout(300);
    ok(await a.getByText("from tab B").count() > 0 && await a.getByText("from tab A").count() > 0, "the other tab shows both payments after navigating");
    void aShows;
    await ctx.close();
  }

  console.log("\n# a lot of data");
  {
    const ctx = await b.newContext(); await mockRates(ctx); const p = await ctx.newPage(); await sample(p);
    await p.evaluate(() => {
      const j = JSON.parse(localStorage.getItem("spendable_v1")); const cats = j.state.budgets.map((x) => x.category);
      for (let i = 0; i < 2000; i++) j.state.transactions.push({ id: "bulk" + i, date: "2026-12-" + String(1 + (i % 25)).padStart(2, "0"), name: "Bulk payment " + i, category: cats[i % cats.length], amount: { minor: 100 + i, currency: "USD" }, homeMinor: 100 + i });
      for (let i = 0; i < 150; i++) j.state.bills.push({ id: "bb" + i, name: "Bulk bill " + i, amount: 500, dueDate: "2027-01-" + String(1 + (i % 28)).padStart(2, "0"), recurring: true, paidOn: [] });
      localStorage.setItem("spendable_v1", JSON.stringify(j));
    });
    for (const r of ["/", "/spending", "/bills", "/budgets", "/settings"]) {
      const t0 = Date.now(); await p.goto(BASE + r); await p.locator("main h1").first().waitFor(); const ms = Date.now() - t0;
      const welcome = await p.getByRole("button", { name: "Try it with sample data" }).count();
      ok(ms < 4000 && welcome === 0, `${r} loads real data (not the welcome screen) with 2,000 payments and 150 bills in ${ms} ms`);
    }
    await p.goto(BASE + "/spending");
    const t0 = Date.now(); await p.getByLabel("Search payments").fill("Bulk payment 1999"); await p.waitForTimeout(100); ok(Date.now() - t0 < 2500, `search types fast (${Date.now() - t0} ms)`);
    ok(await p.getByText("Bulk payment 1999").count() >= 1, "search finds the right payment");
    await ctx.close();
  }

  console.log("\n# very small phone (320 px) and big text");
  {
    const ctx = await b.newContext({ viewport: { width: 320, height: 640 } }); await mockRates(ctx); const p = await ctx.newPage(); await sample(p);
    await quick(p, "an extremely long payment description that keeps going and going without any spaces at all supercalifragilisticexpialidocious_supercalifragilisticexpialidocious 12 food");
    await p.goto(BASE + "/debts"); await p.getByLabel("Debt", { exact: true }).fill("Supercalifragilisticexpialidocious_x"); await p.getByLabel(/Amount owed/).fill("500"); await p.getByLabel(/Pay each payday/).fill("50"); await p.getByRole("button", { name: "Add debt" }).click(); await p.waitForTimeout(200);
    for (const r of ["/", "/spending", "/budgets", "/bills", "/goals", "/debts", "/reports", "/settings"]) {
      await p.goto(BASE + r); await p.waitForTimeout(300);
      const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      ok(o.sw <= o.cw, `${r} has no sideways scroll at 320 px (${o.sw} vs ${o.cw})`);
    }
    await ctx.close();
    const c2 = await b.newContext({ viewport: { width: 390, height: 800 } }); await mockRates(c2); const q = await c2.newPage(); await sample(q);
    await q.addStyleTag({ content: "html{font-size:32px !important}" });
    for (const r of ["/", "/bills", "/debts", "/reports", "/goals"]) { await q.goto(BASE + r); await q.addStyleTag({ content: "html{font-size:32px !important}" }); await q.waitForTimeout(300); const o = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(o <= 1, `${r} survives 200% text (overflow ${o}px)`); }
    await c2.close();
  }

  console.log("\n# storage is full");
  {
    const ctx = await b.newContext(); await mockRates(ctx); const p = await ctx.newPage(); await sample(p);
    await p.evaluate(() => { const orig = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "spendable_v1") throw new DOMException("full", "QuotaExceededError"); return orig.call(this, k, v); }; });
    await quick(p, "after the disk filled 9 food");
    ok(await p.getByText(/couldn.t save|not saved|storage/i).first().isVisible().catch(() => false), "a visible warning says changes are not being saved");
    ok(await p.getByText("after the disk filled").count() > 0, "the app keeps working in memory");
    await ctx.close();
  }

  console.log("\n# double clicks and fast repeats");
  {
    const ctx = await b.newContext(); await mockRates(ctx); const p = await ctx.newPage(); await sample(p);
    const before = (await state(p)).bank;
    const btn = p.getByRole("button", { name: /^Mark paid, Mobile plan/ }).first();
    await btn.dblclick(); await p.waitForTimeout(300);
    const s1 = await state(p); const phone = s1.bills.find((x) => x.name === "Mobile plan");
    ok(s1.bank === before || s1.bank === before - phone.amount, `double-clicking Mark paid leaves a consistent bank (${(s1.bank - before) / 100})`);
    await p.goto(BASE + "/goals");
    const before2 = (await state(p)).bank; const add = p.getByRole("button", { name: /^Add .* to Beach holiday/ }).first(); await add.click({ clickCount: 5, delay: 10 }); await p.waitForTimeout(300);
    const s2 = await state(p); const g = s2.goals.find((x) => x.name === "Beach holiday");
    ok(before2 - s2.bank === g.saved - 48000, `5 rapid taps move exactly what the goal gained (${(before2 - s2.bank) / 100} out of the bank, ${(g.saved - 48000) / 100} into the goal)`);
    ok(g.saved <= g.target, "goal never goes past its target");
    await p.goto(BASE + "/bills"); await p.getByLabel("Bill name").fill("Dup"); await p.getByLabel(/Amount/).fill("5");
    await p.getByRole("button", { name: "Add bill" }).dblclick(); await p.waitForTimeout(300);
    const dups = (await state(p)).bills.filter((x) => x.name === "Dup").length; ok(dups === 1, `double-submitting a form adds one bill (added ${dups})`);
    await ctx.close();
  }

  console.log("\n# navigation");
  {
    const ctx = await b.newContext(); await mockRates(ctx); const p = await ctx.newPage();
    for (const r of ["/", "/spending", "/budgets", "/bills", "/goals", "/debts", "/reports", "/settings"]) { await p.goto(BASE + r); ok(await p.getByRole("button", { name: "Try it with sample data" }).isVisible(), `${r} with no data shows setup, not a blank or broken page`); }
    const res = await p.goto(BASE + "/no-such-page"); ok(res.status() === 404, "unknown address gives 404");
    await sample(p); await p.goto(BASE + "/bills"); await p.goBack(); await p.goForward(); ok(p.url().endsWith("/bills") && await p.getByText(/of bills left/).isVisible(), "back and forward work");
    await p.keyboard.press("Tab"); const first = await p.evaluate(() => document.activeElement?.textContent?.trim()); ok(!!first, `keyboard: first Tab lands on "${first}"`);
    await ctx.close();
  }

  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})();

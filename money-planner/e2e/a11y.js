// Accessibility audit (axe-core) of every page with sample data, phone + desktop, light + dark.
const { chromium } = require("playwright");
const fs = require("fs");
const axe = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE || "http://localhost:3000";
(async () => {
  const b = await chromium.launch(); let total = 0;
  for (const [vp, scheme] of [[{ width: 390, height: 844 }, "light"], [{ width: 390, height: 844 }, "dark"], [{ width: 1280, height: 800 }, "light"], [{ width: 1280, height: 800 }, "dark"]]) {
    const ctx = await b.newContext({ viewport: vp, colorScheme: scheme });
    await ctx.route(/frankfurter\.dev|er-api\.com/, (r) => r.fulfill({ json: { base: "USD", date: "2026-12-24", rates: { EUR: 0.9, INR: 90 } }, headers: { "access-control-allow-origin": "*" } }));
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(BASE + "/"); const welcomeRes = await (async () => { await p.evaluate(axe); return p.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] })); })();
    const rep = (name, res) => { for (const v of res.violations) { total++; console.log(`[${vp.width} ${scheme}] ${name} ${v.impact} ${v.id}: ${v.help} -> ${v.nodes.slice(0, 2).map((n) => n.target.join(" ") + " " + (n.any[0]?.message || "").slice(0, 80)).join(" | ")}`); } };
    rep("welcome", welcomeRes);
    await p.getByRole("button", { name: "Try it with sample data" }).click(); await p.getByTestId("safe").waitFor();
    for (const r of ["/", "/spending", "/budgets", "/bills", "/goals", "/debts", "/reports", "/settings"]) {
      await p.goto(BASE + r); await p.waitForTimeout(700); await p.evaluate(axe);
      rep(r, await p.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] })));
      if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) { total++; console.log(`[${vp.width} ${scheme}] ${r} horizontal overflow`); }
    }
    if (errs.length) { total++; console.log("errors", errs); }
    await ctx.close();
  }
  console.log("violations:", total); await b.close();
})();

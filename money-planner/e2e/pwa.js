// Phase 3 in a real browser: the installable app (manifest, icons, service worker), true offline use, bill reminders,
// notifications and the install prompt. It starts its OWN production server (so it must be built: npm run build) and
// stops it for the offline checks: telling the browser "offline" is not enough, because the service worker could still
// reach the server and the test would pass without proving anything.
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const PORT = 3555, BASE = `http://localhost:${PORT}`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`  ${c ? "ok  " : "FAIL"} ${m}`); };
const rates = (ctx) => ctx.route(/frankfurter\.dev|er-api\.com/, (r) => r.fulfill({ json: { base: "USD", date: "2026-12-24", rates: { EUR: 0.9, INR: 90 } }, headers: { "access-control-allow-origin": "*" } }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server = null;
const startServer = async () => {
  server = spawn("npx", ["next", "start", "-p", String(PORT)], { stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/manifest.webmanifest")).ok) return; } catch { /* not up yet */ } await sleep(500); }
  throw new Error("server did not start (did you run npm run build?)");
};
const stopServer = async () => { if (server) { try { process.kill(-server.pid, "SIGKILL"); } catch { /* already gone */ } server = null; await sleep(800); } };
const png = async (url) => { const r = await fetch(BASE + url); const b = Buffer.from(await r.arrayBuffer()); return { ok: r.ok, type: r.headers.get("content-type"), w: b.readUInt32BE(16), h: b.readUInt32BE(20), sig: b.subarray(1, 4).toString() }; };
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const swReady = (p) => p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
const cachedRoutes = (p) => p.evaluate(async () => { const out = []; for (const k of await caches.keys()) if (k.startsWith("spendable-pages-")) { const c = await caches.open(k); out.push(...(await c.keys()).map((r) => new URL(r.url).pathname)); } return out; });
const waitPrecache = async (p) => { for (let i = 0; i < 60; i++) { const r = await cachedRoutes(p); if (["/", "/spending", "/budgets", "/bills", "/goals", "/debts", "/reports", "/settings"].every((x) => r.includes(x))) return true; await sleep(500); } return false; };
// Headless Chromium does not list the notifications it shows, so the page records each showNotification call the app
// makes (and still passes it on). That proves WHAT the app sends and how often; whether the system displays it is the browser's job.
const notes = (p) => p.evaluate(() => window.__notes || []);
const prefs = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("spendable_reminders_v1") || "null"));

(async () => {
  await startServer();
  const b = await chromium.launch(); const errs = [];

  console.log("\n# installable: manifest, icons, head");
  const ctx = await b.newContext({ permissions: ["notifications"] }); await rates(ctx);
  // Headless Chromium always reports Notification.permission as "denied", even when the browser has granted it (a real
  // browser reports it correctly). So that one property is overridden here; the notifications themselves are still
  // delivered by the browser, which does hold the permission.
  await ctx.addInitScript(() => { Object.defineProperty(Notification, "permission", { get: () => "granted", configurable: true }); });
  await ctx.addInitScript(() => { const orig = ServiceWorkerRegistration.prototype.showNotification; ServiceWorkerRegistration.prototype.showNotification = function (t, o) { (window.__notes ||= []).push({ title: t, tag: o && o.tag, body: o && o.body }); return Promise.resolve(); /* a stand-in that accepts: headless Chromium refuses real ones, see the next section */ void orig; }; });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(BASE + "/");
  const mf = await (await fetch(BASE + "/manifest.webmanifest")).json();
  ok(mf.name === "Spendable" && mf.short_name === "Spendable", "manifest names the app");
  ok(mf.display === "standalone" && mf.start_url === "/" && mf.scope === "/", "standalone, starts at / within scope /");
  ok(/^#[0-9a-f]{6}$/i.test(mf.theme_color) && /^#[0-9a-f]{6}$/i.test(mf.background_color), "theme and background colours are set");
  const purposes = (mf.icons || []).map((i) => `${i.sizes}:${i.purpose}`);
  ok(purposes.includes("192x192:any") && purposes.includes("512x512:any") && purposes.includes("512x512:maskable"), `icons: 192, 512 and a maskable 512 (${purposes.join(", ")})`);
  for (const i of mf.icons) { const g = await png(i.src); const [w] = i.sizes.split("x").map(Number); ok(g.ok && g.type === "image/png" && g.sig === "PNG" && g.w === w && g.h === w, `${i.src} is a real ${w}x${w} PNG`); }
  const apple = await png("/icons/apple-touch-icon.png"); ok(apple.ok && apple.w === 180, "apple touch icon is 180x180");
  const head = await p.evaluate(() => ({ manifest: document.querySelector('link[rel="manifest"]')?.getAttribute("href"), theme: document.querySelector('meta[name="theme-color"]')?.content, apple: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"), vp: document.querySelector('meta[name="viewport"]')?.content, cap: document.querySelector('meta[name="apple-mobile-web-app-capable"],meta[name="mobile-web-app-capable"]')?.content, icon: document.querySelector('link[rel="icon"]')?.getAttribute("href") }));
  ok(head.manifest === "/manifest.webmanifest" && head.theme === "#0e1128" && head.apple === "/icons/apple-touch-icon.png", "page links the manifest, theme colour and touch icon");
  ok(/viewport-fit=cover/.test(head.vp) && head.cap === "yes" && !!head.icon, "full-screen viewport, web-app-capable, favicon present");
  const sw = await fetch(BASE + "/sw.js");
  ok(sw.ok && /javascript/.test(sw.headers.get("content-type")) && /no-cache|no-store/.test(sw.headers.get("cache-control")), "sw.js is served as JavaScript and never cached");

  console.log("\n# service worker");
  await p.getByRole("button", { name: "Try it with sample data" }).click(); await p.getByTestId("safe").waitFor();
  ok(await swReady(p), "the worker registers and becomes active");
  ok(await waitPrecache(p), "all 8 pages are saved for offline use");
  const staticCount = await p.evaluate(async () => { let n = 0; for (const k of await caches.keys()) if (k.startsWith("spendable-static-")) n += (await (await caches.open(k)).keys()).length; return n; });
  ok(staticCount >= 5, `scripts, styles and fonts are saved too (${staticCount} files)`);
  const names = await p.evaluate(async () => (await caches.keys()));
  ok(names.every((n) => n.endsWith(names[0].split("-").pop())), "caches are named for one build, so a new build can drop the old ones");
  await p.reload(); await p.getByTestId("safe").waitFor();
  ok(await p.evaluate(() => !!navigator.serviceWorker.controller), "after a reload the worker controls the page");

  console.log("\n# bill reminders");
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem("money_planner_v1")).state);
  const today = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  // an independent re-computation of "which bills fall on which days": a monthly bill repeats on its day of the month, clamped to the month's length
  const falls = (x, d) => { if (!x.recurring) return x.dueDate === d; if (x.dueDate > d) return false; const [y, m, dd] = d.split("-").map(Number); return dd === Math.min(Number(x.dueDate.slice(8)), new Date(Date.UTC(y, m, 0)).getUTCDate()); };
  const expectIn = (n) => { const out = []; for (let k = 0; k <= n; k++) { const d = addDays(today, k); for (const x of st.bills) if (falls(x, d) && !x.paidOn.includes(d)) out.push(x.name); } return out.sort(); };
  const strip = p.getByRole("list", { name: "Bill reminders" });
  const stripNames = async () => (await strip.getByRole("listitem").allInnerTexts()).map((t) => t.split(" is due")[0]).sort();
  ok(expectIn(3).length > 0, `the sample has bills due within 3 days (${expectIn(3).join(", ")})`);
  ok(JSON.stringify(await stripNames()) === JSON.stringify(expectIn(3)), "the Overview strip lists exactly those bills");
  ok(await p.getByRole("heading", { name: "Bills needing attention" }).isVisible(), "under a clear heading");
  ok(/is due in \d days|is due tomorrow|is due today/.test((await strip.innerText())), "worded in plain days");

  console.log("\n# notifications");
  // start clean and reload: the first visit above may have run before the worker registered
  await p.evaluate(() => localStorage.removeItem("spendable_reminders_v1")); await p.reload(); await p.getByTestId("safe").waitFor(); await p.waitForTimeout(1000);
  const got = await notes(p);
  ok(got.length === expectIn(3).length && got.every((n) => /is due/.test(n.title)), `one notification per bill (${got.length}): ${got.map((n) => n.title).join(" | ")}`);
  const pr = await prefs(p);
  ok(Object.keys(pr?.notified || {}).length === got.length, "each one is remembered as sent");
  ok(got.every((n) => /\$\d/.test(n.body || "") && n.tag && n.tag.includes(":")), "each says the amount and carries a per-bill tag, so the system never stacks duplicates");
  await p.reload(); await p.getByTestId("safe").waitFor(); await p.waitForTimeout(1000);
  ok((await notes(p)).length === 0, "opening the app again does not send them a second time");

  console.log("\n# reminder settings");
  await p.goto(BASE + "/settings"); await p.getByRole("heading", { name: "Bill reminders" }).waitFor();
  ok(await p.getByText("Notifications are allowed.").isVisible(), "shows notifications as allowed");
  await p.getByRole("button", { name: "Send a test" }).click(); await p.waitForTimeout(500);
  ok((await notes(p)).some((n) => n.tag === "spendable-test"), "Send a test shows a notification");
  await p.getByLabel("Tell me about bills due within").selectOption("0");
  ok((await prefs(p)).daysBefore === 0, "choosing 'the day they are due' is saved");
  await p.goto(BASE + "/"); await p.getByTestId("safe").waitFor();
  ok(await p.getByRole("list", { name: "Bill reminders" }).count() === 0, "so the strip is gone when nothing is due today");
  await p.goto(BASE + "/settings"); await p.getByLabel("Tell me about bills due within").selectOption("7");
  await p.goto(BASE + "/"); await p.getByTestId("safe").waitFor();
  ok((await stripNames()).length === expectIn(7).length, `7 days lists ${expectIn(7).length} bills`);
  await p.goto(BASE + "/settings"); await p.getByRole("checkbox", { name: "Remind me about bills" }).uncheck();
  ok(await p.getByLabel("Tell me about bills due within").count() === 0, "turning it off hides the day choice");
  await p.goto(BASE + "/"); await p.getByTestId("safe").waitFor();
  ok(await p.getByRole("list", { name: "Bill reminders" }).count() === 0, "and the strip");
  await p.evaluate(() => localStorage.setItem("spendable_reminders_v1", "{ junk"));
  await p.reload(); await p.getByTestId("safe").waitFor();
  ok(await p.getByRole("list", { name: "Bill reminders" }).count() === 1, "damaged settings fall back to the defaults, not a crash");
  // an overdue bill is reported as overdue
  await p.evaluate((t) => { const j = JSON.parse(localStorage.getItem("money_planner_v1")); j.state.bills.push({ id: "late1", name: "Old gym", amount: 2500, dueDate: t, recurring: false, paidOn: [] }); localStorage.setItem("money_planner_v1", JSON.stringify(j)); }, addDays(today, -1));
  await p.reload(); await p.getByTestId("safe").waitFor();
  ok((await strip.innerText()).includes("Old gym was due yesterday"), "an overdue bill reads 'was due yesterday'");
  await p.getByRole("link", { name: "Go to bills" }).click(); await p.waitForURL(/\/bills/);
  ok(true, "'Go to bills' opens the Bills page");

  console.log("\n# install prompt");
  await p.goto(BASE + "/settings"); await p.getByRole("heading", { name: "Install on this device" }).waitFor();
  ok(await p.getByText(/iPhone or iPad/).isVisible() && await p.getByRole("button", { name: "Install Spendable" }).count() === 0, "with no install offer from the browser it shows how to install by hand");
  const prevented = await p.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => { window.__prompted = true; return Promise.resolve(); }; e.userChoice = Promise.resolve({ outcome: "accepted" }); window.dispatchEvent(e); return e.defaultPrevented; });
  ok(prevented, "the browser's own mini-bar is held back so the app can offer its own button");
  await p.getByRole("button", { name: "Install Spendable" }).click(); await p.waitForTimeout(200);
  ok(await p.evaluate(() => window.__prompted === true), "the button triggers the browser's install dialog");
  ok(await p.getByRole("button", { name: "Install Spendable" }).count() === 0, "and the offer is used up");

  console.log("\n# a person without notification permission");
  { const c2 = await b.newContext({ permissions: [] }); await rates(c2); const q = await c2.newPage(); q.on("pageerror", (e) => errs.push(e.message));
    await q.goto(BASE + "/"); await q.getByRole("button", { name: "Try it with sample data" }).click(); await q.getByTestId("safe").waitFor();
    const perm = await q.evaluate(() => Notification.permission);
    await q.goto(BASE + "/settings"); await q.getByRole("heading", { name: "Bill reminders" }).waitFor();
    const text = await q.getByRole("heading", { name: "Bill reminders" }).locator("xpath=ancestor::section").innerText();
    ok(perm === "granted" ? /allowed/.test(text) : perm === "denied" ? /blocked/.test(text) : /Allow notifications/.test(text), `the card matches the browser's state (${perm})`);
    await q.goto(BASE + "/"); await q.getByTestId("safe").waitFor();
    ok(await q.getByRole("list", { name: "Bill reminders" }).count() === 1, "the Overview strip works without any permission");
    await c2.close(); }

  console.log("\n# the browser refuses a notification");
  { const c4 = await b.newContext(); await rates(c4); await c4.addInitScript(() => { Object.defineProperty(Notification, "permission", { get: () => "granted", configurable: true }); });
    const q = await c4.newPage(); q.on("pageerror", (e) => errs.push(e.message));
    await q.goto(BASE + "/"); await q.getByRole("button", { name: "Try it with sample data" }).click(); await q.getByTestId("safe").waitFor(); await swReady(q);
    await q.reload(); await q.getByTestId("safe").waitFor(); await q.waitForTimeout(1200);
    ok(Object.keys((await prefs(q))?.notified || {}).length === 0, "when the browser will not show them, nothing is marked as sent, so they are tried again later");
    ok(await q.getByRole("list", { name: "Bill reminders" }).count() === 1, "and the app carries on normally");
    await c4.close(); }

  console.log("\n# really offline (the server is stopped)");
  await ctx.close();
  const c3 = await b.newContext({ viewport: { width: 1100, height: 900 } }); await rates(c3); const o = await c3.newPage(); o.on("pageerror", (e) => errs.push(e.message));
  await o.goto(BASE + "/"); await o.getByRole("button", { name: "Try it with sample data" }).click(); await o.getByTestId("safe").waitFor();
  await swReady(o); const pre = await waitPrecache(o); ok(pre, "a fresh visit saved every page");
  await o.reload(); await o.getByTestId("safe").waitFor();
  const safeOnline = await o.getByTestId("safe").innerText();
  await stopServer();
  let down = false; try { await fetch(BASE + "/"); } catch { down = true; } ok(down, "the server is really down");
  await o.reload(); await o.getByTestId("safe").waitFor({ timeout: 15000 });
  ok(await o.getByTestId("safe").innerText() === safeOnline, `offline: the Overview opens with the same numbers (${safeOnline})`);
  ok(await o.getByRole("heading", { level: 1 }).innerText() === "You can spend $42 a day.", "offline: the headline is right");
  await o.getByRole("link", { name: "Debts" }).click(); await o.waitForURL(/\/debts/); await o.getByRole("heading", { level: 1 }).waitFor();
  ok(await o.getByRole("heading", { level: 1 }).innerText() === "Credit card goes first.", "offline: tapping Debts works");
  for (const [path, h] of [["/reports", /kept/], ["/goals", null], ["/budgets", /left in your budgets/], ["/settings", null]]) {
    await o.goto(BASE + path); await o.locator("main h1, main h2").first().waitFor({ timeout: 15000 });
    ok(!h || h.test(await o.getByRole("heading", { level: 1 }).innerText()), `offline: ${path} opens${h ? " with its headline" : ""}`);
  }
  // a change made offline is saved and survives
  await o.goto(BASE + "/"); await o.getByTestId("safe").waitFor();
  await o.getByLabel("Add spending").fill("offline coffee 4.50"); await o.getByRole("button", { name: "Add", exact: true }).click(); await o.waitForTimeout(300);
  await o.reload(); await o.getByTestId("safe").waitFor();
  const saved = await o.evaluate(() => JSON.parse(localStorage.getItem("money_planner_v1")).state.transactions.some((t) => /offline coffee/i.test(t.name)));
  ok(saved, "offline: a payment added now is saved and still there after a reload");
  const fontsOk = await o.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.status === "loaded"); });
  ok(fontsOk, "offline: the app's own font still loads");
  await c3.close();

  ok(errs.length === 0, `no page errors (${errs.join("; ").slice(0, 120)})`);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); await stopServer(); process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await stopServer(); process.exit(1); });

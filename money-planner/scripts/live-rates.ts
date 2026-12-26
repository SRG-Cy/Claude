import { fetchRates, PROVIDERS, getRates } from "../src/lib/currency/rates";
import { convertMinor, formatMinor, type Rates } from "../src/lib/currency/money";
import type { CurrencyCode } from "../src/lib/engine/types";

const f = (url: string) => fetch(url);
const bases: CurrencyCode[] = ["USD", "EUR", "INR"];
(async () => {
  const all: Record<string, Rates> = {};
  for (const p of PROVIDERS) {
    for (const b of bases) {
      const r = await fetchRates(b, f, Date.now(), [p]);
      all[`${p.name}/${b}`] = r;
      console.log(p.name.padEnd(16), b, r.asOf, JSON.stringify(r.rates), r.source);
    }
  }
  // the two providers should agree on a cross conversion within 0.5%
  for (const [from, to] of [["USD","INR"],["EUR","INR"],["INR","EUR"],["USD","EUR"]] as const) {
    const a = convertMinor(100000, from, to, all[`frankfurter/${from}`]);
    const b = convertMinor(100000, from, to, all[`open.er-api.com/${from}`]);
    console.log(`1000 ${from}->${to}: frankfurter ${formatMinor(a,to)} | er-api ${formatMinor(b,to)} | diff ${(Math.abs(a-b)/a*100).toFixed(3)}%`);
  }
  // base-independence: converting via different bases should agree closely
  const viaUSD = convertMinor(100000, "EUR", "INR", all["frankfurter/USD"]);
  const viaEUR = convertMinor(100000, "EUR", "INR", all["frankfurter/EUR"]);
  const viaINR = convertMinor(100000, "EUR", "INR", all["frankfurter/INR"]);
  console.log("EUR->INR via USD/EUR/INR base:", viaUSD, viaEUR, viaINR);
  // full path through the cache layer with a real fetch
  let saved: Rates | null = null;
  const out = await getRates("INR", { get: () => saved, set: (r) => (saved = r) }, f, Date.now());
  console.log("getRates:", out.stale, out.rates.source);
  // failure path against a real dead URL
  const bad = await fetchRates("USD", async () => fetch("https://api.frankfurter.dev/v1/nope"), 0, [PROVIDERS[0]]).then(() => "no error?!", (e) => "rejected: " + e.message);
  console.log("404 handling:", bad);
})().catch((e) => { console.error("FAILED", e); process.exit(1); });

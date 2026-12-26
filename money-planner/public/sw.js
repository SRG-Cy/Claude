/*
 * Spendable service worker: lets the app open and work with no connection.
 * All of a person's data is in their browser, so the app only needs its own pages and files to be available.
 *
 *   - pages (navigations):      network first, the saved copy when offline
 *   - /_next/static (hashed):   saved on first use, served from the save (a file never changes under its name)
 *   - page data (RSC):          network first, the saved copy when offline
 *   - everything cross-origin (exchange rates) is left alone: the app already falls back to its own saved rates
 *
 * Registered as /sw.js?v=<build id>, so every deploy is a new worker and old caches are dropped on activate.
 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const PAGES = `spendable-pages-${VERSION}`;
const STATIC = `spendable-static-${VERSION}`;
const ROUTES = ["/", "/spending", "/budgets", "/bills", "/goals", "/debts", "/reports", "/settings"];
const ASSET = /\/_next\/static\/[^"'\\\s)<>]+/g;

// Save every route's HTML and the files it names (scripts, styles, and fonts named inside the styles), so any page can
// open offline even if it was never visited. Best effort: a failure here must never stop the worker installing.
async function precache() {
  const pages = await caches.open(PAGES), files = await caches.open(STATIC);
  const seen = new Set();
  const save = async (url, cache) => {
    if (seen.has(url)) return "";
    seen.add(url);
    try {
      const res = await fetch(url, { cache: "reload" });
      if (!res.ok) return "";
      const copy = res.clone();
      await cache.put(url, copy);
      return res.headers.get("content-type") || "";
    } catch { return ""; }
  };
  const found = new Set();
  for (const route of ROUTES) {
    try {
      const res = await fetch(route, { cache: "reload" });
      if (!res.ok) continue;
      await pages.put(route, res.clone());
      for (const m of (await res.text()).matchAll(ASSET)) found.add(m[0].replace(/\\u0026/g, "&"));
    } catch { /* offline during install: the first online visit fills the cache */ }
  }
  for (const url of found) {
    const type = await save(url, files);
    if (type.includes("css")) {
      try {
        const css = await (await files.match(url)).text();
        for (const m of css.matchAll(ASSET)) await save(m[0], files);
      } catch { /* ignore */ }
    }
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache().finally(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("spendable-") && k !== PAGES && k !== STATIC) await caches.delete(k);
    await self.clients.claim();
  })());
});

const networkFirst = async (req, cacheName, fallbackUrl) => {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: false })) || (fallbackUrl && (await cache.match(fallbackUrl))) || Response.error();
  }
};

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname === "/sw.js") return;
  if (req.mode === "navigate") return e.respondWith(networkFirst(req, PAGES, "/"));
  if (url.pathname.startsWith("/_next/static/")) {
    return e.respondWith((async () => {
      const cache = await caches.open(STATIC);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
  }
  if (req.headers.get("rsc") || url.searchParams.has("_rsc")) return e.respondWith(networkFirst(req, PAGES));
  if (url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest") return e.respondWith(networkFirst(req, STATIC));
});

// Tapping a reminder opens the Bills page in an open window, or a new one.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if ("focus" in w) {
        await w.focus();
        if ("navigate" in w) { try { await w.navigate("/bills"); } catch { /* cross-origin or closed: ignore */ } }
        return;
      }
    }
    await self.clients.openWindow("/bills");
  })());
});

// Regenerates the app icons in public/icons from the logo. Run: node scripts/make-icons.js (needs Playwright).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const glyph = (stroke) => `<g fill="none" stroke="#1b1300" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"><path d="M32 12v40"/><path d="M42.5 22c-2.2-3-5.6-4.4-10.2-4.4-5.8 0-9 2.6-9 6.6 0 9.2 19.6 4.8 19.6 14.2 0 4.2-3.8 7-9.8 7-4.4 0-8.2-1.6-10.6-4.6"/></g>`;
const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd98a"/><stop offset="1" stop-color="#ffae2b"/></linearGradient></defs>`;
// "any": rounded tile on transparent. "maskable": full-bleed, glyph shrunk into the central 80% safe zone so any mask keeps it.
const any = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs}<rect width="64" height="64" rx="16" fill="url(#g)"/>${glyph(5)}</svg>`;
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs}<rect width="64" height="64" fill="url(#g)"/><g transform="translate(6.4 6.4) scale(0.8)">${glyph(5)}</g></svg>`;
const out = path.join(__dirname, "..", "public", "icons");
(async () => {
  const b = await chromium.launch();
  for (const [file, svg, size, bg] of [["icon-192.png", any, 192, null], ["icon-512.png", any, 512, null], ["maskable-512.png", maskable, 512, null], ["apple-touch-icon.png", maskable, 180, null]]) {
    const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await p.setContent(`<body style="margin:0;background:transparent"><img src="data:image/svg+xml;utf8,${encodeURIComponent(svg)}" width="${size}" height="${size}" style="display:block"></body>`);
    await p.screenshot({ path: path.join(out, file), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    await p.close(); void bg;
  }
  await b.close(); console.log(fs.readdirSync(out).join(", "));
})();

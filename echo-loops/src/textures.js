// Procedural PBR-ish textures drawn on canvases, so the game ships with zero image assets.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mk = (w, h = w) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
};

function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

function noise(ctx, w, h, amp, rand) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amp;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, S, count, rmin, rmax, amax, rand, dark = true, light = true) {
  for (let k = 0; k < count; k++) {
    const x = rand() * S, y = rand() * S, r = rmin + rand() * (rmax - rmin);
    const white = light && (!dark || rand() > 0.5);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = white ? '255,255,255' : '0,0,0';
    g.addColorStop(0, `rgba(${col},${rand() * amax})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}


/** Sobel height → tangent-space normal map (wraps at the edges so it tiles). */
export function normalFromHeight(src, strength = 2) {
  const w = src.width, h = src.height;
  const sd = src.getContext('2d').getImageData(0, 0, w, h).data;
  const hm = new Float32Array(w * h);
  for (let i = 0; i < hm.length; i++) hm[i] = sd[i * 4] / 255;
  const out = mk(w, h), ctx = out.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w, y0 = y * w, yp = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w, xp = (x + 1) % w;
      const a = hm[ym + xm], b = hm[ym + x], c = hm[ym + xp], dd = hm[y0 + xm], f = hm[y0 + xp], g = hm[yp + xm], hh = hm[yp + x], ii = hm[yp + xp];
      const dx = (c + 2 * f + ii) - (a + 2 * dd + g), dy = (g + 2 * hh + ii) - (a + 2 * b + c);
      let nx = -dx * strength, ny = dy * strength; const l = Math.sqrt(nx * nx + ny * ny + 1);
      nx /= l; ny /= l; const nz = 1 / l, i = (y0 + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(out, { srgb: false });
}

/** Glazed subway tile, running bond. One texture repeat = 2m x 2m. */
export function makeTile() {
  const S = 512, cols = 8, rows = 16, tw = S / cols, th = S / rows, r = rng(7);
  const c = mk(S), b = mk(S), rr = mk(S);
  const x = c.getContext('2d'), y = b.getContext('2d'), q = rr.getContext('2d');
  x.fillStyle = '#5d6460'; x.fillRect(0, 0, S, S);
  y.fillStyle = '#000'; y.fillRect(0, 0, S, S);
  q.fillStyle = 'rgb(255,255,0)'; q.fillRect(0, 0, S, S);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const off = (j % 2) * tw / 2;
      for (const dx of [0, -tw]) {
        const px = i * tw + off + dx, py = j * th, v = r(), base = 192 + v * 26;
        x.fillStyle = `rgb(${base - 6},${base + 2},${base - 2})`;
        x.fillRect(px + 2, py + 2, tw - 4, th - 4);
        x.fillStyle = 'rgba(255,255,255,.35)';
        x.fillRect(px + 2, py + 2, tw - 4, 2); x.fillRect(px + 2, py + 2, 2, th - 4);
        x.fillStyle = 'rgba(0,0,0,.22)';
        x.fillRect(px + 2, py + th - 4, tw - 4, 2); x.fillRect(px + tw - 4, py + 2, 2, th - 4);
        const h = 190 + v * 50 | 0;
        y.fillStyle = `rgb(${h},${h},${h})`;
        y.fillRect(px + 3, py + 3, tw - 6, th - 6);
        q.fillStyle = `rgb(255,${40 + v * 50 | 0},0)`;           // glazed face: low roughness
        q.fillRect(px + 3, py + 3, tw - 6, th - 6);
      }
    }
  }
  // grime streaks running down from above
  for (let k = 0; k < 70; k++) {
    const px = r() * S, w = 6 + r() * 46;
    const g = x.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, 'rgba(50,48,34,0)');
    g.addColorStop(1, `rgba(50,48,34,${0.05 + r() * 0.14})`);
    x.fillStyle = g; x.fillRect(px, 0, w, S);
  }
  blotches(x, S, 90, 20, 120, 0.12, r, true, false);
  noise(x, S, S, 16, r);
  return { map: tex(c), bump: tex(b, { srgb: false }), normal: normalFromHeight(b, 2.2), rough: tex(rr, { srgb: false }) };
}

/** Stained concrete. One repeat = 2m x 2m with 1m slab joints. */
export function makeConcrete({ base = 128, seed = 3, joints = true } = {}) {
  const S = 512, r = rng(seed);
  const c = mk(S), ro = mk(S);
  const x = c.getContext('2d'), y = ro.getContext('2d');
  x.fillStyle = `rgb(${base},${base + 3},${base - 3})`; x.fillRect(0, 0, S, S);
  blotches(x, S, 150, 12, 100, 0.1, r);
  noise(x, S, S, 26, r);
  // oil / water stains: darker colour, but SHINY (low roughness)
  y.fillStyle = 'rgb(205,205,205)'; y.fillRect(0, 0, S, S);
  noise(y, S, S, 40, r);
  for (let k = 0; k < 9; k++) {
    const px = r() * S, py = r() * S, rad = 40 + r() * 110;
    let g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(10,12,12,.35)'); g.addColorStop(1, 'rgba(10,12,12,0)');
    x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    g = y.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(20,20,20,.85)'); g.addColorStop(1, 'rgba(20,20,20,0)');
    y.fillStyle = g; y.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  if (joints) {
    x.fillStyle = 'rgba(0,0,0,.55)';
    for (const p of [0, S / 2]) { x.fillRect(p - 2, 0, 4, S); x.fillRect(0, p - 2, S, 4); }
  }
  // hairline cracks
  x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = 1.5;
  for (let k = 0; k < 7; k++) {
    let px = r() * S, py = r() * S;
    x.beginPath(); x.moveTo(px, py);
    for (let s = 0; s < 14; s++) { px += (r() - 0.5) * 60; py += (r() - 0.3) * 50; x.lineTo(px, py); }
    x.stroke();
  }
  // height map for displacement: slab joints sink, cracks groove, blotches swell
  const hc = mk(S), hx = hc.getContext('2d'), hr = rng(seed + 100);
  hx.fillStyle = 'rgb(150,150,150)'; hx.fillRect(0, 0, S, S);
  blotches(hx, S, 120, 10, 85, 0.22, hr);
  noise(hx, S, S, 40, hr);
  if (joints) { hx.fillStyle = 'rgb(20,20,20)'; for (const p of [0, S / 2]) { hx.fillRect(p - 5, 0, 10, S); hx.fillRect(0, p - 5, S, 10); } }
  hx.strokeStyle = 'rgb(10,10,10)'; hx.lineWidth = 4;
  for (let k = 0; k < 9; k++) {
    let px = hr() * S, py = hr() * S;
    hx.beginPath(); hx.moveTo(px, py);
    for (let q = 0; q < 16; q++) { px += (hr() - 0.5) * 70; py += (hr() - 0.3) * 60; hx.lineTo(px, py); }
    hx.stroke();
  }
  return { map: tex(c), rough: tex(ro, { srgb: false }), bump: tex(c, { srgb: false }), height: tex(hc, { srgb: false }), normal: normalFromHeight(hc, 2.4) };
}

/** Loose gravel (ballast) height map, 1.5m repeat. */
export function makeGravel() {
  const S = 512, c = mk(S), x = c.getContext('2d'), r = rng(21);
  x.fillStyle = 'rgb(28,28,28)'; x.fillRect(0, 0, S, S);
  for (let k = 0; k < 800; k++) {
    const px = r() * S, py = r() * S, rad = 7 + r() * 14, v = 110 + r() * 145;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, `rgb(${v},${v},${v})`); g.addColorStop(0.7, `rgb(${v * 0.6},${v * 0.6},${v * 0.6})`); g.addColorStop(1, `rgb(${v * 0.2},${v * 0.2},${v * 0.2})`);
    x.fillStyle = g; x.beginPath(); x.ellipse(px, py, rad, rad * (0.6 + r() * 0.4), r() * 3, 0, 7); x.fill();
  }
  const colour = mk(S), cx = colour.getContext('2d');
  cx.drawImage(c, 0, 0); cx.globalCompositeOperation = 'multiply'; cx.fillStyle = 'rgb(190,182,168)'; cx.fillRect(0, 0, S, S);
  return { height: tex(c, { srgb: false }), normal: normalFromHeight(c, 3), map: tex(colour) };
}

/** Rubble mound: radial height map (not tiled) that JS can also sample to seat loose stones on it. */
export function makeMound() {
  const S = 128, c = mk(S), x = c.getContext('2d'), img = x.createImageData(S, S), r = rng(77);
  const data = new Float32Array(S * S);
  const ph = [r() * 6, r() * 6, r() * 6];
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / (S - 1) * 2 - 1, v = j / (S - 1) * 2 - 1, d = Math.hypot(u, v);
    const base = Math.max(0, 1 - d * d * 1.25);
    const n = 0.72 + 0.28 * Math.sin(u * 9 + ph[0]) * Math.cos(v * 8 + ph[1]) + 0.12 * Math.sin((u + v) * 17 + ph[2]);
    const h = Math.max(0, Math.min(1, base * base * n * (0.9 + r() * 0.12)));
    data[j * S + i] = h;
    const k = (j * S + i) * 4, g = h * 255;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = g; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace;
  return { height: t, normal: normalFromHeight(c, 4.4), data, S, sample: (u, v) => data[Math.min(S - 1, Math.max(0, Math.round(v * (S - 1)))) * S + Math.min(S - 1, Math.max(0, Math.round(u * (S - 1))))] };
}

/** Irregular blob alpha for puddles (uses the green channel). */
export function makePuddleAlpha() {
  const S = 256, c = mk(S), x = c.getContext('2d'), r = rng(31);
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  for (let k = 0; k < 14; k++) {
    const px = S / 2 + (r() - 0.5) * S * 0.45, py = S / 2 + (r() - 0.5) * S * 0.45, rad = S * (0.12 + r() * 0.18);
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.75, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  return tex(c, { srgb: false, repeat: false });
}

/** Yellow tactile paving with raised domes. One repeat = 0.5m. */
export function makeTactile() {
  const S = 256, r = rng(11);
  const c = mk(S), b = mk(S);
  const x = c.getContext('2d'), y = b.getContext('2d');
  x.fillStyle = '#c9a417'; x.fillRect(0, 0, S, S);
  y.fillStyle = '#000'; y.fillRect(0, 0, S, S);
  const n = 6, st = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * st, cy = (j + 0.5) * st;
    let g = x.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, st * 0.4);
    g.addColorStop(0, '#f0d44a'); g.addColorStop(1, '#8c7510');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, st * 0.36, 0, 7); x.fill();
    g = y.createRadialGradient(cx, cy, 0, cx, cy, st * 0.38);
    g.addColorStop(0, '#fff'); g.addColorStop(1, '#000');
    y.fillStyle = g; y.beginPath(); y.arc(cx, cy, st * 0.38, 0, 7); y.fill();
  }
  blotches(x, S, 40, 10, 50, 0.2, r, true, false);
  noise(x, S, S, 30, r);
  return { map: tex(c), bump: tex(b, { srgb: false }) };
}

/** Brushed, grooved steel for shutters and rails. One repeat = 2m. */
export function makeSteel() {
  const S = 512, r = rng(5);
  const c = mk(S), b = mk(S), orm = mk(S);
  const x = c.getContext('2d'), y = b.getContext('2d'), o = orm.getContext('2d');
  x.fillStyle = 'rgb(118,124,128)'; x.fillRect(0, 0, S, S);
  y.fillStyle = '#bbb'; y.fillRect(0, 0, S, S);
  o.fillStyle = 'rgb(255,95,235)'; o.fillRect(0, 0, S, S);            // G = roughness, B = metalness
  for (let k = 0; k < 1400; k++) {
    const py = r() * S, len = 40 + r() * 260, px = r() * S;
    x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.08})`;
    x.fillRect(px, py, len, 1);
  }
  const slat = S / 10;
  for (let j = 0; j < 10; j++) {
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, j * slat, S, 4);
    x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(0, j * slat + 4, S, 2);
    y.fillStyle = '#000'; y.fillRect(0, j * slat, S, 6);
  }
  for (let j = 0; j < 10; j++) for (const px of [14, S - 14]) {
    x.fillStyle = 'rgba(30,30,30,.7)'; x.beginPath(); x.arc(px, j * slat + slat / 2, 4, 0, 7); x.fill();
  }
  blotches(x, S, 60, 20, 120, 0.12, r, true, false);
  // rust: orange-brown on the colour map, rough + non-metallic in the ORM map
  for (let k = 0; k < 46; k++) {
    const px = r() * S, py = r() * S, rad = 14 + r() * 70;
    let g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, `rgba(${110 + r() * 40},${52 + r() * 22},22,${0.55 + r() * 0.35})`); g.addColorStop(1, 'rgba(110,52,22,0)');
    x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    g = o.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(255,225,30,0.95)'); g.addColorStop(1, 'rgba(255,95,235,0)');
    o.fillStyle = g; o.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  noise(x, S, S, 14, r);
  return { map: tex(c), bump: tex(b, { srgb: false }), orm: tex(orm, { srgb: false }), normal: normalFromHeight(b, 2) };
}

export function makeHazard() {
  const S = 128, c = mk(S, 32), x = c.getContext('2d');
  x.fillStyle = '#d8b216'; x.fillRect(0, 0, S, 32);
  x.fillStyle = '#16181a';
  for (let i = -2; i < 10; i++) {
    x.beginPath(); x.moveTo(i * 16, 32); x.lineTo(i * 16 + 8, 32); x.lineTo(i * 16 + 40, 0); x.lineTo(i * 16 + 32, 0); x.fill();
  }
  const t = tex(c); return t;
}

/** Lit wall sign / lightbox poster. */
export function makeSign(lines, { bg = '#0c2a63', fg = '#ffffff', w = 1024, h = 256, sub = '', accent = '' } = {}) {
  const c = mk(w, h), x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  if (accent) { x.fillStyle = accent; x.fillRect(0, h - 18, w, 18); x.fillRect(0, 0, w, 6); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  const size = sub ? h * 0.42 : h * 0.5;
  x.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`;
  x.fillText(lines, w / 2, sub ? h * 0.4 : h * 0.5);
  if (sub) { x.font = `500 ${h * 0.17}px "Helvetica Neue", Arial, sans-serif`; x.globalAlpha = 0.8; x.fillText(sub, w / 2, h * 0.76); }
  const t = tex(c, { repeat: false });
  return t;
}

/** Worn advertising poster (fictional). */
export function makePoster(i) {
  const palettes = [['#f4b73a', '#c4472b', 'MIND THE GAP'], ['#2c6e91', '#0d2b3e', 'ECHO FM 98.1'], ['#8bb36b', '#244b2e', 'LOST & FOUND'], ['#d86a8a', '#3b1230', 'NIGHT LINE']];
  const [a, bcol, txt] = palettes[i % palettes.length], r = rng(40 + i);
  const w = 400, h = 600, c = mk(w, h), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, a); g.addColorStop(1, bcol);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let k = 0; k < 7; k++) {
    x.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.12})`;
    x.beginPath(); x.arc(r() * w, r() * h, 30 + r() * 130, 0, 7); x.fill();
  }
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '800 54px Arial, sans-serif';
  const words = txt.split(' ');
  words.forEach((wd, n) => x.fillText(wd, w / 2, 240 + n * 62));
  // peeling edges + grime
  blotches(x, 400, 40, 20, 140, 0.35, r, true, false);
  noise(x, w, h, 40, r);
  return tex(c, { repeat: false });
}

/** Radial glow disc for plate decals / light pools (additive). */
export function makeGlow() {
  const c = mk(256), x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return tex(c, { repeat: false });
}

/**
 * Box whose UVs are scaled to world metres, so one texture repeat always covers `tile` metres
 * regardless of the box size.
 */
export function box(w, h, d, material, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    uv.setXY(k, (uv.getX(k) * dims[f][0]) / tile, (uv.getY(k) * dims[f][1]) / tile);
  }
  const m = new THREE.Mesh(g, material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

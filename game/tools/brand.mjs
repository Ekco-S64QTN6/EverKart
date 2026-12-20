// The app's icon and the Windows installer's pictures, drawn from brand/*.svg and the title's own font:
//   brand/icon.png             512 px: Linux, the window
//   brand/icon.ico             every size Windows asks for (the small ones from icon-small.svg)
//   brand/installerSidebar.bmp, uninstallerSidebar.bmp, installerHeader.bmp
// All of it is original work (no EverQuest in it), so the results are in the repository. Run after a change:
//   node tools/brand.mjs
import { launch } from './browser.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url)), b64 = (f) => fs.readFileSync(at(f)).toString('base64');
const PAPER = '#f4ead2';                             // the installer's pages (installer.nsh has the same)
const svg = (f) => `data:image/svg+xml;base64,${b64(f)}`;
const head = `<style>@font-face{font-family:Cinzel;font-weight:800;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource/cinzel/files/cinzel-latin-800-normal.woff2')})}
  @font-face{font-family:Cinzel;font-weight:600;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource/cinzel/files/cinzel-latin-600-normal.woff2')})}
  *{margin:0;box-sizing:border-box} body{overflow:hidden;font-family:Cinzel} svg,img{display:block}</style>`;

const browser = await launch({ width: 1024, height: 1024 });
const page = await browser.newPage();
// a page drawn w x h -> its PNG
async function png(html, w, h, clear = false) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.setContent(head + html);
  await page.evaluate(() => document.fonts.ready);
  return Buffer.from(await page.screenshot({ omitBackground: clear }));
}
// a PNG -> its pixels, bottom row first, blue green red (alpha): as Windows' bitmaps have them
async function pixels(buf, w, h, n) {
  const rgba = Buffer.from(await page.evaluate(async (src, W, H) => {
    const im = new Image(); im.src = src; await im.decode();
    const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d');
    g.drawImage(im, 0, 0);
    let s = ''; for (const v of g.getImageData(0, 0, W, H).data) s += String.fromCharCode(v);
    return btoa(s);
  }, `data:image/png;base64,${buf.toString('base64')}`, w, h), 'base64');
  const row = n === 4 ? w * 4 : (w * 3 + 3) & ~3, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((h - 1 - y) * w + x) * 4, o = y * row + x * n;
    out[o] = rgba[i + 2]; out[o + 1] = rgba[i + 1]; out[o + 2] = rgba[i];
    if (n === 4) out[o + 3] = rgba[i + 3];
  }
  return out;
}
const info = (w, h, bits, size) => { const d = Buffer.alloc(40); d.writeUInt32LE(40, 0); d.writeInt32LE(w, 4); d.writeInt32LE(h, 8); d.writeUInt16LE(1, 12); d.writeUInt16LE(bits, 14); d.writeUInt32LE(size, 20); d.writeInt32LE(2835, 24); d.writeInt32LE(2835, 28); return d; };
async function bmp(file, html, w, h) {
  const px = await pixels(await png(html, w, h), w, h, 3), top = Buffer.alloc(14);
  top.write('BM'); top.writeUInt32LE(54 + px.length, 2); top.writeUInt32LE(54, 10);
  fs.writeFileSync(at(file), Buffer.concat([top, info(w, h, 24, px.length), px]));
}

// --- the icon
const icon = (s) => png(`<img width=${s} height=${s} src="${svg(s <= 48 ? 'brand/icon-small.svg' : 'brand/icon.svg')}">`, s, s, true);
fs.writeFileSync(at('brand/icon.png'), await icon(512));
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256], images = [];
for (const s of sizes) {
  const p = await icon(s);
  if (s === 256) { images.push(p); continue; }       // (the largest is kept as a PNG, the others as bitmaps: what old and new Windows both read)
  const px = await pixels(p, s, s, 4), mask = Buffer.alloc((((s + 31) >> 5) << 2) * s);
  images.push(Buffer.concat([info(s, s * 2, 32, px.length), px, mask]));
}
const dir = Buffer.alloc(6 + 16 * sizes.length);
dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
let from = dir.length;
sizes.forEach((s, i) => { const o = 6 + i * 16; dir[o] = dir[o + 1] = s % 256; dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6); dir.writeUInt32LE(images[i].length, o + 8); dir.writeUInt32LE(from, o + 12); from += images[i].length; });
fs.writeFileSync(at('brand/icon.ico'), Buffer.concat([dir, ...images]));

// --- the installer's side picture: a road at night to a castle under the moon (three times the size it
// is shown at on an ordinary screen: sharp on a large one)
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const W = 492, H = 942, HZ = 640, VX = 262;          // the picture; the horizon; the castle gate, where the road ends
const ridge = (y, rough, step) => { let d = `M0 ${H}V${y}`; for (let x = 0; x <= W + step; x += step) d += `L${x} ${(y - rnd() * rough).toFixed(0)}`; return `${d}V${H}Z`; };
// across the road at a depth (0 far .. 1 near), side -1 .. 1 (the kerbs to 1.16)
const road = (k, side) => [VX + (side * (8 + 300 * k ** 1.35)) + 260 * k * (1 - k) ** 2, HZ + (H - HZ) * k ** 1.15].map((v) => v.toFixed(1)).join(' ');
const strip = (k0, k1, a, b, fill) => `<path fill="${fill}" d="M${road(k0, a)}L${road(k0, b)}L${road(k1, b)}L${road(k1, a)}Z"/>`;
let kerbs = '', line = '';
for (let i = 0; i < 26; i++) { const k0 = (i / 26) ** 1.5, k1 = ((i + 1) / 26) ** 1.5, c = i % 2 ? '#b3261a' : '#f3e2bb'; kerbs += strip(k0, k1, -1.16, -1, c) + strip(k0, k1, 1, 1.16, c); }
for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) line += strip(0.5 + r * 0.045, 0.545 + r * 0.045, -1 + i / 6, -1 + (i + 1) / 6, (i + r) % 2 ? '#15100d' : '#f6ecd2');
const stars = Array.from({ length: 70 }, () => `<circle cx="${(rnd() * W).toFixed(0)}" cy="${(rnd() * 520).toFixed(0)}" r="${(0.6 + rnd() * 1.3).toFixed(1)}" fill="#ffe9c4" opacity="${(0.25 + rnd() * 0.6).toFixed(2)}"/>`).join('');
const embers = Array.from({ length: 34 }, () => `<rect x="${(rnd() * W).toFixed(0)}" y="${(430 + rnd() * 480).toFixed(0)}" width="${(2 + rnd() * 4).toFixed(1)}" height="${(2 + rnd() * 4).toFixed(1)}" fill="#ff9a3a" opacity="${(0.3 + rnd() * 0.6).toFixed(2)}"/>`).join('');
const tower = (x, w, h, y = HZ + 4) => `<path d="M${x} ${y}V${y - h}h${w}V${y}Z M${x - 3} ${y - h}l${w / 2 + 3} ${-w * 1.5}l${w / 2 + 3} ${w * 1.5}Z"/>`;
const side = (tag) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07040c"/><stop offset=".34" stop-color="#1d0c1c"/><stop offset=".58" stop-color="#5e1f12"/><stop offset=".69" stop-color="#d8702a"/></linearGradient>
    <radialGradient id="moon" cx=".4" cy=".36" r=".7"><stop offset="0" stop-color="#fff3d4"/><stop offset=".7" stop-color="#e8bd78"/><stop offset="1" stop-color="#a86a34"/></radialGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#ffb765" stop-opacity=".55"/><stop offset="1" stop-color="#ff8a2a" stop-opacity="0"/></radialGradient>
    <linearGradient id="way" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5230"/><stop offset=".35" stop-color="#4c2c1b"/><stop offset="1" stop-color="#22130c"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0c2"/><stop offset=".45" stop-color="#f6c453"/><stop offset=".56" stop-color="#d99a22"/><stop offset="1" stop-color="#8a5a12"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>${stars}
  <circle cx="${VX + 70}" cy="${HZ - 76}" r="250" fill="url(#glow)"/><circle cx="${VX + 70}" cy="${HZ - 76}" r="72" fill="url(#moon)"/>
  <path d="${ridge(HZ - 34, 60, 41)}" fill="#5a2214"/><path d="${ridge(HZ - 8, 40, 33)}" fill="#331109"/>
  <g fill="#190806">${tower(VX - 58, 22, 62)}${tower(VX - 30, 34, 92)}${tower(VX + 12, 26, 70)}${tower(VX + 44, 18, 46)}<rect x="${VX - 60}" y="${HZ - 30}" width="124" height="40"/></g>
  <g fill="#ffc869"><rect x="${VX - 17}" y="${HZ - 72}" width="7" height="13"/><rect x="${VX + 21}" y="${HZ - 52}" width="6" height="11"/><rect x="${VX - 50}" y="${HZ - 44}" width="6" height="10"/></g>
  <rect y="${HZ}" width="${W}" height="${H - HZ}" fill="#140906"/>
  <path fill="url(#way)" d="M${road(0, -1)}${Array.from({ length: 40 }, (_, i) => `L${road((i + 1) / 40, -1)}`).join('')}${Array.from({ length: 41 }, (_, i) => `L${road(1 - i / 40, 1)}`).join('')}Z"/>
  ${kerbs}${line}${embers}
  <image href="${svg('brand/icon.svg')}" x="${W / 2 - 112}" y="64" width="224" height="224"/>
  <g text-anchor="middle" font-family="Cinzel"><text transform="translate(${W / 2} 372) skewX(-8)" font-weight="800" font-size="80" letter-spacing="3" fill="#000" y="5" opacity=".7">EverKart</text>
  <text transform="translate(${W / 2} 372) skewX(-8)" font-weight="800" font-size="80" letter-spacing="3" fill="url(#gold)">EverKart</text>
  <text x="${W / 2 + 4}" y="424" font-weight="600" font-size="21" letter-spacing="7" fill="#f3e6c4">${tag}</text></g>
</svg>`;
await bmp('brand/installerSidebar.bmp', side('RACE THROUGH NORRATH'), W, H);
await bmp('brand/uninstallerSidebar.bmp', side('UNTIL THE NEXT RACE'), W, H);
// the strip on the pages between, at the right of their titles: on the page's own colour
await bmp('brand/installerHeader.bmp', `<div style="width:450px;height:171px;background:${PAPER};display:flex;align-items:center;justify-content:flex-end;padding-right:14px;gap:14px">
  <div style="font-weight:800;font-size:50px;transform:skewX(-8deg);color:#7a4510;letter-spacing:1px">EverKart</div><img width=138 height=138 src="${svg('brand/icon.svg')}"></div>`, 450, 171);
await browser.close();
for (const f of fs.readdirSync(at('brand'))) console.log(f.padEnd(24), `${(fs.statSync(at(`brand/${f}`)).size / 1024).toFixed(0)} KB`);

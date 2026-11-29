// Every scene beside a track (its camps, crowds, travellers, fights ...) seen from the road, close
// enough to make out what each one is doing: one shot each, or one scene over time (a camp's
// rest, pull, fight, loot) every `step` seconds
//   node tools/scene_shots.mjs <track> <outdir>                     (needs the dev server)
//   node tools/scene_shots.mjs <track> <outdir> <scene #> <seconds> <step>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [track, out, only, secs = '0', step = '3'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: true,
  args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'], defaultViewport: { width: 960, height: 540 }, protocolTimeout: 900000 });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[error]', e.message));
page.on('console', (m) => { if (/vignette|error/i.test(m.text())) console.log('[page]', m.text().slice(0, 200)); });
await page.goto(`http://localhost:5199/?track=${track}&mute&nointro&nohud`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ek?.state, { timeout: 600000, polling: 500 });
const sights = await page.evaluate(() => window.__ek.npcs.sights.map((s) => ({ title: s.title, pos: s.pos.toArray(), r: s.radius || 10, h: s.height || 6 })));
const look = (k) => page.evaluate((k) => {
  // from the road's side of the scene, a little above, near enough to see faces and weapons; if a
  // hill or a wall is in the way, from round the side or nearer
  const F = window.__ek.npcs.sights[k], t = window.__ek.track, { cast, zone } = window.__ek;
  let j = 0;
  for (let q = 1; q < t.n; q++) if (t.path[q].distanceToSquared(F.pos) < t.path[j].distanceToSquared(F.pos)) j = q;
  const c = F.pos.clone();
  c.y += (F.height || 6) * 0.5;
  const back = t.path[j].clone().sub(F.pos).setY(0).normalize();
  const D = Math.min(t.path[j].distanceTo(F.pos) + 6, (F.radius || 10) * 0.3 + (F.height || 6) * 1.2 + 6);
  let at = null;
  for (const f of [1, 0.7, 0.45]) {
    for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) {
      const dir = back.clone().applyAxisAngle({ x: 0, y: 1, z: 0, isVector3: true }, a), p = c.clone().addScaledVector(dir, D * f);
      p.y += 5 + (F.height || 6) * 0.4;
      const gy = window.__ek.groundAt(p.x, p.y + 40, p.z);
      if (gy !== null && gy > p.y - 2) p.y = gy + 3;
      const to = p.clone().sub(c), L = to.length();
      if (!cast(zone.collider, c, to.normalize(), L)) { at = p; break; }
    }
    if (at) break;
  }
  at ??= c.clone().addScaledVector(back, D).setY(c.y + 6);
  window.__camFix = () => { window.__ek.camera.position.copy(at); window.__ek.camera.lookAt(c); };
}, k);
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
await wait(2);
for (const [k, s] of sights.entries()) {
  if (only !== undefined && k !== +only) continue;
  await look(k);
  const n = Math.max(1, Math.floor(+secs / +step) + 1);
  for (let f = 0; f < n; f++) {
    if (f) await wait(+step);
    await wait(0.6);
    const file = `${out}/${String(k).padStart(2, '0')}${n > 1 ? `_${String(f).padStart(2, '0')}` : ''}.png`;
    await page.screenshot({ path: file });
  }
  console.log(k, s.title, s.pos.map(Math.round).join(','));
}
await browser.close();

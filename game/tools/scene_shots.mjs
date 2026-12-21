// Every scene beside a track (its camps, crowds, travellers, fights ...) as a racer coming up the road
// sees it, through a long lens so what each one is doing can be made out: one shot each, or one scene
// over time (a camp's rest, pull, fight, loot) every `step` seconds. (A scene no racer sees - a sight
// of the intro - is shot from close by, and marked "off the road".)
//   node tools/scene_shots.mjs <track> <outdir>                     (needs the dev server)
//   node tools/scene_shots.mjs <track> <outdir> <scene #> <seconds> <step>
import { HOST, launch } from './browser.mjs';
import fs from 'node:fs';
const [track, out, only, secs = '0', step = '3'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ width: 960, height: 540 });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[error]', e.message));
page.on('console', (m) => { if (/vignette|error/i.test(m.text())) console.log('[page]', m.text().slice(0, 200)); });
await page.goto(`${HOST}/?track=${track}&seed=${process.env.SEED ?? 42}&mute&nointro&nohud`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ek?.state, { timeout: 600000, polling: 500 });
const sights = await page.evaluate(() => window.__ek.npcs.sights.map((s) => ({ title: s.title, pos: s.pos.toArray(), r: s.radius || 10, h: s.height || 6 })));
const look = (k) => page.evaluate((k) => {
  const F = window.__ek.npcs.sights[k], { track: t, cast, zone, THREE, camera } = window.__ek, V = (x, y, z) => new THREE.Vector3(x, y, z);
  let j = 0;
  for (let q = 1; q < t.n; q++) if (t.path[q].distanceToSquared(F.pos) < t.path[j].distanceToSquared(F.pos)) j = q;
  const H = F.height || 6, R = F.radius || 10, c = F.pos.clone().add(V(0, H * 0.5, 0));
  const clear = (from, r) => { const to = c.clone().sub(from), L = to.length(); return L > r + 2 && !cast(zone.collider, from, to.divideScalar(L), L - r); };
  let at = null, half = R * 0.55 + H * 0.5;
  for (let q = 5; q < 60 && !at; q += 2) {               // the racer's camera, coming up the road
    const p = t.path[t.idx(j - q)].clone().add(V(0, 6.5, 0)), d = p.distanceTo(c);
    if (d > 150 + R) break;
    if (d > half * 1.3 && c.clone().sub(p).normalize().dot(t.tangent(t.idx(j - q))) > 0.55 && clear(p, R * 0.6)) at = p;
  }
  const seen = !!at;
  if (!at) {                                             // from close by, clear of hills and walls
    const back = t.path[j].clone().sub(F.pos).setY(0).normalize(), D = R * 0.6 + H * 1.2 + 8;
    for (const f of [1, 0.7, 0.45]) for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) {
      if (at) continue;
      const p = c.clone().addScaledVector(back.clone().applyAxisAngle(V(0, 1, 0), a), D * f).add(V(0, 5 + H * 0.4, 0));
      if (clear(p, 1)) at = p;
    }
    at ??= c.clone().addScaledVector(back, D).add(V(0, 6, 0));
  }
  const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(half / at.distanceTo(c))), 12, 70);
  window.__camFix = () => {
    camera.fov = fov; camera.updateProjectionMatrix(); camera.position.copy(at);
    const near = F.flying?.().sort((a, b) => a.distanceToSquared(at) - b.distanceToSquared(at))[0];   // (on the wing: the one nearest)
    camera.lookAt(near || c);
  };
  return seen;
}, k);
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
await wait(2);
for (const [k, s] of sights.entries()) {
  if (only !== undefined && k !== +only) continue;
  const seen = await look(k);
  const n = Math.max(1, Math.floor(+secs / +step) + 1);
  for (let f = 0; f < n; f++) {
    if (f) await wait(+step);
    await wait(0.6);
    const file = `${out}/${String(k).padStart(2, '0')}${n > 1 ? `_${String(f).padStart(2, '0')}` : ''}.png`;
    await page.screenshot({ path: file });
  }
  console.log(`${k} ${s.title}${seen ? '' : ' (off the road)'} [${s.pos.map(Math.round)}]`);
}
await browser.close();

// What a track placed, and how well a racer sees it: every scene beside the track with how long it
// is in view on a lap (nothing in the way, over the wall, inside the fog) and how near it gets, the
// NPCs by what they do, the named ones, and every scene that found no place (and why)
//   node tools/npc_check.mjs <track> [seed]     (needs the dev server; another seed is another race: where
//   scenes stand changes a little with it)
import { LENS } from '../src/camera.js';
import { HOST, launch } from './browser.mjs';
const browser = await launch({ width: 640, height: 360 });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[error]', e.message));
page.on('console', (m) => { if (/error|warn|npc|vignette|life "/i.test(m.text())) console.log('[page]', m.text().slice(0, 300)); });
await page.goto(`${HOST}/?track=${process.argv[2]}&mute&nointro${process.argv[3] ? `&seed=${process.argv[3]}` : ''}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ek?.state, { timeout: 600000, polling: 500 });
const r = await page.evaluate((up) => {
  const { THREE, npcs, track, zone, cast, scene } = window.__ek, out = [];
  const PACE = 75, far = Math.min(scene.fog.far * 0.75, 600), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const eyes = track.path.map((_, j) => ({ p: track.path[track.idx(j - 3)].clone().add(V(0, up, 0)), f: track.path[track.idx(j + 3)].clone().sub(track.path[track.idx(j - 3)]).setY(0).normalize() }));
  for (const s of npcs.sights) {
    const aims = [0.45, 0.85].map((u) => s.pos.clone().add(V(0, Math.min(s.height, 60) * u, 0)));
    let t = 0, near = 1e9, at = 0;
    for (let j = 0; j < track.n; j++) {
      const d = track.path[j].distanceTo(s.pos);
      if (d < near) { near = d; at = j; }
      if (d > far) continue;
      const E = eyes[j], flat = s.pos.clone().sub(E.p).setY(0), L = flat.length();
      if (L > 1 && flat.dot(E.f) / L < 0.6) continue;              // (a wide screen sees ~50 degrees either side)
      const open = aims.some((a) => { const to = a.clone().sub(E.p), D = to.length(); return !cast(zone.collider, E.p, to.divideScalar(D), D - Math.min(s.radius || 0, D * 0.3) - 1); });
      if (open) t += track.path[j].distanceTo(track.path[track.idx(j + 1)]) / PACE;
    }
    out.push({ title: s.title, seen: t, near, at: at / track.n, pos: s.pos.toArray().map(Math.round) });
  }
  // bodies on the road: every creature standing as it stands, its whole length (a crocodile is thirteen
  // times as long as it is high, a dragon's wings reach further than its feet) against the road below it
  const across = [], P = V(0, 0, 0);
  for (const s of npcs.placed) {
    if (s.ship || s.swim) continue;
    s.mixer.update(0.01);
    s.npc.updateMatrixWorld(true);
    let worst = null;
    const by = track.path.map((q, j) => j).filter((j) => track.path[j].distanceToSquared(s.npc.position) < 180 ** 2);
    if (!by.length) continue;
    s.npc.traverse((m) => {
      if (!m.isSkinnedMesh) return;
      m.skeleton.update();
      for (let i = 0, N = m.geometry.attributes.position.count; i < N; i += 3) {
        m.getVertexPosition(i, P); P.applyMatrix4(m.matrixWorld);
        const j = by.reduce((a, b) => (track.path[b].distanceToSquared(P) < track.path[a].distanceToSquared(P) ? b : a)), q = track.path[j], up = P.y - q.y;
        if (up < -2 || up > 9) continue;                                // (a wing or a neck over the drivers' heads is a sight)
        const t = track.tangent(j), side = (P.x - q.x) * -t.z + (P.z - q.z) * t.x, deep = ((side > 0 ? track.roadWR : track.roadWL)?.[j] ?? track.width) - Math.abs(side);
        if (deep > 1 && (!worst || deep > worst.deep)) worst = { deep, at: j / track.n };
      }
    });
    if (worst) across.push(`${s.name || s.file} ${Math.round(worst.deep)} at ${worst.at.toFixed(3)}`);
  }
  const kind = (s) => (s.raidBoss ? 'boss' : s.trip ? 'traveller' : s.fan ? 'fan' : s.life ? `life:${s.life.does}` : s.jobs ? 'camp' : s.fighter ? 'fighter' : s.circle ? 'circle' : s.roam ? 'roam' : s.patrol ? 'patrol' : s.crowd ? 'crowd' : s.swim ? 'swimmer' : 'other');
  return { scenes: out, across, byKind: npcs.placed.reduce((a, s) => { const k = kind(s); a[k] = (a[k] || 0) + 1; return a; }, {}),
    intro: npcs.shots.map((s) => s.title), named: npcs.placed.filter((s) => s.name).map((s) => `${s.name} ${s.npc.position.toArray().map(Math.round)}`) };
}, LENS.up);
console.log(`${process.argv[2]}: ${Object.entries(r.byKind).map(([k, n]) => `${n} ${k}`).join(', ')}`);
for (const s of r.scenes) console.log(`  ${s.seen < 1 ? '!' : ' '} ${s.seen.toFixed(1).padStart(5)} s in view  ${String(Math.round(s.near)).padStart(4)} from the road at ${s.at.toFixed(3)}  ${s.title}  [${s.pos}]`);
if (r.named.length) console.log(`  named: ${r.named.join('; ')}`);
if (r.across.length) console.log(`  ! ON THE ROAD (units over the edge): ${r.across.join('; ')}`);
console.log(`  intro: ${r.intro.join(' | ')}`);
await browser.close();

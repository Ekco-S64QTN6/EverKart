// Pop check: does anything beside the track pop in or out of view during the race intro (the
// flyover and the crane move) - and, with `race=<seconds>`, during that much of the race?
// Every frame, for every NPC: is it on screen (inside the camera's real view, nearer than the
// fog's far edge, nothing between it and the lens) and is it drawn? A change of "drawn" while it
// stays on screen is a pop. Also counts frames where an NPC on screen is not drawn at all.
//   node tools/pop_check.mjs [tracks...] [race=<seconds>]     (needs the dev server on 5199)
import puppeteer from 'puppeteer-core';
import { TRACK_IDS as TRACKS } from './tracks.mjs';

const args = process.argv.slice(2);
const raceS = parseFloat(args.find((a) => a.startsWith('race='))?.slice(5) ?? '0');
const tracks = args.filter((a) => !a.includes('=')).length ? args.filter((a) => !a.includes('=')) : TRACKS;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: true,
  args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'], defaultViewport: { width: 1280, height: 720 }, protocolTimeout: 1800000 });
let total = 0;
for (const track of tracks) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[error]', e.message));
  await page.goto(`http://localhost:5199/?track=${track}&mute`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ek?.state && window.__ek.THREE, { timeout: 900000, polling: 200 });
  const res = await page.evaluate((raceS) => new Promise((done) => {
    const { THREE, npcs, camera, scene, zone, cast } = window.__ek;
    const fr = new THREE.Frustum(), m = new THREE.Matrix4(), sph = new THREE.Sphere(), c = new THREE.Vector3();
    const prev = new Map(), events = [], missing = new Map();
    let frames = 0;
    const kind = (s) => (s.fan ? 'crowd' : s.trip ? 'travel' : s.jobs ? 'camp' : s.swim ? 'sea' : s.ship ? 'ship' : s.aboard ? 'aboard'
      : s.patrol ? 'patrol' : s.roam ? 'herd' : s.circle ? 'kite' : s.train ? 'train' : s.fighter ? 'raid' : s.life ? `life:${s.life.kind}` : 'still');
    const drawn = (s) => {
      for (let o = s.npc; o; o = o.parent) if (!o.visible) return false;
      return s.meshes.some((q) => q.visible);
    };
    const tick = () => {
      const st = window.__ek.state;
      if (st.t > raceS) { done({ frames, events, missing: [...missing.values()] }); return; }
      camera.updateMatrixWorld();
      fr.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      frames++;
      for (const s of npcs.placed) {
        s.npc.getWorldPosition(c);
        c.y += s.height * 0.5;
        sph.set(c, s.height * 0.45);
        const d = c.distanceTo(camera.position);
        let on = d < scene.fog.far && fr.intersectsSphere(sph);
        if (on && d > 2) {                                   // nothing in between (a wall hides a pop)
          const hit = cast(zone.collider, camera.position, c.clone().sub(camera.position).normalize(), d);
          if (hit && hit.distance < d - s.height * 0.5) on = false;
        }
        const now = { on, drawn: drawn(s) };
        const was = prev.get(s);
        if (was && was.on && now.on && was.drawn !== now.drawn) {
          events.push({ t: +st.t.toFixed(2), what: now.drawn ? 'in' : 'out', kind: kind(s), file: s.file, d: Math.round(d) });
        }
        if (now.on && !now.drawn && s.npc.visible) {        // on screen, hidden by the culling
          const k = `${kind(s)} ${s.file}`;
          missing.set(k, { k, n: (missing.get(k)?.n || 0) + 1 });
        }
        prev.set(s, now);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), raceS);
  const byKind = {};
  for (const e of res.events) byKind[`${e.what} ${e.kind}`] = (byKind[`${e.what} ${e.kind}`] || 0) + 1;
  total += res.events.length;
  console.log(`${track}: ${res.frames} frames, ${res.events.length} pops ${JSON.stringify(byKind)}; hidden on screen: ${res.missing.map((q) => `${q.k} x${q.n}`).join(', ') || 'none'}`);
  for (const e of res.events.slice(0, 8)) console.log('   ', JSON.stringify(e));
  await page.close();
}
console.log(`total pops: ${total}`);
await browser.close();

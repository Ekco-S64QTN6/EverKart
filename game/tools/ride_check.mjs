// Ride check: drive a track on autopilot and report everything a player would feel or see
// go wrong - bumps (sudden vertical kicks), airtime, hitting walls (speed lost in a frame),
// camera jumps, rescues - with the path point where each happens - and how the camera moves:
// how fast it turns and tips (degrees a second), how hard that changes, how far it lags the
// kart's heading, how much of the time a wall holds it in close, and how often the road ahead
// (30 units on) is out of the picture.
//   node tools/ride_check.mjs <track> [seconds] [extra url params]     (needs the dev server)
import { HOST, launch } from './browser.mjs';
// &fixed runs the real simulation and chase camera at 60 Hz without waiting on GPU rendering.
const [track, secs = '120', extra = ''] = process.argv.slice(2);
const browser = await launch({ width: 640, height: 360 });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${HOST}/?track=${track}&mute&autopilot&nointro&nohud&record&seed=42${extra}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ek?.state, { timeout: 600000, polling: 500 });
const fixed = new URLSearchParams(extra).has('fixed');
let rec;
if (fixed) {
  rec = await page.evaluate((seconds) => {
    const { race, sim, player, views } = window.__ek;
    window.__rec = [];
    for (let frame = 0; sim.t < seconds && !player.finished; frame++) {
      sim.step();
      player.draw(1);
      views[0].chase.update(player, 1 / 60, { hold: sim.t < -3, top: 80 * race.spec.cls.speed });
      race.checks.frame(frame * 1000 / 60, 1);
    }
    return window.__rec;
  }, +secs);
} else {
  await page.waitForFunction((s) => window.__ek.state.t >= s || window.__ek.player.finished, { timeout: 1800000, polling: 1000 }, +secs);
  rec = await page.evaluate(() => window.__rec);
}
const open = await page.evaluate(() => window.__ek.track.open);
const n = await page.evaluate(() => window.__ek.track.n);
const path = await page.evaluate(() => window.__ek.track.path.map((p) => [p.x, p.y, p.z]));

const issues = { bump: [], air: [], wall: [], camera: [], rescue: [] };
let airStart = null;
for (let k = 1; k < rec.length; k++) {
  const [t, p, x, y, z, vy, on, sp, cx, cy, cz, res] = rec[k];
  const [t0, p0, x0, y0, z0, vy0, on0, sp0, cx0, cy0, cz0, res0] = rec[k - 1];
  const dt = Math.max(1e-3, t - t0);
  if (rec[k][18] <= 0.5) continue;                            // the start
  if (res > res0) issues.rescue.push([p, t]);
  if (Math.abs(vy - vy0) > 22 && on0 && !(res > res0)) issues.bump.push([p, +(vy - vy0).toFixed(0)]);          // a kick up or a drop
  if (!on && on0) airStart = [p, t];
  if (on && !on0 && airStart) { if (t - airStart[1] > 0.35) issues.air.push([airStart[0], +(t - airStart[1]).toFixed(2)]); airStart = null; }
  if (sp0 - sp > 14 && sp0 > 30) issues.wall.push([p, +(sp0 - sp).toFixed(0)]);
  const jump = Math.hypot(cx - cx0, cy - cy0, cz - cz0) - Math.hypot(x - x0, y - y0, z - z0);
  if (jump > 6 && !(res > res0) && rec[k][22] === rec[k - 1][22]) issues.camera.push([p, +jump.toFixed(1)]);
}
const last = rec.at(-1);
console.log(`${track}: ${rec.length} frames, reached path point ${last[1]} of ${n} at t=${last[18].toFixed(0)}s, errors ${errors.length}`);
for (const [k, v] of Object.entries(issues)) console.log(`  ${k.padEnd(7)} ${String(v.length).padStart(3)}  ${JSON.stringify(v.slice(0, 30))}`);

// --- the camera (spin-outs, rescues and the Gate spell left out: they are meant to be abrupt)
const deg = 180 / Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const aspect = await page.evaluate(() => window.__ek.camera.aspect);
const offset = await page.evaluate(() => Math.round(30 / window.__ek.track.step));
await browser.close();
const lateral = [], turn = [], tip = [], jerk = [], lag = [], swings = [];
const drift = [], turbo = [], holds = [], zoom = [], pitch = [], pan = [];
let close = 0, hidden = 0, count = 0, w0 = null;
for (let k = 1; k < rec.length; k++) {
  const A = rec[k - 1], B = rec[k], dt = B[0] - A[0];
  if (B[18] <= 1 || dt < 1e-3 || A[22] || B[22] || B[16] || A[16] || B[11] > A[11] || Math.hypot(B[2] - A[2], B[4] - A[4]) > 20) { w0 = null; continue; }
  count++;
  lateral.push(Math.abs(B[23]) * 10000);
  const w = (wrap(B[12] - A[12]) / dt) * deg;
  turn.push(Math.abs(w)); tip.push(Math.abs(((B[13] - A[13]) / dt) * deg)); lag.push(Math.abs(wrap(B[14] - B[12])) * deg);
  if (w0 !== null) { const j = Math.abs(w - w0) / dt; jerk.push(j); if (Math.abs(w - w0) > 40) swings.push([B[1], Math.round(w - w0)]); }
  w0 = w;
  if (B[15] < 10) close++;
  if (B[17]) drift.push(lag.at(-1));
  if (B[21]) turbo.push(lag.at(-1));
  if (B[19]) holds.push(B[1]);
  zoom.push(Math.abs(B[20] - A[20]) / dt);
  pitch.push(B[13] * deg);
  const q = path[open ? Math.min(n - 1, B[1] + offset) : (B[1] + offset) % n];
  pan.push(Math.abs(wrap(Math.atan2(q[0] - B[8], -(q[2] - B[10])) - B[12])) * deg);
  const halfAngle = Math.atan(aspect * Math.tan(B[20] / (2 * deg))) * deg;
  if (pan.at(-1) > halfAngle) hidden++;
}
const at = (a, q) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0); };
console.log(`  lens     turn/s p50 ${at(turn, 0.5)} p95 ${at(turn, 0.95)} max ${at(turn, 1)} | tip/s p95 ${at(tip, 0.95)} max ${at(tip, 1)} | turn change/s2 p95 ${at(jerk, 0.95)}`
  + ` | behind the kart's heading p95 ${at(lag, 0.95)} | held close ${((100 * close) / count).toFixed(1)}% | road outside horizontal field ${((100 * hidden) / count).toFixed(1)}%`);
console.log(`  swings  ${String(swings.length).padStart(4)}  ${JSON.stringify(swings.slice(0, 12))}`);
console.log(`  view     road bearing p95 ${at(pan, 0.95)}° | pitch ${at(pitch, 0)}°..${at(pitch, 1)}° | drift lag p95 ${at(drift, 0.95)}° (${drift.length} frames) | turbo lag p95 ${at(turbo, 0.95)}° (${turbo.length} frames) | obstructed ${holds.length} frames | max zoom ${at(zoom, 1)}°/s`);
console.log(`  kart     across screen p95 ${at(lateral, 0.95) / 100}% max ${at(lateral, 1) / 100}% from centre`);

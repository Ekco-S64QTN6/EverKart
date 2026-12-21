// Whole races, all eight karts, as fast as the machine can run them (the race's own steps, nothing
// drawn): where karts hit walls, where they had to be put back on the track and why, lap times.
// A spot many karts hit is a place the road, or its edge, is wrong.
//   node tools/drive_check.mjs [tracks] [seeds=1 (races each, each its own)] [laps=0 (the track's own)] [jobs=4] [cc=150]     (needs the dev server)
import { HOST, launch } from './browser.mjs';
import { TRACK_IDS as TRACKS } from './tracks.mjs';
const arg = (k, d) => process.argv.find((a) => a.startsWith(`${k}=`))?.slice(k.length + 1) ?? d;
const names = process.argv.slice(2).filter((a) => !a.includes('='));
const browser = await launch({ width: 320, height: 180 });
let bad = 0;
async function drive(track, seed) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    const cc = [50,100,150].indexOf(+arg('cc', 100));
    if (cc < 0) throw new Error('Use cc=50, cc=100 or cc=150');
    await page.evaluateOnNewDocument(speedClass => localStorage.setItem('ek.settings', JSON.stringify({ speedClass })), cc);
    await page.goto(`${HOST}/?track=${track}&mute&autopilot&nointro&nohud&seed=${seed}&laps=${arg('laps', 0)}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__app?.race, { timeout: 600000, polling: 250 });
    const r = await page.evaluate(() => {
      const R = window.__app.race, S = R.sim, K = S.karts, hits = {}, rescues = [];
      R.frame = () => {};                                   // (the race is run here, not by the screen)
      const limit = 1200;                                   // seconds of race
      while (S.t < limit && !K.every((k) => k.finished)) {
        S.step([]);
        for (const e of S.take()) {
          const i = K.indexOf(e.kart);
          if (e.what === 'bump' && !e.kart.finished) (hits[Math.round(e.kart.progress / 4) * 4] ??= []).push(i);
          if (e.what === 'rescue') rescues.push([i, e.at, e.why, Math.round(e.t)]);
        }
      }
      return { laps: S.laps, hits, rescues, home: K.filter((k) => k.finished).length, lap: K.flatMap((k) => k.lapTimes), times: K.filter((k) => k.finished).map((k) => k.finishTime) };
    });
    return { ...r, errors };
  } catch (e) { return { failed: e.message }; } finally { await page.close(); }
}
const list = names.length ? names : TRACKS, seeds = +arg('seeds', 1), queue = list.flatMap((t) => Array.from({ length: seeds }, (_, i) => [t, i + 1])), got = {};
const span = (a) => (a.length ? `${Math.min(...a).toFixed(0)}-${Math.max(...a).toFixed(0)} s` : '-');
function report(track) {
  const R = got[track], fine = R.filter((r) => !r.failed), hits = {}, rescues = fine.flatMap((r) => r.rescues), errors = R.flatMap((r) => r.failed ? [r.failed] : r.errors);
  for (const r of fine) for (const [at, who] of Object.entries(r.hits)) hits[at] = (hits[at] || 0) + who.length;
  const total = Object.values(hits).reduce((a, b) => a + b, 0), home = fine.reduce((a, r) => a + r.home, 0), laps = fine[0]?.laps || 1;
  if (home < 8 * seeds || rescues.length || errors.length) bad++;
  console.log(`${track.padEnd(13)} ${home}/${8 * seeds} home, ${laps} lap${laps > 1 ? 's' : ''} of ${span(fine.flatMap((r) => r.lap))}, finish ${span(fine.flatMap((r) => r.times))} | `
    + `${(total / 8 / laps / seeds).toFixed(2)} wall hits a kart a lap | ${rescues.length} rescues${errors.length ? ` | ERRORS ${errors[0]}` : ''}`);
  const top = Object.entries(hits).map(([at, n]) => [+at, n]).sort((a, b) => b[1] - a[1]).filter(([, n]) => n > seeds).slice(0, 12);
  if (top.length) console.log(`              hit most at [path point, times]: ${JSON.stringify(top)}`);
  if (rescues.length) console.log(`              rescued [kart, path point, why, second]: ${JSON.stringify(rescues.slice(0, 12))}`);
}
await Promise.all(Array.from({ length: +arg('jobs', 4) }, async () => {
  while (queue.length) {
    const [t, seed] = queue.shift();
    (got[t] ??= []).push(await drive(t, seed));
    if (got[t].length === seeds) report(t);
  }
}));
await browser.close();
process.exit(bad ? 1 : 0);

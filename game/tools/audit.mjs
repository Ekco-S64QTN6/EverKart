// Visual audit: screenshots down the road at evenly spaced path points on every track, joined
// into one contact sheet per track (needs the dev server and python3 + PIL for the sheet).
//   node tools/audit.mjs <outdir> [shots per track] [tracks...]      (JOBS=3 tracks at a time)
import { HOST, frames, launch } from './browser.mjs';
import { TRACK_IDS } from './tracks.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const all = TRACK_IDS;
const [out, nArg, ...rest] = process.argv.slice(2);
// --intro samples each shot without depending on the browser's frame rate.
const intro = nArg === '--intro';
const per = intro ? 0 : parseInt(nArg || '15', 10);
const tracks = rest.length ? rest : all;
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ width: 800, height: 450 });
async function one(t) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/error|decor on/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`${HOST}/?track=${t}&seed=42&mute&nohud&nointro&day=100000${process.env.EXTRA || ''}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ek?.road || window.__ek?.state, { timeout: 300000, polling: 500 });
  const n = await page.evaluate(() => window.__ek.track.n);
  const files = [];
  if (intro) {
    const facts = await page.evaluate(() => window.__ek.race.intro.facts);
    console.log(t, facts.sights.join(' | '));
    const times = facts.sights.flatMap((_, i) => [0.08, 0.88].map((f) => (i + f) * facts.PASS_T));
    times.push(facts.FLY, facts.FLY + facts.GRID_T * 0.65);
    for (const [k, time] of times.entries()) {
      await page.evaluate((time) => {
        const { race, views, karts, camera, items } = window.__ek;
        window.__camFix = () => race.intro.shoot(time, camera, views[0].chase, karts, items);
      }, time);
      await frames(page, 3);
      const f = `${out}/${t}_${k}.png`;
      await page.screenshot({ path: f });
      files.push(f);
    }
  }
  for (let k = 0; k < per; k++) {
    const p = Math.floor((k * n) / per);
    await page.evaluate((p) => { window.__camAt = p; window.__camUp = 4; }, p);
    await frames(page, 8);
    const f = `${out}/${t}_${String(p).padStart(4, '0')}.png`;
    await page.screenshot({ path: f });
    files.push(f);
  }
  console.log(t.padEnd(14), `n=${n}`, errors.length ? `errors: ${errors.slice(0, 3).join(' | ')}` : '');
  execFileSync('python3', ['-c', `
import sys
from PIL import Image, ImageDraw
fs = sys.argv[2:]
W = 4; w, h = 400, 225
out = Image.new('RGB', (w * W, h * ((len(fs) + W - 1) // W)))
for i, f in enumerate(fs):
    im = Image.open(f).resize((w, h)); ImageDraw.Draw(im).text((6, 6), f.split('_')[-1][:-4], fill=(255, 255, 0))
    out.paste(im, ((i % W) * w, (i // W) * h))
out.save(sys.argv[1])`, `${out}/sheet_${t}.png`, ...files]);
  await page.close();
}
const queue = [...tracks];
await Promise.all(Array.from({ length: parseInt(process.env.JOBS || (intro ? '1' : '3'), 10) }, async () => {       // several at once
  for (let t = queue.shift(); t; t = queue.shift()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await one(t); break; } catch (e) { console.log(t, 'failed:', e.message.slice(0, 200)); if (/the page failed/.test(e.message)) break; }
    }
  }
}));
await browser.close();

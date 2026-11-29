// Frame rate check on this machine's GPU: races each track on autopilot (no intro) and measures,
// over `secs` seconds of racing, the frame rate with no frame cap, frame times (median, 95th, 99th
// percentile) and the CPU time the life beside the track takes each frame (npcs.update).
//   node tools/perf_check.mjs [tracks...] [secs=20] [port=5199] [q=<more url params>]   (needs the dev server)
import puppeteer from 'puppeteer-core';
import { TRACK_IDS } from './tracks.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`${k}=`))?.slice(k.length + 1) ?? d;
const secs = parseFloat(opt('secs', '20')), port = opt('port', '5199'), extra = opt('q', '');
const tracks = args.filter((a) => !a.includes('=')).length ? args.filter((a) => !a.includes('=')) : TRACK_IDS;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: true, protocolTimeout: 900000,
  args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
  defaultViewport: { width: 1920, height: 1080 } });
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };
const rows = [];
for (const track of tracks) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[error]', e.message));
  await page.goto(`http://localhost:${port}/?track=${track}&mute&autopilot&nointro${extra ? `&${extra}` : ''}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ek?.state?.t > 1, { timeout: 600000, polling: 100 });
  const r = await page.evaluate((secs) => new Promise((done) => {
    const ek = window.__ek, frames = [], npcMs = [];
    const update = ek.npcs.update;
    ek.npcs.update = (...a) => { const t0 = performance.now(); const out = update(...a); npcMs.push(performance.now() - t0); return out; };
    let last = performance.now();
    const end = last + secs * 1000;
    const tick = (now) => {
      frames.push(now - last); last = now;
      if (now < end) requestAnimationFrame(tick);
      else done({ frames, npcMs, npcs: ek.npcs.placed.length, calls: ek.renderer?.info.render.calls ?? null });
    };
    requestAnimationFrame(tick);
  }), secs);
  const ms = r.frames.slice(5);
  const row = { track, npcs: r.npcs, fps: +(1000 / (ms.reduce((a, b) => a + b, 0) / ms.length)).toFixed(1),
    p50: +q(ms, 0.5).toFixed(2), p95: +q(ms, 0.95).toFixed(2), p99: +q(ms, 0.99).toFixed(2),
    npcMs: +(r.npcMs.reduce((a, b) => a + b, 0) / Math.max(1, r.npcMs.length)).toFixed(3), npcP95: +q(r.npcMs, 0.95).toFixed(3), calls: r.calls };
  rows.push(row);
  console.log(JSON.stringify(row));
  await page.close();
}
const avg = (k) => +(rows.reduce((a, r) => a + r[k], 0) / rows.length).toFixed(2);
console.log(JSON.stringify({ tracks: rows.length, fps: avg('fps'), p95: avg('p95'), npcMs: avg('npcMs') }));
await browser.close();

// EverKart's trailer: the game filming itself. Each shot is a race (or a race intro's flyover) on the
// autopilot; the game's clock is driven a frame at a time (1/60 s), so every frame is whole however slow
// the machine; title cards in the game's own lettering over the footage; DJ NeoBitz's Kelethin remix
// under it all. 1920 x 1080 at 60 frames a second, H.264.
//   node tools/trailer.mjs <out.mp4> [shot numbers to try]      (needs the dev server: NO_HMR=1 npx vite --port 5199; and ffmpeg)
// Built from this machine's EverQuest files, like the game itself: the video is the user's to share, the
// repository holds only this script.
import { HOST, launch } from './browser.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, ...only] = process.argv.slice(2);
if (!out) { console.log('node tools/trailer.mjs <out.mp4> [shots]'); process.exit(1); }
const FPS = 60, W = 1920, H = 1080;
const MUSIC = fileURLToPath(new URL('../src/soundtrack/menu_music01.ogg', import.meta.url));
const REPO = 'github.com/Ekco-S64QTN6/EverKart';

// track, seconds into the race to start filming (the intro's flyover: negative), how long, the card over it
const SHOTS = [
  { track: 'vpeak', intro: true, from: 1.0, secs: 6.5, card: ['logo'] },
  { track: 'northkarana', from: 2.2, secs: 5, card: ['17 tracks', 'through the real zones of Norrath'] },
  { track: 'gfaydark', from: 14, secs: 4.2 },
  { track: 'kael', from: 9, secs: 4.2, card: ['Built from your own', 'EverQuest files'] },
  { track: 'hateplane', from: 12, secs: 4.2 },
  { track: 'lavastorm', from: 10, secs: 4.2, card: ['EverQuest’s spells', 'Flame Bolt · Snare · Gate · Ice Comet'] },
  { track: 'erudsxing', from: 8, secs: 4.2 },
  { track: 'everfrost', players: 4, from: 6, secs: 5, card: ['Split screen', 'two to four players'] },
  { track: 'oasis', from: 11, secs: 4.2, card: ['Online races', 'public rooms, up to eight players'] },
  { track: 'mischiefplane', from: 9, secs: 4.2 },
  { track: 'growthplane', from: 10, secs: 4.2, card: ['Music', 'DJ NeoBitz’s EverQuest remixes'] },
  { track: 'veeshan', from: 9, secs: 4.2 },
  { end: true, secs: 6.5 },
];
const FADE = 0.3;                                    // seconds to and from black between shots

// the page's clock, a frame at a time once filming starts
function clock() {
  const realNow = performance.now.bind(performance), realRaf = window.requestAnimationFrame.bind(window);
  let manual = false, now = 0, queue = [];
  performance.now = () => (manual ? now : realNow());
  window.requestAnimationFrame = (f) => (manual ? (queue.push(f), queue.length) : realRaf(f));
  window.__film = {
    start() { now = realNow(); manual = true; },
    tick(dt) { now += dt * 1000; const q = queue; queue = []; for (const f of q) f(now); },
  };
}

// the cards: one element over the game, set every frame
function cards() {
  const el = document.createElement('div');
  el.id = 'film';
  el.innerHTML = `<style>
    #film { position: fixed; inset: 0; z-index: 99; pointer-events: none; font-family: Cinzel, Georgia, serif; }
    #film .black { position: absolute; inset: 0; background: #000; opacity: 0; }
    #film .shade { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 55%, rgba(0,0,0,.15), rgba(0,0,0,.7)); opacity: 0; }
    #film .card { position: absolute; left: 0; right: 0; top: 62%; text-align: center; opacity: 0; }
    #film .card.mid { top: 34%; }
    #film b { display: block; font-weight: 800; font-size: 104px; letter-spacing: 6px; transform: skewX(-8deg);
      background: linear-gradient(180deg, #fff0c2 0%, #f6c453 45%, #d99a22 55%, #8a5a12 100%); -webkit-background-clip: text; color: transparent;
      filter: drop-shadow(0 5px 0 rgba(0,0,0,.65)) drop-shadow(0 0 26px rgba(255,160,60,.35)); }
    #film b.logo { font-size: 190px; }
    #film i { display: block; font-style: normal; font-weight: 600; font-size: 40px; letter-spacing: 9px; text-transform: uppercase; color: #f3e6c4;
      margin-top: 14px; text-shadow: 0 3px 10px #000; }
    #film small { display: block; font-family: 'Alegreya Sans', sans-serif; font-size: 26px; color: rgba(243,230,196,.7); margin-top: 34px; letter-spacing: 1px; }
  </style><div class="shade"></div><div class="card"></div><div class="black"></div>`;
  document.body.appendChild(el);
  window.__card = (html, cls, a, shade, black) => {
    const c = el.querySelector('.card');
    if (c.dataset.html !== html) { c.innerHTML = html; c.dataset.html = html; }
    c.className = `card ${cls}`;
    c.style.opacity = a;
    c.style.transform = `translateY(${(1 - a) * 18}px)`;
    el.querySelector('.shade').style.opacity = shade;
    el.querySelector('.black').style.opacity = black;
  };
}

const ease = (x) => Math.max(0, Math.min(1, x)) ** 2 * (3 - 2 * Math.max(0, Math.min(1, x)));
function cardOf(shot) {
  if (shot.end) return [`<b class="logo">EverKart</b><i>Free · Windows and Linux</i><small>${REPO}<br>Music: DJ NeoBitz · A fan project: EverQuest is a trademark of Daybreak Game Company LLC, not affiliated</small>`, 'mid'];
  if (!shot.card) return null;
  if (shot.card[0] === 'logo') return ['<b class="logo">EverKart</b><i>Kart racing through the zones of Norrath</i>', 'mid'];
  return [`<b>${shot.card[0]}</b><i>${shot.card[1]}</i>`, ''];
}

const tmp = fs.mkdtempSync(path.join(path.dirname(path.resolve(out)), '.trailer-'));
const segments = [];

// one shot into its own segment, in a browser of its own (one browser for all of them once ran out of
// memory at the eighth zone and crashed): a shot that fails is shot again
async function film(n, shot) {
  const browser = await launch({ width: W, height: H });
  const seg = path.join(tmp, `${String(n).padStart(2, '0')}.mp4`);
  const enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS), seg], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = new Promise((ok) => enc.on('close', ok));
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(clock);
    const cdp = await page.createCDPSession();
    const frame = async () => {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
      if (!enc.stdin.write(Buffer.from(data, 'base64'))) await new Promise((ok) => enc.stdin.once('drain', ok));
    };
    const card = cardOf(shot);
    const q = shot.end ? 'track=vpeak&seed=5&nointro' : `track=${shot.track}&seed=${3 + n}${shot.intro ? '' : '&nointro'}${shot.players ? `&players=${shot.players}&racer=HUM_3,DWM_2,ELF_2,OGM_1` : ''}`;
    await page.goto(`${HOST}/?${q}&mute&nohud&autopilot`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__ek?.state, { timeout: 600000, polling: 500 });
    await page.evaluate(cards);
    await page.evaluate(() => window.__film.start());
    // on to where the shot starts (the race clock: the intro and countdown before 0)
    const t0 = await page.evaluate(() => window.__ek.state.t);
    const start = shot.intro ? t0 + shot.from : shot.end ? t0 + 20 : shot.from;
    for (let k = 0; k < 60 * 60 && (await page.evaluate(() => window.__ek.state.t)) < start; k++) await page.evaluate(() => { for (let i = 0; i < 6; i++) window.__film.tick(1 / 60); });
    const frames = Math.round(shot.secs * FPS);
    for (let f = 0; f < frames; f++) {
      const t = f / FPS;
      const black = 1 - ease(Math.min(t, shot.secs - t) / FADE);
      const a = card ? ease((t - 0.45) / 0.5) * (shot.end ? 1 : ease((shot.secs - 0.35 - t) / 0.45)) : 0;
      await page.evaluate((c, cls, a, shade, black) => { window.__card(c, cls, a, shade, black); window.__film.tick(1 / 60); },
        card?.[0] ?? '', card?.[1] ?? '', a, card ? (shot.end ? 0.35 + 0.6 * a : 0.55 * a) : 0, n === 0 ? Math.max(black, 1 - ease(t / 0.8)) : black);
      await frame();
    }
    return { seg, frames };
  } finally {
    enc.stdin.end();
    await closed;
    await browser.close().catch(() => {});
  }
}

let total = 0;
for (const [n, shot] of SHOTS.entries()) {
  if (only.length && !only.includes(String(n))) continue;
  let done = null;
  for (let tries = 1; !done; tries++) {
    try { done = await film(n, shot); } catch (e) { if (tries >= 3) throw e; console.log(`shot ${n}: ${e.message.split('\n')[0]} - again`); }
  }
  segments.push(done.seg);
  total += done.frames;
  console.log(`shot ${n} ${shot.track ?? 'the end'}: ${done.frames} frames`);
}
const video = path.join(tmp, 'video.mp4');
fs.writeFileSync(path.join(tmp, 'list.txt'), segments.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
await new Promise((ok, no) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-c', 'copy', video], { stdio: 'inherit' })
  .on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
// the music: from its start, fading out with the last card
const secs = total / FPS;
await new Promise((ok, no) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-i', MUSIC, '-filter_complex',
  `[1:a]atrim=0:${secs},afade=t=in:d=0.6,afade=t=out:st=${secs - 3.2}:d=3.2,volume=1.6[m]`, '-map', '0:v', '-map', '[m]',
  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' })
  .on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${out}: ${secs.toFixed(1)} s`);

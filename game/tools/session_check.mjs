// The whole game played by two pretend Xbox 360 controllers: title, split screen, joining, a racer
// each, a track, the race, pause, a controller pulled out and put back, restart, the main menu - then
// races started and ended over and over, watching what is left behind (GPU memory, listeners, sounds).
//   node tools/session_check.mjs <outdir> [rounds=4] [tracks=unrest,kael]     (needs the dev server)
import { HOST, frames, launch } from './browser.mjs';
import fs from 'node:fs';
const [out, rounds = '4', list = 'unrest,kael'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ width: 1280, height: 720, args: ['--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
await page.evaluateOnNewDocument(() => {
  localStorage.clear();
  const pad = (index) => ({ index, id: `Xbox 360 Controller ${index + 1}`, mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    vibrationActuator: { playEffect: (...a) => { (window.__rumbles ??= []).push([index, ...a]); return Promise.resolve(); } } });
  window.__pads = [pad(0), pad(1)];
  navigator.getGamepads = () => window.__pads.filter((p) => p.connected);
  // how many of the page's own listeners are still on (the game must take its own off again)
  window.__on = {};
  for (const T of [window, document]) {
    const add = T.addEventListener.bind(T), off = T.removeEventListener.bind(T);
    T.addEventListener = (type, fn, o) => {
      window.__on[type] = (window.__on[type] || 0) + 1;
      o?.signal?.addEventListener('abort', () => { window.__on[type]--; });
      return add(type, fn, o);
    };
    T.removeEventListener = (type, fn, o) => { window.__on[type]--; return off(type, fn, o); };
  }
});
let failed = 0;
const check = (name, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? `  (${more})` : ''}`); if (!ok) failed++; };
const hold = (i, button, on) => page.evaluate((i, b, on) => { const q = window.__pads[i].buttons[b]; q.pressed = on; q.value = on ? 1 : 0; }, i, button, on);
const stick = (i, x, y = 0) => page.evaluate((i, x, y) => { window.__pads[i].axes[0] = x; window.__pads[i].axes[1] = y; }, i, x, y);
const press = async (i, button) => { await hold(i, button, true); await frames(page, 3); await hold(i, button, false); await frames(page, 3); };
const A = 0, B = 1, LB = 4, START = 9, DOWN = 13, RIGHT = 15;
const shot = async (name) => { await frames(page, 30); await page.screenshot({ path: `${out}/${name}.png` }); };
const heading = () => page.evaluate(() => [...document.querySelectorAll('.fe-screen.on h1')].map((e) => e.textContent).join(' | '));
const racing = () => page.waitForFunction(() => window.__app.race && !window.__app.front, { timeout: 300000, polling: 200 });
const race = (f) => page.evaluate(`(() => { const R = window.__app.race, S = R.sim, K = S.karts; return (${f}); })()`);

await page.goto(`${HOST}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__app?.front, { timeout: 60000 });
await frames(page, 20);
await press(0, A);
await press(0, DOWN);
await press(0, A);
check('Split Screen asks who is racing', /Who is racing/.test(await heading()), await heading());
await press(0, A);
await press(1, A);
await shot('1_join');
check('both controllers joined', (await page.evaluate(() => document.querySelectorAll('.fe-join .sel').length)) === 2);
await press(0, A);
check('then the class', /class/.test(await heading()), await heading());
await press(0, A);
check('then player 1 chooses', /Player 1/.test(await heading()), await heading());
await press(1, A);
check('player 2 cannot choose for player 1', /Player 1/.test(await heading()), await heading());
await press(0, A);
check('then player 2', /Player 2/.test(await heading()), await heading());
await shot('2_racer2');
await press(1, RIGHT);
await press(1, A);
check('then the track', /track/.test(await heading()), await heading());
// (the smallest track, to keep this quick)
await page.evaluate(() => { const c = [...document.querySelectorAll('.fe-card')].find((e) => /Unrest/.test(e.textContent)); if (!c.classList.contains('sel')) c.click(); c.click(); });
await racing();
check('two views, two HUDs', (await race('R.views.length')) === 2 && (await page.evaluate(() => document.querySelectorAll('.hud').length)) === 2);
await shot('3_intro');
check('the intro is one picture', await race('R.inIntro && R.shown.length === 1'));
await press(1, A);
await frames(page, 4);
check('player 2 can skip it', await race('!R.inIntro && R.shown.length === 2'));
await shot('4_grid');
await page.waitForFunction(() => window.__app.race.sim.t > 0.2, { timeout: 60000 });
await hold(0, A, true);
await hold(1, A, true);
await page.waitForFunction(() => window.__app.race.sim.t > 2, { timeout: 60000 });
// the window made smaller (and, paused, bigger again): both views and the picture follow it
const fits = () => page.evaluate(() => { const R = window.__app.race, v = R.views.at(-1).rect, c = document.querySelector('canvas'); return v.w === innerWidth && v.y + v.h === innerHeight && c.clientWidth === innerWidth && c.clientHeight === innerHeight; });
await page.setViewport({ width: 1000, height: 620 });
await frames(page, 6);
check('the views follow the window', await fits());
await race('R.pause(true)');
await page.setViewport({ width: 1280, height: 720 });
await frames(page, 6);
check('and while paused', await fits());
await race('R.pause(false)');
// a graphics card that gives half the picture asked for: the whole race is drawn in what there is
await page.evaluate(() => {
  const P = WebGL2RenderingContext.prototype, was = Object.getOwnPropertyDescriptor(P, 'drawingBufferWidth');
  window.__unpinch = () => Object.defineProperty(P, 'drawingBufferWidth', was);
  Object.defineProperty(P, 'drawingBufferWidth', { configurable: true, get() { return Math.min(640, was.get.call(this)); } });
});
await page.setViewport({ width: 1200, height: 700 });
await frames(page, 6);
check('a smaller picture than asked for still shows all of it', (await page.evaluate(() => document.querySelector('canvas').width)) === 640 && await fits());
await page.evaluate(() => { window.__unpinch(); });
await page.setViewport({ width: 1280, height: 720 });
await frames(page, 6);
check('and the full one is back when there is room', (await page.evaluate(() => document.querySelector('canvas').width)) === 1280);
await stick(1, 0.6);
const steered = await race('S.t');
await page.waitForFunction((t) => window.__app.race.sim.t > t + 0.4, { timeout: 60000 }, steered);
const yaw = await race('[K[0].yaw, K[1].yaw, K[0].speed, K[1].speed]');
const tune = () => page.evaluate(() => { const p = window.__app.music.playing; return p && { what: p.what, loop: p.src.loop, seconds: p.src.buffer.duration, rate: p.src.playbackRate.value }; });
const song = await tune();
check('the track\u2019s tune plays, looped', song?.loop && song.seconds > 15, JSON.stringify(song));
check('each pad drives its own kart', yaw[2] > 40 && yaw[1] - yaw[0] > 0.15, yaw.map((v) => v.toFixed(2)).join(' '));
await stick(1, 0);
await shot('5_racing');
await press(1, START);
check('either player can pause', await race('R.paused'));
const t0 = await race('S.t');
await frames(page, 20);
check('and the race stands still', (await race('S.t')) === t0);
await shot('6_paused');
await press(0, B);
check('B carries on', !(await race('R.paused')));
await page.evaluate(() => { window.__pads[1].connected = false; });
await frames(page, 4);
check('a controller pulled out pauses the race', await race('R.paused'), await page.evaluate(() => document.querySelector('#pause p').textContent));
await page.evaluate(() => { window.__pads[1].connected = true; });
await frames(page, 4);
await press(0, B);
check('and it goes on when it is back', !(await race('R.paused')));
await hold(0, A, false); await hold(1, A, false);
await press(0, START);
await press(0, DOWN);
await page.evaluate(() => { window.__old = window.__app.race; window.__oldStage = window.__app.stage; });
await press(0, A);
await page.waitForFunction(() => window.__app.race && window.__app.race !== window.__old, { timeout: 60000 });
check('Restart: a new race on the same stage, at the countdown', await race('window.__app.stage === window.__oldStage && S.t < 0 && !R.inIntro && K.every((k) => k.lap <= 0)'));
await race('void (S.t = 0, window.__rumbles = [])');
await race('void R.items.hit(K[1])');
await frames(page, 6);
check("a spell that hits player 2 shakes player 2's controller only", await page.evaluate(() => window.__rumbles.length > 0 && window.__rumbles.every((r) => r[0] === 1)));
await press(0, START); await press(0, DOWN); await press(0, DOWN); await press(0, A);
await page.waitForFunction(() => window.__app.front && !window.__app.race, { timeout: 60000 });
check('Main menu: the race and its stage are gone', await page.evaluate(() => !window.__app.stage && !document.querySelector('.hud') && document.querySelectorAll('#fe').length === 1));
// (the menu's own song takes over once it has loaded: the race's plays on until then)
await page.waitForFunction(() => { const p = window.__app.music.playing; return !p || p.what === 'menu'; }, { timeout: 15000 }).catch(() => {});
const after = await tune();
check('and its music with them (the menu plays its own)', after === null || after.what === 'menu', JSON.stringify(after));
await shot('7_menu');

// --- a track whose files will not load: said so, at the menu; and the next race runs
await page.setRequestInterception(true);
const refuse = (r) => (/zones\/.*\.glb/.test(r.url()) ? r.abort() : r.continue());
page.on('request', refuse);
const known = errors.length;
await page.evaluate(() => { window.__app.front.go('loading', { track: 'oasis' }); window.__app.play({ track: 'oasis', players: [{ racer: { code: 'HUM', armor: 3 }, seat: { pad: () => null, rumble() {}, read: () => ({ steer: 0, throttle: 0 }) } }] }); });
await page.waitForFunction(() => document.querySelector('.fe-note'), { timeout: 60000 });
check('a track that will not load says so', await page.evaluate(() => !window.__app.race && !window.__app.stage && !!window.__app.front), await page.evaluate(() => document.querySelector('.fe-note').textContent.slice(0, 60)));
errors.length = known;                               // (the refused file, and the game's own line about it)
page.off('request', refuse);
await page.setRequestInterception(false);

// --- over and over: what is left behind
const cdp = await page.createCDPSession();
const measure = async () => {
  await page.evaluate(() => { for (let i = 0; i < 3; i++) window.gc?.(); });
  await frames(page, 30);
  const m = await page.evaluate(() => { const R = window.__ek.renderer; return { geometries: R.info.memory.geometries, textures: R.info.memory.textures, programs: R.info.programs.length, listeners: Object.values(window.__on).reduce((a, b) => a + b, 0), sounds: window.__ek.sfx.on.size, dom: document.querySelectorAll('*').length }; });
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  return { ...m, heap: Math.round(usedSize / 1048576) };
};
const tracks = list.split(','), marks = [];
for (let r = 0; r < +rounds; r++) {
  for (const track of tracks) {
    await page.evaluate((track) => {
      const seat = { keyboard: null, pad: () => null, rumble() {}, read: () => ({ steer: 0, throttle: 1, drift: false }) };
      window.__app.play({ track, players: [{ racer: { code: 'HUM', armor: 3 }, seat }] });
    }, track);
    await racing();
    await page.evaluate(() => { window.__app.race.sim.t = -1; });
    await page.waitForFunction(() => window.__app.race?.sim.t > 3, { timeout: 120000, polling: 100 });
    await page.evaluate(() => window.__app.toMenu('main'));
    await frames(page, 10);
  }
  marks.push(await measure());
  console.log(`     round ${r + 1}:`, JSON.stringify(marks.at(-1)));
}
const first = marks[Math.min(1, marks.length - 1)], last = marks.at(-1), grew = (k) => last[k] - first[k];
for (const [k, most] of [['geometries', 4], ['textures', 4], ['listeners', 0], ['dom', 4], ['heap', 40], ['sounds', 1]]) check(`${k} do not pile up race after race`, grew(k) <= most, `${first[k]} -> ${last[k]}`);
check('no errors', errors.length === 0, errors.slice(0, 4).join(' || '));
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);

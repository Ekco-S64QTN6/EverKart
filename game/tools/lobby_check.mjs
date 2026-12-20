// The public room list from end to end: Cloudflare's own runtime on this machine (lobby/, wrangler dev)
// and two browsers. One hosts for everyone, the other finds the room in the list and walks in; the list
// follows the room; a player shown out stays out; a list that is gone takes no race with it.
//   node tools/lobby_check.mjs <outdir>        (needs the dev server, and `npm install` in lobby/)
//   LOBBY=https://... node tools/lobby_check.mjs <outdir>     on a list that is up (it is not taken down)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { players } from './players.mjs';
const LIVE = process.env.LOBBY, PORT = 8787, AT = LIVE || `http://127.0.0.1:${PORT}`, here = fileURLToPath(new URL('../../lobby/', import.meta.url));
let dev = null;
async function list(up) {                            // the meeting point, up or down
  if (LIVE) return;
  if (!up) { const gone = new Promise((ok) => dev.once('exit', ok)); dev.kill('SIGTERM'); await gone; dev = null; return; }
  dev = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--ip', '127.0.0.1', '--port', PORT], { cwd: here, stdio: 'ignore', env: { ...process.env, CI: '1' } });
  for (let k = 0; k < 120; k++) { if (await fetch(`${AT}/rooms`).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error('the meeting point did not start: npm install in lobby/');
}
process.on('exit', () => dev?.kill());
const rooms = () => fetch(`${AT}/rooms`).then((r) => r.json()).then((r) => r.rooms.filter((l) => l.host === 'Aradune'));
const soon = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 200))) { const v = await f(); if (v) return v; } return null; };

await list(true);
const { machine, check, done } = players(process.argv[2], `&lobby=${encodeURIComponent(AT)}`, /ERR_CONNECTION_REFUSED|127.0.0.1:8787.*failed/);
const [a, b] = await Promise.all([machine('host'), machine('guest')]);
for (const m of [a, b]) await m.key('Enter');
await a.until(() => document.querySelector('.fe-screen.on h1')?.textContent === 'Online');
const name = (m, n) => m.page.evaluate((v) => { const i = document.querySelector('.fe-screen.on input'); i.value = v; i.dispatchEvent(new Event('input')); }, n);
await name(a, 'Aradune'); await name(b, 'Brell');
await a.shot('1_online');
await b.until(() => /Nobody is hosting/.test(document.querySelector('.fe-screen.on .fe-public .note')?.textContent));
check('the Online screen shows the public rooms: none yet, and it says so', true);
await b.shot('2_empty');
await a.row('Host a private race');
await a.until(() => document.querySelector('.fe-screen.on h1')?.textContent === 'The room');
await a.page.evaluate(() => window.__app.online.room.set({ track: 'kael' }));
check('a new room is private', (await rooms()).length === 0 && (await a.page.evaluate(() => !window.__app.online.public)));
await a.row('Who can join');
const [r] = await soon(async () => { const l = await rooms(); return l.length && l; }) ?? [];
check('the host opens it: it is on the list', r?.host === 'Aradune' && r?.track === 'kael' && r?.players === 1, JSON.stringify({ ...r, tracks: Object.keys(r?.tracks ?? {}).length }));
check('the list holds no address', !/\d+\.\d+\.\d+\.\d+|::/.test(JSON.stringify({ ...r, version: '' })));
await a.shot('3_open');
check('the guest sees it', await b.until(() => [...document.querySelectorAll('.fe-screen.on .fe-opt')].some((e) => /Aradune/.test(e.textContent) && /Kael/.test(e.textContent) && !e.classList.contains('off'))).then(() => true, () => false));
await b.shot('4_list');
await b.row('Aradune');
await Promise.all([a, b].map((m) => m.until(() => document.querySelector('.fe-screen.on h1')?.textContent === 'The room' && document.querySelectorAll('.fe-screen.on .fe-players tr').length === 2)));
check('and walks in: both are in the room', true);
check('the list counts them', !!(await soon(async () => (await rooms())[0]?.players === 2)));
// racing: not to be joined; back: to be joined again
await b.row('Ready?');
await a.until(() => window.__app.online.room.ready);
await a.shot('5_room');
await a.row('Start the race');
await Promise.all([a, b].map((m) => m.until(() => window.__app.race?.sim.t > 0.5)));
check('they race, and the list says so', !!(await soon(async () => (await rooms())[0]?.racing)));
await list(false);
const t = await b.race('S.t');
if (!LIVE) check('the list goes down: the race goes on', await b.until((x) => window.__app.race.sim.t > x + 2, t).then(() => true, () => false));
await list(true);
if (!LIVE) check('and the room comes back to it by itself', !!(await soon(async () => (await rooms()).length === 1, 40000)));
await a.page.evaluate(() => window.__app.online.room.over());
await Promise.all([a, b].map((m) => m.until(() => window.__app.front && !window.__app.race && document.querySelector('.fe-screen.on h1')?.textContent === 'The room')));
// shown out, for good
await a.row('Take a player out');
check('taking a player out asks again', (await a.page.evaluate(() => window.__app.online.room.players.length)) === 2 && /Press again/.test(await a.page.evaluate(() => document.querySelector('.fe-screen.on .fe-opts').textContent)));
await a.row('Take a player out');
await b.until(() => document.querySelector('.fe-screen.on h1')?.textContent === 'Online');
check('the guest is out, and told', /took you out/.test(await b.says()), await b.says());
await b.until(() => [...document.querySelectorAll('.fe-screen.on .fe-opt')].some((e) => /Aradune/.test(e.textContent) && !e.classList.contains('off')));   // (the list is a few seconds behind)
await b.row('Aradune');
await b.until(() => /does not want/.test(document.querySelector('.fe-screen.on .fe-says').textContent)).catch(() => {});
check('and cannot walk back in', /does not want/.test(await b.says()) && (await a.page.evaluate(() => window.__app.online.room.players.length)) === 1, await b.says());
await a.key('Escape');
check('the host leaves: the room is off the list', !!(await soon(async () => (await rooms()).length === 0)));
await list(false);
const note = () => b.page.evaluate(() => document.querySelector('.fe-screen.on .fe-public .note')?.textContent ?? '');
if (!LIVE) await b.until(() => /cannot be reached/.test(document.querySelector('.fe-screen.on .fe-public .note')?.textContent)).catch(() => {});
if (!LIVE) check('a list that cannot be reached says so (under the list)', /cannot be reached/.test(await note()), await note());
await Promise.all([a, b].map((m) => m.browser.close()));
process.exit(done());

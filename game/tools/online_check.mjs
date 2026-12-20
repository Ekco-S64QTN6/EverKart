// A race between two machines, played here by two separate browsers: hosting, the invitation and its
// reply through the real screens and a real connection, the room, the race on both, spells across, a
// player who leaves. (Over the same machine: what a real network does to it only a real network shows.)
//   node tools/online_check.mjs <outdir> [track=unrest] [patience=0]     (needs the dev server)
// patience: seconds the host takes to paste the reply
import { players } from './players.mjs';
const [out, track = 'unrest', patience = '0'] = process.argv.slice(2);
const { machine, check, chat, done } = players(out);

const [a, b] = await Promise.all([machine('host'), machine('guest')]);
check('Online asks for a racer first', /racer/i.test(await a.heading()), await a.heading());
await b.key('ArrowRight');
for (const m of [a, b]) await m.key('Enter');
check('then host or join', (await a.heading()) === 'Online' && (await b.heading()) === 'Online');
await a.page.keyboard.type('Aradune'); await b.page.keyboard.type('Wasd Qe');     // (letters that are driving and menu keys too)
check('a name can be typed', (await b.page.evaluate(() => JSON.parse(localStorage.getItem('ek.settings')).name)) === 'Wasd Qe');
await a.shot('1_online');
await a.row('Host a private race');
await a.until(() => document.querySelector('.fe-screen.on h1')?.textContent === 'The room');
await a.row('Invite');
await a.until(() => /is copied/.test(document.querySelector('.fe-screen.on .fe-says').textContent));
check('the invitation is a short line of text', /^EK1o\.[\w-]+$/.test(chat.text) && chat.text.length < 1500, `${chat.text.length} characters`);
const invitation = chat.text;
await b.row('Join with an invitation');
await b.until(() => /reply is copied/.test(document.querySelector('.fe-screen.on .fe-says').textContent));
check('and so is the reply', /^EK1a\.[\w-]+$/.test(chat.text), `${chat.text.length} characters`);
if (+patience) await new Promise((r) => setTimeout(r, patience * 1000));
const reply = chat.text;
chat.text = invitation;
await a.row('Their reply');
await a.until(() => /not an answer|not an EverKart/.test(document.querySelector('.fe-screen.on .fe-says').textContent));
check('the wrong code is turned away in words', true, await a.says());
chat.text = reply;
await a.row('Their reply');
await Promise.all([a, b].map((m) => m.until(() => document.querySelectorAll('.fe-screen.on .fe-players tr').length === 2)));
check('both are in the room', (await b.heading()) === 'The room');
await a.page.evaluate((t) => window.__app.online.room.set({ track: t, laps: 1 }), track);
check('not everyone is ready: no start', await a.page.evaluate(() => [...document.querySelectorAll('.fe-screen.on .fe-opt')].find((r) => /Start the race/.test(r.textContent)).classList.contains('off')));
await b.row('Ready?');
await a.until(() => window.__app.online.room.ready);
await Promise.all([a.shot('2_room'), b.shot('2_room')]);
await a.row('Start the race');
await Promise.all([a, b].map((m) => m.until(() => window.__app.race && !window.__app.front)));
check('both load the race', true);
check('the same field on both', JSON.stringify(await a.race('K.map((k) => k.name)')) === JSON.stringify(await b.race('K.map((k) => k.name)')), (await a.race('K.map((k) => k.name)')).join(', '));
check('each has its own kart', (await a.race('K.findIndex((k) => k.local)')) === 0 && (await b.race('K.findIndex((k) => k.local)')) === 1);
await Promise.all([a, b].map((m) => m.until(() => window.__app.race.go !== null)));
await Promise.all([a.shot('3_intro'), b.shot('3_intro')]);
await Promise.all([a, b].map((m) => m.until(() => window.__app.race.sim.t > 0.1)));
const clocks = await Promise.all([a, b].map((m) => m.race('performance.timeOrigin + performance.now() - S.t * 1000')));
check('GO on both at the same moment', Math.abs(clocks[0] - clocks[1]) < 60, `${(clocks[0] - clocks[1]).toFixed(0)} ms apart`);
await Promise.all([a, b].map((m) => m.page.keyboard.down('KeyW')));
await a.until(() => window.__app.race.sim.t > 4);
// where each sees the other's kart, at one moment of the race
const places = (m) => m.page.evaluate(() => new Promise((done) => { const S = window.__app.race.sim, log = [], every = () => { log.push([S.t, ...S.karts.flatMap((k) => [k.pos.x, k.pos.z])]); if (log.length < 240) requestAnimationFrame(every); else done(log); }; every(); }));
const [pa, pb] = await Promise.all([places(a), places(b)]);
const off = pb.map((r) => { const s = pa.reduce((x, y) => (Math.abs(y[0] - r[0]) < Math.abs(x[0] - r[0]) ? y : x)); return Math.abs(s[0] - r[0]) < 0.009 ? Math.max(...Array.from({ length: (r.length - 1) / 2 }, (_, i) => Math.hypot(r[1 + i * 2] - s[1 + i * 2], r[2 + i * 2] - s[2 + i * 2]))) : null; }).filter((v) => v !== null).sort((x, y) => x - y);
check('every kart is in the same place on both', off.length > 20 && off[Math.floor(off.length * 0.95)] < 8, `95 % within ${off[Math.floor(off.length * 0.95)]?.toFixed(1)} units, over ${off.length} moments`);
await Promise.all([a.shot('4_race'), b.shot('4_race')]);
await b.race('void (K[1].item = "lightning", R.sim.net.room.send("take", { race: R.sim.net.race, kart: 1, box: 0 }))');
// (the host must have handed the spell out: give it one, then cast it over there)
await a.race('void (S.net.holds[1] = "whirlwind")');
await b.race('void (K[1].item = "whirlwind", R.items.use(K[1]))');
check('a spell cast on one is seen on the other', await a.until(() => window.__app.race.sim.net.holds[1] === null).then(() => true, () => false));
await b.key('Escape');
const t0 = await b.race('S.t');
await b.until((t) => window.__app.race.sim.t > t + 0.3, t0).catch(() => {});
check('the menu opens over a race that goes on', (await b.race('R.paused && S.t')) > t0 + 0.3, await b.page.evaluate(() => document.querySelector('#pause h2').textContent));
await b.shot('5_menu');
await b.key('Escape');
// the end: the karts are set down just short of it
const last = async (m, i) => m.race(`(() => { const k = K[${i}], T = S.track, p = T.path[T.path.length - 12], q = T.path[T.path.length - 10]; k.place([p.x, p.y + 2, p.z], Math.atan2(q.x - p.x, p.z - q.z)); k.progress = T.path.length - 12; k.lap = 0; k.speed = 60; })()`);
await last(a, 0); await last(b, 1);
await Promise.all([a.until(() => window.__app.race.sim.karts[0].finished && window.__app.race.sim.karts[1].finished), b.until(() => window.__app.race.sim.karts[0].finished && window.__app.race.sim.karts[1].finished)]).catch(() => {});
const times = await Promise.all([a, b].map((m) => m.race('K.slice(0, 2).map((k) => k.finished && k.finishTime.toFixed(3)).join(" ")')));
check('the same times on both', times[0] === times[1] && !/false/.test(times[0]), times.join(' / '));
await Promise.all([a, b].map((m) => m.page.keyboard.up('KeyW')));
await Promise.all([a, b].map((m) => m.until(() => [...document.querySelectorAll('button')].some((e) => /Back to the room/.test(e.textContent) && e.offsetParent))));
await Promise.all([a.shot('6_results'), b.shot('6_results')]);
await a.page.evaluate(() => [...document.querySelectorAll('button')].find((e) => /Back to the room/.test(e.textContent)).click());
await Promise.all([a, b].map((m) => m.until(() => window.__app.front && !window.__app.race && document.querySelector('.fe-screen.on h1')?.textContent === 'The room')));
check('back in the room, both', true);
// another race, and a player who leaves in the middle of it
await b.row('Ready?');
await a.until(() => window.__app.online.room.ready);
await a.row('Start the race');
await Promise.all([a, b].map((m) => m.until(() => window.__app.race?.sim.t > 1)));
await b.page.evaluate(() => window.__app.toMenu('main'));
await a.until(() => window.__app.race.sim.drivers[1] !== null);
const at = await a.race('K[1].progress + K[1].lap * 1e5');
await a.until((p) => { const k = window.__app.race.sim.karts[1]; return k.progress + k.lap * 1e5 > p + 10; }, at);
check('a player leaves: the computer drives their kart on', true);
await b.until(() => !window.__app.race && window.__app.front);
check('and is back at their menu', (await b.page.evaluate(() => window.__app.online.room)) === null);
// in again; then the host goes while the guest is still loading: the guest is not left waiting
const code = await a.page.evaluate(async () => { const { online } = window.__app; window.__app.toMenu('room'); online.room.over(); return online.invite(); });
const back = await b.page.evaluate(async (c) => { const r = await window.__app.online.reply(c); r.in.then(() => window.__app.front.go('room')); return r.code; }, code);
await a.page.evaluate((c) => window.__app.online.take(c), back);
await b.until(() => document.querySelector('.fe-screen.on h1')?.textContent === 'The room' && window.__app.online.room?.players.length === 2);
check('a player who left can come back', true);
await b.row('Ready?');
await a.until(() => window.__app.online.room.ready);
await a.row('Start the race');
await b.until(() => window.__app.online.room?.racing);
await a.page.evaluate(() => window.__app.online.leave('The host closed the room'));
await b.until(() => window.__app.front && !window.__app.race && document.querySelector('.fe-screen.on h1')?.textContent === 'Online').catch(() => {});
check('the host goes while the guest loads: back at Online, and told why', (await b.heading()) === 'Online' && /host/i.test(await b.says()), await b.says());
await Promise.all([a, b].map((m) => m.browser.close()));
process.exit(done());

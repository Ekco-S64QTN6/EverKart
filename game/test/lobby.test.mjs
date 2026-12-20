// The public room list (lobby/src/rooms.js) with pretend connections, and what the game sends it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms, household } from '../../lobby/src/rooms.js';
import { LISTED, PROTOCOL, checked, shortPrints } from '../src/net/protocol.js';

const CODE = { o: `EK1o.${'a'.repeat(60)}`, a: `EK1a.${'b'.repeat(60)}` };
const ROOM = { protocol: PROTOCOL, version: '0.2.0', host: 'Aradune', track: 'kael', cls: 1, players: 1, racing: false, tracks: { kael: '52a3cd23' } };

// what Cloudflare gives the object: the open connections, each with a note that outlives its sleep
function hall(opts = {}) {
  let now = 1e6;
  const socks = [], ctx = { getWebSockets: (tag) => socks.filter((s) => !s.shut && (!tag || s.tag === tag)), getWebSocketAutoResponseTimestamp: (s) => (s.ping ? new Date(s.ping) : null) };
  const h = { ctx, rooms: new Rooms(ctx, { now: () => now, ...opts }), later(ms) { now += ms; }, get now() { return now; },
    host(ip = '1.2.3.4', room = ROOM, key = `key of ${ip}`) {
      const s = { tag: household(ip), got: [], send(t) { if (s.shut) throw new Error('closed'); s.got.push(JSON.parse(t)); s.on?.(JSON.parse(t)); }, close(...why) { s.shut = why; },
        serializeAttachment(v) { s.note = JSON.stringify(v); }, deserializeAttachment: () => (s.note ? JSON.parse(s.note) : null), say: (m) => h.rooms.heard(s, typeof m === 'string' ? m : JSON.stringify(m)) };
      socks.push(s);
      h.rooms.opened(s, key);
      s.id = s.got[0].id;
      if (room) s.say({ what: 'room', ...room });
      return s;
    } };
  return h;
}

test('a room is on the list while its host is there, as it is now', () => {
  const h = hall(), s = h.host();
  assert.deepEqual(h.rooms.list(), [{ id: s.id, age: 0, ...ROOM }]);
  s.say({ what: 'room', ...ROOM, players: 3, racing: true });
  assert.equal(h.rooms.list()[0].players, 3);
  h.rooms = new Rooms(h.ctx, { now: () => h.now });                  // (it slept, and remembers nothing)
  assert.equal(h.rooms.list()[0].players, 3, 'the connections know');
  s.shut = true;
  assert.deepEqual(h.rooms.list(), []);
});

test('a host that fell silent is taken off; one that says ping stays', () => {
  const h = hall(), a = h.host('1.1.1.1'), b = h.host('2.2.2.2');
  for (let k = 0; k < 4; k++) { h.later(25000); b.ping = h.now; }
  assert.deepEqual(h.rooms.list().map((r) => r.id), [b.id]);
  assert.ok(a.shut);
});

test('rooms with a place come first, the newest first; nothing private is shown', () => {
  const h = hall(), full = h.host('1.1.1.1', { ...ROOM, players: 8 });
  h.later(5000); const old = h.host('2.2.2.2'); h.later(5000); const young = h.host('3.3.3.3');
  h.host('4.4.4.4', null);                                          // (connected, has not said what it is)
  const list = h.rooms.list();
  assert.deepEqual(list.map((r) => r.id), [young.id, old.id, full.id]);
  assert.ok(!/\d+\.\d+\.\d+\.\d+|key/.test(JSON.stringify(list).replace(/"version":"[^"]*"/g, '')));
});

test('a knock goes to that host and its reply comes back', async () => {
  const h = hall(), s = h.host(), other = h.host('9.9.9.9');
  s.on = (m) => { if (m.what === 'knock') { assert.equal(m.code, CODE.o); s.say({ what: 'answer', n: m.n, code: CODE.a, why: null }); } };
  assert.deepEqual(await h.rooms.knock(s.id, '5.5.5.5', CODE.o), { code: CODE.a, why: null });
  assert.equal(other.got.length, 1, 'nobody else hears of it');
});

test('another host cannot answer for it', async () => {
  const h = hall({ reply: 40 }), s = h.host(), liar = h.host('9.9.9.9');
  s.on = (m) => { if (m.what === 'knock') liar.say({ what: 'answer', n: m.n, code: CODE.a, why: null }); };
  assert.equal((await h.rooms.knock(s.id, '5.5.5.5', CODE.o)).why, 'The host did not answer');
});

test('the same guest is the same word at one door, another at the next', async () => {
  const h = hall(), seen = [], on = (s) => (m) => { if (m.what === 'knock') { seen.push(m.who); s.say({ what: 'answer', n: m.n, code: null, why: 'no' }); } };
  const a = h.host('1.1.1.1'), b = h.host('2.2.2.2'), again = h.host('1.1.1.1');      // (a's host had to connect again)
  for (const s of [a, b, again]) s.on = on(s);
  for (const [id, ip] of [[a.id, '5.5.5.5'], [again.id, '5.5.5.5'], [a.id, '6.6.6.6'], [b.id, '5.5.5.5']]) await h.rooms.knock(id, ip, CODE.o);
  assert.equal(seen[0], seen[1]);
  assert.equal(new Set(seen).size, 3);
  assert.ok(!seen.some((w) => w.includes('5.5')));
});

test('turned away, in words: no such room, full, racing, gone, no code', async () => {
  const h = hall(), s = h.host(), knock = (code = CODE.o, id = s.id) => h.rooms.knock(id, '5.5.5.5', code).then((a) => a.why);
  assert.match(await knock(CODE.o, '0'.repeat(12)), /closed/);
  for (const bad of ['', 'hello there', CODE.a, `${CODE.o} and a message`, `EK1o.${'a'.repeat(5000)}`, null]) assert.match(await knock(bad), /not an EverKart code/);
  s.say({ what: 'room', ...ROOM, players: 8 });
  assert.match(await knock(), /full/);
  s.say({ what: 'room', ...ROOM, racing: true });
  assert.match(await knock(), /racing/);
  s.say({ what: 'room', ...ROOM });
  const waiting = knock();
  await new Promise((ok) => { s.on = ok; });
  h.rooms.gone(s);
  assert.match(await waiting, /closed/);
});

test('limits: rooms and knocks of one address, knocks at one door, a host that floods', async () => {
  const h = hall({ reply: 30 });
  for (let i = 0; i < 3; i++) { assert.equal(h.rooms.refuse('1.2.3.4'), null); h.host('1.2.3.4'); }
  assert.match(h.rooms.refuse('1.2.3.4'), /your address/);
  assert.equal(h.rooms.refuse('1.2.3.5'), null);
  const s = h.host('7.7.7.7'), all = await Promise.all(Array.from({ length: 14 }, () => h.rooms.knock(s.id, '5.5.5.5', CODE.o)));
  assert.ok(all.some((a) => /at the door/.test(a.why)) && all.some((a) => /wait a minute/.test(a.why)));
  h.later(60000); s.ping = h.now;
  assert.match((await h.rooms.knock(s.id, '5.5.5.5', CODE.o)).why, /did not answer/, 'a minute later it is heard again');
  for (let i = 0; i < 60; i++) s.say({ what: 'room', ...ROOM });
  assert.equal(s.shut?.[0], 1008);
});

test('a home is one address, whichever of its own it uses', () => {
  assert.equal(household('2001:db8:1:2:aaaa::1'), household('2001:0db8:1:2:bbbb:1:2:3'));
  assert.notEqual(household('2001:db8:1:2::1'), household('2001:db8:1:3::1'));
  assert.equal(household('2001:db8::1'), '2001:db8:0:0');
  assert.equal(household('::1'), '0:0:0:0');
  assert.equal(household(null), 'unknown');
});

test('what a host says of its room is checked, and only that is kept', () => {
  const h = hall(), s = h.host('1.1.1.1', null);
  for (const bad of ['{', 'null', { what: 'room' }, { what: 'room', ...ROOM, players: 99 }, { what: 'room', ...ROOM, track: '<b>' }, { what: 'open', id: 'x' }]) s.say(bad);
  assert.deepEqual(h.rooms.list(), []);
  s.say({ what: 'room', ...ROOM, host: '<img src=x>\u202eBob', extra: 'secret' });
  const [r] = h.rooms.list();
  assert.equal(r.host, 'img src=xBob');
  assert.equal(r.extra, undefined);
});

test('seventeen tracks fit in what a connection may keep', () => {
  const tracks = shortPrints(Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`longtrackname${i}`, '0123456789abcdef'])));
  const m = checked(LISTED, JSON.stringify({ what: 'room', ...ROOM, tracks }));
  assert.equal(Object.keys(m.tracks).length, 17);
  assert.ok(JSON.stringify(m).length < 2000);
});

// Racing over a network, without one: the messages and their checks, the room, and a whole race on three
// machines joined by slow, lossy lines (link.js pipe).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ground, oval } from './env.mjs';
import * as THREE from 'three';
const { cast } = await import('../src/world.js');
const { Track, Driver } = await import('../src/race.js');
const { Kart } = await import('../src/kart.js');
const { ItemSystem } = await import('../src/items.js');
const { RaceSim, STEP, gridSlots, placeOnGrid } = await import('../src/sim.js');
const { makeRng } = await import('../src/rng.js');
const P = await import('../src/net/protocol.js');
const { fromCode, pipe, toCode } = await import('../src/net/link.js');
const { Guest, Host } = await import('../src/net/room.js');
const { NetRace } = await import('../src/net/netrace.js');

// --- messages ------------------------------------------------------------------------------------------
test('an event arrives as it was sent, and nothing else does', () => {
  const m = P.decode(P.encode('take', { race: 3, kart: 1, box: 7, extra: 'dropped' }));
  assert.deepEqual(m, { what: 'take', race: 3, kart: 1, box: 7 });
  const bad = ['', 'null', '[]', '{}', '{"what":"constructor"}', '{"what":"__proto__"}', 'x'.repeat(20000), new ArrayBuffer(8), undefined,
    P.encode('take', { race: 3, kart: 8, box: 7 }), P.encode('take', { race: 3, kart: 1.5, box: 7 }), P.encode('take', { race: 3, kart: '1', box: 7 }), P.encode('take', { race: 3, kart: 1 }),
    P.encode('cast', { race: 1, kart: 0, item: 'nuke', id: 1, target: null, x: 0, y: 0, z: 0, yaw: 0, progress: 0 }),
    P.encode('cast', { race: 1, kart: 0, item: 'gate', id: 1, target: null, x: 1e9, y: 0, z: 0, yaw: 0, progress: 0 }),
    P.encode('load', { race: 1, track: '../../etc/passwd', seed: 1, cls: 1, laps: 1, level: 1, intro: true, field: [] }),
    P.encode('finish', { race: 1, kart: 0, time: null })];
  for (const raw of bad) assert.equal(P.decode(raw), null, String(raw).slice(0, 80));
});

test('a name from another machine is only ever text', () => {
  assert.equal(P.cleanText('<img src=x onerror=alert(1)>\u0000\u202e', 40), 'img src=x onerror=alert(1)');
  const m = P.decode(P.encode('me', { name: ' <b>Fippy</b>\n Darkpaw the very very long ', racer: null, ready: true }));
  assert.ok(!/[<>]/.test(m.name) && m.name.length <= 20);
});

test('a kart state survives the trip, in few bytes', () => {
  const k = { onGround: true, drifting: true, finished: false, input: { throttle: 1 }, pos: { x: -1234.5, y: 88.25, z: 9001 }, vel: { x: 55.5, z: -61.25 }, vy: -3.5, yaw: -2.5,
    steerS: -0.42, driftDir: -1, charge: 1.2, turbo: 0.4, boost: 2.6, slow: 0, spin: 1.28, invis: 5, progress: 1500, lap: -1 };
  const buf = P.encodeStates(260, -1.25, [[5, k]]), s = P.decodeStates(buf);
  assert.ok(buf.byteLength <= 48);
  assert.equal(s.race, 4); assert.equal(s.t, -1.25); assert.equal(s.karts[0].kart, 5); assert.equal(s.karts[0].lap, -1); assert.equal(s.karts[0].progress, 1500);
  assert.deepEqual(s.karts[0].pos, [-1234.5, 88.25, 9001]);
  assert.ok(Math.abs(s.karts[0].vel[0] - 55.5) < 0.01 && Math.abs(Math.sin(s.karts[0].yaw) - Math.sin(-2.5)) < 1e-3 && Math.abs(s.karts[0].spin - 1.28) < 0.05);
});

test('a damaged kart state is refused', () => {
  const good = P.encodeStates(1, 5, [[0, { input: { throttle: 0 }, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, vy: 0, yaw: 0, steerS: 0, progress: 0, lap: 0 }]]);
  const broken = (f) => { const v = new DataView(good.slice(0)); f(v); return v.buffer; };
  assert.ok(P.decodeStates(good));
  for (const b of [null, 'text', new ArrayBuffer(0), good.slice(0, 20), broken((v) => v.setUint8(2, 8)), broken((v) => v.setUint8(0, 9)), broken((v) => v.setUint8(8, 200)),
    broken((v) => v.setFloat32(10, NaN)), broken((v) => v.setFloat32(10, Infinity)), broken((v) => v.setFloat32(10, 1e12))]) assert.equal(P.decodeStates(b), null);
});

test('any bytes at all are refused or well formed, never a crash', () => {
  const rnd = makeRng(5);
  for (let n = 0; n < 3000; n++) {
    const b = new Uint8Array(rnd.int(200)).map(() => rnd.int(256));
    if (n % 2 && b.length > 3) { b[0] = 1; b[2] = 1 + rnd.int(3); }
    const s = P.decodeStates(b.buffer);
    if (s) for (const k of s.karts) assert.ok(k.kart < 8 && k.pos.every(Number.isFinite));
    P.decode(String.fromCharCode(...b));
  }
});

// --- connection codes --------------------------------------------------------------------------------------
const SDP = ['v=0', 'o=- 42 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'a=ice-ufrag:aB3+', 'a=ice-pwd:abcdefghij0123456789ABCD',
  `a=fingerprint:sha-256 ${Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':').toUpperCase()}`, 'a=candidate:1 1 udp 2113937151 192.168.1.20 50001 typ host generation 0',
  'a=candidate:2 1 udp 1677729535 203.0.113.9 50001 typ srflx raddr 192.168.1.20 rport 50001', 'a=candidate:3 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active', 'a=setup:actpass', ''].join('\r\n');

test('a connection code carries what a connection needs, and only that', () => {
  const code = toCode('o', SDP), d = fromCode('o', ` ${code}\n`);
  assert.ok(code.length < 420, `${code.length} letters`);
  assert.equal(d.type, 'offer');
  for (const part of ['a=ice-ufrag:aB3+', 'a=ice-pwd:abcdefghij0123456789ABCD', '192.168.1.20 50001 typ host', '203.0.113.9 50001 typ srflx', 'a=setup:actpass']) assert.ok(d.sdp.includes(part), part);
  assert.ok(!d.sdp.includes('tcp 15'), 'no addresses a race cannot use');
});

test('what is not a code says so in plain words', () => {
  const code = toCode('o', SDP), forge = (lines) => `EK1o.${btoa(lines.join('\n')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  const print = SDP.match(/sha-256 (\S+)/)[1], pwd = 'abcdefghij0123456789ABCD';
  for (const [kind, c] of [['o', ''], ['o', 'hello there'], ['o', code.slice(0, 60)], ['a', code], ['o', forge(['ab', pwd, print])],
    ['o', forge(['abcd', pwd, print, '1.2.3.4\r\na=evil|5|h|1'])], ['o', forge(['abcd', pwd, print, 'evil.example.com|5|h|1'])], ['o', forge(['abcd', pwd, print, '1.2.3.4|99999|h|1'])]]) {
    assert.throws(() => fromCode(kind, c), /code|invitation|answer/);
  }
});

// --- the room --------------------------------------------------------------------------------------------------
const TRACKS = { oval: 'aaaa', kael: 'bbbb' };
const who = (name, tracks = TRACKS, version = '0.2') => ({ name, racer: { code: 'HUM', armor: 2 }, version, tracks });
function meet(guests, line = {}) {                   // a host and its guests, on one made-up clock
  const net = { now: 1000, pipes: [], step(dt) { net.now += dt * 1000; for (const p of net.pipes) p.step(dt); } };
  net.host = new Host({ ...who('Host'), now: () => net.now });
  net.guests = guests.map((g, i) => {
    const p = pipe({ ...line, rnd: makeRng(i + 1) }), guest = new Guest({ ...g, now: () => net.now + 5e6 * (i + 1) });   // (no two clocks agree)
    net.pipes.push(p);
    net.host.add(p.a);
    guest.join(p.b);
    return guest;
  });
  net.settle = (s = 2) => { for (let t = 0; t < s; t += 0.02) net.step(0.02); };
  return net;
}

test('players meet, the host picks, only tracks the same in every game can be raced', () => {
  const net = meet([who('Ann'), who('Ann', { oval: 'aaaa', kael: 'other' })], { delay: 0.04, jitter: 0.02 });
  net.settle();
  const { host, guests: [a, b] } = net;
  assert.deepEqual(host.players.map((p) => p.name), ['Host', 'Ann', 'Ann 2']);
  assert.deepEqual(a.players.map((p) => [p.id, p.name, p.ready]), host.players.map((p) => [p.id, p.name, p.ready]));
  assert.deepEqual(a.tracks, [{ id: 'oval', ok: true }, { id: 'kael', ok: false }]);
  host.set({ track: 'kael' });
  assert.equal(host.setup.track, null, 'not a track everyone has');
  host.set({ track: 'oval' });
  assert.equal(host.ready, false);
  a.update({ ready: true }); b.update({ ready: true });
  net.settle(0.5);
  assert.equal(host.ready, true);
  assert.ok(Math.abs(a.clock() - host.clock()) < 25 && Math.abs(b.clock() - host.clock()) < 25, 'the clocks agree within a frame or two');
  net.pipes[1].b.close('Gone');
  assert.deepEqual(host.players.map((p) => p.name), ['Host', 'Ann']);
  assert.ok(host.tracks.every((t) => t.ok), 'with the odd game gone both tracks are open');
});

test('who cannot race is told why', () => {
  const said = [], net = meet([who('Old'), who('Other', { oval: 'zzzz' })]);
  net.guests.forEach((g) => { g.on.closed = (why) => said.push(why); });
  net.pipes[0].b.send(P.encode('hello', { protocol: 0, version: '0.1', name: 'x', racer: null, tracks: {} }));   // (a second hello changes nothing)
  net.settle(1);
  assert.match(said[0] ?? '', /No track is the same/);
  assert.equal(net.host.players.length, 2);
  assert.match(P.refusal({ version: 'b', tracks: TRACKS }, { protocol: 0, version: 'a', tracks: TRACKS }), /Your EverKart is older/);
});

test('a flood of messages is cut off, the room carries on', () => {
  const net = meet([who('Ann')]);
  net.settle(1);
  let changes = 0;
  net.host.on.change = () => changes++;
  for (let i = 0; i < 5000; i++) net.pipes[0].b.send(P.encode('me', { name: `n${i}`, racer: null, ready: false }));
  net.step(0.01);
  assert.ok(changes <= 120, `${changes}`);
});

// --- a race ------------------------------------------------------------------------------------------------------
const data = oval(), collider = ground(data), silent = { play: () => ({ stop() {}, rate() {}, volume() {} }) };
function machine(room, load, laps) {
  const track = new Track(data), rnd = makeRng(load.seed), scene = new THREE.Scene(), lines = [];
  track.measure(collider, cast);
  const groundAt = (x, y, z) => cast(collider, new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0), 60)?.point.y ?? null, slots = gridSlots(track);
  const karts = load.field.map((f, i) => { const k = new Kart(0xffffff, f.name); k.local = f.owner === room.id && !f.cpu; placeOnGrid(k, slots[i], track, groundAt); return k; });
  const humans = karts.filter((_, i) => !load.field[i].cpu);
  const drive = (k) => new Driver(k, track, ((karts.indexOf(k) % 3) - 1) * 0.8, 0.95, { rnd, rivals: humans, field: karts });
  let sim;
  const items = new ItemSystem({ scene, track, karts, rnd, sfx: silent, fx: { emit() {} }, eqfx: silent, order: () => sim.order(), tell: (line) => lines.push(line(karts[0])) });
  sim = new RaceSim({ track, karts, drivers: karts.map((k, i) => (load.field[i].cpu && room.isHost ? drive(k) : null)), items, laps, collider, rnd,
    onRoad: (x, y, z) => Math.min(...track.path.map((p) => Math.hypot(p.x - x, p.z - z))) < data.width, t: -3 });
  const net = new NetRace(room, load, sim, items, { drive });
  return { room, sim, items, net, track, lines, me: new Driver(humans.find((k) => k.local) ?? karts[0], track, 0, 0.97, { rnd, field: karts }), mine: karts.findIndex((k) => k.local) };
}
// each machine's race follows the shared clock; its player is driven by a Driver's hands
function play(net, machines, seconds, each = () => {}) {
  for (let s = 0; s < seconds / STEP; s++) {
    net.step(STEP);
    for (const m of machines) {
      if (m.off) continue;
      const due = (m.room.clock() - m.at) / 1000;
      while (m.sim.t + STEP <= due) {
        const k = m.sim.karts[m.mine];
        let c;
        if (!k.finished) { m.me.update(STEP); c = { ...k.input, itemPressed: !!k.item && m.sim.steps % 120 === 0 }; }
        m.sim.step(m.sim.karts.map((_, i) => (i === m.mine ? c : undefined)));
      }
    }
    each(s);
    if (machines.every((m) => m.off || m.sim.karts.every((k) => k.finished))) break;
  }
}
function begin(line, laps = 2, n = 2) {
  const net = meet(Array.from({ length: n }, (_, i) => who(`Guest ${i + 1}`)), line);
  net.settle();
  net.host.set({ track: 'oval' });
  net.guests.forEach((g) => g.update({ ready: true }));
  net.settle(0.5);
  const machines = [], rooms = [net.host, ...net.guests];
  for (const room of rooms) {
    room.on.load = (load) => { machines.push(Object.assign(machine(room, load, laps), { at: Infinity })); room.loaded(load.race, 3); };
    room.on.go = (at) => { machines.find((m) => m.room === room).at = at; };
  }
  net.host.start({ seed: 9, laps, intro: false, rivals: Array.from({ length: 7 - n }, (_, i) => ({ code: 'OGM', armor: 1, name: `Rival ${i}` })) });
  net.settle(0.4);
  return { net, machines };
}

test('three machines race one race: the same order and times, over 80 ms lines that lose one state in ten', () => {
  const { net, machines } = begin({ delay: 0.08, jitter: 0.03, loss: 0.1 });
  assert.equal(machines.length, 3);
  assert.ok(machines.every((m) => Number.isFinite(m.at)));
  let worst = 0, sum = 0, count = 0;
  play(net, machines, 160, (s) => {                  // how far from its own place each machine draws a kart
    if (s % 30 || s < 600) return;
    for (const a of machines) a.sim.karts.forEach((k, i) => {
      if (!a.net.remote[i] || k.finished) return;
      const b = machines.find((m) => !m.net.remote[i]), d = b.sim.karts[i].pos.distanceTo(k.pos);
      if (b.sim.karts[i].spin > 0 || b.sim.karts[i].rescues) return;
      worst = Math.max(worst, d); sum += d; count++;
    });
  });
  assert.ok(machines.every((m) => m.sim.karts.every((k) => k.finished)), 'everyone comes home on every machine');
  const order = (m) => m.sim.order().map((k) => `${k.name} ${k.finishTime.toFixed(2)}`);
  assert.deepEqual(order(machines[1]), order(machines[0]));
  assert.deepEqual(order(machines[2]), order(machines[0]));
  assert.ok(sum / count < 2.5, `a kart is drawn ${(sum / count).toFixed(2)} from where it is (worst ${worst.toFixed(1)})`);
  assert.ok(machines[0].items.net.casts > 0, 'spells were cast');
});

test('a spell cast on one machine strikes on another', () => {
  const { net, machines } = begin({ delay: 0.05 }, 3);
  play(net, machines, 8);
  const [h, a, b] = machines, caster = a.sim.karts[a.mine], victim = b.mine;
  a.net.room.isHost || (h.net.holds[a.mine] = 'lightning');
  for (const m of machines) m.sim.karts.forEach((k) => { k.invis = 0; k.spin = 0; });
  caster.item = null;
  a.items.perform('lightning', caster, a.sim.karts[victim], a.net.cast(caster, 'lightning', a.sim.karts[victim]));
  let spun = { b: false, h: false };
  play(net, machines, 0.5, () => { spun.b ||= b.sim.karts[victim].spin > 0; spun.h ||= h.sim.karts[victim].spin > 0; });
  assert.ok(spun.b, 'its own machine spins it');
  assert.ok(spun.h, '... and everyone sees it');
});

test('a guest cannot speak for a kart that is not its own, nor cast what it was not given', () => {
  const { net, machines: [h, a] } = begin({}, 3);
  play(net, [h, a], 6);
  const cpu = h.sim.karts[7], at = cpu.pos.clone(), spells = h.items.shots.length + h.items.traps.length;
  net.pipes[0].b.fast(P.encodeStates(h.net.race, h.sim.t + 5, [[7, { ...cpu, pos: { x: 0, y: 500, z: 0 }, input: { throttle: 0 } }]]));
  h.net.holds[a.mine] = null;
  a.net.send('cast', { kart: a.mine, item: 'fireball', id: 5, target: null, x: 0, y: 0, z: 0, yaw: 0, progress: 1 });
  a.net.send('finish', { kart: 7, time: 1 });
  net.step(0.02);
  assert.ok(cpu.pos.distanceTo(at) < 1 && !cpu.finished);
  assert.equal(h.items.shots.length + h.items.traps.length, spells);
});

test('a player who drops: the host drives their kart home', () => {
  const { net, machines } = begin({ delay: 0.03 }, 2);
  play(net, machines, 10);
  const [h, , b] = machines, lost = b.mine;
  b.off = true;
  net.pipes[1].b.close('The connection was lost');
  play(net, machines, 160);
  assert.ok(h.sim.karts[lost].finished && machines[1].sim.karts[lost].finished, 'it finishes, on both machines left');
  assert.equal(net.host.players.length, 2);
});

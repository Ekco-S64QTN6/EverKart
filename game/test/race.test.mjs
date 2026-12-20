// A whole race on the made-up oval, as the game runs it: fixed steps, a seed, eight karts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ground, oval } from './env.mjs';
import * as THREE from 'three';
const { cast } = await import('../src/world.js');
const { Track, Driver } = await import('../src/race.js');
const { Kart } = await import('../src/kart.js');
const { ItemSystem, SPELLS } = await import('../src/items.js');
const { RaceSim, STEP, gridSlots, placeOnGrid } = await import('../src/sim.js');
const { makeRng } = await import('../src/rng.js');

const data = oval(), collider = ground(data);
const silent = { play: () => ({ stop() {}, rate() {}, volume() {} }) };

// players: how many of the karts are driven by `controls`
function race(seed, { players = 0, laps = 2 } = {}) {
  const track = new Track(data), rnd = makeRng(seed), scene = new THREE.Scene(), lines = [];
  track.measure(collider, cast);
  const groundAt = (x, y, z) => cast(collider, new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0), 60)?.point.y ?? null;
  const slots = gridSlots(track);
  const karts = data.grid.map((_, i) => { const k = new Kart(0xffffff, i < players ? `Player ${i + 1}` : `Rival ${i}`); k.local = i < players; placeOnGrid(k, slots[i], track, groundAt); return k; });
  const drivers = karts.map((k, i) => (i < players ? null : new Driver(k, track, ((i % 3) - 1) * 0.8, 0.93 + 0.06 * rnd(), { rnd, rivals: karts.slice(0, players), field: karts })));
  let sim;
  const items = new ItemSystem({ scene, track, karts, rnd, sfx: silent, fx: { emit() {} }, eqfx: silent, order: () => sim.order(), tell: (line, about) => lines.push([line, about]) });
  sim = new RaceSim({ track, karts, drivers, items, laps, collider, rnd, onRoad: (x, y, z) => Math.min(...track.path.map((p) => Math.hypot(p.x - x, p.z - z))) < data.width, t: -3 });
  return { sim, karts, items, track, lines, scene };
}
const run = (R, seconds, controls) => { for (let s = 0; s < seconds / STEP && !R.sim.karts.every((k) => k.finished); s++) R.sim.step(controls?.(s) ?? []); return R; };
const sum = (R) => R.karts.map((k) => [k.name, k.lap, k.finishTime?.toFixed(4), k.pos.x.toFixed(4), k.pos.z.toFixed(4)].join(' ')).join('\n');

test('eight CPU racers finish, in order, with a lap time for every lap', () => {
  const R = run(race(1), 200);
  assert.ok(R.karts.every((k) => k.finished), 'everyone comes home');
  for (const k of R.karts) { assert.equal(k.lapTimes.length, 2); assert.ok(k.bestLap > 10 && k.bestLap <= Math.max(...k.lapTimes)); }
  const times = R.sim.order().map((k) => k.finishTime);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.ok(R.karts.every((k) => k.rescues === 0), 'nobody needed a rescue on an oval');
});

test('the same seed is the same race, another seed another', () => {
  const a = sum(run(race(7), 60)), b = sum(run(race(7), 60)), c = sum(run(race(8), 60));
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('nothing moves before GO', () => {
  const R = race(3), was = R.karts.map((k) => k.pos.clone());
  for (let s = 0; s < 2.9 / STEP; s++) R.sim.step([]);
  assert.ok(R.karts.every((k, i) => k.pos.equals(was[i])));
});

test('two players: each drives their own kart only', () => {
  const gas = { steer: 0, throttle: 1, drift: false }, none = { steer: 0, throttle: 0, drift: false };
  const R = run(race(4, { players: 2 }), 6, () => [gas, none]);
  assert.ok(R.karts[0].speed > 40, 'player 1 is away');
  assert.ok(Math.abs(R.karts[1].speed) < 8, 'player 2 stands still (a bump at most)');
});

test('a spell is cast once for one press, and told to each player in their own words', () => {
  const R = race(5, { players: 2 });
  run(R, 4);
  R.karts[0].item = 'snare';
  R.karts[1].progress = R.karts[0].progress + 5; R.karts[1].lap = R.karts[0].lap;   // player 2 just ahead
  for (const k of R.karts.slice(2)) { k.lap = R.karts[0].lap - 1; }
  R.sim.step([{ steer: 0, throttle: 0, itemPressed: true }, {}]);
  assert.equal(R.karts[0].item, null);
  assert.ok(R.karts[1].slow > 0);
  const [line, about] = R.lines.find(([l]) => /Snare<\/b> slows/.test(l(R.karts[0]) || ''));
  assert.deepEqual(about, [R.karts[0], R.karts[1]]);
  assert.match(line(R.karts[0]), /^Your .* slows Player 2$/);
  assert.match(line(R.karts[1]), /^Player 1's .* slows you$/);
});

test('every spell can be cast by every place in the field', () => {
  for (const kind of Object.keys(SPELLS)) {
    const R = run(race(9), 8);
    for (const k of [...R.sim.order()]) { k.item = kind; k.spin = 0; R.items.use(k); R.sim.step([]); }
    run(R, 3);
    R.items.draw(0.5, STEP);
    assert.ok(R.karts.every((k) => Number.isFinite(k.pos.x) && Number.isFinite(k.yaw)), kind);
  }
});

test('a race that ends leaves nothing of itself in the scene', () => {
  const R = run(race(11), 25), gems = R.scene.children.length;
  for (const k of R.karts) { k.item = 'fireball'; R.items.use(k); }
  R.karts[0].item = 'whirlwind'; R.items.use(R.karts[0]);
  assert.ok(gems > 0);
  R.items.dispose();
  assert.equal(R.scene.children.length, 0);
});

test('a kart is drawn between its last two steps, and a rescued one is there at once', () => {
  const k = new Kart(0xffffff, 'K');
  k.place([0, 0, 0], 0);
  k.mark(); k.pos.set(10, 0, 0); k.yaw = 0.2; k.pose();
  k.draw(0.25);
  assert.ok(Math.abs(k.mesh.position.x - 2.5) < 1e-6 && Math.abs(k.seenYaw - 0.05) < 1e-6);
  k.place([100, 0, 0], 1);
  k.draw(0.1);
  assert.equal(k.mesh.position.x, 100);
});

test('the same corner whatever the steps are drawn at: physics does not see the frame rate', () => {
  const a = race(2, { players: 1 }), b = race(2, { players: 1 });
  const c = (s) => [{ steer: s % 200 < 60 ? 0.6 : 0, throttle: 1, drift: s % 400 < 60 }];
  run(a, 12, c);
  for (let s = 0; s < 12 / STEP; s++) { b.sim.step(c(s)); if (s % 3 === 0) b.karts.forEach((k) => k.draw(0.4)); }
  assert.equal(sum(a), sum(b));
});

// Racers that drive differently: the roster, the archetypes' physics, bumping by weight, and the
// computer racers' personalities (racers.js, kart.js, sim.js, race.js, items.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ground, oval } from './env.mjs';
import * as THREE from 'three';
const { cast } = await import('../src/world.js');
const { Track, Driver } = await import('../src/race.js');
const { Kart, TUNING } = await import('../src/kart.js');
const { ItemSystem, SPELLS } = await import('../src/items.js');
const { RaceSim, STEP, gridSlots, placeOnGrid } = await import('../src/sim.js');
const { makeRng } = await import('../src/rng.js');
const { ARCHETYPES, PERSONALITIES, ROSTER, profileOf, statBars } = await import('../src/racers.js');

// the 49 racers of drivers/index.json (tools/export_drivers.py), with their genders
const CODES = ['HUM', 'HUF', 'BAM', 'BAF', 'ERM', 'ERF', 'ELM', 'ELF', 'HIM', 'HIF', 'DAM', 'DAF', 'HAM', 'HAF', 'DWM', 'DWF', 'TRM', 'TRF', 'OGM', 'OGF',
  'HOM', 'HOF', 'GNM', 'GNF', 'IKM', 'IKF', 'QCM', 'QCF', 'BGM', 'HLM', 'HLF', 'COM', 'COF', 'KEM', 'KEF', 'ORC', 'GOB', 'GNN', 'VSM', 'VSF', 'DVM',
  'FRG', 'IKS', 'RIM', 'NGM', 'GFM', 'FEM', 'ZOM', 'DEN'];
const PAIRS = [['HUM', 'HUF'], ['BAM', 'BAF'], ['ERM', 'ERF'], ['ELM', 'ELF'], ['HIM', 'HIF'], ['DAM', 'DAF'], ['HAM', 'HAF'], ['DWM', 'DWF'], ['TRM', 'TRF'],
  ['OGM', 'OGF'], ['HOM', 'HOF'], ['GNM', 'GNF'], ['IKM', 'IKF'], ['QCM', 'QCF'], ['HLM', 'HLF'], ['COM', 'COF'], ['KEM', 'KEF'], ['VSM', 'VSF']];

test('every racer has a deliberate archetype, personality and favourite spell; the two of a race alike', () => {
  assert.equal(CODES.length, 49);
  assert.deepEqual(Object.keys(ROSTER).sort(), [...CODES].sort(), 'the table has exactly the 49 racers');
  for (const c of CODES) {
    const p = profileOf(c);
    assert.ok(p.race, `${c} has a race`);
    assert.ok(ARCHETYPES[p.archetype], `${c}: archetype`);
    assert.ok(PERSONALITIES[p.style], `${c}: personality`);
    assert.ok(SPELLS[p.signature], `${c}: favourite spell`);
    assert.ok(Object.isFrozen(p));
  }
  for (const [m, f] of PAIRS) for (const key of ['archetype', 'style', 'signature', 'top', 'mass']) assert.equal(profileOf(m)[key], profileOf(f)[key], `${m}/${f} ${key}`);
  const used = new Set(CODES.map((c) => profileOf(c).archetype)), styles = new Set(CODES.map((c) => profileOf(c).style));
  assert.equal(used.size, 4, 'all four archetypes are raced');
  assert.equal(styles.size, 8, 'all eight personalities are raced');
  // the bars: from the archetype alone, each in 0..1, the extremes where they belong
  const b = (a) => statBars(ARCHETYPES[a]);
  assert.ok(b('heavy').speed === 1 && b('heavy').weight === 1 && b('quick').accel === 1 && b('light').handling === 1);
  for (const a of Object.keys(ARCHETYPES)) for (const v of Object.values(b(a))) assert.ok(v >= 0.15 && v <= 1);
});

// a kart alone on flat ground: full throttle, a steer, for some seconds
const data = oval(), collider = ground(data);
function drive(code, seconds, steer = 0) {
  const k = new Kart(0xffffff, code);
  k.profile = profileOf(code);
  const p = data.path[0];
  k.place([p[0], p[1] + 0.5, p[2]], data.heading);
  k.input = { throttle: 1, steer: 0, drift: false };
  for (let s = 0; s < seconds / STEP; s++) { if (s * STEP > seconds - 1) k.input.steer = steer; k.mark(); k.update(STEP, collider); }
  return k;
}

test('the archetypes drive as their numbers say, and nothing global changes', () => {
  const before = JSON.stringify(TUNING);
  const top = (c) => drive(c, 5).speed, quick = (c) => drive(c, 1.2).speed;
  assert.ok(top('OGM') > top('HUM') * 1.04, 'heavy: the highest top speed');
  assert.ok(top('GNM') < top('HUM') * 0.95, 'lightweight: the lowest');
  assert.ok(quick('ELM') > quick('HUM') * 1.05 && quick('ELM') > quick('OGM') * 1.12, 'quick: fastest off the line');
  // a second of full lock at the same speed: the lightweight turns furthest, the heavy least
  const turned = (c) => { const k = drive(c, 3, 1); return k.yaw - data.heading; };
  assert.ok(turned('GNM') > turned('HUM') && turned('HUM') > turned('OGM'), 'handling: light > balanced > heavy');
  assert.equal(JSON.stringify(TUNING), before, 'TUNING is never changed per kart');
  assert.equal(new Kart(0, 'x').profile.archetype, 'balanced', 'a kart with no racer is balanced');
});

test('karts bump by weight: momentum kept, the heavy one barely moved, equal ones as before', () => {
  const pair = (a, b) => {
    const A = new Kart(0, 'a'), B = new Kart(0, 'b');
    A.profile = profileOf(a); B.profile = profileOf(b);
    A.pos.set(0, 0, 0); B.pos.set(5, 0, 0);
    A.vel.set(20, 0, 0); B.vel.set(0, 0, 0);
    const sim = Object.create(RaceSim.prototype); sim.karts = [A, B]; sim.net = null;
    sim.bump();
    return { A, B, ma: A.profile.mass, mb: B.profile.mass };
  };
  const eq = pair('HUM', 'ERM');
  assert.ok(Math.abs(eq.A.vel.x - 7.5) < 1e-9 && Math.abs(eq.B.vel.x - 12.5) < 1e-9, 'two of a weight trade as they always did');
  assert.ok(Math.abs(eq.A.pos.x + 0.25) < 1e-9 && Math.abs(eq.B.pos.x - 5.25) < 1e-9);
  const h = pair('OGM', 'GNM'), l = pair('GNM', 'OGM');
  for (const r of [h, l]) assert.ok(Math.abs(r.ma * r.A.vel.x + r.mb * r.B.vel.x - r.ma * 20) < 1e-9, 'momentum along the contact is kept');
  assert.ok(h.B.vel.x > eq.B.vel.x && h.A.vel.x > eq.A.vel.x, 'an ogre ramming a gnome keeps more speed and sends it further');
  assert.ok(l.A.vel.x < eq.A.vel.x && l.B.vel.x < eq.B.vel.x, 'a gnome ramming an ogre bounces off and barely moves it');
  assert.ok(Math.abs(l.B.pos.x - 5) < Math.abs(l.A.pos.x), 'the overlap is taken mostly by the light one');
});

// a race of named racers, all driven by the computer
function race(seed, codes, laps = 2) {
  const track = new Track(data), rnd = makeRng(seed), scene = new THREE.Scene();
  track.measure(collider, cast);
  const groundAt = (x, y, z) => cast(collider, new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0), 60)?.point.y ?? null;
  const slots = gridSlots(track);
  const karts = codes.map((c, i) => { const k = new Kart(0xffffff, c); k.entry = { code: c }; k.profile = profileOf(c); placeOnGrid(k, slots[i], track, groundAt); return k; });
  const drivers = karts.map((k, i) => new Driver(k, track, ((i % 3) - 1) * 0.8, 0.95, { rnd, rivals: [], field: karts }));
  let sim;
  const silent = { play: () => ({ stop() {}, rate() {}, volume() {} }) };
  const items = new ItemSystem({ scene, track, karts, rnd, sfx: silent, fx: { emit() {} }, eqfx: silent, order: () => sim.order(), tell: () => {} });
  sim = new RaceSim({ track, karts, drivers, items, laps, collider, rnd, onRoad: () => true, t: -3 });
  const lanes = karts.map(() => []);
  for (let s = 0; s < 240 / STEP && !karts.every((k) => k.finished); s++) {
    sim.step([]);
    if (s % 30 === 0) karts.forEach((k, i) => { const p = track.path[k.progress], tan = track.tangent(k.progress); lanes[i].push((k.pos.x - p.x) * -tan.z + (k.pos.z - p.z) * tan.x); });
  }
  return { sim, karts, drivers, lanes };
}
const FIELD = ['OGM', 'GNM', 'ELM', 'HUM', 'BAM', 'HOM', 'DAM', 'ERM'];

test('computer racers: each races as its racer does, deterministically, and the pack does not move as one', () => {
  const R = race(7, FIELD), again = race(7, FIELD);
  assert.ok(R.karts.every((k) => k.finished && k.rescues === 0), 'everyone comes home, unrescued');
  assert.deepEqual(R.karts.map((k) => k.finishTime), again.karts.map((k) => k.finishTime), 'same seed, same race');
  R.drivers.forEach((d, i) => assert.equal(d.style, PERSONALITIES[profileOf(FIELD[i]).style]));
  // no two karts hold the same place across the road through the race
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  for (let a = 0; a < FIELD.length; a++) for (let b = a + 1; b < FIELD.length; b++) {
    const n = Math.min(R.lanes[a].length, R.lanes[b].length), diff = mean(R.lanes[a].slice(0, n).map((v, j) => Math.abs(v - R.lanes[b][j])));
    assert.ok(diff > 0.5, `${FIELD[a]} and ${FIELD[b]} take lines of their own (${diff.toFixed(2)})`);
  }
  // the field is spread out, not a blob: the finish takes more than a few seconds
  const times = R.karts.map((k) => k.finishTime);
  assert.ok(Math.max(...times) - Math.min(...times) > 2, 'the field spreads out');
  // and every archetype can win: all within reach of each other (nobody laps anybody in two laps)
  assert.ok(Math.max(...times) / Math.min(...times) < 1.15, 'no archetype is out of the race');
});

test('a computer racer saves its favourite spell for the right moment', () => {
  const R = race(3, FIELD, 1), items = R.sim.items, k = R.karts.find((q) => q.entry.code === 'ERM');   // Erudite: Flame Bolt
  const other = R.karts.find((q) => q !== k);
  const n = R.sim.track.n;
  k.lap = other.lap = 0; k.progress = 10; other.progress = 10 + 22;
  k.item = 'fireball';
  assert.equal(items.wise(k), false, 'its own Flame Bolt: held while the kart ahead is still far');
  other.progress = 10 + 10;
  assert.equal(items.wise(k), true, '... cast once it is close');
  const b = R.karts.find((q) => q.entry.code === 'DAM');                      // Dark Elf: opportunist, Invisibility
  b.lap = 0; b.progress = 10; b.item = 'fireball';
  R.karts.filter((q) => q !== b).forEach((q, j) => { q.lap = 0; q.progress = (200 + j * 40) % n; });
  other.progress = 10 + 35;
  assert.equal(items.wise(b), true, 'an early caster fires a bolt that a patient one would hold');
});

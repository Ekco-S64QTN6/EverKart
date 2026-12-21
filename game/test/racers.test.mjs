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
  // the bars: from the race setup, each in 0..1, the extremes where they belong
  const b = (code) => statBars(profileOf(code));
  assert.ok(b('OGM').speed === 1 && b('OGM').weight === 1 && b('KEM').accel === 1 && b('GNM').handling === 1);
  for (const a of CODES) for (const v of Object.values(b(a))) assert.ok(v >= 0.15 && v <= 1);
});

// a kart alone on flat ground: full throttle, a steer, for some seconds
const data = oval(), collider = ground(data);
function drive(code, seconds, steer = 0, surface = collider) {
  const k = new Kart(0xffffff, code);
  k.profile = profileOf(code);
  const p = data.path[0];
  k.place([p[0], p[1] + 0.5, p[2]], data.heading);
  k.input = { throttle: 1, steer: 0, drift: false };
  for (let s = 0; s < seconds / STEP; s++) { if (s * STEP > seconds - 1) k.input.steer = steer; k.mark(); k.update(STEP, surface); }
  return k;
}

test('the archetypes drive as their numbers say, and nothing global changes', () => {
  const before = JSON.stringify(TUNING);
  const top = (c) => drive(c, 5).speed, quick = (c) => drive(c, 1.2).speed;
  assert.ok(top('OGM') > top('HUM') * 1.02, 'heavy: the highest top speed');
  assert.ok(top('GNM') < top('HUM') * 0.98, 'lightweight: the lowest');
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
  const eq = pair('HUM', 'HUF');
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

test('each race has a distinct handling setup with a meaningful but bounded spread in top speeds', () => {
  const all = CODES.map(profileOf);
  assert.equal(new Set(all.map((p) => [p.top, p.accel, p.grip, p.mass, p.steer, p.charge].join())).size, 31);
  const speeds = all.map((p) => p.top);
  const spread = Math.max(...speeds) / Math.min(...speeds);
  assert.ok(spread > 1.07 && spread < 1.08);
  assert.ok(profileOf('ELM').charge > profileOf('OGM').charge);
});

test('a pass in progress cannot send a CPU left into the returning field', () => {
  const t = new Track({ width: 22, open: true, path: Array.from({ length: 200 }, (_, i) => [0, 0, -6 * i]) });
  t.sharedSet = new Set([10]);
  const kart = new Kart(0xffffff, 'test');
  kart.pos.copy(t.path[10]);
  kart.progress = 10;
  const driver = new Driver(kart, t, -1, 1, { rnd: makeRng(1) });
  driver.passW = 1;
  driver.passLane = -10;
  driver.update(STEP);
  assert.ok(kart.input.steer > 0);
  assert.equal(driver.passW, 0);
});

test('catch-up only helps at a distance and lets the finish play out', () => {
  const t = new Track({ width: 22, open: true, path: Array.from({ length: 200 }, (_, i) => [0, 0, -6 * i]) });
  const scale = (index, gap) => {
    const k = new Kart(0xffffff, 'test');
    k.pos.copy(t.path[index]);
    k.progress = index;
    const driver = new Driver(k, t, 0, 1, { rnd: makeRng(1), rivals: [{ progress: index + gap }] });
    driver.update(STEP);
    return k.maxSpeedScale;
  };
  assert.equal(scale(10, 1), 1);
  assert.equal(scale(10, 8), 1);
  assert.equal(scale(10, -8), 1);
  assert.ok(Math.abs(scale(10, 65) - 1.14) < 1e-8);
  assert.ok(scale(170, 24) > 1 && scale(170, 24) < scale(10, 24));
  assert.equal(scale(197, -65), 1);
});

const { DRAFT, slipstream } = await import('../src/draft.js');
const { SPEED_CLASSES } = await import('../src/settings.js');

test('150cc changes actual straight line pace and the light kart has an exit advantage', () => {
  const saved = TUNING.speedClass;
  try {
    const speeds = SPEED_CLASSES.map(({speed}) => {
      TUNING.speedClass = speed;
      return drive('HUM', 4).speed;
    });
    assert.ok(speeds[2] >= speeds[1]*1.33 && Math.abs(speeds[0] / speeds[1] - 0.95) < 0.01);
    // Compare equal-radius turns on an open skidpad so the walls don't decide the result.
    const pad = ground({ path: [] });
    const exit = code => drive(code, 4, 0.85 / profileOf(code).steer, pad).speed / drive(code, 4, 0, pad).speed;
    assert.ok(exit('GNM') > exit('OGM'));
  } finally { TUNING.speedClass = saved; }
});

test('a slipstream enables a clean pass with equal engines, then has to recharge', () => {
  const lead = drive('HUM', 3), chase = drive('HUM', 3);
  lead.pos.x += 13;
  const pack = [lead, chase];
  for (let n = 0; n < Math.round(DRAFT.charge/STEP)-1; n++) {
    assert.equal(slipstream(chase, pack, STEP, 80), false);
    assert.equal(slipstream(lead, pack, STEP, 80), false);
  }
  assert.equal(slipstream(chase, pack, STEP, 80), true);
  chase.pos.z += 7;    // pull alongside
  for (let i=0; i<60; i++) {
    chase.update(STEP, collider);
    lead.update(STEP, collider);
  }
  assert.ok(chase.pos.x > lead.pos.x + 5.5);
  lead.pos.copy(chase.pos).x += 12;
  for (let i=0; i<120; i++) {
    chase.turbo = 0;
    assert.equal(slipstream(chase, pack, STEP, 80), false);
  }
  chase.place([0, 0, 0], 0);
  assert.equal(chase.draft + chase.draftCool, 0);
});

test('other lanes, bridges, oncoming or disabled karts and existing boosts give no draft', () => {
  const lead = drive('HUM', 3), chase = drive('HUM', 3);
  const pack = [chase, lead];
  lead.pos.x += 15;
  const check = () => {
    for (let i = 0; i < 60; i++) assert.equal(slipstream(chase, pack, STEP, 80), false);
    assert.equal(chase.draft, 0);
  };
  for (const [object,key,value] of [[lead.pos,'z',lead.pos.z+10], [lead.pos,'y',12], [lead,'yaw',chase.yaw+Math.PI],
    [lead,'finished',true],[lead,'spin',1],[lead,'speed',1],[chase,'spin',1],[chase,'offRoad',true],
    [chase,'turbo',1],[chase,'boost',1],[chase.input,'throttle',-1]]) {
    const saved = object[key];
    object[key] = value;
    check();
    object[key] = saved;
  }
});

test('drift can be opened out and blue sparks yield a real boost', () => {
  const k = drive('GNM', 3);
  const begin = k.yaw;
  k.input.steer = 1;
  k.input.drift = true;
  for (let n=0; n<52; n++) {
    if (n===3) k.input.steer = 0;
    k.update(STEP, collider);
  }
  assert.ok(k.drifting && k.charge >= TUNING.turbo1[0]);
  assert.ok(k.yaw - begin < 1.2);
  k.input.drift = false;
  k.update(STEP, collider);
  assert.ok(k.turbo > 0 && k.speed > 90);
  k.input.throttle = -1;
  k.update(STEP, collider);
  assert.equal(k.turbo, 0);
});

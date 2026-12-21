// The zone's own life beside the track: what each zone's people and creatures are doing, how they
// react to the karts and the loop they run - authored per track in `life` (tracks/<track>.json),
// so no two zones look alike. Every entry is a place (beside the road part way round the lap, or
// a spot in the zone), the zone's own objects set there as props (a campfire, an anvil, a wagon),
// and its roles: who stands where and does what.
//
// The five kinds of life (each a set of roles laid out round its place; a role can override all):
//   loop   - ambient loopers: a guard pacing a wall, a merchant going from stall to stall, beasts
//            grazing - always round a home, never drifting off
//   work   - workers and crafters: a smith at his anvil, a woodcutter, miners, a fletcher, a bard
//            playing, druids chanting
//   watch  - spectators and reactors: they notice the race - turn their heads after a kart, cheer,
//            wave, shake a fist at one that cuts too close, flinch, cower
//   duel / chase / trade / ritual - conflict: a sparring match, a chase round and round, haggling
//            at a stall, cultists round a fire; each round different (who wins, how long)
//   story  - storytellers: a campfire of resting adventurers, a funeral pyre, a caravan loading, a
//            patrol mustering, a tea party
//
// The behaviours are small loops of EverQuest's own animations (EQ codes: P01 stand, O01 look
// about, P02 sit, P05 kneel, L01 / L02 walk / run, L08 crouch, C02-C09 attacks / archery, T02 / T03
// lute / flute, T04-T06 casting, S01 cheer, S02 mourn, S03 wave, S04 rude, D01 / D02 flinch, D05
// fall), queued as jobs (npcs.js memberStep), with a cheap kart check for the reactions.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { formation } from './flight.js';
import { laneAt } from './procession.js';
import { addLight } from './world.js';

const loader = new GLTFLoader();
const props = {};
const animated = new Set();                     // prop materials with EverQuest's animated frames (fire)
// the objects loaded for a track let go (npcs.js forgetNpcs)
export function forgetProps() {
  for (const k of Object.keys(props)) delete props[k];
  for (const a of animated) for (const t of a.frames) t.dispose();
  animated.clear();
}
let R = Math.random;                            // (placeLife: the stage's own generator, one seed the same scenes)
const pick = (a) => a[Math.floor(R() * a.length)];
const span = (r, dflt) => (Array.isArray(r) ? r[0] + R() * (r[1] - r[0]) : r ?? dflt);

// one of a zone's objects (tools/export_npcs.py export_props): drawn like the karts and NPCs, its
// flames additive and cycling their frames
function loadProp(file) {
  props[file] ??= loader.loadAsync(`props/${file}.glb`).then(async (gltf) => {
    const jobs = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();   // (lit like the karts and NPCs)
      const m = o.material, ud = m.userData || {};
      const glow = m.transparent || m.blending !== THREE.NormalBlending;
      o.material = glow
        ? addLight(new THREE.MeshBasicMaterial({ map: m.map, side: THREE.DoubleSide }))
        : new THREE.MeshLambertMaterial({ map: m.map, alphaTest: m.alphaTest, side: THREE.DoubleSide });
      if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
      if (ud.eqFrames?.length > 1) {
        const mat = o.material;
        jobs.push(Promise.all(ud.eqFrames.map((i) => gltf.parser.getDependency('texture', i))).then((frames) => {
          for (const t of frames) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; }
          animated.add({ mat, frames, sleep: (ud.eqSleep || 150) / 1000, t: R() * 2 });
        }));
      }
    });
    await Promise.all(jobs);
    return gltf.scene;
  }).catch(() => null);
  return props[file];
}

// the attack clips of each way of working (a smith's hammer, a woodcutter's axe ...)
const STRIKE = { hammer: ['C05'], chop: ['C03', 'C04'], mine: ['C04', 'C03'], dig: ['C04'] };
// how each role reacts to a kart by default
const REACT = { watch: 'watch', guard: 'watch', cheer: 'cheer', trade: 'fist', hammer: 'watch', play: 'watch', fear: 'cower',
  graze: 'flee', wander: 'flee', fly: 'none', spar: 'none', chase: 'none', chant: 'none', mourn: 'none', pray: 'none', sit: 'watch' };

export async function placeLife(ctx, list) {
  R = ctx.rnd;
  const { scene, track, data, spawn, loadModel, loadHeroes, heightOf, fileOf, scenePlace, near, groundAt, wet, onRoadAt, awayFrom,
    setAct, turnTo, faceYaw, spells, sight, clearRun, flightClear, roadside, placed } = ctx;
  const groups = [];                             // duels, chases, trades, rituals: one controller each
  const sparks = makeSparks(scene);
  // nobody standing within d of q
  const crowded = (q, d) => placed.some((s) => s.npc.position.distanceToSquared(q) < (d + Math.min(s.radius, s.height * 0.29)) ** 2);
  // a spot off the road within r of c (on the ground, not on another actor)
  const spotNear = (c, r, gap = 1.9, accepts = null) => {
    for (let k = 0; k < 12; k++) {
      const q = near(c, r, undefined, true);
      if (q && !crowded(q, gap) && (!accepts || accepts(q))) return q;
    }
    return null;
  };
  const onGround = (q, yHint) => {
    const y = groundAt(q.x, q.z, (yHint ?? q.y) + 15);
    return y === null || onRoadAt(q.x, q.z, y, 1.5) || wet(q.x, y, q.z) ? null : q.setY(y);
  };

  for (const [index, v] of list.entries()) {
    // --- where: beside the road part way round the lap (on the side with room), or a spot in the zone
    const size = (v.radius ?? 10) * 0.5 + 4;
    let c = null, toWater = null;
    // A flight over an open stretch of sky has no terrain to stand on.
    const flight = v.pos?.[1] != null && v.roles?.every(r => r.does === 'fly');
    if (flight) c = new THREE.Vector3(...v.pos);
    else if (v.pos) {
      const y = groundAt(v.pos[0], v.pos[2], v.pos[1] ?? undefined);
      if (y !== null) c = new THREE.Vector3(v.pos[0], y, v.pos[2]);
    } else {
      const b = scenePlace(v.along ?? 0.5, v.out ?? size, size, 8, { right: 1, left: -1 }[v.side] || 0, { water: v.by === 'water' });
      if (b) [c, toWater] = [b.spot.clone(), v.by === 'water' ? b.out : null];
    }
    if (!c) { console.warn(`life "${v.title}": no place found`); continue; }
    const out = toWater ?? awayFrom(c), side = new THREE.Vector3(-out.z, 0, out.x);   // away from the road / along it
    const local = (a, o) => c.clone().addScaledVector(side, a).addScaledVector(out, o);
    const towardRoad = faceYaw(out.clone().negate());

    // --- the props: the zone's own objects, at [along, out] from the place, turned `yaw` degrees
    const placedProps = [];
    for (const p of v.props || []) {
      const [src, name] = p.model.includes(':') ? p.model.split(':') : [data.zone.replace('.glb', ''), p.model];
      const proto = await loadProp(`${src}_${name}`);
      if (!proto) { console.warn(`life "${v.title}": no prop ${p.model}`); continue; }
      const at = onGround(local(...(p.at || [0, 0])), c.y);
      if (!at) continue;
      const o = proto.clone();
      o.position.copy(at).y += p.lift ?? 0;
      o.rotation.y = towardRoad + THREE.MathUtils.degToRad(p.yaw ?? 0);
      o.scale.setScalar(p.scale ?? 1);
      // on a slope a wide one (a tent, a stall) is set into the ground as far as its lowest side needs, not hung over it
      const box = new THREE.Box3().setFromObject(o), half = Math.min(box.max.x - box.min.x, box.max.z - box.min.z) * 0.55;
      if (half > 1.5) {
        let low = at.y;
        for (let k = 0; k < 8; k++) low = Math.min(low, groundAt(at.x + Math.cos(k * Math.PI / 4) * half, at.z + Math.sin(k * Math.PI / 4) * half, at.y + 8) ?? at.y);
        o.position.y -= Math.min(at.y - low, (box.max.y - box.min.y) * 0.35);
      }
      scene.add(o);
      placedProps.push(o);
    }
    const propAt = (k) => (placedProps[k] ?? placedProps[0])?.position.clone() ?? c.clone();

    // --- the roles: who, how many, where they stand, what they do
    const roles = v.roles || defaultRoles(v);
    const members = [];
    for (const role of roles) {
      const list = role.who || v.who;
      if (!list?.length) continue;
      const n = role.count ?? 1, does = role.does || 'idle';
      const looks = list.some((m) => m.startsWith('pc_')) ? await loadHeroes(list, does) : (await Promise.all(list.map((m) => loadModel(fileOf(m))))).filter(Boolean);
      if (!looks.length) continue;
      // every spacing below is a person's (6 tall); a giant or a dragon needs as many times more room
      // (Kael's storm giants, 22 tall, stood inside each other in a rank 2.6 apart)
      const wide = Math.max(1, (list.some((m) => m.startsWith('pc_')) ? 6 : role.height ?? v.height ?? 6) / 6);
      const slots = does === 'fly' ? flightSlots(role, c, n, role.height ?? v.height ?? 6) : null;
      for (let k = 0; k < n; k++) {
        if (slots && !slots[k]) continue;
        const m = looks[k % looks.length];
        const h = m.file.startsWith('pc_') ? heightOf(m) : (role.height ?? v.height ?? 6) * (0.92 + R() * 0.16);
        // where it stands
        let at = null, yaw = towardRoad + (R() - 0.5) * 0.5;
        const ring = Math.max(role.ring ?? v.ring ?? 5, (n * 3.9 * wide) / (2 * Math.PI));   // (room for all of them round it)
        if (does === 'fly') at = c.clone();
        else if (role.place === 'center') at = onGround(c.clone(), c.y);
        else if (does === 'spar') {                                  // sparring pairs, squared up
          const pair = Math.floor(k / 2), sg = k % 2 ? 1 : -1;
          const mid = local((pair - (Math.ceil(n / 2) - 1) / 2) * 8 * wide, wide);
          at = onGround(mid.clone().addScaledVector(side, sg * 1.8 * wide), c.y);
          if (at) yaw = faceYaw(side.clone().multiplyScalar(-sg));
        }
        else if (role.place === 'ring' || (!role.place && ['sit', 'chant', 'mourn', 'spar'].includes(does))) {
          const a = (k / n) * Math.PI * 2 + (role.turn ?? index) + (R() - 0.5) * 0.25;
          at = onGround(c.clone().add(new THREE.Vector3(Math.cos(a) * ring, 0, Math.sin(a) * ring)), c.y);
          if (at) yaw = faceYaw(c.clone().sub(at).setY(0).normalize());
        } else if (role.place === 'rank') {                         // rows facing the road
          const per = role.per ?? 4, row = Math.floor(k / per), col = k % per;
          at = onGround(local((col - (per - 1) / 2) * 4.1 * wide, (role.at?.[1] ?? 2) + row * 4.5 * wide), c.y);
        } else if (toWater && !role.place) {                        // along the shore, each at the water's own edge
          const a = (k - (n - 1) / 2) * (role.gap ?? 5) * wide;
          for (let o = -8; o <= 14; o += 1) { const q = onGround(local(a, o), c.y); if (q) at = q; else if (at) break; }
          yaw = faceYaw(out);
        } else if (role.place === 'line') {                         // along the road, facing it
          at = onGround(local((k - (n - 1) / 2) * (role.gap ?? 4.1) * wide + (role.at?.[0] ?? 0), (role.at?.[1] ?? 0) + (R() - 0.5)), c.y);
        } else if (role.place === 'prop' || role.at) {             // beside a prop, or at an offset
          const base = role.at ? local(...role.at) : propAt(role.prop ?? 0);
          const a = R() * Math.PI * 2, d = role.at ? 0.4 * k * wide : (role.reach ?? 3.2) * wide;
          at = onGround(base.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)), c.y);
          if (at && !role.at) yaw = faceYaw(base.clone().sub(at).setY(0).normalize());
        }
        if (does !== 'fly') {
          // Keep the participants in scripted groups together. For anonymous
          // watchers and patrols, favour an open sightline over filling a quota.
          const visible = !v.intro && ['guard', 'pace', 'watch', 'cheer', 'graze', 'wander'].includes(does);
          const fits = q => Math.abs(q.y - c.y) <= Math.max(6, h * 0.55) && (!visible || roadside(q, h));
          const gap = h * (does === 'spar' ? 0.24 : 0.34);
          if (!at || !fits(at) || (role.place !== 'center' && crowded(at, gap))) {
            at = spotNear(c, (role.spread ?? v.radius ?? 10) * wide, gap, fits);
          }
          if (!at) continue;
        }
        // the tool for the work (a smith's hammer, a miner's pick, a bard's lute: loadout.js), a fighter
        // armed as its class fights; everyone else's hands free
        const gear = { hammer: 'hammer', chop: 'axe', mine: 'pick', dig: 'shovel', fish: 'pole', play: 'lute', shoot: 'bow' }[does] ?? (['spar', 'guard', 'chant', 'cast', 'pace', 'chase', 'fear', 'ring', 'sit'].includes(does) ? null : 'none');
        const s = spawn(m, h, at, yaw, { jobs: [], role: does, unarmed: (role.unarmed ?? gear === 'none'), gear: gear === 'none' ? null : gear });
        s.radius = h * 0.3;
        // what it works at / faces: a point beside the place (`target`: [along, out]), a prop (`to`,
        // or the prop it stands by), or just off the place on the far side from the road
        const target = role.target ? local(...role.target) : role.to !== undefined ? propAt(role.to)
          : role.prop !== undefined || placedProps.length ? propAt(role.prop ?? 0) : c.clone().addScaledVector(out, 2);
        s.life = { v, role, does, home: at.clone(), yaw, c, out, react: role.react ?? v.react ?? REACT[does] ?? 'watch',
          cool: R() * 3, look: role.look ?? !['fly', 'spar', 'chase', 'graze', 'wander'].includes(does), target, k, n };
        s.look = 0;
        if (slots) Object.assign(s.life, slots[k]);
        setup(s);
        members.push(s);
        if (does === 'fly') step(s, 0, []);  // start on the orbit, even before the first animation tick
      }
    }
    if (!members.length) { console.warn(`life "${v.title}": no one placed`); continue; }
    group(v, members, c, out, side);
    const top = Math.max(...members.map((s) => s.height));
    const up = members.every((s) => s.life.move) ? members.reduce((a, s) => a + s.life.alt, 0) / members.length : 0;   // (flyers: where they fly)
    sight({ pos: c.clone().setY(c.y + up), height: Math.max(top, 6), radius: v.radius ?? 10, title: v.title, rank: v.rank ?? 40 + index,
      flying: members.every((s) => s.life.move) ? () => members.map((s) => s.npc.position) : null,
      flock: members.every((s) => s.life.move && s.life.role.flock) ? members : null }, !!v.intro);
  }

  // the kinds' default roles (an entry can give its own `roles` instead)
  function defaultRoles(v) {
    const who = v.who, n = v.count ?? 3;
    switch (v.kind) {
      case 'loop': return [{ who, count: n, does: v.route ?? 'pace' }];
      case 'work': return [{ who, count: n, does: v.task ?? 'hammer', place: v.props?.length ? 'prop' : null }];
      case 'watch': return [{ who, count: n, does: 'cheer', place: 'line' }];
      case 'duel': return [{ who, count: Math.max(2, n - (n % 2)), does: 'spar' }];
      case 'chase': return [{ who, count: 1, does: 'chase' }, ...(v.with ? [{ who: v.with, count: v.chasers ?? 1, does: 'chase' }] : [])];
      case 'trade': return [{ who, count: 1, does: 'trade', place: 'prop' }, { who: v.with ?? who, count: v.customers ?? 2, does: 'shop' }];
      case 'ritual': return [{ who, count: n, does: 'chant', place: 'ring' }, ...(v.with ? [{ who: v.with, count: 1, does: 'pray', place: 'center' }] : [])];
      case 'story': return storyRoles(v);
      default: return [{ who, count: n, does: 'idle' }];
    }
  }
  function storyRoles(v) {
    const who = v.who, n = v.count ?? 4;
    switch (v.scene) {
      case 'campfire': return [{ who, count: n - 1, does: 'sit', place: 'ring', ring: 4.2 }, { who, count: 1, does: 'cook', place: 'prop' }];
      case 'pyre': return [{ who, count: n - 1, does: 'mourn', place: 'ring', ring: 6 }, { who, count: 1, does: 'chant', place: 'prop', reach: 5 }];
      case 'muster': return [{ who, count: n, does: 'guard', place: 'rank' }, { who, count: 1, does: 'pace', at: [0, -1] }];
      case 'caravan': return [{ who, count: Math.max(1, n - 1), does: 'haul' }, { who, count: 1, does: 'guard' }];
      default: return [{ who, count: n, does: 'sit', place: 'ring' }];
    }
  }

  // Plan and check all orbits before cloning the actors. Leave a gap where
  // no flight path fits without crossing a tower, the ground or the road.
  function flightSlots(role, centre, count, height) {
    const slots = formation({ alt: span(role.alt, 60), radius: span(role.reach, 50), angle: R() * Math.PI * 2,
      dir: R() < 0.5 ? 1 : -1, speed: span(role.speed, 14), count, height, flock: role.flock });
    return slots.map(slot => {
      for (let rise = 0; rise <= 3; rise++) {
        const alt = slot.alt + rise * height;
        if (flightClear(centre, slot.R, alt, height * 1.08)) return { ...slot, alt };
      }
      return null;
    });
  }

  // --- each role's loop: the next few jobs, queued when the last ones are done (variation each time)
  function setup(s) {
    const L = s.life;
    if (L.does === 'sit' || L.does === 'mourn' || L.does === 'pray' || L.does === 'cook') {     // start the race in place
      const a = L.does === 'sit' ? s.sit : s.clip(L.does === 'mourn' ? 'S02' : 'P05');
      if (a) { setAct(s, a, { once: true, hold: true, fade: 0 }); a.time = a.getClip().duration; s.seated = L.does === 'sit'; }
    }
    if (L.does === 'fly') {                     // circling high over the place
      L.move = true;
      L.flap = 0.89 + R() * 0.24;
      const clip = s.clip(L.role.clip ?? 'L01') || s.walk;
      if (clip) { setAct(s, clip, { fade: 0, speed: 0.8 * (L.flap ?? 1) }); clip.time = R() * clip.getClip().duration; }
    }
  }
  function plan(s) {
    const L = s.life, J = s.jobs, home = L.home, wait = (a, b) => J.push(['wait', a + R() * (b - a)]);
    const face = (p) => J.push(['face', p]);
    const walkTo = (p, run = false) => J.push(['go', p, run]);
    const roam = (r) => {                       // a walk to somewhere near home (never off its patch)
      const q = spotNear(home, r, s.height * 0.34);
      if (q && clearRun(s.npc.position, q, s.npc.position.y, 1)) walkTo(q, false);
    };
    switch (L.does) {
      case 'idle': case 'guard': case 'watch': case 'cheer': case 'shop':
        face(L.does === 'shop' ? L.target : home.clone().add(new THREE.Vector3(-Math.sin(L.yaw), 0, -Math.cos(L.yaw))));
        if (R() < 0.35) J.push(['act', 'O01', 0]);
        wait(3, 8);
        break;
      case 'pace': {                            // up and down a beat along the road, a look round at each end
        const reach = span(L.role.reach ?? L.v.reach, 14), sd = new THREE.Vector3(-L.out.z, 0, L.out.x);
        L.end = !L.end;
        // Shorten an obstructed beat, never walk through the neighbouring post.
        for (const scale of [1, 0.65, 0.35]) {
          const q = onGround(home.clone().addScaledVector(sd, (L.end ? reach : -reach) * scale), home.y);
          const p = s.npc.position;
          if (!q || Math.abs(p.y - q.y) > 6 || !clearRun(p, q, p.y, s.radius)) continue;
          const path = new THREE.Line3(p, q), point = new THREE.Vector3();
          if (placed.some(o => o !== s && o.life?.v === L.v &&
            path.closestPointToPoint(o.npc.position, true, point).distanceTo(o.npc.position) < s.radius + o.radius)) continue;
          walkTo(q);
          break;
        }
        face(home.clone().addScaledVector(L.out, -10));
        J.push(['act', 'O01', 0]);
        wait(...(L.role.pause ?? [1.5, 4]));
        break;
      }
      case 'ring': case 'stops': {               // round the place, stopping at each point
        const r = span(L.role.reach ?? L.v.reach, 8);
        L.ang = (L.ang ?? R() * 6.3) + (L.does === 'ring' ? 1.2 : 1 + R() * 3);
        const q = onGround(L.c.clone().add(new THREE.Vector3(Math.cos(L.ang) * r, 0, Math.sin(L.ang) * r)), L.c.y);
        if (q && clearRun(s.npc.position, q, s.npc.position.y, 1)) walkTo(q);
        if (L.does === 'stops') { J.push(['act', pick(L.role.at ?? ['P05', 'O01', 'S03']), 1.5]); }
        wait(...(L.role.pause ?? [1, 3]));
        break;
      }
      case 'graze': case 'wander':               // beasts: a few steps, then head down for a while
        roam(span(L.role.reach ?? L.v.reach, 10));
        if (s.fidget) J.push(['act', 'O01', 0]);
        wait(...(L.role.pause ?? [3, 8]));
        break;
      case 'sit':                                // resting: now and then up for a stretch, then down again
        if (!s.seated) { face(L.c); J.push(['sit']); }
        wait(8, 18);
        if (R() < 0.3) J.push(['up'], ['act', 'O01', 0], ['face', L.c], ['sit']);
        break;
      case 'cook': case 'pray': case 'craft': case 'fletch': {   // kneeling at the work, a look round, kneel again
        face(L.target);
        J.push(['act', 'P05', 0, { hold: true }], ['wait', 4 + R() * 6], ['act', 'P05', 0, { back: true, speed: 1.3 }]);
        if (R() < 0.5) J.push(['act', 'O01', 0]);
        wait(0.5, 2);
        break;
      }
      case 'mourn':
        face(L.c);
        J.push(['act', R() < 0.6 ? 'S02' : 'P05', 2 + R() * 3, R() < 0.5 ? { hold: true } : {}]);
        wait(1, 4);
        break;
      case 'hammer': case 'chop': case 'mine': case 'dig': {   // blow after blow at the work, then a breather
        face(L.target);
        const codes = STRIKE[L.does], blows = 3 + Math.floor(R() * 4);
        for (let b = 0; b < blows; b++) {
          J.push(['act', pick(codes), 0.15]);
          if (L.does === 'hammer') J.push(['call', () => sparks.burst(L.target.clone().setY(L.target.y + (L.role.anvil ?? 4.6)), 14)]);
        }
        J.push(['act', 'O01', 0]);
        wait(0.5, 2.5);
        break;
      }
      case 'haul': {                             // from the wagon to the pile and back, stooping at each
        const a = L.target, b = L.home;
        const to = s.npc.position.distanceTo(a) > s.npc.position.distanceTo(b) ? a : b;
        const q = onGround(to.clone().addScaledVector(L.out, to === a ? 3 : 0), L.c.y) ?? to;
        if (clearRun(s.npc.position, q, s.npc.position.y, 1)) walkTo(q);
        face(to === a ? a : L.c);
        J.push(['act', 'P05', 1.2]);
        wait(0.3, 1.2);
        break;
      }
      case 'chant': case 'cast':                 // casting, one spell after another
        face(L.role.place === 'prop' ? L.target : L.c);
        J.push(['act', pick(['T04', 'T05', 'T06']), 0.4]);
        if (R() < 0.3) J.push(['call', () => spells.push({ kind: pick(L.role.fx ?? ['buff', 'clarity']), from: s, to: s, on: true })]);
        wait(0.2, 1.5);
        break;
      case 'play':                               // a bard: the lute or the flute, a song at a time
        face(L.target ?? L.c);
        J.push(['act', L.role.instrument ?? 'T02', 6 + R() * 6, { loop: true }]);
        J.push(['act', 'S01', 0]);
        wait(1, 3);
        break;
      case 'shoot': {                            // archery at a target (a hay bale, an orc's banner)
        face(L.target);
        for (let b = 0; b < 2 + Math.floor(R() * 3); b++) J.push(['act', 'C09', 0.6]);
        wait(1, 3);
        break;
      }
      case 'fish': {                             // a line cast out over the water, a long wait, now and then a bite
        face(L.home.clone().addScaledVector(L.out, 20));
        J.push(['act', 'T04', 0.8], ['wait', 5 + R() * 8]);
        if (R() < 0.4) J.push(['act', 'C04', 0.4], ['act', R() < 0.5 ? 'S01' : 'O01', 0]);   // a catch (or not)
        break;
      }
      case 'fear': {                             // feared: a dash anywhere, a crouch, a look round, again
        const q = spotNear(home, span(L.role.reach, 14));
        if (q && clearRun(s.npc.position, q, s.npc.position.y, 1)) walkTo(q, true);
        J.push(['act', 'L08', 1.5 + R() * 2.5, { hold: true }]);
        if (R() < 0.5) J.push(['act', 'O01', 0]);
        break;
      }
      case 'swap': {                             // the Plane of Mischief: off to someone else's spot, for no reason
        const others = L.mates.filter((o) => o !== s);
        const o = pick(others);
        if (o && clearRun(s.npc.position, o.life.home, s.npc.position.y, 1)) {
          const to = o.life.home.clone();
          o.life.home = L.home; L.home = to;
          walkTo(to, R() < 0.5);
        }
        J.push(['act', pick(['S01', 'S03', 'O01']), 0]);
        face(L.c);
        if (L.role.sits && s.sit) J.push(['sit'], ['wait', 3 + R() * 5], ['up']);
        else wait(2, 6);
        break;
      }
      default: wait(2, 5);
    }
  }

  // --- reactions: a cheap check of the karts nearby (distance, and whether it is coming this way)
  const toKart = new THREE.Vector3();
  function nearestKart(s, karts, R2) {
    let best = null, bd = R2;
    for (const k of karts) {
      const d = k.pos.distanceToSquared(s.npc.position);
      if (d < bd) { bd = d; best = k; }
    }
    return best ? { k: best, d: Math.sqrt(bd) } : null;
  }
  function react(s, karts) {
    const L = s.life, kind = L.react;
    if (kind === 'none' || kind === 'watch' || s.dead) return;
    const n = nearestKart(s, karts, (kind === 'fist' || kind === 'flinch' ? 26 : 46) ** 2);
    if (!n) return;
    const coming = toKart.copy(s.npc.position).sub(n.k.pos).dot(n.k.forward()) > 0;
    if (!coming && n.d > 16) return;
    L.cool = 4 + R() * 5;
    const at = n.k.pos.clone(), J = [];
    if (s.seated) J.push(['up']);
    const away = s.npc.position.clone().sub(at).setY(0).normalize();
    switch (kind) {
      case 'cheer': J.push(['face', at], ['cheer']); break;
      case 'wave': J.push(['face', at], ['act', 'S03', 0]); break;
      case 'fist': J.push(['face', at], ['act', 'S04', 0], ['act', 'S04', 0]); break;   // a fist shaken at the kart
      case 'flinch': J.push(['act', pick(['D01', 'D02']), 0], ['face', at]); break;
      case 'cower': J.push(['act', 'L08', 2 + R() * 2, { hold: true }], ['act', 'O01', 0]); break;
      case 'snarl': J.push(['face', at], ['act', s.attack[0] ? s.attack[0].getClip().name : 'C01', 0]); break;
      case 'flee': {                                   // a few bounds away from the road, then back to grazing
        const q = onGround(s.npc.position.clone().addScaledVector(away, 10 + R() * 6), s.npc.position.y);
        if (q && clearRun(s.npc.position, q, s.npc.position.y, 1)) J.push(['go', q, true]);
        break;
      }
      default: return;
    }
    s.jobs = J;
    s.go = null;
    s.busy = 0;
    s.reacting = true;
    J.push(['call', () => { s.reacting = false; }]);
    if (L.does === 'sit' || L.does === 'cook' || L.does === 'pray') J.push(['face', L.c]);
  }
  // the head follows the nearest kart going by (turned no further than a neck allows); the body
  // turns with it when it passes behind
  function watch(s, karts, dt) {
    const L = s.life;
    let want = 0;
    if (L.look && s.tier === 0) {
      const n = nearestKart(s, karts, 70 * 70);
      if (n) {
        const d = toKart.copy(n.k.pos).sub(s.npc.position).setY(0);
        let a = Math.atan2(-d.x, -d.z) - s.npc.rotation.y;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        want = THREE.MathUtils.clamp(a, -1.1, 1.1);
        if (Math.abs(a) > 1.3 && !s.go && !s.seated && L.react === 'watch' && !s.reacting) turnTo(s, Math.atan2(-d.x, -d.z), dt, 2);
      }
    }
    s.look += (want - s.look) * Math.min(1, dt * 5);
  }

  // --- one actor's step (from npcs.js update): true when it moved on its own this step
  function step(s, dt, karts) {
    const L = s.life;
    if (L.move) {                                      // circling overhead
      L.ang += L.w * dt;
      L.bob = (L.bob ?? R() * 6) + dt;
      const x = L.c.x + Math.cos(L.ang) * L.R, z = L.c.z + Math.sin(L.ang) * L.R;
      s.npc.position.set(x, L.c.y + L.alt + Math.sin(L.bob * 0.8) * 2, z);
      s.npc.rotation.y = faceYaw(new THREE.Vector3(-Math.sin(L.ang), 0, Math.cos(L.ang)).multiplyScalar(Math.sign(L.w)));
      s.npc.rotation.z = -Math.sign(L.w) * Math.min(0.24, L.w ** 2 * L.R / 40);
      return true;
    }
    if (L.chase) return true;                          // its group moves it (chase)
    watch(s, karts, dt);
    if ((L.cool -= dt) <= 0 && !s.reacting && s.tier < 2) react(s, karts);
    if (!L.ruled && !s.reacting && !s.go && !(s.busy > 0) && !s.jobs.length) plan(s);
    return false;
  }

  // --- the groups' controllers: sparring rounds, chases, haggling, the ritual's surges
  function group(v, members, c, out, side) {
    const spar = members.filter((s) => s.life.does === 'spar');
    for (let k = 0; k + 1 < spar.length; k += 2) {                 // sparring pairs: round after round
      const [a, b] = [spar[k], spar[k + 1]];
      const mid = a.life.home.clone().lerp(b.life.home, 0.5);
      const P = { kind: 'duel', a, b, mid, t: R() * 3, phase: 'pause' };
      a.life.ruled = b.life.ruled = true;
      groups.push(P);
    }
    const runners = members.filter((s) => s.life.does === 'chase');
    if (runners.length) {                                            // a chase round a loop near the place
      const r = v.reach ?? 9, pts = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2, wob = 1 + 0.18 * Math.sin(a * 3 + c.x);
        const q = onGround(c.clone().add(new THREE.Vector3(Math.cos(a) * r * wob, 0, Math.sin(a) * r * wob * 0.75)), c.y);
        pts.push(q ?? null);
      }
      if (pts.every((p, i) => p && pts[(i + 1) % pts.length] && clearRun(p, pts[(i + 1) % pts.length], p.y, 1))) {
        pts.push(pts[0].clone());
        const cum = [0];
        for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
        const G = { kind: 'chase', lane: { pts, cum, len: cum.at(-1) }, runners, u: R() * cum.at(-1), dir: 1, speed: v.speed ?? 15, gap: 9, hold: 0 };
        for (const s of runners) {
          s.life.chase = true;
          const clip = s.run || s.walk;
          s.life.pace = THREE.MathUtils.clamp(G.speed / (clip === s.run ? s.runSpeed : s.walkSpeed), 0.5, 2.5);
          setAct(s, clip, { fade: 0, speed: s.life.pace });
        }
        groups.push(G);
      } else for (const s of runners) s.life.does = 'wander';       // no clear loop: they just mill about
    }
    const merchant = members.find((s) => s.life.does === 'trade');
    if (merchant) {
      const shoppers = members.filter((s) => s.life.does === 'shop');
      groups.push({ kind: 'trade', merchant, shoppers, t: 2 + R() * 3, cur: null });
      for (const s of shoppers) s.life.ruled = true;
      merchant.life.ruled = true;
    }
    const chanters = members.filter((s) => s.life.does === 'chant' && s.life.role.place !== 'prop');
    if (chanters.length >= 3) groups.push({ kind: 'ritual', chanters, c, t: v.intro ? 4.4 : 6 + R() * 6, fx: v.fx ?? 'lightning' });
    const swappers = members.filter((s) => s.life.does === 'swap');
    for (const s of swappers) s.life.mates = swappers;
  }
  function update(dt, karts) {
    for (const a of animated) {                         // the campfires' flames: EverQuest's frames
      a.t += dt;
      a.mat.map = a.frames[Math.floor(a.t / a.sleep) % a.frames.length];
    }
    sparks.update(dt);
    for (const G of groups) {
      if (G.kind === 'duel') {
        // a round: squared up, blows traded; one goes down (or kneels: yields), the other cheers;
        // a breather, then again - the winner and the length different every time
        const { a, b } = G;
        if (a.reacting || b.reacting) continue;
        G.t -= dt;
        if (G.phase === 'pause' && G.t <= 0) {
          G.phase = 'fight'; G.t = 5 + R() * 6;
          a.jobs = [['face', b.npc.position]]; b.jobs = [['face', a.npc.position]];
          a.fighting = b; b.fighting = a; a.swing = R(); b.swing = 1 + R();
        } else if (G.phase === 'fight' && G.t <= 0) {
          const [w, l] = R() < 0.5 ? [a, b] : [b, a];
          a.fighting = b.fighting = null;
          const fall = R() < 0.55 && l.die;
          l.jobs = fall ? [['act', 'D05', 1.6, { hold: true }], ['rise'], ['idle']] : [['act', 'P05', 1.4], ['idle']];
          w.jobs = [['wait', 0.6], ['cheer'], ['idle']];
          if (R() < 0.4) w.jobs.push(['act', 'S03', 0]);
          G.phase = 'pause'; G.t = 4 + R() * 5;
        } else if (G.phase === 'pause') {
          for (const s of [a, b]) if (!s.go && !(s.busy > 0) && !s.jobs.length && s.npc.position.distanceTo(s.life.home) > 0.5) s.jobs.push(['go', s.life.home, false]);
        }
      } else if (G.kind === 'chase') {
        // round and round: the chaser closes in, catches up - a scuffle - and the runner breaks away;
        // now and then they turn about and the chased becomes the chaser
        const L = G.lane, [lead, ...rest] = G.runners;
        if (G.hold > 0) {
          G.hold -= dt;
          if (G.hold <= 0) {
            for (const s of G.runners) setAct(s, s.run || s.walk, { fade: 0.2, speed: s.life.pace });
            if (rest.length === 1 && R() < 0.3) {
              // The former pursuer takes the lead from exactly where it stopped.
              G.u -= G.dir * G.gap;
              G.dir = -G.dir;
              G.runners.reverse();
            }
          }
          continue;
        }
        G.u = (G.u + G.dir * G.speed * dt + L.len) % L.len;
        if (G.escape) {
          G.gap = Math.min(G.escape, G.gap + 4 * dt);
          if (G.gap >= G.escape) G.escape = 0;
        } else if (rest.length) G.gap -= dt * 0.7;
        if (rest.length && G.gap < 2.5) {                // caught: a scuffle
          G.hold = 1.8 + R();
          G.escape = 8 + R() * 4;
          for (const s of rest) setAct(s, s.attack[0] || s.idle, { fade: 0.15 });
          setAct(lead, lead.clip('D01') || lead.idle, { fade: 0.15 });
          continue;
        }
        if (!rest.length && R() < dt * 0.05) {            // on its own: a stop to cheer, for no reason
          G.hold = 1.6;
          setAct(lead, lead.cheer || lead.idle, { fade: 0.2 });
          continue;
        }
        G.runners.forEach((s, k) => {
          const d = (((G.u - G.dir * (k ? G.gap + (k - 1) * 3.5 : 0)) % L.len) + L.len) % L.len;
          const { p, fwd } = laneAt(L, d);
          s.npc.position.copy(p);
          turnTo(s, faceYaw(fwd.multiplyScalar(G.dir)), dt, 11);
        });
      } else if (G.kind === 'trade') {
        // a customer at a time: up to the stall, a look at the goods, haggling (a wave, a rude gesture
        // back, again ...), a deal (a cheer) or not (off in a huff), and away to wait for the next
        const M = G.merchant;
        if (M.reacting) continue;
        G.t -= dt;
        if (!G.cur && G.t <= 0 && G.shoppers.length) {
          const s = pick(G.shoppers), stall = M.npc.position.clone().addScaledVector(M.life.out, -2.6);
          const at = onGround(stall.clone(), stall.y) ?? stall;
          G.cur = s;
          s.jobs = [['go', at, false], ['face', M.npc.position], ['act', 'P05', 1.5], ['act', 'O01', 0]];
          const deal = R() < 0.6, rounds = 1 + Math.floor(R() * 3), back = s.life.home.clone();
          M.jobs = [['face', at], ['wait', 3.5]];
          for (let k = 0; k < rounds; k++) { M.jobs.push(['act', 'S03', 0]); s.jobs.push(['wait', 0.8], ['act', pick(['S04', 'O01']), 0]); }
          s.jobs.push(deal ? ['cheer'] : ['act', 'S04', 0], ['call', () => { G.cur = null; G.t = 2 + R() * 4; }], ['go', back, false]);
          if (deal) M.jobs.push(['act', 'P05', 1], ['act', 'S01', 0]);
        }
      } else if (G.kind === 'ritual') {
        // A surge as the pack approaches, once per pass. Let the spell finish
        // before triggering another one, even if the field is strung out.
        const close = karts.some((k) => k.pos.distanceToSquared(G.c) < 125 ** 2);
        if (close && !G.close && G.t < 7) G.t = 0;
        G.close = close;
        G.t -= dt;
        if (G.t <= 0) {
          G.t = 7 + R() * 7;
          const hub = { npc: { position: G.c }, height: 3 };
          for (const s of G.chanters) if (!s.reacting) { s.jobs = [['face', G.c], ['act', 'T06', 0.6]]; s.busy = 0; }
          spells.push({ kind: G.fx, from: G.chanters[0], to: hub });
        }
      }
    }
  }
  return { step, update, count: groups.length };
}

// sparks off an anvil: a small pool of hot points, thrown up and falling
function makeSparks(scene) {
  const N = 160, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffb050, size: 0.35, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false }));
  pts.frustumCulled = false;
  scene.add(pts);
  pos.fill(-1e5);
  let next = 0;
  return {
    burst(at, n) {
      for (let k = 0; k < n; k++) {
        const i = next++ % N;
        pos.set([at.x, at.y, at.z], i * 3);
        const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 5;
        vel.set([Math.cos(a) * sp, 4 + Math.random() * 6, Math.sin(a) * sp], i * 3);
        life[i] = 0.35 + Math.random() * 0.35;
      }
    },
    update(dt) {
      let any = false;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        any = true;
        life[i] -= dt;
        if (life[i] <= 0) { pos[i * 3 + 1] = -1e5; continue; }
        vel[i * 3 + 1] -= 30 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      if (any || this.was) geo.attributes.position.needsUpdate = true;
      this.was = any;
    },
  };
}

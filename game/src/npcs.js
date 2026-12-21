// EverQuest life beside the track. Everything is the zone's own skinned models playing
// their own EQ animations (stand P01, fidget O01, sit P02, kneel P05, walk L01 / run L02, attacks
// C01 / C02, dying D05, cheer S01 / wave S03), doing what EverQuest's players and monsters do:
//   - creatures along the road, patrolling, wandering, snarling at a kart that comes too close
//   - camps: parties resting, pulling the zone's monsters, killing them, looting, resting again
//   - players running through the zone (and the odd train of monsters behind them)
//   - crowds cheering and waving the karts by; raids, kiters, the zone's named NPCs
//   - dragons that breathe fire at passing karts
// Scenery only - karts pass through.
import { LENS } from './camera.js';
import { attach } from './equipment.js';
import { laneAt, trainAt } from './procession.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addLight, cast } from './world.js';
import { pointAnchor } from './eqfx.js';
import { forgetProps, placeLife } from './life.js';
import { Loadouts, levelOf, wearer } from './loadout.js';
import WARDROBE from './wardrobe.json';

const loader = new GLTFLoader();
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const cache = {};

// how tall each race stands (a human is 6): an ogre towers over a gnome
const RACE_H = { OGM: 9, OGF: 8.6, TRM: 8.4, TRF: 8, BAM: 7, BAF: 6.6, ERM: 6.2, ERF: 6, HUM: 6, HUF: 5.8, HIM: 6, HIF: 5.8,
  HAM: 5.8, HAF: 5.6, ELM: 5.4, ELF: 5.2, DAM: 5.6, DAF: 5.4, DWM: 4, DWF: 3.9, HOM: 3.5, HOF: 3.4, GNM: 3.1, GNF: 3 };
// EQ's animation codes for each way of fighting (loadout.js styles; a monster uses whichever attacks
// it has): C02 a stab, C03 / C04 both hands, C05 a one-handed swing, C06 the other hand, C07 the
// shield, C08 fists, C09 a bow drawn, C11 / T07-T09 a monk's kicks and punches, T04-T06 casting
const STYLE_CLIPS = {
  melee: ['C05', 'C07'], dual: ['C05', 'C06'], pierce: ['C02'], spear: ['C02', 'C04'], two: ['C03', 'C04'], staff: ['C04', 'C03'],
  caster: ['T04', 'T05', 'T06'], bow: ['C09'], monk: ['C08', 'T08', 'T09', 'C11'],
  monster: ['C02', 'C05', 'C10', 'C01', 'C03', 'C04', 'C08', 'C11'],
};
const itemCache = {};
function loadItem(name) {
  itemCache[name] ??= loader.loadAsync(`items/${name}.glb`).then((gltf) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      // (EverQuest's items carry no normals: without them the lighting came out black - every
      // weapon and shield beside the track was a black silhouette)
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
      const m = o.material;
      o.material = new THREE.MeshLambertMaterial({ map: m.map, alphaTest: m.alphaTest, side: THREE.DoubleSide });
      if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
    });
    return gltf.scene;
  }).catch(() => null);
  return itemCache[name];
}

// the models and items loaded so far let go: the next track brings its own people
export function forgetNpcs() {
  for (const c of [cache, itemCache]) for (const k of Object.keys(c)) delete c[k];
  forgetProps();
}

function loadModel(file) {
  cache[file] ??= loader.loadAsync(`npcs/${file}.glb`).then((gltf) => {
    const root = gltf.scene;
    let height = 1;
    root.traverse((o) => {
      if (o.userData?.height) height = o.userData.height;
      if (!o.isMesh) return;
      const m = o.material;
      // (a wisp is light: its texture fades to black, which EverQuest adds to the picture as nothing)
      o.material = /^wilhe/i.test(m.name) ? addLight(new THREE.MeshBasicMaterial({ map: m.map, alphaTest: 0.01, side: THREE.DoubleSide }))
        : new THREE.MeshLambertMaterial({ map: m.map, alphaTest: m.alphaTest, side: THREE.DoubleSide });
      if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
      o.frustumCulled = false;                       // skinned bounds do not follow the animation
    });
    atlas(root, file);
    return { root, height, clips: gltf.animations, file };
  }).catch(() => null);
  return cache[file];
}

// One draw for a whole character. EverQuest splits a character into a piece per texture (13 on
// average, up to 24): each piece was a draw of its own, and a crowd of them is most of a frame's
// draws. The pieces are merged into one mesh over one texture - the model's textures packed side
// by side - and the shader wraps each piece's texture coordinates inside its own tile (EverQuest's
// coordinates run past 0..1: its textures repeat), sampling with the unwrapped coordinates'
// gradients so there are no seams; each tile is padded with its own wrapped edge.
const ATLAS_PAD = 2;
function atlas(root, file) {
  const parts = [];
  root.traverse((o) => { if (o.isSkinnedMesh) parts.push(o); });
  if (parts.length < 2) return;
  const sk = parts[0].skeleton, bind = parts[0].bindMatrix;
  const same = parts.every((p) => p.parent === parts[0].parent && p.bindMatrix.equals(bind) && p.skeleton.bones.every((b, i) => b === sk.bones[i])
    && p.material.map?.image && p.geometry.attributes.uv && p.geometry.attributes.skinIndex);
  if (!same) return;
  // shelf-pack the textures (padded), tallest first, trying each power-of-two width: the smallest
  // sheet wins (its height only as tall as the shelves need)
  const imgs = parts.map((p) => p.material.map.image);
  const order = imgs.map((im, k) => k).sort((a, b) => imgs[b].height - imgs[a].height);
  let best = null;
  for (let W0 = 128; W0 <= 4096; W0 *= 2) {
    if (imgs.some((im) => im.width + 2 * ATLAS_PAD > W0)) continue;
    const at = [];
    let x = 0, y = 0, row = 0;
    for (const k of order) {
      const w = imgs[k].width + 2 * ATLAS_PAD, h = imgs[k].height + 2 * ATLAS_PAD;
      if (x + w > W0) { x = 0; y += row; row = 0; }
      at[k] = [x, y];
      x += w; row = Math.max(row, h);
    }
    const H0 = Math.ceil((y + row) / 4) * 4;
    if (H0 <= 4096 && (!best || W0 * H0 < best.W * best.H)) best = { W: W0, H: H0, rects: at };
  }
  if (!best) return;
  const { W, H, rects } = best;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });   // (kept in memory, not on the GPU: drawn once, uploaded once)
  parts.forEach((p, k) => {
    const im = imgs[k], [px, py] = rects[k], w = im.width, h = im.height, x0 = px + ATLAS_PAD, y0 = py + ATLAS_PAD;
    g.save();
    g.beginPath(); g.rect(px, py, w + 2 * ATLAS_PAD, h + 2 * ATLAS_PAD); g.clip();
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) g.drawImage(im, x0 + dx, y0 + dy, w, h);   // the edge, wrapped
    g.restore();
  });
  // its pixels uploaded straight from memory (a canvas goes through another copy on the GPU)
  const tex = new THREE.DataTexture(new Uint8Array(g.getImageData(0, 0, W, H).data.buffer), W, H, THREE.RGBAFormat);
  cv.width = cv.height = 1;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;                                   // (glTF's texture coordinates)
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const geos = parts.map((p, k) => {
    const geo = p.geometry.clone(), n = geo.attributes.position.count, [px, py] = rects[k];
    const r = [(px + ATLAS_PAD) / W, (py + ATLAS_PAD) / H, imgs[k].width / W, imgs[k].height / H];
    geo.setAttribute('atlas', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => r[i % 4]), 4));
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'atlas'].includes(name)) geo.deleteAttribute(name);
    return geo;
  });
  const merged = mergeGeometries(geos, false);
  if (!merged) return;
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: Math.max(...parts.map((p) => p.material.alphaTest || 0)) || 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nattribute vec4 atlas;\nvarying vec4 vAtlas;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtlas = atlas;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <uv_pars_fragment>', '#include <uv_pars_fragment>\nvarying vec4 vAtlas;')
      .replace('#include <map_fragment>', `vec2 auv = vAtlas.xy + fract( vMapUv ) * vAtlas.zw;
        diffuseColor *= textureGrad( map, auv, dFdx( vMapUv ) * vAtlas.zw, dFdy( vMapUv ) * vAtlas.zw );`);
  };
  mat.customProgramCacheKey = () => 'eq-atlas';
  const one = new THREE.SkinnedMesh(merged, mat);
  one.name = `${file}_atlas`;
  one.frustumCulled = false;
  one.bind(sk, bind);
  parts[0].parent.add(one);
  for (const p of parts) { p.parent.remove(p); p.geometry.dispose(); p.material.map?.dispose(); p.material.dispose(); }
}

// EverQuest splits a character into a mesh per texture, and the clone gives each its own copy of
// the skeleton: every copy is updated every frame it is drawn (Skeleton.update, the cost of a crowd
// on the CPU). The meshes of one character bind the same bones with the same bind pose: one
// skeleton for all of them.
function shareSkeleton(meshes) {
  const sk = meshes.filter((m) => m.isSkinnedMesh);
  if (sk.length < 2) return;
  const a = sk[0].skeleton;
  for (const m of sk.slice(1)) {
    const b = m.skeleton;
    if (b === a || b.bones.length !== a.bones.length || b.bones.some((x, i) => x !== a.bones[i])) continue;
    if (b.boneInverses.some((x, i) => !x.equals(a.boneInverses[i]))) continue;
    m.skeleton = a;
  }
}
const ground = (collider, p, from = 30) => {
  const hit = cast(collider, p.clone().add(new THREE.Vector3(0, from, 0)), DOWN, from + 90);
  return hit ? hit.point.y : null;
};
const faceYaw = (dir) => Math.atan2(-dir.x, -dir.z);       // models face -z
const turnTo = (s, want, dt, rate = 6) => {                 // turn towards a heading, eased
  const dy = Math.atan2(Math.sin(want - s.npc.rotation.y), Math.cos(want - s.npc.rotation.y));
  s.npc.rotation.y += dy * Math.min(1, dt * rate);
};
// play one of an actor's clips in place of the one it is playing (a short crossfade): `once` plays
// it through once, `hold` keeps its last frame (seated, kneeling, lying dead), `back` plays it
// backwards from its end (getting up: the sit-down clip in reverse). Returns the clip's length.
function setAct(s, a, { fade = 0.3, once = false, hold = false, speed = 1, back = false } = {}) {
  if (!a) return 0;
  if (a === s.cur && !s.oneShot && !once && !back) { a.timeScale = speed; return a.getClip().duration / speed; }
  a.reset();
  a.setLoop(once || back ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  a.clampWhenFinished = true;                       // (a clip that ran out would leave the bare bind pose)
  a.timeScale = back ? -speed : speed;
  s.oneShot = once && !hold;                        // over: back to standing
  if (back) a.time = a.getClip().duration;
  a.play();
  if (s.cur && s.cur !== a) s.cur.crossFadeTo(a, fade, false);
  s.cur = a;
  return a.getClip().duration / speed;
}

// rnd: where, who and with what (rng.js): the same seed, the same people
export async function placeNpcs(scene, track, { collider, liquid }, zoneFile, rnd) {
  const zone = zoneFile.replace('.glb', '');
  const placed = [];
  const fights = [];
  let feature = null;
  const data = track.data;
  const tooClose = (p, r) => placed.some((s) => s.npc.position.distanceTo(p) < r + s.radius + 6);
  // what the camera sees this frame (update): inside its view and nearer than the fog's far edge
  // (past it everything is the fog's colour). Things beside the track appear, vanish, respawn or
  // reset only where it does not: nothing pops in or out in front of the lens.
  // With several players: what any of their cameras sees.
  const views = [], ball = new THREE.Sphere(), viewProj = new THREE.Matrix4();
  let far = 1100;
  function look(cameras) {
    far = scene.fog ? scene.fog.far : cameras[0].far;        // past the fog's far edge all is the fog's colour
    views.length = cameras.length;
    cameras.forEach((c, i) => {
      // this frame's view: the camera was just moved and turned (lookAt), but its matrices are
      // brought up to date only when the scene is drawn - culling by them used the last frame's
      // view, so on a cut of the intro (and at the edges of any quick turn) NPCs in the new view
      // were left hidden for a frame and popped in
      c.updateMatrixWorld();
      const v = (views[i] ??= { frustum: new THREE.Frustum(), eye: new THREE.Vector3() });
      v.frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      v.eye.copy(c.position);
    });
  }
  const inSight = (b) => views.some((v) => b.center.distanceToSquared(v.eye) < (far + b.radius) ** 2 && v.frustum.intersectsSphere(b));
  const eyeDist2 = (p) => views.reduce((d, v) => Math.min(d, p.distanceToSquared(v.eye)), Infinity);
  function seen(p, r = 6) {
    if (!views.length) return true;
    ball.center.copy(p); ball.center.y += r * 0.5; ball.radius = r + 4;
    return inSight(ball);
  }
  const named = [];                                  // named NPCs (Hoshkar, Phara Dar ...): the intro can show them

  // EverQuest's held items, loaded once, and who carries which
  const loadouts = new Loadouts(WARDROBE, { level: levelOf(data.people), rnd });
  const items = {};
  await Promise.all(loadouts.items().map(async (name) => { items[name] = await loadItem(name); }));

  function spawn(model, height, pos, yaw, opts = {}) {
    let gear = null;
    if (wearer(model.file)) {
      const choices = model.choices ?? [model];
      const outfit = loadouts.dress(choices.map((m) => m.file), pos, opts);
      model = choices.find((m) => m.file === outfit.file);
      gear = outfit.gear;
    }
    const npc = cloneSkinned(model.root);
    if (gear) {                                        // weapons in hand, shield on the arm
      for (const [hand, name] of [['R', gear.main], ['L', gear.off], ['S', gear.shield]]) {
        if (name && (!items[name] || !attach(npc, hand, items[name].clone(), WARDROBE.turn[name], WARDROBE.yaw[name]))) {
          console.warn(`${model.file}: missing ${hand} attachment or item ${name}`);
        }
      }
    }
    npc.scale.setScalar(height / model.height);
    npc.position.copy(pos);
    npc.rotation.y = yaw;
    scene.add(npc);
    const mixer = new THREE.AnimationMixer(npc);
    const clip = (name) => model.clips.find((c) => c.name === name);
    const act = (name) => (clip(name) ? mixer.clipAction(clip(name)) : null);
    const style = opts.style || gear?.style || (model.file.startsWith('pc_') ? 'melee' : 'monster');
    let codes = STYLE_CLIPS[style];
    if (gear) {
      const primary = gear.main in WARDROBE.one.pierce ? 'C02' : 'C05';
      if (style === 'melee') codes = gear.shield ? [primary, 'C07'] : [primary];
      if (style === 'dual') codes = [primary, 'C06'];
      if (style === 'two') codes = [gear.main in WARDROBE.two.blunt ? 'C04' : 'C03'];
      if (style === 'staff') codes = ['C04'];
    }
    const attack = codes.map(act).filter(Boolean);
    if (style === 'monster' && attack.length > 2) attack.length = 2;
    // a player character's own: sitting to rest, kneeling, cheering, waving (a monster's P02 / S01
    // are other things)
    const pc = model.file.startsWith('pc_');
    const s = { equipment: gear, file: model.file, height, radius: height * 0.45, npc, mixer, idle: act('P01') || act('O01') || act('P03'), fidget: act('O01'),
      walk: act('L01') || act('L02'), run: act('L02') || act('L01'), swimClip: act('L09'), attack, breathClip: act('T06'), style,
      die: act('D05'), sit: pc ? act('P02') : null, kneel: pc ? act('P05') : null, cheer: pc ? act('S01') : null,
      mourn: pc ? act('S02') : null, wave: pc ? act('S03') : null, cast: ['T05', 'T04', 'T06'].map(act).find(Boolean) || null,
      next: 3 + rnd() * 6, ...opts };
    // EQ's walk and run cycles cover about this much ground per second at this size
    s.walkSpeed = height * (act('L01') ? 1.4 : 3.2);
    s.runSpeed = height * 3.2;
    if (s.idle) { s.idle.play(); s.idle.time = rnd() * s.idle.getClip().duration; s.idle.timeScale = 0.9 + rnd() * 0.2; s.cur = s.idle; }
    s.clip = act;                                      // any of its EQ clips by code (life.js: 'C09', 'S04' ...)
    s.meshes = [];                                     // (drawn only when the camera can see it: update)
    npc.traverse((o) => { if (o.isMesh) s.meshes.push(o); });
    shareSkeleton(s.meshes);
    npc.traverse((o) => { if (!s.head && o.isBone && /HE_TRACK$/.test(o.name)) s.head = o; });
    s.shown = true;
    placed.push(s);
    return s;
  }

  // on the road (its real width on each side, its kerbs and walls, and a margin): nothing that
  // lives beside the track stands or walks there. Path points hashed on a 32-unit grid.
  const ROAD_CELL = 32, roadHash = new Map();
  for (let j = 0; j < track.n; j++) {
    const k = `${Math.floor(track.path[j].x / ROAD_CELL)},${Math.floor(track.path[j].z / ROAD_CELL)}`;
    if (!roadHash.has(k)) roadHash.set(k, []);
    roadHash.get(k).push(j);
  }
  const roadEdge = (j, sg) => (sg > 0 ? (track.roadWR?.[j] ?? track.width) : (track.roadWL?.[j] ?? track.width));
  const onRoadAt = (x, z, y, margin = 6) => {
    const cx = Math.floor(x / ROAD_CELL), cz = Math.floor(z / ROAD_CELL);
    const reach = Math.ceil((46 + margin + 8) / ROAD_CELL);
    for (let a = cx - reach; a <= cx + reach; a++) {
      for (let b = cz - reach; b <= cz + reach; b++) {
        for (const j of roadHash.get(`${a},${b}`) || []) {
          const q = track.path[j];
          if (Math.abs(q.y - y) > 20) continue;
          const t = track.tangent(j);
          const d = (x - q.x) * -t.z + (z - q.z) * t.x;               // across: + right
          const along = Math.abs((x - q.x) * t.x + (z - q.z) * t.z);
          if (along < 6 && d < roadEdge(j, 1) + 4 + margin && d > -(roadEdge(j, -1) + 4 + margin)) return true;
        }
      }
    }
    return false;
  };

  // under water or lava at (x, z), on the floor at y: its surface is over it with no floor between
  const wet = (x, y, z) => {
    const from = new THREE.Vector3(x, y + 0.4, z), top = liquid && cast(liquid, from, UP, 400);
    return !!top && !cast(collider, from, UP, top.distance);
  };

  // how much of something H tall, standing at y and `d` across from the middle of the road at path
  // point i, shows over the wall beside the road to a racer's camera (0 hidden .. 1 all of it)
  const overWall = (i, sg, d, y, H) => {
    const wall = track.wallTop?.(i, sg);
    if (!wall || wall[0] >= d) return 1;
    const eye = track.path[i].y + LENS.up, low = eye - ((eye - wall[1]) * d) / wall[0];   // the lowest seen at d: from the camera over the wall's top
    return THREE.MathUtils.clamp((y + H - low) / H, 0, 1);
  };

  // a free spot beside the road at path point i, `dist` beyond the road's edge on that side, where a
  // racer coming up the road sees it (not through a doorway, inside a house):
  // { spot, room, out (unit vector away from the road), tan }
  // `clear`: how much of it must show over the wall; `even`: the ground round it level enough to set
  // a scene on; `water`: at the water's edge, `out` towards the water; `view`: in view this long (s)
  const EYE = new THREE.Vector3(0, LENS.up, 0);
  const LOW = 4;                                         // what must show over the wall: someone sitting, a goblin, a crocodile
  function beside(i, dist, radius, height, only = 0, { clear = 0, even = false, water = false, view = 0 } = {}) {
    const p = track.path[i];
    const tan = track.tangent(i);
    const side = new THREE.Vector3(-tan.z, 0, tan.x);
    const o = p.clone().add(new THREE.Vector3(0, 6, 0));
    // (its floor is the one under it, not a storey above: down from the open air over the spot)
    const floorAt = (q) => {
      const over = cast(collider, q, UP, 30);
      return ground(collider, q, over ? Math.max(0, over.distance - 1) : 30);
    };
    let best = null;
    for (const sg of only ? [only] : [1, -1]) {
      const dir = side.clone().multiplyScalar(sg);
      const hit = cast(collider, o, dir, 400);
      const room = hit ? hit.distance : 400;
      let out = roadEdge(i, sg) + 4 + dist;                         // past the road's edge, its kerb and wall
      const wall = clear ? track.wallTop?.(i, sg) : null;             // ... far enough off to be seen over it, on level ground
      if (wall) out = Math.max(out, Math.min(90, (wall[0] * (LENS.up - LOW * (1 - clear))) / Math.max(0.5, p.y + LENS.up - wall[1])));
      if (water) {                                       // on to the last dry ground before the water
        out = null;
        for (let d = roadEdge(i, sg) + 8, dry = null; d < Math.min(room, 160); d += 2) {
          const q = o.clone().addScaledVector(dir, d), y = floorAt(q);
          if (y === null || Math.abs(y - p.y) > 25) break;
          if (wet(q.x, y, q.z)) { out = dry; break; }
          dry = d;
        }
        if (out === null) continue;
      } else if (room < out + radius) continue;
      const spot = o.clone().addScaledVector(dir, out);
      const fy = floorAt(spot);
      if (fy === null || Math.abs(fy - p.y) > 40 || wet(spot.x, fy, spot.z)) continue;
      const at = new THREE.Vector3(spot.x, fy, spot.z);
      if (clear && overWall(i, sg, out, fy, LOW) < clear - 0.05) continue;
      const from = track.path[track.idx(i - 10)].clone().add(EYE), look = at.clone().addScaledVector(UP, height * 0.65).sub(from), L = look.length();
      if (cast(collider, from, look.divideScalar(L), L - radius)) continue;
      if (clear >= 0.45 && hidden(at, i)) continue;
      if (cast(collider, at.clone().add(new THREE.Vector3(0, 1, 0)), UP, height * 1.05)) continue;
      if (onRoadAt(at.x, at.z, at.y, water ? 2 : radius + 2) || tooClose(at, radius)) continue;   // nor on another stretch
      if (even) {
        let flat = true;
        for (let k = 0; k < 6 && flat; k++) {
          const a = (k / 6) * Math.PI * 2, x = at.x + Math.cos(a) * radius * 0.8, z = at.z + Math.sin(a) * radius * 0.8;
          const y = ground(collider, new THREE.Vector3(x, fy + 6, z), 4);
          flat = y !== null && Math.abs(y - fy) < 1.5 + radius * 0.22 && !wet(x, y, z);
        }
        if (!flat && !water) continue;
      }
      const inView = view ? viewTime(at, i, height) : 0;
      if (inView < view) continue;
      const open = room > out + radius + 30;                        // room to spare: either side will do
      if (!best || (open && best.open ? rnd() < 0.5 : room > best.room)) best = { spot: at, room, out: dir, tan, open };
    }
    return best;
  }
  // a rise in the ground between the road and a spot beside path point i hides whoever sits there
  function hidden(at, i) {
    const low = at.clone(), eye = new THREE.Vector3(), to = new THREE.Vector3();
    low.y += LOW * 0.6;
    return [8, 14, 22].filter((back) => {
      to.copy(low).sub(eye.copy(track.path[track.idx(i - back)]).add(EYE));
      const L = to.length();
      return !cast(collider, eye, to.divideScalar(L), L - 1.5);
    }).length < 2;
  }
  // how long (seconds, at racing speed) a racer coming up the road has a spot beside path point i in view:
  // ahead of the kart, inside the fog, nothing in the way
  function viewTime(at, i, height) {
    const reach = Math.min(scene.fog.far * 0.75, 420), q = at.clone().addScaledVector(UP, height * 0.65), to = new THREE.Vector3(), eye = new THREE.Vector3();
    let t = 0, back = 0;
    for (let j = 4; back < reach && j < track.n && (!track.open || i - j >= 0); j += 4) {
      const p = track.path[track.idx(i - j)], step = p.distanceTo(track.path[track.idx(i - j + 4)]);
      back += step;
      const L = to.copy(q).sub(eye.copy(p).add(EYE)).length();
      if (L > reach) break;
      to.divideScalar(L);
      if (to.dot(track.tangent(track.idx(i - j))) > 0.6 && !cast(collider, eye, to, L - 0.5)) t += step / 90;
    }
    return t;
  }
  // Check the actual actor, not just the centre of its scene. One-time tests
  // during placement, not occlusion rays for every actor on every frame.
  function roadside(at, height, i) {
    if (i === undefined) {
      i = 0;
      for (let j = 1; j < track.n; j++) if (at.distanceToSquared(track.path[j]) < at.distanceToSquared(track.path[i])) i = j;
    }
    return viewTime(at, i, height) >= 0.4;
  }

  function flightClear(c, radius, alt, height) {
    const point = i => new THREE.Vector3(c.x + radius * Math.cos(i * Math.PI / 12), c.y + alt + 0.4 * height,
      c.z + radius * Math.sin(i * Math.PI / 12));
    let from = point(0);
    for (let i = 1; i <= 24; i++) {
      const to = point(i), dir = to.clone().sub(from);
      if (cast(collider, from, dir.normalize(), from.distanceTo(to)) ||
          cast(collider, from, DOWN, Math.min(alt, height * 0.45 + 2)) ||
          cast(collider, from, UP, height * 0.6)) return false;
      from = to;
    }
    return true;
  }

  // the place for a scene beside the road, part way round the lap (`along`, 0 .. 1), `dist` beyond the
  // road's edge and `radius` across: the nearest spot to there that a racer sees well - most of it
  // over the wall, on level ground, in view a good while - then with less asked of it (narrow halls,
  // steep hills), and further round the lap
  function scenePlace(along, dist, radius, height, only = 0, opts = {}) {
    const i0 = Math.floor((((along % 1) + 1) % 1) * track.n), short = Math.floor(Math.min(track.n * 0.04, 60));
    for (const [fit, [k, far, clear, even, view, reach]] of [
      [1, 1, 0.7, true, 2, short], [1, 1.6, 0.7, true, 2, short], [0.6, 1, 0.7, true, 2, short], [1, 1, 0.45, true, 1.4, 2 * short],
      [0.6, 1, 0.45, true, 1.4, 3 * short], [0.6, 1, 0.45, false, 1.4, 2 * short], [0.35, 1, 0.45, false, 1.4, 2 * short],
      [0.6, 1, 0.25, false, 1.4, 3 * short], [0.35, 1, 0.25, false, 1.2, 3 * short], [0.6, 1, 0, false, 1.2, 3 * short],
      [0.35, 1, 0, false, 0.8, 3 * short], [0.35, 1, 0, false, 0, 160]].entries()) {
      for (let t = 0; t <= reach; t += 4) {
        for (const i of t ? [i0 + t, i0 - t] : [i0]) {
          const b = beside(track.idx(i), dist * far * k + 3, radius * k, height * k, only, { clear, even, view, ...opts });
          if (b) return Object.assign(b, { fit, at: track.idx(i) / track.n });   // (fit: how much less than the best had to do)
        }
      }
    }
    return null;
  }

  // a beat along the road edge through `at` (both ways along `tan`, up to `reach`): the ground measured
  // once every 3 units, cut short at a drop, a wall or the road - walked without a ray a frame
  function beatAlong(at, tan, reach, radius) {
    const side = (sg) => {
      const pts = [];
      let prev = at;
      for (let d = 3; d <= reach; d += 3) {
        const x = at.x + tan.x * d * sg, z = at.z + tan.z * d * sg, y = ground(collider, new THREE.Vector3(x, prev.y, z));
        if (y === null || Math.abs(y - prev.y) > 6 || onRoadAt(x, z, y, radius) || wet(x, y, z)) break;
        const q = new THREE.Vector3(x, y, z);
        if (cast(collider, prev.clone().add(new THREE.Vector3(0, 2, 0)), q.clone().sub(prev).normalize(), prev.distanceTo(q))) break;
        pts.push(q); prev = q;
      }
      return pts;
    };
    const back = side(-1).reverse(), pts = [...back, at.clone(), ...side(1)];
    if (pts.length < 3) return null;
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
    return { pts, cum, len: cum.at(-1), u: cum[back.length] };
  }

  // --- 1. creatures along the road
  const specs = (data.npcs || []).filter(s => s.count > 0);
  const total = specs.reduce((s, e) => s + e.count, 0);
  let slot = 0;
  for (const spec of specs) {
    const model = await loadModel(`${zone}_${spec.model}`);
    if (!model) { slot += spec.count; continue; }
    // several texture sets (one dragon of each colour): the c-th one wears variants[c]
    const looks = spec.variants ? (await Promise.all(spec.variants.map((v) => loadModel(`${zone}_${spec.model}_v${v}`)))).map((m) => m || model) : [model];
    const radius = spec.height * 0.45;
    const only = { right: 1, left: -1 }[spec.side] || 0;   // one side of the road only (an island's people: its land side)
    for (let c = 0; c < spec.count; c++, slot++) {
      const base = Math.floor(((slot + 0.5) / total) * track.n);
      for (let tryI = 0; tryI < 40; tryI++) {
        const i = (base + tryI * 7) % track.n;
        const hover = spec.hover || 0;                 // a flyer (fae drake, bat) floats this far up, bobbing
        const b = beside(i, 3.5 + radius + rnd() * 5, radius, spec.height + hover, only);
        if (!b || !roadside(b.spot, spec.height + hover, i)) continue;
        const s = spawn(looks[c % looks.length], spec.height, b.spot.clone().add(new THREE.Vector3(0, hover, 0)), faceYaw(b.out.clone().negate()) + (rnd() - 0.5) * 0.5,
          { model: spec.model, index: i, breath: spec.breath, cool: 2 + rnd() * 3, hover, gy: b.spot.y, bob: rnd() * 6.3 });
        if (spec.feature && !feature) feature = { pos: b.spot.clone(), height: spec.height, lookH: spec.height * 0.7, actor: s };
        if (s.walk && !hover && (spec.height <= 10 || spec.wander)) {      // patrol along the road edge
          const reach = spec.wander ? 45 : 15 + rnd() * 45;   // each its own beat, some a long walk
          const beat = beatAlong(b.spot, b.tan, reach, s.radius);
          if (beat) {
            s.patrol = { ...beat, dir: rnd() < 0.5 ? 1 : -1, speed: spec.wander ? spec.height * 0.35 : 4 + rnd() * 2 };
            setAct(s, s.walk, { fade: 0, speed: THREE.MathUtils.clamp(s.patrol.speed / s.walkSpeed, 0.4, 2.5) });   // no sliding feet
          }
        }
        s.snarl = { cool: rnd() * 4 };            // turns on a kart that comes too close
        break;
      }
    }
  }

  // --- 2. fixed scenes: { model, height, pos: [x, y, z], yaw } (y may be null = on the ground)
  const featPts = [];
  let featH = 0, featLook = 0;
  for (let sc of data.scenes || []) {
    // a named NPC can wear one of the model's texture sets (Hoshkar: the dragon's v4)
    const model = (sc.variant !== undefined && await loadModel(`${zone}_${sc.model}_v${sc.variant}`)) || await loadModel(`${zone}_${sc.model}`);
    if (!model) continue;
    const p = new THREE.Vector3(sc.pos[0], sc.pos[1] ?? 0, sc.pos[2]);
    if (sc.pos[1] == null) {                          // on the ground: search down from a little above the nearest road
      let near = track.path[0];
      for (const q of track.path) if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (near.x - p.x) ** 2 + (near.z - p.z) ** 2) near = q;
      p.y = ground(collider, p.clone().setY(near.y), 60) ?? near.y;
    }
    if (sc.pos[1] == null) {                          // never on the road: step out past its edge
      let j = 0;
      for (let q = 1; q < track.n; q++) if ((track.path[q].x - p.x) ** 2 + (track.path[q].z - p.z) ** 2 < (track.path[j].x - p.x) ** 2 + (track.path[j].z - p.z) ** 2) j = q;
      const near = track.path[j], tan = track.tangent(j), side = new THREE.Vector3(-tan.z, 0, tan.x);
      const sg = (p.x - near.x) * side.x + (p.z - near.z) * side.z >= 0 ? 1 : -1;
      const need = roadEdge(j, sg) + 8 + sc.height * 0.4;
      if (Math.hypot(near.x - p.x, near.z - p.z) < need) {
        p.set(near.x + side.x * need * sg, near.y, near.z + side.z * need * sg);
        p.y = ground(collider, p, 60) ?? near.y;
        sc = { ...sc, yaw: THREE.MathUtils.radToDeg(faceYaw(side.clone().multiplyScalar(-sg))) };
      }
    }
    // which way it faces: a point (`face_at`, EQ x, y), the racers coming at it (`face: "racers"`:
    // back down the course from the nearest stretch), or a fixed heading (`yaw`, degrees)
    let yaw = THREE.MathUtils.degToRad(sc.yaw || 0);
    let look = null;
    if (sc.face_at) look = new THREE.Vector3(sc.face_at[0], p.y, -sc.face_at[1]);
    else if (sc.face === 'racers') {
      let j = 0;
      for (let q = 1; q < track.n; q++) if (track.path[q].distanceToSquared(p) < track.path[j].distanceToSquared(p)) j = q;
      look = track.path[track.idx(j - 25)].clone();
    }
    if (look) { const d = look.sub(p).setY(0); if (d.lengthSq() > 1e-6) yaw = faceYaw(d.normalize()); }
    const gy = p.y;
    p.y += sc.hover ?? 0;
    const s = spawn(model, sc.height, p, yaw, { model: sc.model, fixed: true, name: sc.name,
      hover: sc.hover, gy, bob: 0,
      breath: sc.breath, cool: 3 + rnd() * 3 });
    if (sc.name) named.push({ name: sc.name, actor: s, pos: p.clone(), height: sc.height });
    if (sc.feature) (featPts.push(p.clone()), featH = sc.height * (sc.featureScale || 3), featLook = sc.height * 0.6);
  }
  if (featPts.length && !feature) {                  // the landmark as a whole (all four spectres)
    const mid = featPts.reduce((a, q) => a.add(q), new THREE.Vector3()).divideScalar(featPts.length);
    feature = { pos: mid, height: featH, lookH: featLook, radius: Math.max(...featPts.map((q) => q.distanceTo(mid))) };
  }

  // --- 3. vignettes: what the zone is known for, each one a sight for the race intro (the kinds
  // and their settings: docs/TRACK_GUIDE.md B3). Heroes default to the zone's `people`.
  // { kind: 'camp',  along | at, title, count, foes, foeHeight, stand, dead }   a party camping a spawn / resting
  // { kind: 'fight', along | at, title, heroes, foes, pairs, foeHeight, radius } small camps round a spot
  // { kind: 'travel', along, span, title, group, count, sow, chase, chasers }    players running through, trains
  // { kind: 'crowd', along | at, title, count, radius }                          onlookers cheering the karts
  // { kind: 'kite',  at, title, hero: file, foe: model, foeHeight, radius }       a player running rings round a giant
  // { kind: 'herd',  at, title, model, count, height, radius }                   creatures wandering about
  // { kind: 'feature', title }                                                   the track's landmark scene
  const shots = [];
  // (STG.1: the storm giant in the second of EverQuest's skins for it)
  const fileOf = (m) => (m.startsWith('pc_') ? m : `${zone}_${m.replace('.', '_v')}`);
  // (searching down from just above the track's highest point: zones have invisible ceilings)
  const topY = Math.max(...track.path.map((q) => q.y)) + 150;
  const groundAt = (x, z, yHint) => {
    const from = yHint ?? topY;
    const hit = cast(collider, new THREE.Vector3(x, from + 25, z), DOWN, from + 25 + 4000);
    return hit ? hit.point.y : null;
  };
  // on foot from a to b: no step the height of a wall on the way, up or down (the top of a fort's
  // wall is not a place to stand: Everfrost's ice giants fought up on the battlements)
  const onFoot = (a, b) => {
    const d = b.clone().sub(a).setY(0), n = Math.ceil(d.length() / 2);
    let y = a.y;
    for (let k = 1; k <= n; k++) {
      const q = a.clone().addScaledVector(d, k / n), g = groundAt(q.x, q.z, y - 19);   // (from 6 above)
      if (g === null || Math.abs(g - y) > 2.5) return false;
      y = g;
    }
    return true;
  };
  const near = (c, r, yHint, offRoad = false) => {     // a spot on the ground within r of c, nothing in between, a walk away
    const eye = c.clone().add(new THREE.Vector3(0, 5, 0));
    for (let k = 0; k < 16; k++) {
      const a = rnd() * Math.PI * 2, d = r * Math.sqrt(rnd());
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      const y = groundAt(x, z, (yHint ?? c.y) - 5);       // (from 20 above: a house's next floor is ~23 up)
      if (y === null || Math.abs(y - c.y) >= 25 || (offRoad && onRoadAt(x, z, y)) || wet(x, y, z)) continue;
      if (!onFoot(c, new THREE.Vector3(x, y, z))) continue;
      const to = new THREE.Vector3(x, y + 5, z).sub(eye), L = to.length();
      if (L > 1 && cast(collider, eye, to.divideScalar(L), L)) continue;
      return new THREE.Vector3(x, y, z);
    }
    return offRoad ? null : c.clone();
  };
  // --- the adventurers: who they are, how tall, and their errands. Each one works down a list of
  // jobs: ['sit'] sit down to rest, ['up'] get up, ['idle'], ['go', point, run], ['face', point],
  // ['fight', foe] (till ['stop']), ['hit', foe] one blow, ['cast', target, spell], ['kneel', seconds]
  // (looting a corpse), ['cheer'], ['wait', seconds], ['rise'] (rezzed: up off the ground), ['call', fn]
  const people = (list) => rnd.shuffle(list?.length ? list : data.people || WARDROBE.visitors);
  const loadHeroes = async (list, role) => (await Promise.all(people(list).map(async (h) => {
    const file = fileOf(h);
    if (!wearer(file)) return loadModel(file);
    const choices = (await Promise.all(loadouts.outfits(file, role).map(loadModel))).filter(Boolean);
    if (!choices.length) return loadModel(file);
    return { file: choices[0].file, choices };
  }))).filter(Boolean);
  const magic = (s) => ['int', 'shm', 'dru', 'clr'].includes(s.equipment?.cls);
  const heightOf = (m, dflt = 6) => (m.file.startsWith('pc_') ? RACE_H[m.file.slice(3, 6)] ?? 6 : dflt) * (0.94 + rnd() * 0.12);
  // away from the road: from the nearest stretch to the spot
  const awayFrom = (p) => {
    let j = 0;
    for (let q = 1; q < track.n; q++) if (track.path[q].distanceToSquared(p) < track.path[j].distanceToSquared(p)) j = q;
    const d = p.clone().sub(track.path[j]).setY(0);
    return d.lengthSq() > 1e-4 ? d.normalize() : new THREE.Vector3(1, 0, 0);
  };
  const clearRun = (a, b, y0, margin = 3) => {       // on the ground the whole way, off the road, nothing in between
    const d = b.clone().sub(a).setY(0), L = d.length();
    if (L < 0.5) return true;
    if (cast(collider, a.clone().add(new THREE.Vector3(0, 3, 0)), d.clone().normalize(), L)) return false;
    for (let u = 0.25; u < 1; u += 0.25) {
      const q = a.clone().addScaledVector(d, u), y = groundAt(q.x, q.z, y0 + 15);
      if (y === null || Math.abs(y - y0) > 8 || onRoadAt(q.x, q.z, y, margin) || wet(q.x, y, q.z)) return false;
    }
    return true;
  };
  function goTo(s, to, run) {
    const clip = run ? s.run || s.walk : s.walk || s.run;
    const pace = clip === s.run ? s.runSpeed : s.walkSpeed;           // the clip's own speed at timeScale 1
    const speed = run ? Math.min(pace, 24) : Math.min(pace * 0.8, 9);
    s.go = { to: to.clone(), speed, ...leg(s.npc.position, to) };
    s.faceAt = null;
    setAct(s, clip, { speed: THREE.MathUtils.clamp(speed / pace, 0.4, 2.5), fade: 0.2 });
  }
  // a straight walk from a to b: its length, its heading and the ground every ~3 units along it
  function leg(a, b) {
    const d = b.clone().sub(a).setY(0), L = d.length(), n = Math.max(1, Math.ceil(L / 3)), hs = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n, x = a.x + d.x * u, z = a.z + d.z * u, y0 = a.y + (b.y - a.y) * u;
      hs.push(k === 0 ? a.y : k === n ? b.y : groundAt(x, z, y0 + 12) ?? y0);
    }
    return { from: a.clone(), dir: L > 1e-6 ? d.divideScalar(L) : d, L, hs, u: 0 };
  }
  const legAt = (G, u, out) => {                       // a point on a leg, u units along it
    const f = (G.hs.length - 1) * (G.L > 0 ? u / G.L : 1), k = Math.min(G.hs.length - 2, Math.floor(f)), w = f - k;
    const y = G.hs.length > 1 ? G.hs[k] + (G.hs[k + 1] - G.hs[k]) * w : G.hs[0];
    return out.set(G.from.x + G.dir.x * u, y, G.from.z + G.dir.z * u);
  };
  function stepGo(s, dt) {
    const G = s.go;
    G.u += G.speed * dt;
    if (G.u >= G.L) { s.npc.position.copy(G.to); s.go = null; setAct(s, s.idle, { fade: 0.2 }); return; }   // there: stands (its next job may sit it, fight ...)
    legAt(G, G.u, s.npc.position);
    turnTo(s, faceYaw(G.dir), dt, 8);
  }
  const spells = [];                                   // cast now, shown in update (where the effects are)
  function runJob(s, j) {
    switch (j[0]) {
      case 'sit': if (s.sit) { s.busy = setAct(s, s.sit, { once: true, hold: true }); s.seated = true; } else setAct(s, s.idle); break;
      case 'up': if (s.seated) s.busy = setAct(s, s.sit, { back: true, speed: 1.5 }); s.seated = false; break;
      case 'idle': setAct(s, s.idle); break;
      case 'go': goTo(s, j[1], j[2]); break;
      case 'face': s.faceAt = j[1].clone(); s.busy = 0.4; break;
      case 'fight': s.fighting = j[1]; s.swing = 0; break;
      case 'stop': s.fighting = null; setAct(s, s.idle); break;
      case 'hit': s.faceAt = j[1].npc.position.clone(); s.busy = 0.8 * setAct(s, s.attack[0], { once: true }); break;
      case 'cast': s.faceAt = j[1].npc.position.clone(); s.busy = Math.max(1.2, setAct(s, s.cast || s.attack[0], { once: true })); spells.push({ kind: j[2], from: s, to: j[1] }); break;
      case 'kneel': if (s.kneel) { s.busy = setAct(s, s.kneel, { once: true, hold: true }) + j[1]; s.jobs.unshift(['unkneel']); } break;
      case 'unkneel': s.busy = setAct(s, s.kneel, { back: true, speed: 1.3 }); break;
      case 'cheer': s.busy = setAct(s, s.cheer, { once: true }); break;
      case 'wait': if (s.oneShot) setAct(s, s.idle); s.busy = j[1]; break;
      case 'rise': s.busy = setAct(s, s.die, { back: true, speed: 0.9 }); s.dead = false; break;
      case 'call': j[1](); break;
      // ['act', code, seconds, opts]: one of its EverQuest clips (once by default; { loop: true } loops it,
      // { hold: true } keeps its last frame), for at least `seconds`
      case 'act': {
        const a = s.clip(j[1]), o = j[3] || {};
        s.busy = Math.max(j[2] ?? 0, a ? setAct(s, a, o.loop ? { fade: o.fade ?? 0.25, speed: o.speed ?? 1 } : { once: true, fade: 0.2, ...o }) : 0);
        if (a && o.hold) s.seated = false;
        break;
      }
    }
  }
  function die(s) {
    s.fighting = null; s.jobs = []; s.go = null; s.dead = true; s.deadT = 0;
    if (!setAct(s, s.die, { once: true, hold: true, fade: 0.15 })) s.topple = 0;   // no death of its own: it keels over
  }
  function pop(s, at, yaw) {                           // a monster spawns (EverQuest's "pop")
    s.npc.position.copy(at); s.npc.rotation.set(0, yaw, 0); s.npc.visible = true;
    s.dead = false; s.topple = undefined;
    setAct(s, s.idle, { fade: 0 });
  }
  function memberStep(s, dt) {
    if (s.go) { stepGo(s, dt); return; }
    if (s.dead) {
      if (s.topple !== undefined && s.topple < 1) { s.topple = Math.min(1, s.topple + dt * 2.5); s.npc.rotation.z = (-Math.PI / 2) * s.topple * s.topple; }
      return;
    }
    const at = s.fighting ? s.fighting.npc.position : s.faceAt;
    if (at) { const d = at.clone().sub(s.npc.position).setY(0); if (d.lengthSq() > 0.25) turnTo(s, faceYaw(d.normalize()), dt, 5); }
    if (s.busy > 0) { s.busy -= dt; return; }
    if (s.fighting && s.attack.length && (s.swing -= dt) <= 0) {      // alternate its attacks
      s.swing = 1.5 + rnd() * 2;
      setAct(s, s.attack[(s.attack.indexOf(s.cur) + 1) % s.attack.length], { fade: 0.2 });
    }
    while (!(s.busy > 0) && !s.go && s.jobs.length) runJob(s, s.jobs.shift());
    if (!(s.busy > 0) && !s.go && !s.jobs.length && s.oneShot && !s.fighting) setAct(s, s.idle);
  }

  // a party camping a spawn, as EverQuest is played: they sit and rest (casters buffing), the
  // puller runs out to the monster where it stands, hits it and runs back with it at his heels; the
  // party gets up and kills it (the melee round it, the casters casting, the tank healed); one
  // kneels to loot the corpse; they sit again; the corpse rots away and the monster pops again.
  // No foes: a party resting (a raid at the zone-in buffing up; `dead` of them corpses the
  // clerics rez, who get up and sit down to rest).
  const camps = [];
  async function placeCamp(v, c) {
    const heroes = await loadHeroes(v.heroes);
    const foes = (await Promise.all((v.foes || []).map((f) => loadModel(fileOf(f))))).filter(Boolean);
    if (!heroes.length) return null;
    const n = v.count || 4, hh = v.heroHeight || 6, fh = v.foeHeight || 7, small = n <= 2;
    const away = awayFrom(c);
    // the seats: a ring round the camp (a raid: rings)
    const seats = [];
    for (let k = 0; seats.length < n && k < 10; k++) {
      const r = n <= 6 ? 1.6 + n * 0.68 : 5 + Math.floor(k / 2) * 5;
      const m = n <= 6 ? n : Math.max(4, Math.floor((2 * Math.PI * r) / 3.6));
      const a0 = rnd() * Math.PI * 2;
      for (let j = 0; j < m && seats.length < n; j++) {
        const a = a0 + (j / m) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
        const q = c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
        q.y = groundAt(q.x, q.z, c.y + 15);
        if (q.y === null || Math.abs(q.y - c.y) > 6 || onRoadAt(q.x, q.z, q.y, 2) || wet(q.x, q.y, q.z) || seats.some((o) => o.distanceTo(q) < 3.7)) continue;
        seats.push(q);
      }
    }
    if (seats.length < Math.min(n, 2)) return null;
    const ringR = Math.max(...seats.map((q) => q.distanceTo(c)));
    // the fight: the tank at the ring's edge towards the spawn, the monster before him; the spawn
    // itself a run away from the road (or no run: it pops where they fight)
    let foe = null, home = null, dir = null, tankAt = null, foeAt = null, gap = 0;
    if (foes.length) {
      const fm = foes[Math.floor(rnd() * foes.length)];
      gap = (hh + fh) * 0.34;
      // the pull runs along the road (a racer sees the chase and the fight), else away from it
      const along = Math.atan2(away.x, -away.z) + (rnd() < 0.5 ? 0 : Math.PI);
      const tries = [0, Math.PI, 0.35, -0.35, Math.PI + 0.35, Math.PI - 0.35].map((d) => along + d)
        .concat(Array.from({ length: 8 }, () => Math.atan2(away.z, away.x) + (rnd() - 0.5) * 2.6));
      for (let k = 0; k < tries.length && !foeAt; k++) {
        const a = tries[k];
        const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const t = c.clone().addScaledVector(d, ringR + 1.5), f = t.clone().addScaledVector(d, gap);
        t.y = groundAt(t.x, t.z, c.y + 15); f.y = groundAt(f.x, f.z, c.y + 15);
        // (nor inside another scene's people: a wurm's body is 28 tall and half as wide)
        if (t.y === null || f.y === null || Math.abs(f.y - c.y) > 6 || onRoadAt(f.x, f.z, f.y, fh * 0.8) || !clearRun(c, f, c.y) || tooClose(f, fh * 0.45 - 6)) continue;
        [dir, tankAt, foeAt] = [d, t, f];
        const D = (small ? 18 : 26) + fh * 1.5 + rnd() * 12, h = f.clone().addScaledVector(d, D);
        h.y = groundAt(h.x, h.z, c.y + 20);
        if (h.y !== null && Math.abs(h.y - c.y) < 10 && clearRun(f, h, f.y) && !tooClose(h, fh * 0.45 - 6)) home = h;
      }
      if (foeAt) foe = spawn(fm, fh * (0.92 + rnd() * 0.16), (home ?? foeAt).clone(), faceYaw(dir.clone().negate()), { fighter: true, jobs: [] });
    }
    const C = { c, seats, heroes: [], foe, home, foeAt, tankAt, dir, gap, small, phase: 'rest', t: 0, title: v.title,
      buffT: 2 + rnd() * 4, rezT: 3 + rnd() * 4, spellT: 2 };
    const fighting = foe && rnd() < 0.6;           // as the race starts: some fighting, some resting
    seats.forEach((q, k) => {
      const m = heroes[k % heroes.length];
      const s = spawn(m, heightOf(m, hh), q.clone(), faceYaw(c.clone().sub(q).setY(0).normalize()), { fighter: true, jobs: [] });
      s.seat = q;
      C.heroes.push(s);
    });
    C.puller = C.heroes.find((s) => s.style !== 'caster') || C.heroes[0];
    C.casters = C.heroes.filter(magic);
    const spot = (s, k) => {                               // where each one fights: the melee round the monster, the casters where they are
      if (s === C.puller) return tankAt;
      if (s.style === 'caster' || s.style === 'bow') return s.seat;
      const a = Math.atan2(-dir.z, -dir.x) + (k % 2 ? 1 : -1) * (0.7 + 0.5 * Math.floor(k / 2));
      const q = foeAt.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(gap));
      q.y = groundAt(q.x, q.z, foeAt.y + 10) ?? foeAt.y;
      return onRoadAt(q.x, q.z, q.y, 2) || !clearRun(s.seat, q, s.seat.y) ? s.seat : q;
    };
    C.heroes.forEach((s, k) => { s.fightAt = foe ? spot(s, k) : s.seat; });
    if (fighting) {                                        // in the middle of a fight
      foe.npc.position.copy(foeAt); foe.fighting = C.puller;
      for (const s of C.heroes) { s.npc.position.copy(s.fightAt); s.fighting = foe; s.swing = rnd() * 2; setAct(s, s.attack[0], { fade: 0 }); }
      setAct(foe, foe.attack[0], { fade: 0 });
      C.phase = 'fight'; C.t = 3 + rnd() * 10;
    } else {                                               // resting: seated (the puller on watch)
      const dead = Math.min(v.dead || 0, C.heroes.length - 1);
      C.heroes.forEach((s, k) => {
        if (k < dead && s !== C.puller && s.style !== 'caster' && s.die) {   // corpses (the raid wiped at the zone-in)
          setAct(s, s.die, { once: true, hold: true, fade: 0 }); s.die.time = s.die.getClip().duration; s.dead = true;
        } else if (s === C.puller && foe || rnd() < (v.stand ?? 0)) setAct(s, s.idle, { fade: 0 });
        else if (s.sit) { setAct(s, s.sit, { once: true, hold: true, fade: 0 }); s.sit.time = s.sit.getClip().duration; s.seated = true; }
      });
      if (foe && home) C.puller.faceAt = home.clone();
      C.t = 1 + rnd() * 8;
    }
    camps.push(C);
    return C;
  }
  function campPull(C) {
    const F = C.foe, P = C.puller, others = C.heroes.filter((s) => s !== P && !s.dead);
    pop(F, C.home ?? C.foeAt, faceYaw(C.dir.clone().negate()));
    C.phase = 'pull'; C.t = 40;                            // (a pull that never ends: everyone back to their places)
    const engage = () => {
      C.phase = 'fight'; C.t = (C.small ? 8 : 10) + rnd() * 6;
      P.jobs.push(['fight', F]);
      others.forEach((s, k) => s.jobs.push(['wait', 0.3 + k * 0.4], ...(s.fightAt === s.seat ? [] : [['go', s.fightAt, false]]), ['fight', F]));
    };
    const ready = () => others.forEach((s, k) => s.jobs.push(['wait', k * 0.3], ['up'], ['idle'], ['face', C.foeAt]));
    if (C.home) {
      const reach = C.home.clone().addScaledVector(C.dir, -C.gap);
      P.jobs.push(['up'], ['go', reach, true], ['hit', F], ['call', () => { F.jobs.push(['wait', 0.4], ['go', C.foeAt, true], ['fight', P]); ready(); }],
        ['go', C.tankAt, true], ['face', C.foeAt], ['call', engage]);
    } else {
      ready();
      P.jobs.push(['up'], ['go', C.tankAt, false], ['call', () => { F.jobs.push(['fight', P]); engage(); }]);
    }
  }
  function campKill(C) {
    const F = C.foe;
    die(F);
    C.phase = 'rest'; C.t = (C.small ? 4 : 7) + rnd() * 5;
    const alive = C.heroes.filter((s) => !s.dead);
    const looter = alive[Math.floor(rnd() * alive.length)];
    const cheer = rnd() < 0.5 ? alive[Math.floor(rnd() * alive.length)] : null;
    for (const s of alive) {
      s.jobs = [['stop']];
      if (s === cheer && s !== looter) s.jobs.push(['cheer']);
      if (s === looter) {
        const by = F.npc.position.clone().addScaledVector(C.dir, -C.gap * 0.45);
        by.y = groundAt(by.x, by.z, F.npc.position.y + 10) ?? F.npc.position.y;
        s.jobs.push(['wait', 0.8], ['go', by, false], ['face', F.npc.position], ['kneel', 2], ['idle']);
      }
      s.jobs.push(['wait', 0.3 + rnd()], ['go', s.seat, false]);
      if (s === C.puller && C.home) s.jobs.push(['face', C.home], ['idle']);   // the puller watches the spawn
      else s.jobs.push(['face', C.c], ['sit']);
    }
  }
  function campStep(C, dt) {
    C.t -= dt;
    const F = C.foe, free = (s) => !s.go && !(s.busy > 0) && !s.jobs.length && !s.dead;
    if (C.phase === 'rest') {
      if (F?.dead) {                                       // the corpse rots away
        F.deadT += dt;
        if (F.deadT > 7 && F.deadT <= 12) F.npc.position.y -= dt * F.height * 0.22;   // sinks into the ground, all of it
        if (F.deadT > 12) F.npc.visible = false;
      }
      if ((C.buffT -= dt) <= 0) {                          // a caster gets up and buffs someone
        C.buffT = (C.foe ? 6 : 3) + rnd() * 5;
        const by = C.casters.filter(free), to = C.heroes.filter((s) => !s.dead);
        if (by.length && to.length > 1) {
          const s = by[Math.floor(rnd() * by.length)], t = to.filter((o) => o !== s)[Math.floor(rnd() * (to.length - 1))];
          s.jobs.push(['up'], ['idle'], ['cast', t, rnd() < 0.6 ? 'buff' : 'clarity'], ['face', C.c], ['sit']);
        }
      }
      const dead = C.heroes.filter((s) => s.dead === true);   // (not one a cleric is already rezzing)
      if (dead.length && (C.rezT -= dt) <= 0) {           // a cleric rezzes a corpse: it gets up and sits to rest
        C.rezT = 10 + rnd() * 8;
        const cl = C.casters.find(free), d = dead[0];
        if (cl) {
          const by = d.npc.position.clone().addScaledVector(cl.seat.clone().sub(d.npc.position).setY(0).normalize(), 3);
          by.y = groundAt(by.x, by.z, d.npc.position.y + 10) ?? d.npc.position.y;
          d.dead = 'rez';
          cl.jobs.push(['up'], ['go', by, false], ['cast', d, 'heal'], ['cast', d, 'heal'],
            ['call', () => { d.dead = false; d.jobs.push(['rise'], ['idle'], ['wait', 1.5], ['face', C.c], ['sit']); }],
            ['wait', 1], ['go', cl.seat, false], ['face', C.c], ['sit']);
        }
      }
      // (it pops again where it spawns only out of sight: nothing appears in front of the camera)
      if (F && C.t <= 0 && (!F.dead || F.deadT > 12.5) && C.heroes.every((s) => s.dead || free(s)) && !seen(C.home ?? C.foeAt, F.height)) campPull(C);
    } else if (C.phase === 'fight') {
      if (C.casters.length && (C.spellT -= dt) <= 0) {                         // the casters' spells: nukes at the monster, heals on the tank
        C.spellT = 1.5 + rnd() * 2.5;
        const s = rnd.pick(C.casters);
        if (s.fighting) {
          const heal = s.equipment.cls === 'clr' || (s.equipment.cls !== 'int' && rnd() < 0.3);
          if (s.cast) setAct(s, s.cast, { once: true });
          s.swing = 1.4;
          spells.push({ kind: heal ? 'heal' : ['fireball', 'lightning', 'snare'][Math.floor(rnd() * 3)], from: s, to: heal ? C.puller : F });
        }
      }
      if (C.t <= 0) campKill(C);
    } else if (C.t <= 0 && seen(C.c, 12)) C.t = 3;          // (a reset is never seen)
    else if (C.t <= 0) {                                   // a pull gone wrong: back to the start of it
      for (const s of C.heroes) { s.jobs = []; s.go = null; s.fighting = null; s.busy = 0; if (!s.dead) { s.npc.position.copy(s.seat); setAct(s, s.idle, { fade: 0 }); s.seated = false; s.jobs.push(['sit']); } }
      die(F); F.deadT = 13; F.npc.visible = false;
      C.phase = 'rest'; C.t = 4;
    }
  }

  // onlookers: they turn to watch the karts go by and cheer or wave them past
  function placeFans(list, at, n, spread, facing) {
    return list.length ? Array.from({ length: n }, (_, i) => {
      for (let k = 0; k < 12; k++) {
        const q = near(at, spread, undefined, true);
        if (!q || tooClose(q, 1) || !roadside(q, 6)) continue;
        const m = list[i % list.length];
        const s = spawn(m, heightOf(m), q, facing(q) + (rnd() - 0.5) * 0.6, { crowd: true, unarmed: true });
        s.radius = s.height * 0.2;
        s.fan = { cool: rnd() * 3, home: s.npc.rotation.y };
        return s;
      }
      return null;
    }).filter(Boolean) : [];
  }
  function fanStep(s, dt, karts) {
    const F = s.fan;
    let near = null, nd = 75 * 75;
    for (const k of karts) { const d = k.pos.distanceToSquared(s.npc.position); if (d < nd) { nd = d; near = k; } }
    F.cool -= dt;
    if (s.busy > 0 && (s.busy -= dt) <= 0) setAct(s, s.idle, { fade: 0.4 });
    if (near) {
      turnTo(s, faceYaw(near.pos.clone().sub(s.npc.position).setY(0).normalize()), dt, 3);
      if (F.cool <= 0 && nd < (F.reach ?? 55) ** 2 && Math.abs(near.speed) > 4 && !(s.busy > 0)) {
        s.busy = setAct(s, rnd() < 0.55 ? s.cheer : s.wave, { once: true, fade: 0.2 });
        F.cool = 2.5 + rnd() * 4;
      }
    } else turnTo(s, F.home, dt, 1.5);
  }

  // players running through the zone beside the road (to a dungeon, a city, the boat): a group
  // in single file behind its leader, some under Spirit of the Wolf; `chase`: a train of the
  // zone's monsters on their heels. They run the stretch, leave it (zone), and come round again.
  const trips = [];
  async function placeTravel(v) {
    const heroes = await loadHeroes(v.heroes);
    const chasers = (await Promise.all((v.chase || []).map((f) => loadModel(fileOf(f))))).filter(Boolean);
    if (!heroes.length) return null;
    const span = Math.max(20, Math.floor((v.span ?? 0.12) * track.n));
    const UP3 = new THREE.Vector3(0, 3, 0);
    // the longest run of open ground beside the road from path point i0, `off` beyond its edge
    const laneFrom = (i0, off) => {
      let best = null;
      for (const sg of v.side ? [{ right: 1, left: -1 }[v.side]] : [1, -1]) {
        let run = [], prev = null;
        const flush = () => { if (run.length > (best?.pts.length ?? 1)) best = { pts: run, sg }; run = []; prev = null; };
        for (let k = 0; k <= span; k += 2) {
          if (track.open && (i0 + k < 0 || i0 + k >= track.n)) break;
          const i = track.idx(i0 + k), p = track.path[i], tan = track.tangent(i), side = new THREE.Vector3(-tan.z, 0, tan.x);
          const d = roadEdge(i, sg) + 6 + off;
          const x = p.x + side.x * d * sg, z = p.z + side.z * d * sg, y = groundAt(x, z, p.y + 20);
          const q = y === null ? null : new THREE.Vector3(x, y, z);
          let ok = q && Math.abs(y - p.y) < 30 && !onRoadAt(x, z, y, 2) && !wet(x, y, z) && overWall(i, sg, d, y, 6) > 0.4;
          if (ok && prev) {
            const step = q.clone().sub(prev), L = step.length();
            ok = L > 0.5 && L < 30 && Math.abs(y - prev.y) < 4 && step.setY(0).normalize().dot(tan) > 0.3 && !cast(collider, prev.clone().add(UP3), step, L);
          }
          if (!ok) { flush(); continue; }
          run.push(q); prev = q;
        }
        flush();
      }
      if (!best) return null;
      const cum = [0];
      for (let k = 1; k < best.pts.length; k++) cum.push(cum[k - 1] + best.pts[k].distanceTo(best.pts[k - 1]));
      return { pts: best.pts, cum, len: cum.at(-1) };
    };
    // its stretch, or the nearest one round the lap with open ground enough (a city's streets, a
    // temple's halls: further on, or nearer the road)
    let lane = null;
    for (let m = 0; m < 15 && !(lane?.len >= 150); m++) {
      const at = (v.along ?? 0) + (m % 2 ? 1 : -1) * Math.ceil(m / 2) * 0.06;
      for (const off of [v.out ?? 6, 2]) {
        const L = laneFrom(Math.floor((((at % 1) + 1) % 1) * track.n), off);
        if (L && L.len > (lane?.len ?? 0)) lane = L;
        if (lane?.len >= 150) break;
      }
    }
    if (!lane || lane.len < 150) { console.warn(`vignette "${v.title}": no open ground to run beside the road`); return null; }
    const n = v.count || 2, size = v.group || 3;
    for (let g = 0; g < n; g++) {
      const dir = v.dir ?? (g % 2 ? -1 : 1);
      const G = { lane, dir, u: (lane.len * (g + 0.5)) / n, speed: (v.sow ?? 0.5) > rnd() ? 27 : 19, members: [], sowT: rnd() * 4, state: 'run' };
      G.sow = G.speed > 20;
      G.walk = !chasers.length && !G.sow && (g === 0 || rnd() < 0.55);
      if (G.walk) G.speed = 5.5 + rnd() * 1.5;
      const crew = [...Array.from({ length: size }, (_, i) => heroes[(g * size + i) % heroes.length]),
        ...(chasers.length ? Array.from({ length: v.chasers || 4 }, () => chasers[Math.floor(rnd() * chasers.length)]) : [])];
      crew.forEach((m, k) => {
        const foe = k >= size;
        const s = spawn(m, foe ? (v.chaseHeight || 7) * (0.9 + rnd() * 0.2) : heightOf(m), laneAt(lane, G.u).p, 0, { fixed: true, trip: G });   // (EverQuest's players run with weapons in hand)
        const back = foe ? size * 5.5 + 6 + (k - size) * ((v.chaseHeight || 7) * 0.8 + 3) : k * 5.5;
        const clip = G.walk ? s.walk || s.run : s.run || s.walk, pace = clip === s.run ? s.runSpeed : s.walkSpeed, ts = THREE.MathUtils.clamp(G.speed / pace, 0.5, 2.5);
        const side = (k % 2 ? 1 : -1) * (k ? 1.1 + rnd() * 0.7 : 0);
        G.members.push({ s, back, side, foe, clip, ts, phase: rnd() * Math.PI * 2 });
        setAct(s, clip, { fade: 0, speed: ts });
        if (clip) clip.time = rnd() * clip.getClip().duration;
      });
      G.tail = Math.max(...G.members.map((m) => m.back));
      G.u = THREE.MathUtils.clamp(G.u, G.dir > 0 ? G.tail : 0, G.dir > 0 ? lane.len : lane.len - G.tail);   // everyone on the lane
      trips.push(G);
    }
    return lane.pts[Math.floor(lane.pts.length / 2)];
  }
  // any of a stretch of a lane (from a to b along it) in view?
  const laneSeen = (L, a, b) => {
    for (let k = 0; k <= 4; k++) if (seen(laneAt(L, THREE.MathUtils.clamp(a + ((b - a) * k) / 4, 0, L.len)).p, 8)) return true;
    return false;
  };
  function tripStep(G, dt) {
    const L = G.lane, tail = G.tail, lo = G.dir > 0 ? tail : 0, hi = G.dir > 0 ? L.len : L.len - tail;
    if (G.state === 'away') {                              // gone (zoned): back at the start when no one is looking
      const u0 = G.dir > 0 ? lo : hi;
      if (laneSeen(L, u0, u0 - G.dir * tail)) return;
      G.state = 'run'; G.u = u0; G.sowT = 0;
      for (const m of G.members) { m.s.npc.visible = true; m.endD = null; m.stop = false; setAct(m.s, m.clip, { fade: 0, speed: m.ts }); }
    }
    if (G.state === 'run') {
      G.u = THREE.MathUtils.clamp(G.u + G.dir * G.speed * dt, lo, hi);
      if (G.u === (G.dir > 0 ? hi : lo)) { G.state = 'end'; G.endT = 0; }
    }
    if (G.state === 'end') {                               // the end of the open ground: they stop (a train catches its
      G.endT += dt;                                        // runners: they turn and fight), and go once out of sight
      if (G.endT > 1.5 && !laneSeen(L, G.u, G.u - G.dir * tail)) {
        G.state = 'away';
        for (const m of G.members) m.s.npc.visible = false;
        return;
      }
    }
    G.time = (G.time ?? 0) + dt;
    const train = G.members.some((m) => m.foe);
    for (const m of G.members) {
      // The leader sets the pace. The rest gain and lose a stride instead of moving in lockstep.
      const sway = Math.sin(G.time * 1.5 + m.phase);
      const room = Math.min(G.u - lo, hi - G.u, 4) / 4;
      let d = G.u - G.dir * m.back + (m.back ? room * sway * 1.25 : 0);
      if (G.state === 'end') {                             // closing up behind the leader, then standing
        const want = G.u - G.dir * m.back * (train ? 0.5 : 0.72);
        m.endD ??= d;
        m.endD += Math.sign(want - m.endD) * Math.min(Math.abs(want - m.endD), G.speed * dt);
        d = m.endD;
        if (Math.abs(want - m.endD) < 0.01 && !m.stop) {
          m.stop = true;
          setAct(m.s, m.s.idle, { fade: 0.3 });
          m.next = rnd() * 0.7;
        }
      }
      const { p, fwd } = laneAt(L, d), f = fwd.multiplyScalar(G.dir);
      m.s.npc.position.copy(p).add(new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(m.side));
      if (m.stop) {
        // Once caught, heroes turn to the nearest pursuer. Travellers regroup and talk.
        const target = train ? (m.foe ? G.members.findLast((q) => !q.foe) : G.members.find((q) => q.foe))
          : G.members[m.back ? 0 : 1];
        if (target) {
          const dir = target.s.npc.position.clone().sub(m.s.npc.position).setY(0);
          turnTo(m.s, faceYaw(dir), dt, 5);
          if ((m.next -= dt) <= 0) {
            const close = dir.length() < m.s.height * 1.6;
            const cast = train && !close && !m.foe && magic(m.s) && m.s.cast;
            if (cast) spells.push({ kind: 'snare', from: m.s, to: target.s });
            const action = train ? cast || (close && m.s.attack[0]) : m.s.wave || m.s.fidget;
            m.next = (train ? 1.6 : 3) + rnd() * 2;
            m.busy = action ? setAct(m.s, action, { once: true }) : 0;
          }
          if (m.busy > 0 && (m.busy -= dt) <= 0) setAct(m.s, m.s.idle);
        }
      } else turnTo(m.s, faceYaw(f), dt, 10);
    }
    if (G.sow && (G.sowT -= dt) <= 0) {                    // Spirit of the Wolf: the leader re-casts it on the run
      G.sowT = 10 + rnd() * 6;
      const lead = G.members[0].s;
      if (lead.npc.visible) spells.push({ kind: 'wolf', from: lead, to: lead, on: true });
    }
  }

  // each scene a sight the intro's flyover can pass, ranked by its place in the track's list
  // (`intro: false`: not in it; travellers only when asked - they may be anywhere on their stretch)
  let curV = null;
  const sights = [];                                   // every scene (tools/scene_shots.mjs looks at each)
  const shot = (o) => {
    const F = { rank: curV?.rank ?? (data.vignettes || []).indexOf(curV), ...o };
    sights.push(F);
    if (curV?.intro ?? curV?.kind !== 'travel') shots.push(F);
  };
  for (const v of data.vignettes || []) {
    curV = v;
    if (v.kind === 'travel') {
      const at = await placeTravel(v);
      if (at) shot({ pos: at, height: 8, radius: 20, title: v.title });
      continue;
    }
    if (v.kind === 'wade') { await placeWaders(v); continue; }
    if (v.kind === 'swim') { await placeSwimmers(v); continue; }
    if (v.kind === 'ship') { await placeShip(v); continue; }
    if (v.kind === 'named') {                          // a named NPC from the scenes, by name
      const nm = named.find((q) => q.name === v.name);
      if (nm) shot({ pos: nm.pos.clone(), height: nm.height, lookH: nm.height * 0.6, radius: 0, actor: nm.actor, title: v.title });
      continue;
    }
    if (v.kind === 'feature') {
      if (feature) shot({ pos: feature.pos.clone(), height: feature.radius ? feature.lookH / 0.6 : feature.height, lookH: feature.lookH, radius: feature.radius || 0, around: !!feature.radius, actor: feature.actor, title: v.title });
      continue;
    }
    const R = v.radius ?? 20;
    let c = null;
    if (v.pos) {                                         // a place in the zone (EQ coordinates)
      const y0 = groundAt(v.pos[0], v.pos[2], v.pos[1] ?? undefined);
      if (y0 !== null) c = new THREE.Vector3(v.pos[0], y0, v.pos[2]);
    } else if (v.along !== undefined) {                  // beside the road, part way round the lap
      const size = Math.max(v.heroHeight || 6, v.foeHeight || 7, v.height || 6);
      const rad = R * 0.5 + size * 0.4;                  // (its centre far enough out that all of it is off the road)
      c = scenePlace(v.along, rad, rad, size, { right: 1, left: -1 }[v.side] || 0)?.spot.clone() ?? null;
    }
    if (!c) { console.warn(`vignette "${v.title}": no place found`); continue; }
    let height = 6;
    if (v.kind === 'fight') {
      // small camps round the spot: one or two adventurers each, pulling the zone's monsters
      // (`foes`), killing them, looting and resting
      height = Math.max(v.heroHeight || 6, v.foeHeight || 7);
      let first = null;
      for (let k = 0; k < (v.pairs || 3); k++) {
        for (let tryK = 0; tryK < 8; tryK++) {
          const at = k === 0 && tryK === 0 ? c.clone() : near(c, R, undefined, true);
          if (at && !tooClose(at, 4 + (v.foeHeight || 7) * 0.45) && await placeCamp({ ...v, count: rnd() < 0.6 ? 1 : 2 }, at)) { first ??= at; break; }
        }
      }
      if (!first) { console.warn(`vignette "${v.title}": no room for its camps`); continue; }
    } else if (v.kind === 'camp') {
      height = Math.max(v.heroHeight || 6, v.foeHeight || 0);
      if (!await placeCamp(v, c)) { console.warn(`vignette "${v.title}": no room for its camp`); continue; }
    } else if (v.kind === 'crowd') {
      const list = await loadHeroes(v.heroes);
      const toward = awayFrom(c).negate();
      placeFans(list, c, v.count || 8, R, () => faceYaw(toward));
    } else if (v.kind === 'kite') {
      const hm = await loadModel(fileOf(v.hero)), fm = await loadModel(fileOf(v.foe));
      if (!hm || !fm) continue;
      const fh = v.foeHeight || 24;
      height = fh;
      // the whole ring stays off the road: shrink it until it does
      let R2 = R;
      const ringOnRoad = (r) => Array.from({ length: 16 }, (_, k) => k / 16 * Math.PI * 2)
        .some((a) => { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; const y = groundAt(x, z, c.y + 20) ?? c.y; return onRoadAt(x, z, y); });
      while (R2 > 8 && ringOnRoad(R2)) R2 *= 0.8;
      if (ringOnRoad(R2)) continue;
      const w = 18 / Math.max(10, R2);                  // the runner covers ~18 units a second
      const runner = spawn(hm, heightOf(hm), c.clone(), 0, { fixed: true, role: 'kite' });
      const giant = spawn(fm, fh, c.clone(), 0, { fixed: true });
      runner.circle = { c, R: R2, ang: 0, w };
      giant.circle = { c, R: R2, ang: -Math.min(1.2, (fh * 0.9 + 8) / R2), w };   // a stride or two behind
      for (const [s2, clip, sp] of [[runner, runner.run, runner.runSpeed], [giant, giant.walk, giant.walkSpeed]]) {
        if (!clip) continue;
        if (s2.idle) s2.idle.stop();
        clip.timeScale = THREE.MathUtils.clamp((w * R2) / sp, 0.4, 2.5);
        clip.play();
      }
    } else if (v.kind === 'raid') {
      // a raid: a ring of player characters round a big monster, the melee close in, the casters
      // further back casting; the monster turns on them and breathes on them now and then
      const heroes = await loadHeroes(v.heroes, 'raid');
      const robed = (m) => wearer(m.file)?.armor >= 10, casters = heroes.filter(robed), melee = heroes.filter((m) => !robed(m));
      const fm = (v.foeVariant !== undefined && await loadModel(`${zone}_${v.foe}_v${v.foeVariant}`)) || await loadModel(fileOf(v.foe));
      if (!heroes.length || !fm) continue;
      const fh = v.foeHeight || 40;
      height = fh;
      const boss = spawn(fm, fh, c.clone(), rnd() * Math.PI * 2, { fighter: true, raidBoss: true, breath: !!v.breath, cool: 2 + rnd() * 2, name: v.foeName });
      boss.radius = fh * 0.3;
      if (v.foeName) named.push({ name: v.foeName, actor: boss, pos: c.clone(), height: fh });
      const count = v.count || 18, arc = v.arc ?? Math.PI * 1.6, a0 = rnd() * Math.PI * 2;
      boss.raid = [];
      let backRow = 0, frontRow = 0;
      for (let k = 0; k < count; k++) {
        const caster = casters.length > 0 && (!melee.length || k % 3 === 2);                     // a third of the raid casts from further back
        const ang = a0 + (k / Math.max(1, count - 1) - 0.5) * arc + (rnd() - 0.5) * 0.12;
        const r = R * (caster ? 1.35 : 1) + (rnd() - 0.5) * 4;
        const x = c.x + Math.cos(ang) * r, z = c.z + Math.sin(ang) * r;
        const y = groundAt(x, z, c.y + 20);
        if (y === null || Math.abs(y - c.y) > 20 || onRoadAt(x, z, y)) continue;
        const at = new THREE.Vector3(x, y, z);
        const m = caster ? casters[backRow++ % casters.length] : melee[frontRow++ % melee.length];
        const h = spawn(m, heightOf(m), at, faceYaw(c.clone().sub(at).setY(0).normalize()),
          { fighter: true, caster, role: 'raid' });
        if (h.attack.length) { h.idle?.stop(); h.swing = rnd() * 2; h.attack[0].play(); h.attack[0].time = rnd(); }
        boss.raid.push(h);
        if (caster) fights.push({ hero: h, foe: boss, cast: 1 + rnd() * 4 });
      }
      if (boss.attack.length) { boss.idle?.stop(); boss.swing = 0; boss.attack[0].play(); }
    } else if (v.kind === 'train' && v.route?.length > 1) {
      // a monk "training" a pack down a hall: he runs the planned route end to end and back, the
      // pack strung out along his trail
      const hm = await loadModel(fileOf(v.hero)), fm = await loadModel(fileOf(v.foe));
      if (!hm || !fm) continue;
      const route = v.route.map((q) => new THREE.Vector3(q[0], q[1], q[2]));
      const cum = [0];
      for (let k = 1; k < route.length; k++) cum.push(cum[k - 1] + route[k].distanceTo(route[k - 1]));
      const fh = v.foeHeight || 8;
      height = Math.max(fh, 6);
      c = route[Math.floor(route.length / 2)].clone();
      const runner = spawn(hm, heightOf(hm), route[0].clone(), 0, { fixed: true });
      if (runner.run) { runner.idle?.stop(); runner.run.timeScale = THREE.MathUtils.clamp(20 / runner.runSpeed, 0.5, 2); runner.run.play(); }
      const pack = [];
      for (let k = 0; k < (v.count || 6); k++) {
        const f = spawn(fm, fh * (0.9 + rnd() * 0.2), route[0].clone(), 0, { fixed: true });
        const clip = f.run || f.walk;
        if (clip) { f.idle?.stop(); clip.timeScale = THREE.MathUtils.clamp(20 / (clip === f.run ? f.runSpeed : f.walkSpeed), 0.5, 2.5); clip.play(); }
        pack.push({ s: f, gap: (fh * 0.9 + 5) * (k + 1.3), side: (rnd() - 0.5) * fh * 0.6 });
      }
      const len = cum.at(-1);
      const scale = Math.min(1, len * 0.84 / pack.at(-1).gap);
      for (const m of pack) { m.gap *= scale; m.side = THREE.MathUtils.clamp(m.side, -0.6, 0.6); }
      runner.train = { pts: route, cum, len, pos: Math.max(len / 2, pack.at(-1).gap), speed: 20,
        pack: [{ s: runner, gap: 0, side: 0 }, ...pack] };
    } else if (v.kind === 'train') {
      // (no planned route: the old ring) a monk "training" a pack round in a loop
      const hm = await loadModel(fileOf(v.hero)), fm = await loadModel(fileOf(v.foe));
      if (!hm || !fm) continue;
      const fh = v.foeHeight || 8;
      height = Math.max(fh, 6);
      let R2 = R;
      const ringOnRoad = (r) => Array.from({ length: 24 }, (_, k) => k / 24 * Math.PI * 2)
        .some((a) => { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; const y = groundAt(x, z, c.y + 20) ?? c.y; return onRoadAt(x, z, y) || Math.abs(y - c.y) > 15; });
      while (R2 > 10 && ringOnRoad(R2)) R2 *= 0.85;
      if (ringOnRoad(R2)) {
        const bad = Array.from({ length: 24 }, (_, k) => k / 24 * Math.PI * 2).map((a) => { const x = c.x + Math.cos(a) * R2, z = c.z + Math.sin(a) * R2; const y = groundAt(x, z, c.y + 20); return [Math.round(x), Math.round(z), y === null ? null : Math.round(y), y !== null && onRoadAt(x, z, y)]; });
        console.warn(`vignette "${v.title}": no room for its ring at ${c.toArray().map(Math.round)} (r ${R2.toFixed(0)})`, JSON.stringify(bad.filter((b) => b[2] === null || b[3] || Math.abs(b[2] - c.y) > 15).slice(0, 6)));
        continue;
      }
      const w = 20 / R2;                               // the monk runs ~20 units a second
      const runner = spawn(hm, heightOf(hm), c.clone(), 0, { fixed: true });
      runner.circle = { c, R: R2, ang: 0, w };
      if (runner.run) { runner.idle?.stop(); runner.run.timeScale = THREE.MathUtils.clamp(20 / runner.runSpeed, 0.5, 2); runner.run.play(); }
      for (let k = 0; k < (v.count || 6); k++) {
        const f = spawn(fm, fh * (0.9 + rnd() * 0.2), c.clone(), 0, { fixed: true });
        f.circle = { c, R: R2 + (rnd() - 0.5) * 4, ang: -(fh * 0.9 + 6) / R2 * (k + 1.2), w };
        const clip = f.run || f.walk;
        if (clip) { f.idle?.stop(); clip.timeScale = THREE.MathUtils.clamp(20 / (clip === f.run ? f.runSpeed : f.walkSpeed), 0.5, 2.5); clip.play(); }
      }
    } else if (v.kind === 'herd') {
      const m = await loadModel(fileOf(v.model));
      if (!m) continue;
      height = v.height || 12;
      for (let k = 0; k < (v.count || 3); k++) {
        const at = near(c, R, undefined, true);
        if (!at || placed.some(o => o.npc.position.distanceTo(at) < o.radius + height * 0.5)) continue;
        const s2 = spawn(m, height * (0.9 + rnd() * 0.2), at, rnd() * Math.PI * 2, { fixed: true });
        s2.roam = { c, R, target: null, wait: rnd() * 3 };
      }
    }
    shot({ pos: c, height, radius: v.kind === 'raid' ? R * 1.4 : R, title: v.title, follow: v.kind === 'kite' ? placed.slice(-2) : null });
  }
  if (!shots.length && feature) shots.push({ pos: feature.pos.clone(), height: feature.height, radius: 0, actor: feature.actor });

  // { kind: 'wade', title, models, count, height, water, depth, swim }: the zone's people of the sea
  // (mermaids) at its surface beside the course, `depth` of them under the water (0.5: waist deep),
  // watching the race - each turns to the karts going by; `swim` of them swim: a slow circle out in
  // the open water, upright, now and then diving out of sight and coming up again (the others wade).
  // `water`: the sea's surface (default: the track's `sea`)
  // the lowest point of a body in the pose it shows now, from its origin (a clip is not always drawn
  // from the feet: swimming, a mermaid curls her tail up and sat on the water, tail and all)
  function lowest(s) {
    s.mixer.update(0);
    s.npc.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(s.npc, true).min.y - s.npc.position.y;
  }
  // A causeway can have water on both sides. Keep each school in its own bay.
  function waterSides(v) { return v.side === 'left' ? [-1] : v.side === 'right' ? [1] : [1, -1]; }
  async function placeWaders(v) {
    const looks = (await Promise.all(v.models.map((m) => loadModel(fileOf(m))))).filter(Boolean);
    if (!looks.length) return;
    const H = v.height || 6, sink = H * (v.depth ?? 0.5), water = v.water ?? data.sea;
    let first = null;
    const group = v.group || 3;                          // a few together at each spot, watching
    for (let k = 0; k < (v.count || 10); k++) {
      const base = Math.floor(((Math.floor(k / group) + 0.5) / Math.ceil(v.count / group)) * track.n) + (k % group) * 2;
      for (let tryI = 0; tryI < 12; tryI++) {
        const i = (base + tryI * 5) % track.n, p = track.path[i], tan = track.tangent(i), side = new THREE.Vector3(-tan.z, 0, tan.x);
        let at = null;
        // the sea side, out past the road's edge to where the water is deep enough and where a
        // racer sees them from the chase camera over the low wall at the road's
        // edge (2.6 high), chest and head - nearer in, the wall hides them
        for (const sg of waterSides(v)) {
          const edge = roadEdge(i, sg) + 1, eye = p.y + LENS.up, shoulders = water - sink + H * 0.6;
          // the wall stands on the road's own surface at its edge (higher than the middle on a camber);
          // a side with no wall (an open beach) hides only what is below the road's edge
          const ex = p.x + side.x * edge * sg, ez = p.z + side.z * edge * sg;
          const walled = ((sg > 0 ? track.railR : track.railL)?.[i] ?? 0) < Infinity;
          const wallTop = Math.max(p.y, groundAt(ex, ez, p.y + 15) ?? p.y) + (walled ? 3 : 0.5);
          if (wallTop >= eye - 0.5) continue;                                 // the wall is at eye height: nothing beyond shows
          for (let d = edge + 12; d < edge + (v.side ? 75 : 320) && !at; d += 4) {
            if (eye - ((eye - wallTop) * d) / edge > shoulders) continue;     // still behind the wall
            const x = p.x + side.x * d * sg, z = p.z + side.z * d * sg;
            const bed = groundAt(x, z, water + 20);
            if (bed !== null && bed <= water - sink - 0.3 && bed > water - 400) at = new THREE.Vector3(x, water - sink, z);
          }
          if (at) break;
        }
        if (!at || tooClose(at, H * 0.5) || onRoadAt(at.x, at.z, water, 4) || !roadside(at, H, i)) continue;
        const faceRoad = faceYaw(p.clone().sub(at).setY(0).normalize());
        // a swimmer: her circle out beyond where she was found, deep water all the way round, off the road
        const out = at.clone().sub(p).setY(0).normalize(), R = 10 + rnd() * 10;
        const ring = rnd() < (v.swim ?? 0.3) && at.clone().addScaledVector(out, R + 4);
        const deep = ring && [...Array(10).keys()].every((j) => {
          const x = ring.x + Math.cos(j * 0.628) * R, z = ring.z + Math.sin(j * 0.628) * R, bed = groundAt(x, z, water + 20);
          return bed !== null && bed <= water - H - 0.5 && !onRoadAt(x, z, water, 6);
        });
        if (deep) {
          const m = looks[k % looks.length], s = spawn(m, H * (0.92 + rnd() * 0.16), at, faceRoad, { fixed: true, unarmed: true });
          const clip = s.swimClip || s.walk;
          if (clip) { s.idle?.stop(); clip.reset().play(); clip.timeScale = 0.7; clip.time = rnd() * clip.getClip().duration; }
          s.swimLoop = { c: ring.setY(water - sink - lowest(s)), R, ang: Math.atan2(at.z - ring.z, at.x - ring.x), w: ((3 + rnd() * 2) / R) * (rnd() < 0.5 ? 1 : -1),
            next: 4 + rnd() * 8, dive: 0, deep: H * 0.95 };
          first ??= s;
          break;
        }
        const s = spawn(looks[k % looks.length], H * (0.92 + rnd() * 0.16), at, faceRoad, { fixed: true, unarmed: true });
        s.npc.position.y -= lowest(s);                     // `depth` of her under, as she stands
        s.watch = { home: faceRoad };
        if (s.swimClip) s.walk = s.swimClip;               // a mermaid swims upright (L09; her L01 lies flat)
        if (rnd() < (v.swim ?? 0.3) && s.walk) {   // wading along the shore, slowly, and back
          const reach = 12 + rnd() * 25;
          const safe = [-1, -0.5, 0.5, 1].every((u) => {
            const q = at.clone().addScaledVector(tan, u * reach);
            return (groundAt(q.x, q.z, water + 5) ?? Infinity) < water - sink && !onRoadAt(q.x, q.z, water, 4);
          });
          if (safe) s.wade = { a: at.clone().addScaledVector(tan, -reach), b: at.clone().addScaledVector(tan, reach), toB: rnd() < 0.5, speed: 1.6 + rnd() };
          s.walk.timeScale = 0.55;
        }
        first ??= s;
        break;
      }
    }
    if (first) shot({ pos: first.npc.position.clone(), height: H, radius: 10, title: v.title });
  }

  // { kind: 'swim', title, model, count, height, how, out: [near, far], group, length, water }: the
  // sea's creatures in the open water on the course's sea side, `out` beyond the road's edge. The
  // sea is opaque, so they show at its surface: 'fin' - sharks circling, the dorsal fin and the top
  // of the back out of the water; 'leap' - swordfish and fish under it, now and then leaping clear
  // in an arc and diving back in (`group` of them one after another: a school; `length`: the body's
  // length over its height), with EverQuest's splash ring where they break the surface.
  // All round the lap, or over a stretch of it (`along`, `span`); a lake's surface is `water`
  async function placeSwimmers(v) {
    const ms = (await Promise.all((v.models || [v.model]).map((m) => loadModel(fileOf(m))))).filter(Boolean);
    if (!ms.length) return;
    const water = v.water ?? data.sea, H = v.height || 5, [o0, o1] = v.out || [30, 200], group = v.group || 1;
    const deep = (x, z, need) => { const bed = groundAt(x, z, water + 20); return bed === null || bed < water - need; };
    const n = Math.ceil((v.count || 4) / group);
    let first = null;
    for (let g = 0; g < n; g++) {
      const m = ms[g % ms.length];                       // (several kinds: a school of each)
      const base = Math.floor(((v.along ?? v.phase ?? 0) + ((g + 0.5) / n) * (v.span ?? 1)) * track.n);   // all round the lap, or a stretch of it
      for (let tryI = 0; tryI < 16; tryI++) {
        const i = track.idx(base + tryI * (v.span ? (tryI % 2 ? 4 : -4) : 9)), p = track.path[i], tan = track.tangent(i), side = new THREE.Vector3(-tan.z, 0, tan.x);
        const R = v.how === 'fin' ? 8 + rnd() * 10 : 6 + rnd() * 8;    // its circle / where it leaps
        let c = null;
        for (const sg of waterSides(v)) {
          const d = roadEdge(i, sg) + o0 + rnd() * (o1 - o0);
          const x = p.x + side.x * d * sg, z = p.z + side.z * d * sg;
          // deep water all round it (a shark's belly, a diving fish, a crocodile to the tip of its tail),
          // and well clear of the course
          const ok = [0, 1, 2, 3, 4].every((k) => {
            const a = (k * Math.PI) / 2, r = k ? R + H * (v.length || 1.2) / 2 : 0, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r;
            return deep(qx, qz, v.how === 'fin' ? H * (v.depth ?? 0.62) + 1 : H * 1.3) && !onRoadAt(qx, qz, water, 14);
          });
          if (ok) { c = new THREE.Vector3(x, water, z); break; }
        }
        if (!c || tooClose(c, R) || !roadside(c, v.how === 'fin' ? H * 0.5 : H * 1.6, i)) continue;
        if (v.how === 'fin') {
          const s = spawn(m, H * (0.9 + rnd() * 0.2), c.clone(), 0, { fixed: true, unarmed: true });
          const dir = rnd() < 0.5 ? 1 : -1;
          s.radius = R;
          s.swim = { how: 'fin', c, R, ang: rnd() * Math.PI * 2, w: (dir * (v.speed || 9)) / R, dir,
            y: water - s.height * (v.depth ?? 0.62), t: rnd() * 6 };
          s.npc.rotation.order = 'YXZ';
          if (s.swimClip) { s.idle?.stop(); s.swimClip.play(); }
          first ??= s;
        } else {
          const school = { c, R, tangent: tan.clone().setY(0).normalize(), cool: 0, wait: 1 + rnd() * 5, len: H * (v.length || 2.6), going: 0, members: group };
          for (let k = 0; k < group; k++) {
            const s = spawn(m, H * (0.9 + rnd() * 0.2), c.clone().setY(water - H * 4), 0, { fixed: true, unarmed: true });
            s.radius = R;
            // (deep under the opaque sea until it leaps: never hidden and shown again - nothing pops)
            s.npc.rotation.order = 'YXZ';
            s.swim = { how: 'leap', school, k, water, t: null };
            if (s.swimClip) { s.idle?.stop(); s.swimClip.play(); }
            first ??= s;
          }
        }
        break;
      }
    }
    const at = first?.swim.c ?? first?.swim.school.c;
    if (at) shot({ pos: at.clone(), height: H * 2.5, radius: first.radius, title: v.title });
  }
  // a splash: EverQuest's ring opening on the water where a fish breaks the surface
  const ringTex = new THREE.TextureLoader().load('fx/weather_rainring.png');
  ringTex.colorSpace = THREE.SRGBColorSpace;
  const ringGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const splashes = [];
  const splash = (at, size) => {
    for (let k = 0; k < 2; k++) {
      const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0 }));
      mesh.position.copy(at).setY(at.y + 0.08);
      scene.add(mesh);
      splashes.push({ mesh, t: -k * 0.2, size });
    }
  };
  // one step of a creature of the sea (placeSwimmers)
  function swimStep(s, dt, karts) {
    const W = s.swim;
    if (W.how === 'fin') {                                // round its circle, banking into it, the fin cutting the water
      W.ang += W.w * dt;
      W.t += dt;
      s.npc.position.set(W.c.x + Math.cos(W.ang) * W.R, W.y + Math.sin(W.t * 1.3) * 0.12, W.c.z + Math.sin(W.ang) * W.R);
      s.npc.rotation.y = faceYaw(new THREE.Vector3(-Math.sin(W.ang) * W.dir, 0, Math.cos(W.ang) * W.dir));
      s.npc.rotation.z = -W.dir * 0.12;
      return;
    }
    const S = W.school;                                   // a leap: the school's next one, member after member
    if (W.k === 0 && !S.going) {
      S.cool -= dt;
      S.wait -= dt;
      // A passing pack startles the school while it is still ahead of the chase camera.
      if (S.cool <= 0 && karts.some((k) => {
        const ahead = S.c.clone().sub(k.pos);
        return ahead.lengthSq() < 165 ** 2 && ahead.dot(k.forward()) > 65;
      })) S.wait = 0;
    }
    if (W.k === 0 && !S.going && S.wait <= 0) {
      S.cool = 6;
      // Swim along the bank. The old random heading could send a swordfish onto the sand.
      S.dir = S.tangent.clone().multiplyScalar(rnd() < 0.5 ? -1 : 1);
      S.dist = Math.min(S.len * (2.5 + rnd() * 2), 2 * S.R);
      S.from = S.c.clone().addScaledVector(S.dir, -S.dist / 2);
      S.h = S.len * (0.6 + rnd() * 0.4);
      S.dur = Math.sqrt((8 * (S.h + S.len * 0.3)) / 45);  // a fall under (game) gravity of 45
      S.going = S.members;
      for (const o of placed) if (o.swim?.school === S) o.swim.t = -o.swim.k * 0.22 - 0.001;
    }
    if (W.t === null) return;
    const before = W.t;
    W.t += dt;
    if (W.t < 0) return;
    const u = Math.min(1, W.t / S.dur), lat = new THREE.Vector3(-S.dir.z, 0, S.dir.x).multiplyScalar((W.k % 2 ? 1 : -1) * Math.ceil(W.k / 2) * s.height * 0.9);
    const from = S.from.clone().add(lat), rise = S.h + S.len * 0.3;
    if (before < 0) splash(from.clone().setY(W.water), S.len * 1.4);
    const p = from.clone().addScaledVector(S.dir, S.dist * u);
    p.y = W.water - S.len * 0.3 + rise * 4 * u * (1 - u) - s.height * 0.5;
    s.npc.position.copy(p);
    s.npc.rotation.y = faceYaw(S.dir);
    s.npc.rotation.x = Math.atan2((rise * 4 * (1 - 2 * u)) / S.dur, S.dist / S.dur);
    if (u >= 1) {                                         // back in: under the water till the next leap
      splash(p.clone().setY(W.water), S.len * 1.6);
      s.npc.position.y = W.water - s.height * 4;           // back down out of sight
      W.t = null;
      S.going -= 1;
      if (S.going <= 0) { S.going = 0; S.wait = 3 + rnd() * 7; }
    }
  }

  // { kind: 'ship', title, model, height, water, keel, loop: { center: [x, y], rx, ry } (EQ), speed,
  //   crew: [pc files], crewCount, deck: [y, x0, x1, half] }: a ship sailing a loop round the course,
  //   rolling gently, its passengers at the rails looking out (deck in the model's own units: height
  //   above its keel, from stern to bow along it, half its beam)
  async function placeShip(v) {
    const m = await loadModel(fileOf(v.model));
    if (!m) return;
    const scale = v.height / m.height;
    const L = v.loop, cx = L.center[0], cz = -L.center[1];
    const dir = v.clockwise === false ? 1 : -1;
    const at = (u) => { const a = L.from + dir * u * Math.PI * 2; return new THREE.Vector3(cx + L.rx * Math.cos(a), 0, cz - L.ry * Math.sin(a)); };
    // where it is as the race starts: a little before the point nearest the start line, so it sails
    // past the field early on
    // (or where its loop says: `start`, in degrees)
    const start = track.path[track.start ?? 0];
    let best = THREE.MathUtils.degToRad(L.start ?? 0), bd = Infinity;
    for (let a = 0; a < 360 && L.start === undefined; a += 2) {
      const q = new THREE.Vector3(cx + L.rx * Math.cos(a * Math.PI / 180), 0, cz - L.ry * Math.sin(a * Math.PI / 180));
      const d = q.distanceToSquared(start.clone().setY(0));
      if (d < bd) { bd = d; best = a * Math.PI / 180; }
    }
    L.from = best - dir * (v.lead ?? 0.06) * Math.PI * 2;
    let len = 0;
    for (let k = 0; k < 200; k++) len += at(k / 200).distanceTo(at((k + 1) / 200));
    const y = v.water - (v.keel ?? 9);
    const ship = spawn(m, v.height, at(0).setY(y), 0, { fixed: true, unarmed: true });
    ship.npc.rotation.order = 'YXZ';
    ship.ship = { at, len, u: 0, y, speed: v.speed || 30, t: rnd() * 10 };
    // the passengers, along both rails
    const crew = await loadHeroes(v.crew || ['pc_HUM_a0']);
    const [deckY, x0, x1, half] = v.deck;
    const n = v.crewCount || 8;
    for (let k = 0; k < n && crew.length; k++) {
      const sideSg = k % 2 ? 1 : -1, along = x0 + ((Math.floor(k / 2) + 0.5) / Math.ceil(n / 2)) * (x1 - x0);
      const c = spawn(crew[k % crew.length], heightOf(crew[k % crew.length]), new THREE.Vector3(), 0, { fixed: true, unarmed: true, crowd: true });
      ship.npc.add(c.npc);                              // rides with the ship (the model's own axes: it faces -z)
      c.npc.position.set(sideSg * half, deckY, -along);
      c.npc.rotation.y = faceYaw(new THREE.Vector3(sideSg, 0, 0));   // out over the rail
      c.npc.scale.multiplyScalar(1 / scale);
      c.aboard = ship;
    }
  }

  // (checks: ?nolife - none of it; ?life=0,3 - only those entries)
  const lifeFor = (list) => {
    const q = new URLSearchParams(location.search);
    if (q.has('nolife')) return [];
    return q.has('life') ? q.get('life').split(',').map(Number).map((k) => list[k]).filter(Boolean) : list;
  };
  // --- 3b. the zone's own life (life.js, `life` in the track): loopers, workers and crafters,
  // onlookers who react to the karts, conflicts, and the scenes that tell a story
  const life = await placeLife({ rnd, scene, track, data, spawn, loadModel, loadHeroes, heightOf, fileOf, scenePlace, near, groundAt,
    wet, onRoadAt, awayFrom, setAct, turnTo, faceYaw, spells, clearRun, placed,
    flightClear, roadside, sight: (o, intro) => { sights.push(o); if (intro) shots.push(o); } }, lifeFor(data.life || []));

  // --- 4. the crowd: the zone's adventurers (its `people`) packed two deep along both sides of the
  // start straight, and small knots of them stopped by the road round the lap to watch - all of
  // them cheering and waving the karts by
  {
    // (a third of them visitors of every race: a crowd of only gnomes and dwarves hides behind the wall)
    const crowd = await loadHeroes(), visitors = await loadHeroes(WARDROBE.visitors);
    let local = 0, guest = 0;
    const line = (i, sg, depth) => {                    // one onlooker just past the road's wall
      const p = track.path[i], tan = track.tangent(i), side = new THREE.Vector3(-tan.z, 0, tan.x).multiplyScalar(sg);
      const m = visitors.length && rnd() >= 0.65 ? visitors[guest++ % visitors.length] : crowd[local++ % crowd.length], h = heightOf(m);
      const d = roadEdge(i, sg) + 4 + depth + rnd() * 1.2;
      const at = p.clone().addScaledVector(side, d).addScaledVector(tan, (depth > 4 ? 2.5 : 0) + rnd() - 0.5);
      const y = groundAt(at.x, at.z, p.y + 15);
      if (y === null || Math.abs(y - p.y) > 8 || wet(at.x, y, at.z) || onRoadAt(at.x, at.z, y, 0.5)) return;
      at.y = y;
      if (placed.some(s => s.npc.position.distanceTo(at) < h * 0.33 + Math.max(s.radius, s.height * 0.31))) return;
      if (!roadside(at, h, i)) return;
      if (cast(collider, p.clone().add(new THREE.Vector3(0, 4, 0)), side, d - 1)) return;   // a wall, a cliff: not there
      const s = spawn(m, h, at, faceYaw(side.clone().negate()) + (rnd() - 0.5) * 0.6, { crowd: true, unarmed: true });
      s.radius = h * 0.2;
      s.fan = { cool: rnd() * 2, home: s.npc.rotation.y, reach: 50 + rnd() * 32 };
    };
    if (crowd.length) {
      for (let step = -18; step <= 22; step += 3) {
        if (track.open && (step < 0 || step >= track.n)) continue;
        for (const sg of [1, -1]) for (const depth of [1.5, 6]) line(track.idx(step), sg, depth);
      }
      // knots of onlookers round the lap, on alternate sides (three: each zone's own onlookers, its
      // `life`, line the rest of the lap)
      const knots = 3;
      for (let k = 0; k < knots; k++) {
        const i0 = Math.floor(((k + 0.6) / (knots + 0.4)) * track.n), sg = k % 2 ? 1 : -1, n = 3 + Math.floor(rnd() * 3);
        for (let j = 0; j < n * 2; j++) line(track.idx(i0 + Math.floor(j / 2) * 2), sg, 1.5 + (j % 2) * 4.5);
      }
    }
  }

  // the mouth: the tip of the jaw (the jaw vertex furthest from its bone), followed through
  // the animation, and the way the snout points (head bone -> jaw tip)
  const jawOf = (s) => {
    // the mouth: the lower jaw's tip and the upper snout's tip (searched over every piece of the
    // model - EQ splits a dragon into a mesh per texture), kept in their bones' spaces so the
    // mouth follows the animation; the breath leaves from between them, just inside
    if (s.jaw !== undefined) return s.jaw;
    s.jaw = null;
    const meshes = [];
    s.npc.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
    if (!meshes.length) return null;
    const bones = meshes[0].skeleton.bones;
    const ji = bones.findIndex((b) => /JA_TRACK$/.test(b.name)), hi = bones.findIndex((b) => /HE_TRACK$/.test(b.name));
    if (ji < 0 || hi < 0) return null;
    const v = new THREE.Vector3();
    const jawPts = [], headPts = [];                       // model space at the bind pose
    for (const m of meshes) {
      const pos = m.geometry.getAttribute('position'), si = m.geometry.getAttribute('skinIndex');
      for (let k = 0; k < pos.count; k++) {
        const b = si.getX(k);
        if (b !== ji && b !== hi) continue;
        v.fromBufferAttribute(pos, k).applyMatrix4(m.bindMatrix);
        (b === ji ? jawPts : headPts).push(v.clone());
      }
    }
    if (!jawPts.length || !headPts.length) return null;
    const bindOf = (i) => new THREE.Matrix4().copy(meshes[0].skeleton.boneInverses[i]).invert();
    const jawO = new THREE.Vector3().setFromMatrixPosition(bindOf(ji)), headO = new THREE.Vector3().setFromMatrixPosition(bindOf(hi));
    let jawTip = jawPts[0];                                // the lower jaw's tip: furthest from its hinge
    for (const q of jawPts) if (q.distanceTo(jawO) > jawTip.distanceTo(jawO)) jawTip = q;
    const fwd = jawTip.clone().sub(headO).normalize();
    let snout = headPts[0];                                // the upper snout's tip: furthest forward
    for (const q of headPts) if (q.clone().sub(headO).dot(fwd) > snout.clone().sub(headO).dot(fwd)) snout = q;
    const inv = (i) => meshes[0].skeleton.boneInverses[i];
    s.jaw = { bone: bones[ji], head: bones[hi], tip: jawTip.clone().applyMatrix4(inv(ji)), snout: snout.clone().applyMatrix4(inv(hi)) };
    return s.jaw;
  };
  const mouth = (s) => {
    const f = new THREE.Vector3(-Math.sin(s.npc.rotation.y), 0, -Math.cos(s.npc.rotation.y));
    const jaw = jawOf(s);
    if (!jaw) return { at: s.npc.position.clone().add(new THREE.Vector3(0, s.height * 0.72, 0)).addScaledVector(f, s.height * 0.45), dir: f };
    s.npc.updateMatrixWorld(true);
    const lower = jaw.tip.clone().applyMatrix4(jaw.bone.matrixWorld);
    const upper = jaw.snout.clone().applyMatrix4(jaw.head.matrixWorld);
    const head = new THREE.Vector3().setFromMatrixPosition(jaw.head.matrixWorld);
    const tip = lower.clone().lerp(upper, 0.5);            // the middle of the open mouth
    const dir = tip.clone().sub(head);
    const at = tip.clone().lerp(head, 0.12);               // just inside it
    return { at, dir: dir.lengthSq() > 1e-6 ? dir.normalize() : f };
  };
  // a jet of EQ fire from the dragon's mouth to a point on the ground
  function breathe(s, target, eqfx) {
    if (!eqfx) return;
    s.cool = 6 + rnd() * 4;
    const jets = 9;
    for (let j = 0; j < jets; j++) (s.jets ??= []).push({ t: -j * 0.14, target: target.clone(), eqfx, fx: null });
    const clip = s.fidget;                            // (T06 flattens a dragon's wing across the floor)
    if (clip) { clip.reset().setLoop(THREE.LoopOnce, 1); clip.clampWhenFinished = false; clip.play(); }
  }

  const sphere = new THREE.Sphere();
  const ACTIVE_R = 150;                                      // nearer than this (and seen): full update
  let frameNo = 0;
  // a head turned to follow a kart (s.look: radians to the left (+) of where the body faces, eased
  // by life.js), laid over the animation's own head pose round the world's up axis. The mixer writes a
  // bone only when its animated value changes: a head held still (a giant standing) keeps the turned
  // one, and turning that again every frame spun it round. So the turn always starts from the pose
  // the animation gave (s.headPose), and leaves it again when the look ends.
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qTurn = new THREE.Quaternion();
  function aimHead(s) {
    const h = s.head;
    if (!h) return;
    const untouched = s.headSet?.equals(h.quaternion);          // the mixer left our turned head alone
    if (!(Math.abs(s.look) >= 0.01)) {                         // (no look: also one never set)
      if (untouched) h.quaternion.copy(s.headPose);
      s.headSet = null;
      return;
    }
    if (untouched) h.quaternion.copy(s.headPose);
    else (s.headPose ??= new THREE.Quaternion()).copy(h.quaternion);
    h.parent.updateWorldMatrix(true, false);
    h.parent.getWorldQuaternion(qa);
    qb.copy(qa).multiply(h.quaternion);
    qTurn.setFromAxisAngle(UP, s.look);
    qb.premultiply(qTurn);
    h.quaternion.copy(qa.invert().multiply(qb));
    (s.headSet ??= new THREE.Quaternion()).copy(h.quaternion);
  }
  function update(dt, karts = [], eqfx = null, cameras = []) {
    if (cameras.length) look(cameras);
    for (const sp of splashes) {                             // the rings open and fade
      sp.t += dt;
      const u = sp.t / 0.9;
      if (u < 0) continue;
      sp.mesh.scale.setScalar(sp.size * (0.35 + 1.4 * Math.min(u, 1)));
      sp.mesh.material.opacity = 0.85 * Math.max(0, 1 - u);
      if (u >= 1) { scene.remove(sp.mesh); sp.mesh.material.dispose(); sp.done = true; }
    }
    if (splashes.some((sp) => sp.done)) splashes.splice(0, splashes.length, ...splashes.filter((sp) => !sp.done));
    for (const C of camps) campStep(C, dt);
    for (const G of trips) tripStep(G, dt);
    life?.update(dt, karts, eqfx);
    const DT = dt;
    frameNo++;
    for (const s of placed) {
      // out of the camera's view or far off (a speck at most) it is not drawn, and its animation
      // waits - caught up when it is in view again (skinned meshes are never culled by three.js:
      // their bounds do not follow the animation)
      const wasShown = s.shown;
      if (cameras.length) {
        // Passengers are in ship-local coordinates. Test them in world space
        // and put their rigs to sleep when the vessel is out of frame.
        if (s.aboard) s.npc.getWorldPosition(sphere.center);
        else sphere.center.copy(s.npc.position);
        sphere.center.y += s.height * 0.5;
        sphere.radius = Math.max(s.height * 3, 8);
        // (drawn out to the fog's far edge, like the zone: a fixed 1100 popped dragons in and out
        // in the zones that see further)
        const show = inSight(sphere);
        if (show !== s.shown) { s.shown = show; for (const m of s.meshes) m.visible = show; }
      }
      // the update budget, by tier: 0 - in view and near (or reacting to a kart): its animation and
      // its behaviour every frame; 1 - in view but far: its animation every two to five frames, its
      // behaviour (reactions, its errands) ten times a second, only movement every frame; 2 - out of
      // view: its animation waits (caught up the moment it is seen) and its behaviour runs twice a
      // second on the time gone by - where it walks is worked out from the time, never simulated
      const distance2 = s.shown ? eyeDist2(s.aboard ? sphere.center : s.npc.position) : Infinity;
      s.tier = !s.shown ? 2 : s.reacting || distance2 < ACTIVE_R * ACTIVE_R ? 0 : 1;
      s.lag = (s.lag || 0) + DT;
      // A distant silhouette still moves smoothly along its route. Sample
      // the skeleton less often once it's under about ten pixels at 1080p.
      const stride = distance2 > (s.height * 60) ** 2 ? 5 : 2;
      s.posed = s.tier === 0 || (s.tier === 1 && (!wasShown || (frameNo + s.npc.id) % stride === 0));
      if (s.posed) { s.mixer.update(s.lag); s.lag = 0; if (s.head) aimHead(s); }
      s.acc = (s.acc || 0) + DT;
      const mover = s.swim || s.swimLoop || s.ship || s.circle || s.train || s.patrol || s.roam || s.hover || s.go || s.life?.move;
      if (!s.train && !s.swim && s.acc < (s.tier === 2 ? 0.5 : s.tier === 1 && !mover ? 0.1 : 0)) continue;
      dt = s.acc;
      s.acc = 0;
      if (s.aboard) continue;                                // a ship's passenger: rides along, idles
      if (s.trip) continue;                                  // running with its group (tripStep)
      if (s.fan) { fanStep(s, dt, karts); continue; }        // an onlooker
      if (s.life && life.step(s, dt, karts)) continue;       // the zone's life (life.js): moving on its own
      if (s.jobs) { memberStep(s, dt); continue; }           // a camp's adventurer, the monster they camp, the zone's life
      if (s.swim) { swimStep(s, dt, karts); continue; }             // a creature of the sea
      if (s.ship) {                                          // round its loop, rolling a little on the swell
        const S = s.ship;
        S.t += dt;
        S.u = (S.u + (dt * S.speed) / S.len) % 1;
        const p = S.at(S.u), q = S.at((S.u + 0.003) % 1);
        s.npc.position.set(p.x, S.y + Math.sin(S.t * 0.8) * 0.35, p.z);
        s.npc.rotation.set(Math.sin(S.t * 0.55) * 0.012, faceYaw(q.sub(p).setY(0).normalize()), Math.sin(S.t * 0.7) * 0.025);
        continue;
      }
      if (s.hover) {                                          // a flyer bobs where it floats
        s.bob += dt * 1.7;
        s.npc.position.y = s.gy + s.hover + Math.sin(s.bob) * Math.min(3, s.hover * 0.18);
      }
      if (s.swimLoop) {                                       // a mermaid swimming her circle, diving now and then
        const W = s.swimLoop;
        W.ang += W.w * dt;
        if ((W.next -= dt) <= 0 && !W.dive) W.dive = 3.5 + rnd() * 2;     // under for a few seconds, then up again
        let down = 0;
        if (W.dive) { W.dive = Math.max(0, W.dive - dt); const u = W.dive; down = Math.min(1, Math.min(u, 4 - u) / 0.8); if (!W.dive) W.next = 6 + rnd() * 10; }
        s.npc.position.set(W.c.x + Math.cos(W.ang) * W.R, W.c.y - THREE.MathUtils.smoothstep(down, 0, 1) * W.deep, W.c.z + Math.sin(W.ang) * W.R);
        s.npc.rotation.y = faceYaw(new THREE.Vector3(-Math.sin(W.ang), 0, Math.cos(W.ang)).multiplyScalar(Math.sign(W.w)));
        continue;
      }
      if (s.watch) {                                          // a wader: turns to the nearest kart going by
        let near = null, nd = 90 * 90;
        for (const k of karts) { const d = k.pos.distanceToSquared(s.npc.position); if (d < nd) { nd = d; near = k; } }
        if (s.wade && !near) {
          const W = s.wade, to = (W.toB ? W.b : W.a).clone().sub(s.npc.position).setY(0);
          if (to.length() < 0.6) W.toB = !W.toB;
          else {
            to.normalize();
            s.npc.position.addScaledVector(to, W.speed * dt);
            if (!s.walk.isRunning()) { s.walk.reset().play(); s.idle?.stop(); }
            s.npc.rotation.y += Math.atan2(Math.sin(faceYaw(to) - s.npc.rotation.y), Math.cos(faceYaw(to) - s.npc.rotation.y)) * Math.min(1, dt * 3);
            continue;
          }
        }
        if (s.walk?.isRunning() && s.wade) { s.walk.stop(); s.idle?.reset().play(); }
        const want = near ? faceYaw(near.pos.clone().sub(s.npc.position).setY(0).normalize()) : s.watch.home;
        s.npc.rotation.y += Math.atan2(Math.sin(want - s.npc.rotation.y), Math.cos(want - s.npc.rotation.y)) * Math.min(1, dt * 2.5);
      }
      if (s.jets) {
        for (const j of s.jets) {
          j.t += dt;
          if (j.t < 0) continue;
          if (!j.from) {                                     // leaves the mouth where it is now, out along the snout
            const m = mouth(s);
            const toT = j.target.clone().sub(m.at);
            j.len = toT.length();
            j.from = m.at;
            j.dir = m.dir.clone().multiplyScalar(0.7).add(toT.normalize().multiplyScalar(0.3)).normalize();   // out along the snout
            j.pos = j.from.clone();
          }
          const u = Math.min(1, j.t / 0.9);
          j.pos = j.from.clone().addScaledVector(j.dir, j.len * u);
          if (!j.fx) { j.a = pointAnchor(() => j.pos, () => j.dir); j.fx = j.eqfx.play('fireball', 1, j.a, 0.9); j.eqfx.play('fireball', 2, j.a, 0.9); }
          if (u >= 1 && !j.done) { j.done = true; j.fx.stop(); j.eqfx.play('fireball', 2, j.a, 0.8); }
        }
        s.jets = s.jets.filter((j) => !j.done);
        if (!s.jets.length) s.jets = null;
      }
      if (s.breath && !s.raidBoss) {
        s.cool -= dt;
        if (s.cool <= 0) {
          const near = karts.find((k) => k.pos.distanceTo(s.npc.position) < s.height * 2.2 + 40);
          if (near) breathe(s, near.pos.clone().addScaledVector(near.forward(), 6), eqfx);
        }
      }
      if (s.raidBoss && s.raid?.length) {                   // the raid's monster: turns on one raider, then another
        s.turnT = (s.turnT ?? 0) - dt;
        if (s.turnT <= 0 || !s.target) { s.turnT = 3 + rnd() * 3; s.target = s.raid[Math.floor(rnd() * s.raid.length)]; }
        const want = faceYaw(s.target.npc.position.clone().sub(s.npc.position).setY(0).normalize());
        let dy = want - s.npc.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        s.npc.rotation.y += THREE.MathUtils.clamp(dy, -dt * 0.8, dt * 0.8);
        if (s.breath && eqfx && (s.cool -= dt) <= 0 && Math.abs(dy) < 0.3) breathe(s, s.target.npc.position.clone(), eqfx);
      }
      if (s.snarl) {                                         // a kart too close: it turns on it, snarling
        const N = s.snarl;
        if (N.t > 0) {
          N.t -= dt;
          turnTo(s, faceYaw(N.at.clone().sub(s.npc.position).setY(0).normalize()), dt, 6);
          if (N.t <= 0) setAct(s, s.patrol ? s.walk : s.idle, { speed: N.ts });
          continue;
        }
        if ((N.cool -= dt) <= 0 && s.attack.length && !s.hover) {
          const k = karts.find((q) => q.pos.distanceToSquared(s.npc.position) < (22 + s.radius) ** 2);
          N.cool = k ? 7 + rnd() * 6 : 0.3;
          if (k) { N.at = k.pos.clone(); N.ts = s.cur?.timeScale ?? 1; N.t = Math.min(2.2, setAct(s, s.attack[0], { once: true, fade: 0.15 })); continue; }
        }
      }
      if (s.fighter) {                                       // alternate the attack animations
        if (s.attack.length > 1 && (s.swing -= dt) <= 0) {
          s.swing = 1.5 + rnd() * 2;
          const [a, b] = s.attack[0].isRunning() ? s.attack : [s.attack[1], s.attack[0]];
          b.reset().play();
          a.crossFadeTo(b, 0.2, false);
        }
        continue;
      }
      if (s.train) {                                         // a training run: down the hall and back
        const T = s.train;
        T.pos = (T.pos + T.speed * dt) % (T.len * 2);
        for (const m of T.pack) {
          const { p, fwd } = trainAt(T, T.pos - m.gap, m.side);
          m.s.npc.position.copy(p);
          turnTo(m.s, faceYaw(fwd), dt, 12);
        }
        continue;
      }
      if (s.circle) {                                        // kiting: round and round
        const C = s.circle;
        C.ang += C.w * dt;
        const x = C.c.x + Math.cos(C.ang) * C.R, z = C.c.z + Math.sin(C.ang) * C.R;
        if (!C.hs) {                                         // the ground round the ring, measured once
          C.hs = Array.from({ length: 64 }, (_, k) => {
            const a = (k / 64) * Math.PI * 2;
            return groundAt(C.c.x + Math.cos(a) * C.R, C.c.z + Math.sin(a) * C.R, C.c.y + 15) ?? C.c.y;
          });
        }
        const f = ((((C.ang / (Math.PI * 2)) % 1) + 1) % 1) * 64, k = Math.floor(f) % 64;
        s.npc.position.set(x, C.hs[k] + (C.hs[(k + 1) % 64] - C.hs[k]) * (f - Math.floor(f)), z);
        s.npc.rotation.y = faceYaw(new THREE.Vector3(-Math.sin(C.ang), 0, Math.cos(C.ang)));
        continue;
      }
      if (s.roam) {                                          // wander about, stop, wander on
        const W = s.roam;
        if (W.wait > 0) {
          W.wait -= dt;
          if (W.wait <= 0) {
            const to = near(W.c, W.R, undefined, true);    // somewhere off the road
            const L = to && leg(s.npc.position, to);       // the walk there: no drop, wall or road on the way
            const ok = L && !placed.some(o => o !== s && o.npc.position.distanceTo(to) < o.radius + s.radius) && L.hs.every((h, k) => !k || Math.abs(h - L.hs[k - 1]) < 4) && clearRun(s.npc.position, to, s.npc.position.y, 1)
              && !onRoadAt(to.x, to.z, s.npc.position.y, s.height * 0.45);   // (nor a wing over the kerb)
            if (!ok) { W.wait = 1 + rnd() * 2; continue; }
            W.leg = L;
            setAct(s, s.walk, { speed: 0.7 });
          }
          continue;
        }
        const L = W.leg;
        L.u += s.walkSpeed * 0.7 * dt;                       // in step with the walk cycle
        if (L.u >= L.L) {
          W.wait = 2 + rnd() * 4;
          setAct(s, s.idle);
          continue;
        }
        legAt(L, L.u, s.npc.position);
        turnTo(s, faceYaw(L.dir), dt, 7);
        continue;
      }
      if (s.patrol) {                                       // up and down its beat (measured when placed)
        const P = s.patrol;
        if (P.pause > 0) {
          P.pause -= dt;
          const face = laneAt(P, P.u).fwd.multiplyScalar(P.dir);
          turnTo(s, faceYaw(face), dt, 3);
          if (P.pause <= 0) setAct(s, s.walk, { speed: THREE.MathUtils.clamp(P.speed / s.walkSpeed, 0.4, 2.5) });
          continue;
        }
        P.u += P.dir * P.speed * dt;
        if (P.u >= P.len || P.u <= 0) {
          P.u = THREE.MathUtils.clamp(P.u, 0, P.len);
          P.dir = -P.dir;
          P.pause = 1.1 + rnd() * 2.5;
          setAct(s, s.idle);
        }
        const { p, fwd } = laneAt(P, P.u);
        if (s.hover) { s.gy = p.y; s.npc.position.set(p.x, s.npc.position.y, p.z); }
        else s.npc.position.copy(p);
        if (!P.pause) turnTo(s, faceYaw(fwd.multiplyScalar(P.dir)), dt, 8);
        continue;
      }
      // Use game time. A wall-clock callback can fire in pause or overwrite a snarl.
      if (s.fidgetT > 0 && (s.fidgetT -= dt) <= 0 && s.cur === s.fidget) setAct(s, s.idle);
      if ((s.next -= dt) <= 0 && s.fidget && s.idle && s.fidget !== s.idle && s.cur === s.idle && s.idle.isRunning()) {
        s.next = 6 + rnd() * 8;
        s.fidgetT = setAct(s, s.fidget, { once: true });
      }
    }
    dt = DT;
    if (eqfx) {                                              // the adventurers' spells, where a racer can see them
      const mid = (s) => pointAnchor(() => s.npc.position.clone().add(new THREE.Vector3(0, s.height * 0.55, 0)));
      for (const sp of spells) {                             // (near a racer, or the intro's camera)
        if (!karts.some((k) => k.pos.distanceTo(sp.from.npc.position) < 300) && eyeDist2(sp.from.npc.position) > 300 * 300) continue;
        if (!sp.on) eqfx.play(sp.kind, 0, mid(sp.from), 0.9);
        eqfx.play(sp.kind, 2, mid(sp.to), sp.on ? 1.2 : 1.4);
      }
    }
    spells.length = 0;
    if (eqfx) {
      for (const f of fights) {                              // heroes cast real EQ spells at their foes
        if ((f.cast -= dt) > 0) continue;
        f.cast = 4 + rnd() * 7;
        if (eyeDist2(f.hero.npc.position) > 260 ** 2 && !karts.some((k) => k.pos.distanceTo(f.hero.npc.position) < 260)) continue;
        const kind = ['fireball', 'lightning', 'snare', 'wolf'][Math.floor(rnd() * 4)];
        const mid = (s) => pointAnchor(() => s.npc.position.clone().add(new THREE.Vector3(0, s.height * 0.55, 0)));
        eqfx.play(kind, 0, mid(f.hero), 0.9);
        eqfx.play(kind, 2, mid(kind === 'wolf' ? f.hero : f.foe), 1.4);
      }
    }
  }
  // (the models stay in `cache` until forgetNpcs: another race here uses them again)
  const dispose = () => { for (const s of placed) s.mixer?.stopAllAction(); };
  return { placed, fights, feature, shots, sights, camps, place: scenePlace, update, dispose, breathe: (s, target, eqfx) => breathe(s, target, eqfx) };
}

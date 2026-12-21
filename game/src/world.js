// Loads an exported EQ zone: visible geometry with EQ's baked vertex lighting, plus a
// collision mesh with a BVH for fast raycasts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

// per-zone look: background/fog colour and how strongly the baked light is applied
// Each zone's own header, as the server sends it to the client (tracks/zone_headers.json):
// which sky set of sky.wld it shows (0 = none: the horizon is the fog colour), its fog
// colour and the distances the fog runs between.
export const ZONE_HEADER = {
  'airplane.glb': { sky: 4, fog: [193, 206, 254], fogClip: [440, 3350], clip: [600, 4100] },   // room to see the next tier
  'templeveeshan.glb': { sky: 0, fog: [60, 10, 10], fogClip: [30, 300], clip: [100, 1200] },
  'kael.glb': { sky: 0, fog: [10, 10, 50], fogClip: [20, 500], clip: [300, 600] },
  'gfaydark.glb': { sky: 0, fog: [230, 255, 200], fogClip: [10, 500], clip: [250, 750] },
  'oasis.glb': { sky: 2, fog: [250, 250, 180], fogClip: [10, 800], clip: [600, 1800] },
  'everfrost.glb': { sky: 0, fog: [90, 115, 135], fogClip: [10, 1400], clip: [300, 1800] },
  'nektulos.glb': { sky: 0, fog: [80, 90, 70], fogClip: [10, 500], clip: [200, 750] },
  // (the list gives Lavastorm the normal sky, blue by day; EverQuest shows it under a red sky at every hour: its red set)
  'lavastorm.glb': { sky: 5, fog: [255, 50, 10], fogClip: [10, 800], clip: [600, 1400] },
  'fearplane.glb': { sky: 5, fog: [255, 50, 10], fogClip: [10, 1000], clip: [800, 1400] },
  'hateplane.glb': { sky: 0, fog: [128, 128, 128], fogClip: [30, 200], clip: [200, 200] },
  'growthplane.glb': { sky: 0, fog: [0, 50, 100], fogClip: [60, 1200], clip: [300, 1200] },
  'mischiefplane.glb': { sky: 0, fog: [210, 235, 210], fogClip: [60, 600], clip: [300, 800] },
  'unrest.glb': { sky: 1, fog: [70, 70, 90], fogClip: [10, 500], clip: [200, 800] },        // estimated: no header on record
  'veeshan.glb': { sky: 0, fog: [50, 0, 0], fogClip: [100, 1200], clip: [50, 1200] },
  'butcher.glb': { sky: 1, fog: [200, 220, 235], fogClip: [10, 900], clip: [500, 1600] },   // estimated: no header on record
  'northkarana.glb': { sky: 1, fog: [136, 155, 167], fogClip: [10, 1000], clip: [600, 1800] },   // no header on record: the fog measured off a Project 1999 frame at midday
  'ecommons.glb': { sky: 1, fog: [210, 215, 200], fogClip: [10, 1000], clip: [600, 1800] },   // estimated: no header on record
  'erudsxing.glb': { sky: 1, fog: [74, 69, 112], fogClip: [20, 1400], clip: [600, 2000] },   // estimated twilight over open sea; no header on record
};
// What the header does not carry: how bright the baked light is drawn (display brightness,
// as EQ's own values are), whether the zone is under the open sky (it shows its sky set; 0
// and 1 are the default sky), and the hour a race starts at. Nektulos is played at night,
// where it stays. Plane of Mischief is a forest under a canopy: its fog colour, dimmed.
export const ZONE_LOOK = {
  'airplane.glb': { ambient: 0.80, gain: 1.6, open: true, hour: 13.5, lockHour: true },
  'templeveeshan.glb': { ambient: 0.32, gain: 1.6 },
  'kael.glb': { ambient: 0.40, gain: 1.8 },
  'gfaydark.glb': { ambient: 0.45, gain: 1.4, open: true, hour: 12 },
  'oasis.glb': { ambient: 0.5, gain: 1.4, open: true, hour: 12 },
  'everfrost.glb': { ambient: 0.5, gain: 1.3, open: true, hour: 11 },
  'nektulos.glb': { ambient: 0.58, gain: 1.6, open: true, hour: 23, lockHour: true },
  'lavastorm.glb': { ambient: 0.45, gain: 1.5, open: true, hour: 16, lockHour: true },   // red at every hour: no night (its night sky went blue)
  'fearplane.glb': { ambient: 0.45, gain: 1.5, open: true, hour: 13, lockHour: true },   // other planes: no day and night of Norrath
  // the Plane of Hate's fog closes at 200 (a kart covers that in 2.5 s): opened so its halls and
  // streets are seen, its own grey darkened with the distance
  'hateplane.glb': { ambient: 0.9, gain: 2.5, reach: [40, 720], fogDim: 0.3 },
  'growthplane.glb': { ambient: 0.5, gain: 1.4, open: true, hour: 12, lockHour: true },
  'mischiefplane.glb': { ambient: 0.3, gain: 1.5, fogDim: 0.5 },     // under the canopy: no open sky
  'unrest.glb': { ambient: 0.34, gain: 1.5, open: true, hour: 18, lockHour: true },    // a haunted estate at dusk
  'veeshan.glb': { ambient: 0.36, gain: 1.6 },
  'butcher.glb': { ambient: 0.45, gain: 1.4, open: true, hour: 11 },
  'northkarana.glb': { ambient: 0.45, gain: 1.4, open: true, hour: 12 },
  'erudsxing.glb': { ambient: 0.6, gain: 1.4, open: true, hour: 17.5, lockHour: true },   // dusk: the sun on the sea's horizon, held there (no baked light: the ambient is all of it)
  'ecommons.glb': { ambient: 0.45, gain: 1.4, open: true, hour: 14 },
};
// EverQuest's water and lava, by the names of their (animated) textures: nobody stands in it
const LIQUID = /^(w1|wat\d|agua|redagua|unagua|lava|underlava|veelava|velavaf|vewater|wsurface|stwt|underwater|greyunwat|sgfall)/i;
const FOG_MIN = 260;        // the fog's far edge at least this far: a kart covers 200 units in under 3 s
export const DAY_MINUTES = 72;   // one full day and night in EverQuest's time: an hour of Norrath is 3 minutes

function zoneLook(file) {
  const look = { ambient: 0.4, gain: 1.5, ...(ZONE_LOOK[file] || {}) };
  const h = ZONE_HEADER[file] || { sky: 0, fog: [0, 0, 0], fogClip: [10, 800] };
  look.fogRgb = h.fog.map((v) => (v / 255) * (look.fogDim ?? 1));
  look.sky = new THREE.Color().setRGB(...look.fogRgb, THREE.SRGBColorSpace).getHex();
  const reach = look.reach ?? h.fogClip;
  look.fog = [look.sky, reach[0], Math.max(FOG_MIN, reach[1])];
  look.far = Math.max(look.fog[2] + 40, h.clip?.[1] ?? 2000);   // view distance: the zone's far clip
  look.outdoor = !!look.open;
  // the sky set its header names (sky.wld's LAYER<n>: 1 normal, 2 desert, 4 cottony, 5 the Plane of
  // Fear's red sky; 0 no dome at all - the zone's fog colour is its sky, as in EverQuest)
  if (look.outdoor) look.dome = { set: h.sky || null, hour: look.hour ?? 12, lockHour: !!look.lockHour };
  return look;
}

// a flame, smoke, a light's glow: EverQuest adds it to what is behind it (no dark box round a fire),
// and it fades out with the distance - to nothing, not to the fog's colour
export function addLight(mat) {
  Object.assign(mat, { transparent: true, opacity: 1, depthWrite: false,
    // (onto a bright sky - the Plane of Fear's - plain adding burns out to white: this keeps the flame's colour)
    blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
      gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif`);
  };
  mat.customProgramCacheKey = () => 'addLight';
  return mat;
}
const ADDED = 0x0b;           // EverQuest's render mode for it: added to the picture, unlit

export async function loadZone(file, params) {
  const look = zoneLook(file);
  if (params.has('amb')) look.ambient = parseFloat(params.get('amb'));
  if (params.has('gain')) look.gain = parseFloat(params.get('gain'));
  const gltf = await new GLTFLoader().loadAsync(`zones/${file}`);
  const visual = new THREE.Group();
  const mats = [];
  let collider = null;
  const wet = [];                                // the surfaces of water and lava (positions, triangle by triangle)
  const animated = [];                           // EQ's animated textures: fire, lava, water
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name.startsWith('collision') || o.parent?.name === 'collision') {
      collider = o;
      return;
    }
    const src = o.material;
    const fire = (src.userData?.eqRender & 0xff) === ADDED;
    const mat = new THREE.MeshBasicMaterial({
      map: src.map,
      vertexColors: !fire,
      transparent: src.transparent,
      opacity: src.opacity,
      alphaTest: src.alphaTest,
      side: src.side,
      depthWrite: !src.transparent,
    });
    if (fire) addLight(mat);
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
    }
    // baked light: colour = ambient + vertex colour * gain (EQ's values are dim)
    const c = o.geometry.getAttribute('color');
    if (c && !fire) {
      const out = new Float32Array(c.count * 3);
      const sh = 1;
      // EQ's light values are display brightness (gamma space): convert, or 0.45 shows as 0.7
      const lin = (v) => Math.pow(Math.min(1, v), 2.2);
      for (let i = 0; i < c.count; i++) {
        out[i * 3] = lin(look.ambient + c.getX(i) * look.gain) * sh;
        out[i * 3 + 1] = lin(look.ambient + c.getY(i) * look.gain) * sh;
        out[i * 3 + 2] = lin(look.ambient + c.getZ(i) * look.gain) * sh;
      }
      o.geometry.setAttribute('color', new THREE.BufferAttribute(out, 3));
    }
    o.material = mat;
    if (!fire) mats.push(mat);                     // (a fire burns as bright at night)
    if (src.userData?.eqFrames && (LIQUID.test(src.name) || LIQUID.test(src.map?.name ?? ''))) wet.push(o);
    if (src.userData?.eqFrames) animated.push({ mat, idx: src.userData.eqFrames, sleep: src.userData.eqSleep / 1000 });
    visual.add(o.clone());
  });
  if (!collider) throw new Error('zone has no collision mesh');
  collider.geometry.boundsTree = new MeshBVH(collider.geometry);
  collider.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  collider.visible = false;
  collider.updateMatrixWorld(true);
  for (const a of animated) {
    a.frames = await Promise.all(a.idx.map((i) => gltf.parser.getDependency('texture', i)));
    for (const t of a.frames) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    a.t = Math.random() * a.sleep * a.frames.length;
  }
  const liquid = liquidMesh(wet);
  const animate = (dt) => {
    for (const a of animated) {
      a.t += dt;
      const f = a.frames[Math.floor(a.t / a.sleep) % a.frames.length];
      if (a.mat.map !== f) { a.mat.map = f; }
    }
  };
  // the time of day dims the whole zone (its light is baked): 1 = noon
  const setLight = (l) => { for (const m of mats) m.color.setScalar(Math.pow(l, 2.2)); };   // l: display brightness
  return { visual, collider, liquid, look, setLight, animate, frames: animated.flatMap((a) => a.frames) };
}

// the level surfaces of the zone's water and lava as one mesh to cast rays at (npcs.js), or null
function liquidMesh(meshes) {
  const out = [], v = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3(), e = new THREE.Vector3();
  for (const o of meshes) {
    o.updateWorldMatrix(true, false);
    const P = o.geometry.getAttribute('position'), I = o.geometry.index;
    for (let k = 0; k + 2 < I.count; k += 3) {
      v.forEach((q, j) => q.fromBufferAttribute(P, I.getX(k + j)).applyMatrix4(o.matrixWorld));
      n.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0])).normalize();
      if (Math.abs(n.y) > 0.9) for (const q of v) out.push(q.x, q.y, q.z);
    }
  }
  if (!out.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
  g.boundsTree = new MeshBVH(g);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
}

// Merge extra solid geometry (world space) into the zone collider and rebuild its BVH.
export function addToCollider(collider, extra) {
  if (!extra) return;
  const inv = collider.matrixWorld.clone().invert();
  const a = collider.geometry, b = extra.clone().applyMatrix4(inv);
  const pa = a.getAttribute('position'), pb = b.getAttribute('position');
  const pos = new Float32Array((pa.count + pb.count) * 3);
  pos.set(pa.array.subarray(0, pa.count * 3), 0);
  pos.set(pb.array.subarray(0, pb.count * 3), pa.count * 3);
  const ia = a.index ? Array.from(a.index.array) : Array.from({ length: pa.count }, (_, i) => i);
  const ib = Array.from(b.index.array, (i) => i + pa.count);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(ia.concat(ib));
  g.boundsTree = new MeshBVH(g);
  collider.geometry = g;
}

// Raycast helper against the collision mesh.
const ray = new THREE.Raycaster();
ray.firstHitOnly = true;
export function cast(collider, origin, dir, far) {
  ray.set(origin, dir);
  ray.far = far;
  const hit = ray.intersectObject(collider, false)[0];
  return hit || null;
}

// EverQuest's sky, as its client draws it (game/public/sky/sky.json, from the player's sky.s3d:
// tools/export_sky.py). Each sky set is two of EverQuest's own domes - the sky (opaque) and the
// clouds under it (half see-through; opaque in the Plane of Fear's red sky) - with the sun and the
// moon between them, each on its own circle (sky.wld's rotation tracks: the sun under the world at
// midnight, rising at 6, overhead at noon, setting at 18; the moon overhead at midnight). Each
// layer pans across the sky at the client's own rate and is coloured by the hour: a gradient from
// the horizon to the dome's pole, the client's own values (EQ_SKY_HOUR), multiplied by its texture.
// Drawn first, with no depth, in that order - everything else is drawn over it, as EverQuest does.
// `light` (MOONLIGHT at night .. 1 at noon) is what the zone and the karts are lit by. The fog: under a
// dome it is the colour of the dome's horizon (`fogColor`: the hour's horizon colour times the sky
// texture) - in the Project 1999 client a zone under a sky hazes into its sky, whatever its header's
// colour (Lavastorm's dusk haze is purple, not red; Karana's midday haze pale blue); a zone with no
// dome keeps its header's colour, times `fogTint` (EQ_FOG_HOUR: a red tint round sunrise and sunset,
// dark at night).

// the client's colour for each hour (0 midnight .. 23): the horizon (both domes), the sky dome's
// pole, the cloud dome's pole (the EQEmu docs' "Sky System", measured from the Trilogy client)
const EQ_SKY_HOUR = [
  [[0, 0, 82], [0, 0, 51], [0, 0, 66]], [[0, 0, 82], [0, 0, 51], [0, 0, 66]], [[0, 0, 82], [0, 0, 51], [0, 0, 66]],
  [[0, 0, 82], [0, 0, 51], [0, 0, 66]], [[150, 22, 58], [82, 34, 97], [122, 30, 101]], [[190, 26, 22], [119, 46, 146], [154, 54, 105]],
  [[229, 84, 22], [179, 102, 180], [185, 100, 104]], [[234, 86, 138], [143, 98, 219], [222, 94, 226]], [[198, 158, 242], [138, 160, 234], [158, 146, 238]],
  ...Array.from({ length: 7 }, () => [[238, 250, 254], [184, 238, 246], [210, 242, 250]]),
  [[178, 154, 230], [111, 122, 207], [142, 130, 218]], [[206, 86, 174], [130, 55, 163], [178, 70, 182]], [[186, 62, 34], [121, 15, 76], [150, 22, 50]],
  [[150, 14, 58], [95, 0, 82], [122, 6, 74]], [[98, 6, 118], [43, 0, 71], [66, 0, 94]],
  [[0, 0, 82], [0, 0, 51], [0, 0, 66]], [[0, 0, 82], [0, 0, 51], [0, 0, 66]], [[0, 0, 82], [0, 0, 51], [0, 0, 66]],
];
// the colour the zone's fog is blended with at each hour (the EQEmu docs' "Fog System", from the
// Trilogy client: final = value / 255 * the header's fog colour). Its shape - dark at night, a red
// tint round sunrise and sunset - is used as is; its midday level (148) is taken as the header's own
// colour, which is what the Project 1999 client shows at midday (Nektulos' fog within a few percent)
const EQ_FOG_HOUR = [[1, 1, 5], [1, 1, 5], [1, 1, 5], [1, 1, 5], [2, 2, 9], [18, 10, 15], [43, 21, 21], [51, 34, 34], [58, 48, 48],
  [65, 65, 65], [89, 89, 89], [117, 117, 117], [148, 148, 148], [148, 148, 148], [117, 117, 117], [89, 89, 89], [65, 65, 65],
  [58, 48, 48], [51, 34, 34], [43, 21, 21], [18, 10, 15], [2, 2, 9], [1, 1, 5], [1, 1, 5]];
// EverQuest's own night is black (a torch, or a wolf's eyes): a racer has to read the road, its walls
// and the trees against the haze at full speed, so a race's night is a moonlit one - never darker
// than this, under a blue haze
const MOONLIGHT = 0.56, MOON_FOG = [0.2, 0.25, 0.38];
const atHour = (table, hour, pick = (r) => r) => {        // linear between the hour before and after
  const h = ((hour % 24) + 24) % 24, a = Math.floor(h), b = (a + 1) % 24, u = h - a;
  return pick(table[a]).map((v, k) => v + (pick(table[b])[k] - v) * u);
};
// how fast each layer pans (texture repeats a second, across), set by set (the client's own: e.g.
// the normal sky's dome once in 120 s, its clouds once in 20 s)
const PAN = { 1: [1 / 120, 1 / 20], 2: [1 / 120, 1 / 40], 4: [1 / 120, 1 / 40], 5: [1 / 40, 1 / 20] };
let skyData = null;

export async function makeSky(spec = {}) {
  skyData ??= await fetch('sky/sky.json').then((r) => r.json()).catch(() => null);
  const tl = new THREE.TextureLoader();
  const dome = new THREE.Group();
  const R = 5000 / 0.7;                                   // EQ's domes are 0.7 across: to 5000 (main.js scales them inside the view)
  const tex = (name) => {
    const t = tl.load(`sky/${name}.png`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = false;                                      // (EverQuest's own texture mapping)
    return t;
  };
  const set = spec.set ? skyData?.sets?.[spec.set] : null;  // null: no dome (the zone's fog colour is its sky)
  const layers = [];
  const layer = (L, k, order, see) => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(L.pos.map((v) => v * R));
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(L.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    g.setIndex(L.index);
    let top = 0;
    for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i]);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex(L.texture), vertexColors: true, side: THREE.DoubleSide,
      fog: false, depthWrite: false, depthTest: false, opacity: see ? 0.5 : 1,
      ...(see ? { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}) }));
    m.renderOrder = order;
    m.frustumCulled = false;
    dome.add(m);
    layers.push({ m, k, top, pan: PAN[spec.set]?.[k === 1 ? 0 : 1] ?? 0 });
  };
  if (set) {
    layer(set.sky, 1, -10, false);
    layer(set.clouds, 2, -9, spec.set !== 5);             // the Plane of Fear's clouds are opaque
  }
  // the sun and the moon: their texture, additive, between the two domes, the size EverQuest draws them
  const bodies = [];
  for (const name of ['sun', 'moon']) {
    const B = skyData?.bodies?.[name];
    if (!set || !B) continue;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(B.texture), fog: false, depthWrite: false, depthTest: false,
      transparent: false, blending: THREE.AdditiveBlending, opacity: 0.75 }));
    const D = 4200;
    sp.scale.setScalar(2 * D * Math.tan(B.angle / 2));
    sp.renderOrder = -9.5;
    sp.frustumCulled = false;
    dome.add(sp);
    bodies.push({ sp, B, D });
  }
  // an overcast over it all in rain or snow (dome.userData.overcast 0 .. 1): a grey sky, the sun and
  // the moon behind it
  const cover = new THREE.Mesh(new THREE.SphereGeometry(4600, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.6).scale(1, 0.4, 1),
    new THREE.MeshBasicMaterial({ color: 0x8a8f96, side: THREE.BackSide, opacity: 0, depthWrite: false, depthTest: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  cover.renderOrder = -8.5;
  cover.frustumCulled = false;
  cover.visible = false;
  dome.add(cover);
  let hour = spec.hour ?? 12, lastHour = null;
  const c = new THREE.Color(), lin = (rgb) => c.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  const hz = new THREE.Color(), po = new THREE.Color();
  dome.userData.light = 1;
  dome.userData.fogTint = new THREE.Color(1, 1, 1);
  dome.userData.fogColor = set ? new THREE.Color() : null;
  dome.userData.update = (cam, dt, minutesPerDay = DAY_MINUTES) => {
    if (!spec.lockHour) hour = (hour + (dt * 24) / (minutesPerDay * 60)) % 24;
    dome.userData.hour = hour;
    // the zone's light and its fog's tint, from the client's fog colour for the hour
    const f = atHour(EQ_FOG_HOUR, hour).map((v) => Math.min(1, v / 148));
    dome.userData.fogTint.setRGB(...f.map((v, k) => Math.max(v, MOON_FOG[k])), THREE.SRGBColorSpace);
    dome.userData.light = MOONLIGHT + (1 - MOONLIGHT) * (f[0] + f[1] + f[2]) / 3;
    if (set) {                                            // the horizon as it looks from afar
      const hc = atHour(EQ_SKY_HOUR, hour, (r) => r[0]), m = set.sky.mean ?? [255, 255, 255];
      dome.userData.fogColor.setRGB(hc[0] * m[0] / 65025, hc[1] * m[1] / 65025, hc[2] * m[2] / 65025, THREE.SRGBColorSpace);
    }
    // the domes: the hour's gradient, horizon to pole (refreshed as the hour moves on)
    if (lastHour === null || Math.abs(hour - lastHour) > 0.01) {
      lastHour = hour;
      for (const L of layers) {
        hz.copy(lin(atHour(EQ_SKY_HOUR, hour, (r) => r[0])));
        po.copy(lin(atHour(EQ_SKY_HOUR, hour, (r) => r[L.k])));
        const pos = L.m.geometry.attributes.position, col = L.m.geometry.attributes.color;
        for (let i = 0; i < pos.count; i++) {
          const t = THREE.MathUtils.clamp(pos.getY(i) / L.top, 0, 1);
          col.setXYZ(i, hz.r + (po.r - hz.r) * t, hz.g + (po.g - hz.g) * t, hz.b + (po.b - hz.b) * t);
        }
        col.needsUpdate = true;
      }
    }
    for (const L of layers) L.m.material.map.offset.x = (L.m.material.map.offset.x - L.pan * dt) % 1;   // the layers drift
    // the sun and the moon round their circles: key k of their track at hour 6k
    for (const { sp, B, D } of bodies) {
      const h = (hour / 6) % 4, k = Math.floor(h), u = h - k;
      const a = new THREE.Vector3(...B.dirs[k]), b = new THREE.Vector3(...B.dirs[(k + 1) % 4]);
      const ang = a.angleTo(b), s = Math.sin(ang) || 1;     // along the great circle between the keys
      const d = a.multiplyScalar(Math.sin((1 - u) * ang) / s).add(b.multiplyScalar(Math.sin(u * ang) / s));
      sp.position.copy(d).multiplyScalar(D);
      sp.visible = d.y > -0.25;
    }
    const oc = dome.userData.overcast || 0;                 // rain or snow: a grey sky over the sun and moon
    cover.visible = !!set && oc > 0;
    cover.material.opacity = Math.min(0.92, oc);
    cover.material.color.setRGB(0.54, 0.57, 0.61).multiplyScalar(dome.userData.light);
    dome.position.copy(cam.position);
  };
  return dome;
}

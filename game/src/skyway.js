// Plane of Sky. One continuous glass deck with a solid gilt rim. Its mesh is
// also the collider, so the crossing high above a road never fills in below it.
import * as THREE from 'three';
import { roadQuery } from './roadbed.js';
import { makeRng } from './rng.js';

function enamel() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 1024;
  const g = cv.getContext('2d');
  // Thin parallel strands and silver stars, laid into the glass. A quiet centre
  // leaves the racers, their shadows and the spell boxes easy to pick out.
  g.fillStyle = '#dedede';
  g.fillRect(0, 0, 1024, 1024);
  const rnd = makeRng(543);
  for (let i = 0; i < 360; i++) {
    g.fillStyle = i % 2 ? '#ffffff20' : '#41315b0e';
    g.fillRect(rnd.int(1024), 0, 1 + rnd.int(5), 1024);
  }
  const star = (x, y, r) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, d = i % 2 ? r * 0.23 : r;
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 1.55);
    }
    g.closePath();
    g.fill();
  };
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 160; i++) star(15 + rnd.int(994), 15 + rnd.int(994), 2 + rnd.int(6));
  for (const dir of [-1, 1]) {
    g.save();
    g.translate(512, 0);
    g.scale(dir, 1);
    for (const x of [312, 413, 463, 473]) g.fillRect(x, 0, 3, 1024);
    for (let i = 0; i < 4; i++) {
      const y = i * 256;
      g.beginPath();
      g.moveTo(313, y);
      g.lineTo(413, y + 128);
      g.lineTo(313, y + 256);
      g.strokeStyle = '#fff';
      g.lineWidth = 5;
      g.stroke();
      star(348, y + 128, 24);
      star(438, y + 65, 14);
      star(438, y + 193, 14);
    }
    g.restore();
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

// An unbroken layer of cloud below the lowest island. Generate the seamless
// height field once, with the side facing the sun picked out in pale gold.
function cloudSea(group) {
  const n = 512, height = new Float32Array(n * n), rnd = makeRng(621);
  const smooth = t => t * t * (3 - 2 * t);
  for (let freq = 4; freq <= 256; freq *= 2) {
    const noise = Float32Array.from({ length: freq * freq }, () => rnd.int(10000) / 10000 - 0.5);
    const get = (x, y) => noise[(y % freq) * freq + (x % freq)];
    const amp = (4 / freq) ** 0.7;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x * freq / n, v = y * freq / n, a = Math.floor(u), b = Math.floor(v);
      const col = j => THREE.MathUtils.lerp(get(a, j), get(a + 1, j), smooth(u - a));
      height[y * n + x] += THREE.MathUtils.lerp(col(b), col(b + 1), smooth(v - b)) * amp;
    }
  }
  const pixels = new Uint8Array(n * n * 4), c = new THREE.Color();
  const shadow = new THREE.Color(0x7275c7), mist = new THREE.Color(0xc4cfff), sun = new THREE.Color(0xfff6ec);
  for (let i = 0; i < height.length; i++) {
    const slope = height[i] - height[(i + 3 * n + 3) % height.length];
    const h = THREE.MathUtils.smoothstep(height[i] + slope * 0.7, -0.44, 0.36);
    c.copy(shadow).lerp(mist, Math.min(1, h * 2)).lerp(sun, Math.max(0, h * 2 - 1)).convertLinearToSRGB();
    pixels.set([255 * c.r, 255 * c.g, 255 * c.b, 255], i * 4);
  }
  const map = new THREE.DataTexture(pixels, n, n);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(10, 10);
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), new THREE.MeshBasicMaterial({ map }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -925;
  group.add(sea);
}

// Banks at several heights give the climb parallax. Keep every billboard outside
// the driving corridor, even where a higher turn crosses above a lower one.
function cloudBanks(group, path) {
  const rnd = makeRng(1841);
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 192;
  const g = cv.getContext('2d');
  for (let j = 0; j < 85; j++) {
    const x = 56 + rnd() * 400, crest = 1 - (x / 256 - 1) ** 2;
    const r = (22 + 26 * rnd()) * (0.55 + crest * 0.62);
    const y = 130 - 75 * rnd() * crest;
    const light = g.createRadialGradient(x, y - r * 0.29, r * 0.1, x, y, r);
    light.addColorStop(0, '#fff9eced');
    light.addColorStop(0.43, '#ede7ffe0');
    light.addColorStop(0.8, '#c2c2fa99');
    light.addColorStop(1, '#8ba4ff00');
    g.fillStyle = light;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < 115; i++) {
    const a = i * 2.4, radius = 550 + 2050 * rnd(), span = 245 + rnd() * 590;
    const p = new THREE.Vector3(Math.cos(a) * radius, -706 + 2190 * rnd(), Math.sin(a) * radius);
    if (path.some(q => Math.abs(q.y - p.y) < span * 0.27 + 50 && q.distanceTo(p) < span * 0.6 + 180)) continue;
    const bank = new THREE.Sprite(material);
    bank.position.copy(p);
    bank.scale.set(span, span * 0.3, 1);
    bank.renderOrder = -2;
    group.add(bank);
  }
}

// The paired arcs mark the approach to each island. Their openings clear both
// the whole track width and the chase boom.
function beacons(group, track, sides) {
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd685 });
  const pearl = new THREE.MeshBasicMaterial({ color: 0xfffce2 });
  const stone = new THREE.MeshLambertMaterial({ color: 0x788aff, emissive: 0x612b85, flatShading: true });
  const r = track.width + 6;
  const outer = new THREE.TorusGeometry(r, 0.85, 6, 64, Math.PI);
  const inner = new THREE.TorusGeometry(r - 2, 0.22, 5, 64, Math.PI);
  const crystal = new THREE.OctahedronGeometry(1);
  for (const scene of track.data.scenes) {
    if (!scene.gate) continue;
    const pos = new THREE.Vector3(...scene.pos);
    let nearest = 0;
    track.path.forEach((p, i) => {
      if (p.distanceToSquared(pos) < track.path[nearest].distanceToSquared(pos)) nearest = i;
    });
    const i = track.idx(nearest - 21), s = sides[i];
    const arch = new THREE.Group();
    arch.position.copy(track.path[i]);
    arch.rotation.y = Math.atan2(-s.z, s.x);
    arch.add(new THREE.Mesh(outer, gold), new THREE.Mesh(inner, pearl));
    for (const offset of [-2, -1, 0, 1, 2]) {
      const angle = offset * 0.29, gem = new THREE.Mesh(crystal, offset ? pearl : stone);
      gem.scale.set(offset ? 1.15 : 3, offset ? 2.5 : 6, 1.8);
      gem.rotation.z = angle;
      gem.position.set(-r * Math.sin(angle), r * Math.cos(angle), 0);
      arch.add(gem);
    }
    group.add(arch);
  }
}

export function buildSkyway(group, track, sides) {
  const { n, path, width: w } = track;
  const edge = w + 2;
  track.sides = sides;
  track.roadWR = track.roadWL = new Float32Array(n).fill(w);
  track.railR = track.railL = new Float32Array(n).fill(edge);
  track.roomR = track.roomL = Array(n).fill(edge);
  track.wallTop = (i, dir) => [edge, path[i].y + 1.9];
  track.surfaceLift = 0;
  const offsets = [-edge - 1, -edge, -w, -w * 0.8, -w * 0.44, 0, w * 0.44, w * 0.8, w, edge, edge + 1];
  const C = offsets.length, H = path.map(p => offsets.map(() => p.y));
  const X = path.map((p, i) => offsets.map(d => p.x + sides[i].x * d));
  const Z = path.map((p, i) => offsets.map(d => p.z + sides[i].z * d));
  const rows = H.map(h => ({ off: offsets, h }));
  group.userData.roadQuery = roadQuery(track, rows, sides, n - 1);
  group.userData.roadDebug = { X, Z, H, C, G: H.map(() => offsets.map(() => null)) };
  group.userData.decorOnRoad = [];

  const palette = [0x397adb, 0x22dcd8, 0x4875ff, 0x6547cd, 0xb755f2, 0xff6eaa, 0xffac5f, 0x54e6c2].map(x => new THREE.Color(x));
  const rgb = new THREE.Color();
  // An extruded profile, with up-facing triangles for a left-to-right section.
  function ribbon(profile, mat, glass = false) {
    const positions = [], colors = [], uv = [], index = [], stride = profile.length;
    for (const [i, p] of path.entries()) {
      for (const [j, [d, y, tint]] of profile.entries()) {
        positions.push(p.x + sides[i].x * d, p.y + y, p.z + sides[i].z * d);
        if (glass) {
          const h = i / 72 + d / w * 1.65 + 2;
          const a = Math.floor(h);
          rgb.copy(palette[a % palette.length]).lerp(palette[(a + 1) % palette.length], h - a);
          rgb.multiplyScalar(0.84 + Math.abs(d / w) ** 2 * 0.68);
          uv.push(0.5 + d / (edge * 2), i / 9);
        } else rgb.set(tint);
        colors.push(rgb.r, rgb.g, rgb.b);
        if (i && j) {
          const k = i * stride + j;
          index.push(k - stride - 1, k - stride, k, k, k - 1, k - stride - 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (glass) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    return mesh;
  }
  const deck = ribbon(offsets.slice(1, -1).map(x => [x, 0]), new THREE.MeshBasicMaterial({
    map: enamel(), vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.8, depthWrite: true,
    forceSinglePass: true,
  }), true);
  deck.renderOrder = -1; // subsequent spell effects and shadows can still blend over the road
  group.userData.roadGeometry = deck.geometry;
  const rim = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  for (const s of [-1, 1]) ribbon([
    [s * w, 0.04, 0xfff0a9], [s * (w + 0.34), 0.04, 0xffcca0], [s * (w + 0.55), 0.24, 0x764082],
    [s * edge, 0.24, 0x442478], [s * edge, 1.6, 0x78eeff], [s * edge, 1.94, 0xfffdd7],
    [s * (edge + 1), 1.94, 0xffcd76], [s * (edge + 1), -0.8, 0x914a66],
    [s * (edge + 0.5), -1.7, 0xffde92], [s * (w - 0.1), -0.7, 0x462975],
  ], rim);
  // Paired floating cut crystals just outside the physical edge, closer together on turns.
  const markers = [];
  for (let i = 1; i < n; i += track.bend[i] > 0.04 ? 6 : 12) {
    for (const s of [-1, 1]) markers.push(path[i].clone().addScaledVector(sides[i], s * (edge + 0.6)));
  }
  const gems = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshLambertMaterial({ color: 0x75efff, emissive: 0x1456a9, flatShading: true }), markers.length);
  markers.forEach((p, i) => gems.setMatrixAt(i, new THREE.Matrix4().makeScale(1.3, 2.9, 1.3).setPosition(p.x, p.y + 5.3, p.z)));
  group.add(gems);
  cloudSea(group);
  cloudBanks(group, path);
  beacons(group, track, sides);
}

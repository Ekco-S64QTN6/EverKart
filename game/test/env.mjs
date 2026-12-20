// What the game's modules expect of a browser, as little as the tests need - and a made-up track:
// an oval on a flat floor between two walls. No EverQuest files, no graphics card.
import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';

const listeners = [];
const el = () => new Proxy({ style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, children: [], addEventListener() {}, removeEventListener() {},
  appendChild() {}, remove() {}, setAttribute() {}, querySelector: () => el(), querySelectorAll: () => [],
  getContext: () => new Proxy({}, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }) }, {});
globalThis.document = { createElement: el, createElementNS: el, getElementById: el, body: el(), addEventListener() {} };
globalThis.window = globalThis;
globalThis.addEventListener = (type, fn, opts) => { listeners.push({ type, fn, opts }); };
globalThis.removeEventListener = (type, fn) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); };
export const send = (type, e) => { for (const l of [...listeners]) if (l.type === type && !l.opts?.signal?.aborted) l.fn({ preventDefault() {}, stopImmediatePropagation() {}, ...e }); };
const store = {};
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }, configurable: true });
let padList = [];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => padList }, configurable: true });

// a controller with the standard mapping (an Xbox 360 pad): set(buttons down, stick)
export function pad(index, id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)') {
  return { index, id, mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    set(down = {}, x = 0, y = 0) {
      this.buttons.forEach((b, i) => { const v = down[i] === true ? 1 : down[i] || 0; b.value = v; b.pressed = v > 0.12 && i > 5 && i < 8 ? true : v > 0.5; });
      this.axes[0] = x; this.axes[1] = y;
      return this;
    } };
}
export const plug = (...pads) => { padList = pads; };

// the oval: two straights and two bends, `w` wide, walls on both sides
export function oval({ straight = 400, r = 120, w = 20, step = 5 } = {}) {
  const path = [];
  const add = (x, z) => path.push([x, 0, z]);
  for (let s = 0; s < straight; s += step) add(-straight / 2 + s, -r);
  for (let a = -Math.PI / 2; a < Math.PI / 2; a += step / r) add(straight / 2 + Math.cos(a) * r, Math.sin(a) * r);
  for (let s = 0; s < straight; s += step) add(straight / 2 - s, r);
  for (let a = Math.PI / 2; a < (Math.PI * 3) / 2; a += step / r) add(-straight / 2 + Math.cos(a) * r, Math.sin(a) * r);
  const grid = Array.from({ length: 8 }, (_, i) => [-straight / 2 - 12 - i * 8, 0.5, -r + (i % 2 ? 5 : -5)]);
  return { title: 'The oval', path, width: w, laps: 3, grid: grid.map(([x, y, z]) => [Math.max(x, -straight / 2 - 70), y, z]), heading: Math.PI / 2, itemRows: [0.2, 0.6] };
}

export function ground(data, w = 20) {
  const pos = [], quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  quad([-900, 0, -900], [-900, 0, 900], [900, 0, 900], [900, 0, -900]);
  const n = data.path.length, at = (i) => data.path[(i + n) % n];
  for (const side of [-w - 4, w + 4]) {
    const edge = (i) => { const a = at(i - 1), b = at(i + 1), dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz); return [at(i)[0] - (dz / L) * side, 0, at(i)[2] + (dx / L) * side]; };
    for (let i = 0; i < n; i++) { const p = edge(i), q = edge(i + 1); quad(p, q, [q[0], 30, q[2]], [p[0], 30, p[2]]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  g.boundsTree = new MeshBVH(g);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.raycast = acceleratedRaycast;
  m.updateMatrixWorld(true);
  return m;
}

// the page's frames, drawn when a test says so
const waiting = [];
globalThis.requestAnimationFrame = (f) => waiting.push(f);
export const frame = () => { for (const f of waiting.splice(0)) f(); };

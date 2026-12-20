// The chase camera and the split of the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './env.mjs';
import * as THREE from 'three';
const { ChaseCamera, LENS } = await import('../src/camera.js');
const { layout } = await import('../src/view.js');

const kart = (o = {}) => ({ seen: new THREE.Vector3(), seenYaw: 0, speed: 80, spin: 0, turbo: 0, boost: 0, ...o });
const open = () => null;
const make = (cast = open) => new ChaseCamera(new THREE.PerspectiveCamera(72, 16 / 9, 0.5, 1000), cast);
const heading = (c) => { const d = c.camera.getWorldDirection(new THREE.Vector3()); return Math.atan2(d.x, -d.z); };
// a wall or a roof: `at` units along any ray that passes `when`
const wall = (when, at, normal = new THREE.Vector3(0, 0, 1)) => (o, d, far) => (when(o, d) && at < far ? { distance: at, point: o.clone().addScaledVector(d, at), face: { normal } } : null);

test('starts behind the kart, looking down the road', () => {
  const c = make(), k = kart();
  c.update(k, 0, { hold: true });
  assert.ok(Math.abs(c.pos.z - LENS.back) < 0.01 && Math.abs(c.pos.y - LENS.up) < 0.01);
  assert.ok(Math.abs(heading(c)) < 1e-6);
});

test('follows a steady turn without falling behind, jerking or swinging past', () => {
  const c = make(), k = kart();
  c.update(k, 0, { hold: true });
  const rate = 2.2, dt = 1 / 60;                              // the sharpest a kart turns
  let was = heading(c), w0 = 0, worst = 0, jerk = 0;
  for (let s = 0; s < 240; s++) {
    if (s < 120) k.seenYaw += rate * dt;
    k.seen.add(new THREE.Vector3(Math.sin(k.seenYaw), 0, -Math.cos(k.seenYaw)).multiplyScalar(80 * dt));
    c.update(k, dt);
    const h = heading(c), w = Math.atan2(Math.sin(h - was), Math.cos(h - was)) / dt;
    was = h;
    worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(k.seenYaw - h), Math.cos(k.seenYaw - h))));
    jerk = Math.max(jerk, Math.abs(w - w0));
    w0 = w;
    assert.ok(w > -0.05, 'never turns the other way');
  }
  assert.ok(worst < 0.55, `at most ~30 degrees behind (${worst.toFixed(2)})`);
  assert.ok(jerk < 0.45, `no jerk (${jerk.toFixed(2)} rad/s in one frame)`);
  assert.ok(Math.abs(Math.atan2(Math.sin(k.seenYaw - was), Math.cos(k.seenYaw - was))) < 0.01, 'settles behind the kart');
});

// a kart going straight down the road at 80, put aside by `knock` in one frame
function knocked(knock) {
  const c = make(), k = kart({ vel: new THREE.Vector3(0, 0, -80) }), dt = 1 / 60;
  c.update(k, 0, { hold: true });
  let was = 0, most = 0;
  for (let s = 0; s < 120; s++) {
    k.seen.z -= 80 * dt;
    if (s === 60) k.seen.x += knock;
    c.update(k, dt);
    const h = heading(c);
    if (s !== 60 || knock < 20) most = Math.max(most, Math.abs(h - was));
    was = h;
    if (s === 60) c.after = Math.abs(c.pos.x - k.seen.x);
  }
  return { c, k, most };
}

test('a knock against a wall moves the kart, not the picture', () => {
  const { c, k, most } = knocked(0.6);
  assert.ok(most * 57.3 < 0.35, `the view turns ${(most * 57.3).toFixed(2)} degrees in one frame`);
  assert.ok(Math.abs(c.pos.x - k.seen.x) < 0.05, 'behind the kart again');
});

test('driving out under a low arch: the camera draws in for it, it does not jump', () => {
  // a beam across the road at z = -60, a little lower than the camera
  const beam = (o, d, far) => {
    const u = (-60 - o.z) / d.z;
    return u > 0 && u < far && o.y + d.y * u > 5.6 && o.y + d.y * u < 30 ? { distance: u, point: o.clone().addScaledVector(d, u), face: { normal: new THREE.Vector3(0, 0, -1) } } : null;
  };
  const c = make(beam), k = kart({ vel: new THREE.Vector3(0, 0, -80) }), dt = 1 / 60;
  c.update(k, 0, { hold: true });
  let most = 0, held = 0, was = c.pos.clone();
  for (let s = 0; s < 120; s++) {
    k.seen.z -= 80 * dt;
    c.update(k, dt);
    most = Math.max(most, c.pos.distanceTo(was) - 80 * dt);
    held += c.held ? 1 : 0;
    was = c.pos.clone();
  }
  assert.ok(held > 2, 'the arch does come between them');
  assert.ok(most < 2.5, `the camera moves at most ${most.toFixed(1)} further than the kart in one frame`);
});

test('a hitch (the kart moves less than the clock says) is no cut', () => {
  const c = make(), k = kart({ vel: new THREE.Vector3(0, 0, -80), seenYaw: 0 }), dt = 1 / 60;
  c.update(k, 0, { hold: true });
  for (let s = 0; s < 30; s++) { k.seen.z -= 80 * dt; k.seenYaw += 1.8 * dt; c.update(k, dt); }
  const lag = k.seenYaw - c.yaw;
  k.seen.z -= 80 * 0.05;
  c.update(k, 0.25 * 0.3);
  assert.ok(k.seenYaw - c.yaw > lag * 0.4, 'it did not snap round');
  const was = c.pos.clone();
  c.update(k, 0.25);
  assert.ok(c.pos.distanceTo(was) < 16);
});

test('a kart carried elsewhere: the camera is there at once', () => {
  const { c, most } = knocked(90);
  assert.ok(c.after < 0.01 && most < 1e-6);
});

test('the same path at any frame rate', () => {
  const end = [30, 60, 144].map((fps) => {
    const c = make(), k = kart();
    c.update(k, 0, { hold: true });
    for (let s = 0; s < 1.5 * fps; s++) { k.seenYaw += 1.5 / fps; c.update(k, 1 / fps); }
    return c.yaw;
  });
  assert.ok(Math.max(...end) - Math.min(...end) < 0.06, end.join(' '));
});

test('a wall behind the kart pulls it in at once and lets it out slowly', () => {
  let blocked = true;
  const behind = (o, d, far) => (blocked && d.z > 0.5 && far > 6 ? { distance: 6, point: o.clone().addScaledVector(d, 6), face: { normal: new THREE.Vector3(0, 0, -1) } } : null);
  const c = make(behind), k = kart();
  c.update(k, 1 / 60);
  assert.ok(c.pos.z < 4.1, `in front of the wall (${c.pos.z})`);
  blocked = false;
  const z0 = c.pos.z;
  c.update(k, 1 / 60);
  assert.ok(c.pos.z - z0 < 0.6, 'no snap back out');
  for (let s = 0; s < 180; s++) c.update(k, 1 / 60);
  assert.ok(Math.abs(c.pos.z - LENS.back) < 0.3);
});

test('never under a floor, never through a roof', () => {
  const hill = (o, d, far) => (d.y < -0.5 ? { distance: o.y - 9, point: new THREE.Vector3(o.x, 9, o.z), face: { normal: new THREE.Vector3(0, 1, 0) } } : null);
  const c = make(hill);
  c.update(kart(), 0, { hold: true });
  assert.ok(c.pos.y >= 11.4, `over the slope behind (${c.pos.y})`);
  const low = make(wall((o, d) => d.y > 0.5, 1));             // a ceiling one unit over the camera
  low.update(kart(), 0, { hold: true });
  assert.ok(low.pos.y < LENS.up + 1);
});

test('looking behind is a cut, both ways', () => {
  const c = make(), k = kart();
  c.update(k, 0, { hold: true });
  c.update(k, 1 / 60, { rear: true });
  assert.ok(Math.abs(Math.abs(heading(c)) - Math.PI) < 0.01);
  c.update(k, 1 / 60);
  assert.ok(Math.abs(heading(c)) < 0.01);
});

test('a spin-out does not spin the camera', () => {
  const c = make(), k = kart();
  c.update(k, 0, { hold: true });
  Object.assign(k, { spin: 1, spinHead: 0 });
  for (let s = 0; s < 60; s++) { k.seenYaw += 0.2; c.update(k, 1 / 60); assert.ok(Math.abs(heading(c)) < 0.02); }
});

test('the screen split for one to four players: every view inside it, none over another', () => {
  for (const [W, H] of [[1920, 1080], [1281, 721]]) for (const n of [1, 2, 3, 4]) {
    const R = layout(n, W, H);
    assert.equal(R.length, n);
    for (const r of R) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H && r.w > 0 && r.h > 0);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const A = R[a], C = R[b];
      assert.ok(A.x + A.w <= C.x || C.x + C.w <= A.x || A.y + A.h <= C.y || C.y + C.h <= A.y, `${n} players: ${a} and ${b}`);
    }
  }
});

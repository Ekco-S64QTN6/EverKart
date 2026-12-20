// The controls: an Xbox 360 pad's standard mapping, the keys, the menus, a pad pulled out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frame, pad, plug, send } from './env.mjs';
const B = await import('../src/bindings.js');
const { Seat, keyHeld, readMenu, primeMenu, activePad, capturePress } = await import('../src/input.js');
const { settings, setSetting } = await import('../src/settings.js');
const tap = (code, down) => send(down ? 'keydown' : 'keyup', { code, key: code });
const key = (code, down = true) => { tap(code, down); frame(); frame(); };
const A = 0, X = 2, LB = 4, RB = 5, LT = 6, RT = 7, BACK = 8, START = 9;

test('the classic layout: A drives, B casts, X brakes, Y looks back, the shoulders drift', () => {
  const p = pad(0), read = (down, x) => B.readPad(p.set(down, x), B.LAYOUTS.snes);
  assert.equal(read({ [A]: true }).throttle, 1);
  assert.equal(read({ [X]: true }).throttle, -1);
  assert.equal(read({ 1: true }).item, true);
  assert.equal(read({ 3: true }).lookBack, true);
  assert.equal(read({ [LB]: true }).drift, true);
  assert.equal(read({ [RB]: true }).drift, true);
  assert.equal(read({ [START]: true }).pause, true);
  assert.equal(read({ [BACK]: true }).rescue, true);
  // each button does one thing: casting neither brakes nor drives, the triggers do nothing here
  assert.deepEqual(read({ 1: true }), { steer: 0, throttle: 0, drift: false, item: true, lookBack: false, rescue: false, pause: false });
  assert.deepEqual(read({ [LT]: 1, [RT]: 1 }), { steer: 0, throttle: 0, drift: false, item: false, lookBack: false, rescue: false, pause: false });
});

test('the triggers layout: RT and LT by how far they are pulled', () => {
  const p = pad(0), read = (down) => B.readPad(p.set(down), B.LAYOUTS.triggers).throttle;
  assert.equal(read({ [RT]: 1 }), 1);
  assert.ok(read({ [RT]: 0.5 }) > 0.4 && read({ [RT]: 0.5 }) < 0.6);
  assert.equal(read({ [RT]: 0.07 }), 0, 'a resting finger does not drive');
  assert.equal(read({ [LT]: 1 }), -1);
  assert.equal(read({ [A]: true }), 1, 'A still drives');
});

test('no button does two things in either layout', () => {
  for (const [name, l] of Object.entries(B.LAYOUTS)) {
    const all = Object.values(l).flat();
    assert.equal(new Set(all).size, all.length, name);
    assert.deepEqual(Object.keys(l).sort(), B.ACTIONS.map(([a]) => a).sort(), name);
  }
  for (const side of B.KEY_SIDES) assert.deepEqual(Object.keys(side).sort(), Object.keys(B.KEYS).sort());
  const halves = B.KEY_SIDES.map((s) => Object.entries(s).filter(([a]) => a !== 'pause').flatMap(([, l]) => l));
  assert.ok(halves[0].every((c) => !halves[1].includes(c)), 'the two halves of the keyboard share no key but the pause');
});

test('the stick: still at rest however worn, gentle first, full before its end', () => {
  for (const v of [0, 0.1, -0.19, 0.2]) assert.equal(B.stick(v), 0);
  assert.ok(B.stick(0.5) > 0.2 && B.stick(0.5) < 0.42);
  assert.equal(B.stick(0.95), 1);
  assert.equal(B.stick(-1), -1);
  for (let v = 0; v < 1; v += 0.01) assert.ok(B.stick(v + 0.01) >= B.stick(v));
  assert.equal(B.readPad(pad(0).set({ 14: true }, 0.9), B.LAYOUTS.snes).steer, -1, 'the D-pad is hard over');
});

test('gas and brake together', () => {
  const p = pad(0);
  assert.ok(B.readPad(p.set({ [A]: true, [X]: true }), B.LAYOUTS.snes).throttle < 0);
  assert.equal(B.readKeys(new Set(['ArrowUp', 'ArrowDown']), B.KEYS).throttle, 0);
});

test('one press is one cast, however long it is held', () => {
  const p = pad(0); plug(p);
  const seat = new Seat({ pad: 0, keyboard: null });
  assert.equal(seat.read().itemPressed, false);
  p.set({ 1: true });
  assert.equal(seat.read().itemPressed, true);
  for (let i = 0; i < 5; i++) assert.equal(seat.read().itemPressed, false);
  p.set(); seat.read(); p.set({ 1: true });
  assert.equal(seat.read().itemPressed, true);
  plug();
});

test('two seats, two pads: neither moves the other', () => {
  const p = pad(0), q = pad(1); plug(p, q);
  const a = new Seat({ pad: 0, keyboard: null }), b = new Seat({ pad: 1, keyboard: null });
  p.set({ [A]: true }, -1);
  assert.deepEqual([a.read(), b.read()].map((c) => [c.throttle, c.steer]), [[1, -1], [0, 0]]);
  plug();
});

test('two seats on one keyboard', () => {
  const a = new Seat({ pad: null, keyboard: 0 }), b = new Seat({ pad: null, keyboard: 1 });
  key('KeyW'); key('ArrowLeft');
  assert.deepEqual([a.read(), b.read()].map((c) => [c.throttle, c.steer]), [[1, 0], [0, -1]]);
  key('KeyW', false); key('ArrowLeft', false);
});

test('a pad pulled out is noticed once; another one takes over when there is one player', () => {
  const p = pad(0), q = pad(1); plug(p);
  const own = new Seat({ pad: 0, keyboard: null }), any = new Seat();
  own.read(); any.read();
  plug();
  assert.equal(own.read().padLost, true);
  assert.equal(own.read().padLost, false);
  assert.equal(any.read().padLost, true);
  plug(q);
  assert.equal(any.read().gamepad, true);
  assert.equal(own.read().gamepad, false);
  plug();
});

test('the controller touched last is the one that counts', () => {
  const p = pad(0), q = pad(1); plug(p, q);
  q.set({ [A]: true });
  assert.equal(activePad().index, 1);
  q.set();
  assert.equal(activePad().index, 1);
  p.set({}, 0.9);
  assert.equal(activePad().index, 0);
  plug();
});

test('menus: A and Start choose, B goes back, in either layout; a held button is not a press', () => {
  const p = pad(0).set({ [A]: true }); plug(p);
  primeMenu();
  assert.equal(readMenu().ok, false, 'A still down from driving');
  p.set(); readMenu(); p.set({ [A]: true });
  assert.equal(readMenu().ok, true);
  p.set({ 1: true }); assert.equal(readMenu().back, true);
  p.set({}, 0, 0.8); assert.equal(readMenu().down, true); assert.equal(readMenu().down, false);
  p.set({ [START]: true }); assert.equal(readMenu().ok, true);
  plug();
});

test('a new button for an action: whatever had it takes the old one over, nothing is left without', () => {
  const b = B.rebind(B.LAYOUTS.snes, 'item', LB);        // the shoulder casts: RB still drifts
  assert.deepEqual([b.item, b.drift], [[LB], [RB]]);
  const c = B.rebind(B.LAYOUTS.snes, 'brake', 1);        // B brakes: casting moves to X
  assert.deepEqual([c.brake, c.item], [[1], [X]]);
  for (const x of [b, c]) { const all = Object.values(x).flat(); assert.equal(new Set(all).size, all.length); assert.ok(Object.values(x).every((l) => l.length)); }
  assert.deepEqual(B.LAYOUTS.snes.item, [1], 'the layout itself is untouched');
});

test('the player\'s own buttons are used, and an unknown layout falls back to the classic one', () => {
  setSetting('padBinds', { item: [X], brake: [1] });
  const p = pad(0).set({ [X]: true }); plug(p);
  const c = new Seat({ pad: 0, keyboard: null }).read();
  assert.equal(c.itemPressed, true);
  assert.equal(c.throttle, 0);
  setSetting('padBinds', {});
  assert.deepEqual(B.padBinds('something old').accelerate, [A]);
  assert.equal(settings().padLayout, 'snes');
  plug();
});

test('catching a press for a new binding', async () => {
  const drawn = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
  const p = pad(0).set({ [A]: true }); plug(p);            // A still down from choosing the row
  const got = new Promise((done) => { capturePress(done); });
  await new Promise((r) => setTimeout(r, 10));
  p.set(); await new Promise((r) => setTimeout(r, 10));
  p.set({ [RT]: 1 });
  assert.deepEqual(await got, { button: RT });
  plug();
  const k = new Promise((done) => { capturePress(done); });
  key('KeyF');
  assert.deepEqual(await k, { key: 'KeyF' });
  key('KeyF', false);
  globalThis.requestAnimationFrame = drawn;
});

test('a key tapped quicker than a frame still counts, once', () => {
  readMenu();
  tap('Enter', true); tap('Enter', false);
  frame();
  assert.equal(readMenu().ok, true);
  frame();
  assert.equal(readMenu().ok, false);
  tap('Enter', true); tap('Enter', false);           // twice in a row, before the first has gone
  frame();
  tap('Enter', true);
  frame(); frame();
  readMenu();
  assert.equal(keyHeld('Enter'), true, 'the second press is still down');
  tap('Enter', false); frame(); frame();
  assert.equal(keyHeld('Enter'), false);
});

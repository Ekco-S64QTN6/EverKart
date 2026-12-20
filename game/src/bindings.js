// What each key and button does, and how a stick or a trigger is read. No browser in here: the
// tests (game/test/) run it as it is.
//
// The controller's default is the SNES kart racer's layout, button for button where they sit under
// the thumb: the bottom button drives, the right one casts, the left one brakes, the top one looks
// behind, the shoulders hop and drift. Numbers are the standard mapping's (Xbox 360: 0 A, 1 B, 2 X,
// 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 12-15 the D-pad).
export const ACTIONS = [
  ['accelerate', 'Accelerate'], ['brake', 'Brake / reverse'], ['item', 'Cast your spell'], ['drift', 'Hop / drift'],
  ['lookBack', 'Look behind (hold)'], ['rescue', 'Back on the track'], ['pause', 'Pause'],
];
export const LAYOUTS = {
  snes: { accelerate: [0], item: [1], brake: [2], lookBack: [3], drift: [4, 5], rescue: [8], pause: [9] },
  triggers: { accelerate: [7, 0], item: [1], brake: [6, 2], lookBack: [3], drift: [4, 5], rescue: [8], pause: [9] },
};
export const KEYS = {                                // (by where a key is, not what it types: the same on any keyboard)
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], accelerate: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'],
  item: ['KeyE', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'], drift: ['Space'],
  lookBack: ['KeyQ', 'KeyC'], rescue: ['KeyR'], pause: ['Escape', 'KeyP'],
};
// two players on one keyboard, a side each
export const KEY_SIDES = [
  { left: ['KeyA'], right: ['KeyD'], accelerate: ['KeyW'], brake: ['KeyS'], drift: ['Space'], item: ['KeyE'], lookBack: ['KeyQ'], rescue: ['KeyR'], pause: ['Escape'] },
  { left: ['ArrowLeft'], right: ['ArrowRight'], accelerate: ['ArrowUp'], brake: ['ArrowDown'], drift: ['ControlRight', 'Numpad0'],
    item: ['ShiftRight', 'Enter'], lookBack: ['Slash'], rescue: ['Period'], pause: ['Escape'] },
];

const BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L stick', 'R stick', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'Guide'];
export const buttonName = (i) => BUTTONS[i] ?? `Button ${i + 1}`;
const KEY_NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'Right Shift',
  ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', Slash: '/', Period: '.', Comma: ',', Enter: 'Enter', Numpad0: 'Num 0' };
export const keyName = (c) => KEY_NAMES[c] ?? c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

// the bindings in force: a layout's, with the player's own changes over it
export const padBinds = (layout, own = {}) => ({ ...(LAYOUTS[layout] || LAYOUTS.snes), ...(own || {}) });
export const keyBinds = (own = {}) => ({ ...KEYS, ...(own || {}) });

// `press` (a button or a key) now does `action`, and nothing else: whatever did it before takes over
// this action's old ones if it would be left with none. Returns the new bindings.
export function rebind(binds, action, press) {
  const out = Object.fromEntries(Object.entries(binds).map(([a, l]) => [a, [...l]]));
  const old = out[action] || [];
  for (const [a, l] of Object.entries(out)) {
    if (a === action || !l.includes(press)) continue;
    out[a] = l.filter((x) => x !== press);
    if (!out[a].length) out[a] = old.filter((x) => x !== press);
  }
  out[action] = [press];
  return out;
}

// --- sticks and triggers ---------------------------------------------------------------------------
// A worn Xbox 360 stick rests up to ~0.2 off centre and stops a little short of 1. In between, the
// first half of the travel turns gently (a long bend held by thumb) and the last of it fully.
const DEAD = 0.2, FULL = 0.92, CURVE = 1.35;
export function stick(v) {
  const a = Math.abs(v || 0);
  if (!(a > DEAD)) return 0;
  return Math.sign(v) * Math.min(1, (a - DEAD) / (FULL - DEAD)) ** CURVE;
}
// a button's pressure, 0 .. 1: the triggers (6, 7) by how far they are pulled - a resting finger does nothing
export function pressure(pad, i) {
  const b = pad?.buttons?.[i];
  if (!b) return 0;
  const v = typeof b === 'number' ? b : b.value || (b.pressed ? 1 : 0);
  if (i !== 6 && i !== 7) return b.pressed || v > 0.5 ? 1 : 0;
  return v < 0.1 ? 0 : Math.min(1, (v - 0.1) / 0.8);
}
export const held = (pad, i) => pressure(pad, i) > 0.4;

// What a controller asks of the kart this frame.
export function readPad(pad, binds) {
  const most = (action) => Math.max(0, ...(binds[action] || []).map((i) => pressure(pad, i)));
  const any = (action) => (binds[action] || []).some((i) => held(pad, i));
  let steer = stick(pad.axes?.[0]);
  if (held(pad, 14)) steer = -1;                     // the D-pad: hard over, as it always was
  if (held(pad, 15)) steer = 1;
  const gas = most('accelerate'), brake = most('brake');
  return { steer, throttle: gas > brake ? gas : 0 - brake,   // both held: the brake, unless the gas is pressed harder
    drift: any('drift'), item: any('item'), lookBack: any('lookBack'), rescue: any('rescue'), pause: any('pause') };
}

// What the keys held down (a Set of key codes) ask of it.
export function readKeys(keys, binds) {
  const on = (action) => (binds[action] || []).some((c) => keys.has(c));
  return { steer: (on('right') ? 1 : 0) - (on('left') ? 1 : 0), throttle: (on('accelerate') ? 1 : 0) - (on('brake') ? 1 : 0),
    drift: on('drift'), item: on('item'), lookBack: on('lookBack'), rescue: on('rescue'), pause: on('pause') };
}

// A menu's directions and buttons: the bottom button (or Start) chooses, the right one goes back,
// whatever the race's layout is.
export function readMenuPad(pad) {
  const x = pad?.axes?.[0] || 0, y = pad?.axes?.[1] || 0;
  return { up: held(pad, 12) || y < -0.5, down: held(pad, 13) || y > 0.5, left: held(pad, 14) || x < -0.5, right: held(pad, 15) || x > 0.5,
    ok: held(pad, 0) || held(pad, 9), back: held(pad, 1), lb: held(pad, 4) || held(pad, 6), rb: held(pad, 5) || held(pad, 7),
    extra: held(pad, 2) || held(pad, 3) };
}

// is anything on this controller touched
export const active = (pad) => !!pad && ((pad.buttons || []).some((_, i) => held(pad, i)) || (pad.axes || []).slice(0, 2).some((v) => Math.abs(v) > 0.5));

// Presses, not holds: each name true on the frame it goes down. One of these per player and screen.
export class Edges {
  constructor() { this.was = {}; }
  down(name, on) { const w = this.was[name]; this.was[name] = !!on; return !!on && !w; }
}

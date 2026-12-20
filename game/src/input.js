// Keyboard and controllers, as the players' seats: each seat has its own controls (a controller, the
// keyboard or half of it) and its own presses. What a key or button does: bindings.js, with the
// options' layout and the player's own changes (settings: padLayout, padBinds, keyBinds).
import { ACTIONS, Edges, KEY_SIDES, active, buttonName, held, keyBinds, keyName, padBinds, readKeys, readMenuPad, readPad } from './bindings.js';
import { settings } from './settings.js';

const keys = new Set();                              // the keys held down, by where they are (e.code)
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (!e.repeat) since.set(e.code, performance.now());
  if (/^(Space|Arrow)/.test(e.code) && e.target?.tagName !== 'INPUT') e.preventDefault();
});
// (the keys are looked at once a frame: one tapped quicker than that stays down until a frame has seen it)
const since = new Map();
addEventListener('keyup', (e) => {
  const { code } = e, down = since.get(code);
  if (performance.now() - down > 60) { keys.delete(code); return; }
  requestAnimationFrame(() => requestAnimationFrame(() => { if (since.get(code) === down) keys.delete(code); }));
});
addEventListener('blur', () => keys.clear());

export const keyHeld = (code) => keys.has(code);
export const pads = () => [...(navigator.getGamepads?.() || [])].filter((p) => p && p.connected);

// With one player, whichever controller was touched last drives (a second one lying on the desk, or
// a device that only calls itself a controller, never takes over).
let lastPad = null;
export function activePad() {
  const all = pads();
  const touched = all.find((p) => active(p));
  if (touched) lastPad = touched.index;
  return all.find((p) => p.index === lastPad) || all.find((p) => p.mapping === 'standard') || all[0] || null;
}

export class Seat {
  // pad: 'any' (one player), a controller's index, or null; keyboard: true (all of it), 0 / 1 (the left
  // or right half) or null
  constructor({ pad = 'any', keyboard = true } = {}) {
    this.source = pad;
    this.keyboard = keyboard;
    this.edges = new Edges();
    this.had = null;                                 // the controller it had last frame
  }

  pad() { return this.source === 'any' ? activePad() : this.source === null ? null : pads().find((p) => p.index === this.source) || null; }

  // this frame's controls; padLost: its controller was just unplugged (or its battery died)
  read() {
    const S = settings(), p = this.pad();
    const k = this.keyboard === null ? null : readKeys(keys, this.keyboard === true ? keyBinds(S.keyBinds) : KEY_SIDES[this.keyboard]);
    const c = p ? readPad(p, padBinds(S.padLayout, S.padBinds)) : null;
    const on = (name) => !!(k?.[name] || c?.[name]);
    const padLost = this.had !== null && !p;
    this.had = p ? p.index : null;
    return {
      steer: c?.steer || k?.steer || 0, throttle: c?.throttle || k?.throttle || 0, drift: on('drift'), lookBack: on('lookBack'),
      itemPressed: this.edges.down('item', on('item')), rescuePressed: this.edges.down('rescue', on('rescue')), pausePressed: this.edges.down('pause', on('pause')),
      gamepad: !!p, padLost,
    };
  }

  rumble(strength = 0.6, ms = 180) {
    this.pad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch?.(() => {});
  }
}

// Menu navigation (pause, results), any controller or the keyboard: up/down to move, A / Enter to
// choose, B to go back. primeMenu(): call as a menu opens - whatever is already held (Start that
// opened the pause, A still down from driving) does not count as a press in it.
const menuEdges = new Edges();
export function primeMenu() { readMenu(); }
export function readMenu(keyboard = true) {
  const p = activePad(), m = readMenuPad(p);
  const kb = (...n) => keyboard && n.some((c) => keys.has(c));
  const now = { up: kb('ArrowUp', 'KeyW') || m.up, down: kb('ArrowDown', 'KeyS') || m.down, left: kb('ArrowLeft', 'KeyA') || m.left,
    right: kb('ArrowRight', 'KeyD') || m.right, ok: kb('Enter') || m.ok, back: m.back, lb: m.lb, rb: m.rb };
  return Object.fromEntries(Object.entries(now).map(([name, on]) => [name, menuEdges.down(name, on)]));
}

// The next key or button pressed (a new binding), once everything held is let go: done({ key }),
// done({ button }), or done(null) after Esc, Start or eight seconds. Returns a function that gives up.
export function capturePress(done) {
  const t0 = performance.now();
  let over = false, clear = false;
  const finish = (r) => { if (over) return; over = true; removeEventListener('keydown', onKey, true); done(r); };
  const onKey = (e) => {
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) finish(e.code === 'Escape' ? null : { key: e.code });
  };
  addEventListener('keydown', onKey, true);
  const poll = () => {
    if (over) return;
    const down = pads().flatMap((p) => p.buttons.map((_, i) => i).filter((i) => held(p, i)));
    if (!down.length) clear = true;
    else if (clear) return finish(down[0] === 9 ? null : { button: down[0] });
    if (performance.now() - t0 > 8000) return finish(null);
    requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
  return () => finish(null);
}

// What to press, in the words of what the player is holding (a controller if one is plugged in)
export function actionLabel(action) {
  const S = settings(), pad = !!activePad();
  if (action === 'menu') return pad ? 'A' : 'Enter';
  return pad ? padBinds(S.padLayout, S.padBinds)[action].map(buttonName).join(' / ') : keyBinds(S.keyBinds)[action].map(keyName).join(' / ');
}
export function controlsTable() {
  const S = settings(), kb = keyBinds(S.keyBinds), pb = padBinds(S.padLayout, S.padBinds);
  return ACTIONS.map(([a, name]) => `<tr><td>${name}</td><td>${kb[a].map(keyName).join(' / ')}</td><td>${pb[a].map(buttonName).join(' / ')}</td></tr>`).join('');
}

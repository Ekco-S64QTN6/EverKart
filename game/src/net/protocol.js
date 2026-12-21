// What the players' machines say to each other in a race over the network (docs/MULTIPLAYER.md), and
// the check every word of it passes before it is used: another machine's message is never trusted.
// Two kinds: events (JSON, every one arrives, in order) and kart states (a few bytes each, 30 a
// second, a lost or late one is simply forgotten). No EverQuest data is ever sent: names of tracks
// and racers, numbers, nothing else.
export const PROTOCOL = 2;                           // raised whenever an older build could not follow
export const MAX_PLAYERS = 8, MAX_EVENT = 16384;     // machines in a room; bytes in one event

// --- events ------------------------------------------------------------------------------------------
// a field's check: the value as it may be used, or undefined (refused). Nothing unknown gets through:
// an event is rebuilt from its checked fields, whatever else was in it.
const num = (lo, hi) => (v) => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);   // (NaN fails both)
const int = (lo, hi) => (v) => (Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);
const word = (max = 40) => (v) => (typeof v === 'string' && v.length <= max && /^[\w.-]+$/.test(v) ? v : undefined);
const oneOf = (...list) => (v) => (list.includes(v) ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const maybe = (f) => (v) => (v === null ? null : f(v));      // (null: none)
// what a person typed: shown as text, short, no control characters and no markup
export const cleanText = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\p{C}<>&"'`]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max) : undefined);
const text = (max) => (v) => cleanText(v, max);
const list = (f, max) => (v) => {
  if (!Array.isArray(v) || v.length > max) return undefined;
  const out = v.map(f);
  return out.includes(undefined) ? undefined : out;
};
const shape = (fields) => (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out = {};
  for (const [k, f] of Object.entries(fields)) if ((out[k] = f(v[k] ?? null)) === undefined) return undefined;
  return out;
};
const prints = (v) => {                              // { track: its fingerprint }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const e = Object.entries(v);
  if (e.length > 100 || !e.every(([k, p]) => word(40)(k) && word(64)(p))) return undefined;
  return Object.fromEntries(e);
};

const KART = int(0, 7), WORLD = num(-40000, 40000);
const SPELL = oneOf('wolf', 'fireball', 'whirlwind', 'snare', 'gate', 'invis', 'lightning', 'icecomet');
const racer = shape({ code: word(12), armor: int(0, 20) });
const player = shape({ id: int(0, 99), name: text(20), racer: maybe(racer), ready: bool, ping: maybe(int(0, 9999)) });

export const EVENTS = {
  // meeting
  hello: shape({ protocol: int(0, 9999), version: word(20), name: text(20), racer: maybe(racer), tracks: prints }),
  refuse: shape({ why: text(160) }),
  welcome: shape({ id: int(1, 99), version: word(20) }),
  me: shape({ name: text(20), racer: maybe(racer), ready: bool }),
  room: shape({ players: list(player, MAX_PLAYERS), track: maybe(word(40)), cls: int(0, 2), laps: int(0, 9), level: int(0, 2), rivals: bool,
    tracks: list(shape({ id: word(40), ok: bool }), 100) }),
  bye: shape({ why: text(160) }),
  // the clocks (milliseconds on each machine's own)
  ping: shape({ t: num(0, 1e13), rtt: maybe(num(0, 5000)) }),
  pong: shape({ t: num(0, 1e13), host: num(0, 1e13) }),
  // a race: what it is, everyone has it, when it is GO (on the host's clock), and back to the room
  load: shape({ race: int(0, 1e6), track: word(40), seed: int(0, 4294967295), cls: int(0, 2), laps: int(1, 9), level: int(0, 2), intro: bool,
    field: list(shape({ owner: int(0, 99), cpu: bool, name: text(24), racer }), 8) }),
  loaded: shape({ race: int(0, 1e6) }),
  go: shape({ race: int(0, 1e6), at: num(0, 1e13) }),
  over: shape({ race: int(0, 1e6) }),
  // spells: a gem driven through (asked of the host), the spell out of it (the host's answer), a
  // spell cast, whom it struck (said by the machine whose kart it is)
  take: shape({ race: int(0, 1e6), kart: KART, box: int(0, 255) }),
  give: shape({ race: int(0, 1e6), kart: KART, box: int(0, 255), item: SPELL }),
  cast: shape({ race: int(0, 1e6), kart: KART, item: SPELL, id: int(0, 1e6), target: maybe(KART), x: WORLD, y: WORLD, z: WORLD, yaw: num(-1000, 1000), progress: int(0, 65535) }),
  hit: shape({ race: int(0, 1e6), kart: KART, by: KART, item: SPELL, id: int(0, 1e6) }),
  finish: shape({ race: int(0, 1e6), kart: KART, time: num(0, 36000) }),
};

export const encode = (what, data = {}) => JSON.stringify({ what, ...data });
// -> { what, ...fields }, or null: not a message of ours (kinds: those that may be said here)
export function checked(kinds, raw) {
  if (typeof raw !== 'string' || raw.length > MAX_EVENT) return null;
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  const check = m && typeof m === 'object' && Object.hasOwn(kinds, m.what) ? kinds[m.what](m) : undefined;
  return check === undefined ? null : { what: m.what, ...check };
}
export const decode = (raw) => checked(EVENTS, raw);

// --- the public room list (lobby/), between it and a host ------------------------------------------------
// a connection code and nothing else: the list is no place to pass anything on (link.js toCode)
const code = (kind) => (v) => (typeof v === 'string' && v.length <= 4000 && new RegExp(`^EK1${kind}\\.[\\w-]{40,}$`).test(v) ? v : undefined);
export const LISTED = {
  open: shape({ id: word(16) }),
  room: shape({ protocol: int(0, 9999), version: word(20), host: text(20), track: maybe(word(40)), cls: int(0, 2), players: int(1, MAX_PLAYERS), racing: bool, tracks: prints }),
  knock: shape({ n: int(0, 1e6), who: word(16), code: code('o') }),
  answer: shape({ n: int(0, 1e6), code: maybe(code('a')), why: maybe(text(160)) }),
};
// the tracks' fingerprints, short: enough to tell a guest beforehand which tracks the two have in common
export const shortPrints = (tracks) => Object.fromEntries(Object.entries(tracks).map(([t, p]) => [t, p.slice(0, 8)]));

// --- kart states -------------------------------------------------------------------------------------
// [1, race & 255, karts, 0][race time, ms: u32] then per kart STATE bytes
const HEAD = 8, STATE = 36, TAU = Math.PI * 2;
const FLAGS = { onGround: 1, drifting: 2, finished: 4, gas: 8, brake: 16 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const byte = (seconds) => clamp(Math.ceil((seconds || 0) * 25), 0, 255);   // a timer: up to 10 s, in 1/25 s

// karts: [[index, kart], ...] (kart.js's own fields); t: the race's clock, seconds
export function encodeStates(race, t, karts) {
  const v = new DataView(new ArrayBuffer(HEAD + karts.length * STATE));
  v.setUint8(0, 1); v.setUint8(1, race & 255); v.setUint8(2, karts.length);
  v.setUint32(4, clamp(Math.round((t + 60) * 1000), 0, 4294967295));       // (the countdown is below zero)
  karts.forEach(([i, k], j) => {
    const o = HEAD + j * STATE;
    v.setUint8(o, i);
    v.setUint8(o + 1, (k.onGround ? 1 : 0) | (k.drifting ? 2 : 0) | (k.finished ? 4 : 0) | (k.input.throttle > 0 ? 8 : 0) | (k.input.throttle < 0 ? 16 : 0));
    v.setFloat32(o + 2, k.pos.x); v.setFloat32(o + 6, k.pos.y); v.setFloat32(o + 10, k.pos.z);
    v.setInt16(o + 14, clamp(Math.round(k.vel.x * 100), -32767, 32767));
    v.setInt16(o + 16, clamp(Math.round(k.vy * 100), -32767, 32767));
    v.setInt16(o + 18, clamp(Math.round(k.vel.z * 100), -32767, 32767));
    v.setUint16(o + 20, Math.round(((((k.yaw % TAU) + TAU) % TAU) / TAU) * 65535));
    v.setInt8(o + 22, clamp(Math.round(k.steerS * 100), -100, 100));
    v.setInt8(o + 23, k.driftDir || 0);
    [k.charge, k.turbo, k.boost, k.slow, k.spin, k.invis].forEach((s, n) => v.setUint8(o + 24 + n, byte(s)));
    v.setUint16(o + 30, k.progress);
    v.setInt8(o + 32, clamp(k.lap, -1, 100));
  });
  return v.buffer;
}

// -> { race, t, karts: [{ kart, pos: [x, y, z], vel: [x, y, z], yaw, ... }] }, or null
export function decodeStates(raw) {
  const buf = raw instanceof ArrayBuffer ? raw : ArrayBuffer.isView(raw) ? raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) : null;
  if (!buf || buf.byteLength < HEAD + STATE) return null;
  const v = new DataView(buf), n = v.getUint8(2);
  if (v.getUint8(0) !== 1 || n < 1 || n > 8 || buf.byteLength !== HEAD + n * STATE) return null;
  const karts = [];
  for (let j = 0; j < n; j++) {
    const o = HEAD + j * STATE, flags = v.getUint8(o + 1), s = (k) => v.getUint8(o + 24 + k) / 25;
    const pos = [v.getFloat32(o + 2), v.getFloat32(o + 6), v.getFloat32(o + 10)];
    const kart = v.getUint8(o), lap = v.getInt8(o + 32);
    if (kart > 7 || !pos.every((p) => Math.abs(p) <= 40000) || lap < -1 || lap > 100) return null;
    karts.push({ kart, pos, vel: [v.getInt16(o + 14) / 100, v.getInt16(o + 16) / 100, v.getInt16(o + 18) / 100],
      yaw: (v.getUint16(o + 20) / 65535) * TAU, steer: clamp(v.getInt8(o + 22) / 100, -1, 1), driftDir: Math.sign(v.getInt8(o + 23)),
      charge: s(0), turbo: s(1), boost: s(2), slow: s(3), spin: s(4), invis: s(5), progress: v.getUint16(o + 30), lap,
      onGround: !!(flags & FLAGS.onGround), drifting: !!(flags & FLAGS.drifting), finished: !!(flags & FLAGS.finished), throttle: flags & FLAGS.gas ? 1 : flags & FLAGS.brake ? -1 : 0 });
  }
  return { race: v.getUint8(1), t: v.getUint32(4) / 1000 - 60, karts };
}

// --- may these two race together? ----------------------------------------------------------------------
// Each player built the game from their own EverQuest files: only a track whose road and walls are the
// same on both machines (the same fingerprint) can be raced. -> what to tell the one who asked, or null
export function refusal(mine, theirs) {
  if (theirs.protocol !== PROTOCOL) return `${theirs.protocol < PROTOCOL ? 'Your EverKart is older than the host’s' : 'The host’s EverKart is older than yours'} (${theirs.version}; the host has ${mine.version})`;
  if (!Object.keys(mine.tracks).some((t) => theirs.tracks[t] === mine.tracks[t])) return 'No track is the same in both games: they were built from different EverQuest versions';
  return null;
}
export const sharedTracks = (all) => Object.keys(all[0] || {}).filter((t) => all.every((m) => m[t] === all[0][t]));

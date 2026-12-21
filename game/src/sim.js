// The race itself: karts, drivers, laps, rescues and spells, run in steps of a sixtieth of a second
// whatever the screen's rate - so a kart takes the same corner on every machine - with nothing in it
// about cameras, screens or sounds. What a step brought (a lap, a bump, a finish) is left in
// `news` for whoever shows the race. Same seed, same controls: the same race.
import * as THREE from 'three';
import { Driver, raceDistance, updateProgress } from './race.js';
import { slipstream } from './draft.js';
import { TUNING } from './kart.js';
import { keepInside } from './course.js';

export const STEP = 1 / 60;
const NOTHING = { steer: 0, throttle: 0, drift: false, itemPressed: false, rescuePressed: false };

export class RaceSim {
  // drivers[i]: the CPU at kart i's wheel, or null (a player: their controls come in with step)
  // onRoad(x, y, z): is this point on the road; t: where the race's clock starts (GO is 0)
  constructor({ track, karts, drivers, items, laps, collider, onRoad, rnd, t = -3.5 }) {
    Object.assign(this, { track, karts, drivers, items, laps, collider, onRoad, rnd, t });
    track.laps = laps;                               // (the pack lets up on the last one: race.js)
    this.net = null;                                 // a race over several machines: which karts are this one's (net/netrace.js)
    this.news = [];                                  // { what, kart, ... } since it was last read
    this.steps = 0;
    for (const k of karts) Object.assign(k, { bestLap: null, lapStart: 0, lapTimes: [], rescues: 0, bestDist: undefined, bumpCool: 0, sp: 0 });
  }

  // first to last: those home by their time, the rest by how far they are
  order() {
    return [...this.karts].sort((a, b) => (b.finished && a.finished ? a.finishTime - b.finishTime
      : b.finished ? 1 : a.finished ? -1 : raceDistance(b, this.track) - raceDistance(a, this.track)));
  }

  tell(what, kart, more) { this.news.push({ what, kart, t: this.t, ...more }); }
  take() { const n = this.news; this.news = []; return n; }

  // controls[i]: what kart i's player asks for in this step (input.js Seat.read)
  step(controls = []) {
    const dt = STEP, { track, karts, drivers, items, net } = this;
    const away = (i) => !!net?.remote[i];            // (its driver is on another machine)
    this.t += dt;
    this.steps++;
    for (const k of karts) k.mark();
    if (this.t < 0) return;
    karts.forEach((k, i) => {                        // past the line a player's kart cruises on by itself
      if (k.finished && !drivers[i] && !away(i)) drivers[i] = new Driver(k, track, 0, 0.8, { rnd: this.rnd, field: karts });
    });
    karts.forEach((k, i) => {
      if (away(i)) return;
      if (drivers[i]) { drivers[i].update(dt); return; }
      const c = controls[i] || NOTHING;
      k.input.throttle = c.throttle;
      k.input.steer = c.steer;
      k.input.drift = c.drift;
      if (c.itemPressed && k.item) items.use(k);
    });
    items.preUpdate(dt, (k) => !!drivers[karts.indexOf(k)]);
    // Check every wake against the same poses, before any kart moves.
    karts.forEach((k, i) => {
      if (!away(i) && slipstream(k, karts, dt, TUNING.maxSpeed * TUNING.speedClass)) this.tell('draft', k);
    });
    karts.forEach((k, i) => {
      if (away(i)) { net.remote[i].step(this.t, dt); k.pose(); return; }
      k.update(dt, this.collider);
      updateProgress(k, track);
      k.offRoad = !this.onRoad(k.pos.x, k.pos.y, k.pos.z);     // the ground beside the road slows a kart
      keepInside(k, track);
      this.rescue(k, !!drivers[i], !drivers[i] && !!controls[i]?.rescuePressed);
      this.lap(k);
      const sp = Math.abs(k.speed), had = this.was?.get(k) || {};
      k.bumpCool -= dt;
      if (k.sp - sp > 14 && !k.spin && k.input.throttle >= 0) {
        // A hard impact costs momentum even under boost. Don't let the engine
        // immediately overwrite the bounce on the next step.
        k.draft = k.turbo = 0;
        if (k.bumpCool <= 0) { this.tell('bump', k, { hard: k.sp - sp }); k.bumpCool = 0.35; }
      }
      k.sp = sp;
      if (k.spin > 0 && !had.spin) this.tell('spin', k);
      if (k.turbo > 0 && !had.turbo) this.tell('turbo', k);
    });
    this.was = new Map(karts.map((k) => [k, { spin: k.spin > 0, turbo: k.turbo > 0 }]));
    items.update(dt);
    this.bump();
    net?.stepped();
  }

  // fell off, wandered far, or a CPU that makes no progress for 4 s: back on the line a little ahead
  // (a player never is for standing still - that is their choice - but may ask for it)
  rescue(k, cpu, asked) {
    const { track } = this;
    const dist = raceDistance(k, track);
    if (k.bestDist === undefined || dist > k.bestDist) { k.bestDist = dist; k.bestAt = this.t; }
    const stuck = cpu && !k.finished && this.t - k.bestAt > 4;
    // (into the sea off a beach, `sea` in the track: fished out as soon as the kart is in it)
    const sunk = track.data.sea != null && k.pos.y < track.data.sea - 1.5;   // (its hull half in the water)
    const lost = k.pos.y < track.path[k.progress].y - 120 || k.offTrack > track.width * 4;
    if (!stuck && !asked && !sunk && !lost) return;
    this.tell('rescue', k, { at: k.progress, from: k.pos.toArray().map(Math.round), why: stuck ? 'stuck' : asked ? 'asked' : sunk ? 'sea' : 'lost' });
    const i = track.idx(k.lastGood + (stuck || asked ? 8 : 0));
    k.lastGood = i;
    k.bestAt = this.t;
    k.rescues++;
    const p = track.path[i], tan = track.tangent(i);
    k.place([p.x, p.y + 4, p.z], Math.atan2(tan.x, -tan.z));
    k.progress = i;
  }

  lap(k) {
    if (k.lap > (k.lastLap ?? 0) && !this.track.open) {
      const time = this.t - k.lapStart;
      k.lapTimes.push(time);
      const best = k.bestLap === null || time < k.bestLap;
      if (best) k.bestLap = time;
      k.lapStart = this.t;
      this.tell('lap', k, { lap: k.lap, time, best });
    }
    k.lastLap = Math.max(k.lap, k.lastLap ?? 0);
    if (k.lap >= this.laps && !k.finished) {
      k.finished = true;
      k.finishTime = this.t;
      this.net?.finished(k);
      this.tell('finish', k);
    }
  }

  // karts bump each other: pushed apart, and only the speed along the contact is traded (a little
  // bounce) - a kart shunted from behind is pushed on, the one behind loses what it gave; karts
  // merely touching lose nothing (they used to lose 2% a frame each, so two CPUs nose to tail
  // dragged each other down). By weight (racers.js `mass`): the momentum along the contact is kept,
  // so a heavy kart barely moves for a light one and the light one is knocked away; the overlap is
  // shared the same way. Two of a weight trade exactly as before.
  bump() {
    const { karts, net } = this, own = karts.map((_, i) => !net?.remote[i]);   // (each machine pushes only its own)
    for (let a = 0; a < karts.length; a++) {
      for (let b = a + 1; b < karts.length; b++) {
        if (!own[a] && !own[b]) continue;
        const A = karts[a].pos, B = karts[b].pos;
        const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz);
        if (d >= 5.5 || d <= 1e-3 || Math.abs(B.y - A.y) >= 5) continue;
        const ma = karts[a].profile?.mass ?? 1, mb = karts[b].profile?.mass ?? 1, wa = mb / (ma + mb), wb = ma / (ma + mb);
        const nx = dx / d, nz = dz / d, gap = 5.5 - d;
        if (own[a]) { A.x -= nx * gap * wa; A.z -= nz * gap * wa; }
        if (own[b]) { B.x += nx * gap * wb; B.z += nz * gap * wb; }
        const va = karts[a].vel, vb = karts[b].vel;
        const closing = (va.x - vb.x) * nx + (va.z - vb.z) * nz;   // A running into B
        if (closing <= 0) continue;
        const j = closing * (1 + 0.25);                            // (x the pair's reduced mass, below)
        if (own[a]) { va.x -= nx * j * wa; va.z -= nz * j * wa; }
        if (own[b]) { vb.x += nx * j * wb; vb.z += nz * j * wb; }
      }
    }
  }
}

// Where the field starts: data.grid runs from the front row back; the first karts (the players)
// take the slots last-first, like a GP. Each slot is on the road as it is built there: never past
// an edge (a kart's half width and a little from it), however narrow the road is on that side.
export function gridSlots(track) {
  return [...track.data.grid].reverse().map((p) => {
    const q = new THREE.Vector3(p[0], p[1], p[2]);
    const j = track.nearest(q, track.open ? Math.max(0, track.start - 20) : track.n - 1).index;
    const t = track.tangent(j), side = new THREE.Vector3(-t.z, 0, t.x);
    const d = q.clone().sub(track.path[j]).dot(side);
    const wr = (track.roadWR?.[j] ?? track.width) - 3.5, wl = (track.roadWL?.[j] ?? track.width) - 3.5;
    const dc = THREE.MathUtils.clamp(d, -Math.max(0, wl), Math.max(0, wr));
    return dc === d ? p : q.addScaledVector(side, dc - d).toArray();
  });
}

// a kart on its slot, on the real ground (the grid's heights come from the smoothed racing line)
export function placeOnGrid(k, p, track, groundAt) {
  const g = groundAt(p[0], p[1] + 25, p[2]);
  k.place(g === null ? p : [p[0], g + 0.6, p[2]], track.data.heading);
  if (track.open) {                                  // point to point: the grid is the start of the path
    k.progress = track.nearest(k.pos, Math.max(0, track.start - 20)).index;
    k.lap = 0;
  } else {
    k.progress = track.nearest(k.pos, track.n - 1).index;      // where its slot really is: the back row is last
    if (k.progress < track.n / 2) k.progress = track.n - 1;    // (never past the line)
    k.lap = -1;                                      // crossing the line starts lap 0
  }
}

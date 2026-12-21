// Racing line, lap/progress tracking, CPU driving.
import * as THREE from 'three';
import { TUNING } from './kart.js';
import { BALANCED } from './racers.js';

export class Track {
  constructor(data) {
    this.data = data;
    this.path = data.path.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    this.n = this.path.length;
    this.width = data.width;
    this.room = data.room || this.path.map(() => data.width);   // corridor half width per point
    let len = 0;                                  // the line's average spacing (units per path point)
    for (let i = 1; i < this.n; i++) len += this.path[i].distanceTo(this.path[i - 1]);
    this.step = len / Math.max(1, this.n - 1);
    // an open course (point to point) runs from the back of the grid to the finish once; a
    // closed one is a lap that wraps round
    this.open = !!data.open;
    this.start = data.start ?? 0;                 // path index of the start line (open courses)
    this.finish = data.finish ?? this.n - 1;      // ... and of the finish line
    // how sharply the line turns over the next ~60 units, per point (0 straight .. 2 U-turn)
    this.bend = this.path.map((_, i) => {
      const a = this.tangent(i);
      let worst = 0;
      for (let k = 3; k <= 12; k++) worst = Math.max(worst, 1 - a.dot(this.tangent(this.idx(i + k))));
      return worst;
    });
  }

  // a path index k steps on from i: wraps round a lap, stops at the ends of an open course
  idx(i) {
    const n = this.n;
    return this.open ? Math.min(n - 1, Math.max(0, i)) : ((i % n) + n) % n;
  }

  // Move the line to the middle of the corridor it runs through (the 2D picks and the
  // smoothing clip corners), then smooth again. Heights stay as exported.
  centre(collider, cast) {
    const out = this.path.map((p) => p.clone());
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < this.n; i++) {
        const p = out[i];
        const tan = new THREE.Vector3().subVectors(out[(i + 1) % this.n], out[(i - 1 + this.n) % this.n]).setY(0).normalize();
        const side = new THREE.Vector3(-tan.z, 0, tan.x);
        const o = p.clone().add(new THREE.Vector3(0, 8, 0));
        const far = this.width * 2.5;
        const l = cast(collider, o, side.clone().negate(), far);
        const r = cast(collider, o, side, far);
        const dl = l ? l.distance : far, dr = r ? r.distance : far;
        if (dl < far || dr < far) p.addScaledVector(side, THREE.MathUtils.clamp((dr - dl) / 2, -8, 8) * 0.5);
      }
      for (let k = 0; k < 2; k++) {
        const prev = out.map((p) => p.clone());
        for (let i = 0; i < this.n; i++) {
          const a = prev[(i - 1 + this.n) % this.n], b = prev[(i + 1) % this.n];
          out[i].x = 0.25 * a.x + 0.5 * prev[i].x + 0.25 * b.x;
          out[i].z = 0.25 * a.z + 0.5 * prev[i].z + 0.25 * b.z;
        }
      }
    }
    this.path = out;
  }

  // free space left and right of each line point (raycasts at kart height)
  measure(collider, cast) {
    this.roomL = [];
    this.roomR = [];
    const roomL0 = [], roomR0 = [];
    for (let i = 0; i < this.n; i++) {
      const tan = this.tangent(i);
      const side = new THREE.Vector3(-tan.z, 0, tan.x);
      const o = this.path[i].clone().add(new THREE.Vector3(0, 6, 0));
      const far = Math.max(60, this.width * 2.5);     // (a cavern's far wall too: the road reaches it)
      const r = cast(collider, o, side, far);
      const l = cast(collider, o, side.clone().negate(), far);
      this.roomR.push(r ? r.distance : far);
      this.roomL.push(l ? l.distance : far);
      // the wall beside the point, for the road's edges: a wall face (steeper than 60 degrees) or an
      // overhang - not a hillside rising beside the road: the road's bed is cut into that (the
      // exporter's floor measure knows how far)
      const wall = (h) => (h && !(h.face && h.face.normal.y >= 0.5) ? h.distance : far);
      roomR0.push(wall(r));
      roomL0.push(wall(l));
    }
    this.rayFar = Math.max(60, this.width * 2.5);
    this.roomL0 = roomL0;
    this.roomR0 = roomR0;
    // the tightest spot nearby counts (karts take the whole corner)
    const tight = (a) => a.map((_, i) => Math.min(...[-4, -2, 0, 2, 4, 6, 8].map((k) => a[this.idx(i + k)])));
    this.roomL = tight(this.roomL);
    this.roomR = tight(this.roomR);
  }

  // nearest path index, searched around the previous one
  nearest(pos, hint) {
    let best = hint, bestD = Infinity;
    for (let k = -25; k <= 40; k++) {
      const i = this.idx(hint + k);
      const d = this.path[i].distanceToSquared(pos);
      if (d < bestD) { bestD = d; best = i; }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  tangent(i, out = new THREE.Vector3()) {
    if (this.open && i >= this.n - 1) return out.subVectors(this.path[this.n - 1], this.path[this.n - 2]).setY(0).normalize();
    return out.subVectors(this.path[(i + 1) % this.n], this.path[i]).setY(0).normalize();
  }
}

// progress + laps; lap counts when the index wraps past the start
export function updateProgress(kart, track) {
  const { index, dist } = track.nearest(kart.pos, kart.progress);
  const n = track.n;
  if (track.open) {                              // point to point: past the finish line ends the race
    if (index >= track.finish) kart.lap = Math.max(kart.lap, 1);
  } else if (kart.progress > n * 0.8 && index < n * 0.2) kart.lap += 1;
  else if (kart.progress < n * 0.2 && index > n * 0.8) kart.lap -= 1;
  kart.progress = index;
  kart.offTrack = dist;
  kart.lastGood = kart.lastGood ?? index;
  if (kart.onGround && dist < track.width * 1.2) kart.lastGood = index;
}

export function raceDistance(kart, track) {
  return track.open ? kart.progress : kart.lap * track.n + kart.progress;
}

// CPU driver: chase a point a little ahead on the line, in its own lane, racing as its racer does
// (racers.js: the personality - its line, its braking, how it passes, drifts, blocks and leans - and
// the kart's archetype: what it can carry through a bend). Each also has a rhythm of its own from
// the race's seed (where in its lane it drifts to, a little more or less nerve), so the pack never
// moves as one. It sets the kart's maxSpeedScale / accelScale (its skill and the rubber band); the
// kart multiplies its own profile in (kart.js), so neither undoes the other.
export class Driver {
  // rnd: the race's generator (rng.js); rivals: the players, whose race the pack stays in
  constructor(kart, track, lane, skill, { rnd, rivals = [], field = null, band = 1 }) {
    this.kart = kart;
    this.rivals = rivals;
    this.field = field;
    this.bandScale = band;
    this.track = track;
    this.lane = lane;
    this.skill = skill;
    this.stuck = 0;
    const P = kart.profile ?? BALANCED, style = (this.style = P.personality);
    kart.style = style;                   // (items.js: when it casts)
    // some racers drift the long bends for mini-turbos: a drifter always, a light kart more often
    this.drifter = rnd() < Math.min(1, style.drift * (P.archetype === 'light' ? 1.2 : P.archetype === 'heavy' ? 0.8 : 1));
    this.t = 0;
    this.wobble = { phase: rnd() * Math.PI * 2, rate: 0.12 + rnd() * 0.18 };   // its drift across its lane
    // what the kart can carry through a bend (its grip and steering) times what the racer dares
    this.cornerK = Math.pow(P.grip * P.steer, 0.14) * style.corner * (1 + (rnd() - 0.5) * 0.04);
    this.heavy = P.mass;
    this.turnLead = 0.85 + Math.max(0, 1 - P.steer) * 2.4;
    // Give each driver its own rhythm, without consuming any of the spell RNG.
    this.nextLift = 4 + this.wobble.phase;
    this.liftUntil = 0;
  }

  update(dt) {
    const k = this.kart, t = this.track;
    if (t.open && k.finished) {                   // past the finish of an open course: roll to a stop
      k.input.throttle = k.speed > 12 ? -0.5 : 0;
      k.input.drift = false;
      const to = t.path[t.idx(k.progress + 4)].clone().sub(k.pos).setY(0);
      let diff = Math.atan2(to.x, -to.z) - k.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      k.input.steer = THREE.MathUtils.clamp(diff * 2.4, -1, 1);
      return;
    }
    const S = this.style;
    this.t += dt;
    const ahead = Math.round(3 + Math.abs(k.speed) / 14);
    const i = t.idx(k.progress + ahead);
    const tan = t.tangent(i);
    const side = new THREE.Vector3(-tan.z, 0, tan.x);
    // own lane on the straights; in a bend, the inside of it (the apex), kept inside the free space
    const a = t.tangent(i), b = t.tangent(t.idx(i + 8));
    const inside = Math.sign(a.x * b.z - a.z * b.x);              // + = the bend turns right
    const bendK = Math.min(1, t.bend[i] / 0.5);
    // (the road's middle may be off the line: each edge goes out to its own wall)
    const wR = t.roadWR?.[i] ?? t.width, wL = t.roadWL?.[i] ?? t.width, mid = (wR - wL) / 2, hw = (wR + wL) / 2;
    const myLane = this.lane + 0.35 * Math.sin(this.t * this.wobble.rate * Math.PI * 2 + this.wobble.phase);
    // Occasionally miss the apex, taking a wider, slower line through a bend.
    // No steering into a wall or rolling off the throttle on a straight.
    if (this.rivals.length && this.t >= this.nextLift && t.bend[i] > 0.055 && !k.drifting && !k.turbo && !k.boost) {
      this.liftUntil = this.t + 1.25;
      this.nextLift = this.t + 7 + (this.skill - 0.85) * 47 + 4 * Math.sin(this.t * this.wobble.rate);
    }
    const lift = THREE.MathUtils.smoothstep(this.liftUntil - this.t, 0, 0.45)
      * THREE.MathUtils.smoothstep(1.25 - (this.liftUntil - this.t), 0, 0.35);
    let want0 = mid + myLane * Math.min(hw, t.width) * 0.3 * (1 - bendK) + inside * hw * S.apex * bendK * (1 - lift);
    if (t.sharedSet?.has(i)) want0 = mid + hw * 0.45;               // a road taken both ways: keep right
    // (inside the walls, and on the road where a side has none - an open beach: not out on the sand)
    const lo = t.roomL ? -Math.max(0, Math.min(t.roomL[i] - 8, wL - 3)) : -hw, hi = t.roomR ? Math.max(0, Math.min(t.roomR[i] - 8, wR - 3)) : hw;
    let lane = THREE.MathUtils.clamp(want0, lo, hi);
    // a kart just ahead on this line, and this one is on it or closing: go round it, on the side
    // with the room (the nearer side when both have it) - not ride its tail; eased in and out
    let pass = null;
    if (this.field) {
      const f = k.forward();
      let best = Infinity, cover = null, lean = null;
      for (const o of this.field) {
        if (o === k || o.finished || Math.abs(o.pos.y - k.pos.y) > 5 || Math.cos(k.yaw - o.yaw) < 0.5) continue;
        const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z;
        const fwd = dx * f.x + dz * f.z, lat = dx * f.z * -1 + dz * f.x;   // ahead of this kart; to its right
        const oLane = () => o.pos.clone().sub(t.path[i]).dot(side);         // its place across the road
        // someone close behind on a straight: a blocker covers its line
        if (S.block && fwd < -2 && fwd > -14 && bendK < 0.3) cover = oLane();
        // someone alongside, no heavier: a leaner leans on it (on a straight)
        if (S.lean && Math.abs(fwd) < 5 && Math.abs(lat) < 9 && bendK < 0.3 && (o.profile?.mass ?? 1) <= this.heavy) lean = oLane();
        if (fwd < 2 || fwd > S.reach || Math.abs(lat) > 6.5 || fwd > best) continue;
        if (fwd > 9 && k.speed - o.speed < S.eager && !(k.turbo > 0)) continue;                // not catching it
        best = fwd;
        const ol = oLane(), room = S.wide + (k.turbo > 0 ? 2 : 0);
        const right = ol + room, left = ol - room;
        const okR = right <= hi, okL = left >= lo;
        pass = okR && okL ? (Math.abs(right - lane) < Math.abs(left - lane) ? right : left) : okR ? right : okL ? left : null;
      }
      if (cover !== null && pass === null) lane = THREE.MathUtils.clamp(lane + (cover - lane) * 0.5, lo, hi);
      if (lean !== null && pass === null) lane = THREE.MathUtils.clamp(lane + Math.sign(lean - lane) * Math.min(Math.abs(lean - lane), 3) * S.lean, lo, hi);
    }
    this.passW = (this.passW ?? 0) + ((pass !== null ? 1 : 0) - (this.passW ?? 0)) * Math.min(1, dt * (pass !== null ? 6 : 1.6));
    if (pass !== null) this.passLane = pass;
    if (this.passLane !== undefined) lane = THREE.MathUtils.clamp(lane + (this.passLane - lane) * this.passW, lo, hi);
    // Passing, blocking and an unfinished pass can otherwise undo keep-right
    // just as an oncoming kart emerges on the shared causeway.
    if (t.sharedSet?.has(i) || t.sharedSet?.has(k.progress)) {
      lane = THREE.MathUtils.clamp(lane, Math.min(hi, 3.5), hi);
      this.passW = 0;
    }
    const target = t.path[i].clone().addScaledVector(side, lane);
    const to = target.sub(k.pos).setY(0);
    const want = Math.atan2(to.x, -to.z);
    let diff = want - k.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    // At high speed on a tight bend, chasing a point alone turns in late.
    // Feed in part of the upcoming change of heading while the tyres load up.
    const now = t.tangent(k.progress);
    const turnIn = THREE.MathUtils.clamp(now.x * tan.z - now.z * tan.x, -0.5, 0.5)
      * THREE.MathUtils.smoothstep(k.speed, 50, 95) * this.turnLead;
    k.input.steer = THREE.MathUtils.clamp(diff * S.gain + turnIn, -1, 1);   // positive = turn right
    // brake for the sharpest bend coming up within braking distance
    let bend = 0;
    const look = Math.round(4 + Math.max(0, k.speed) / 6);
    for (let j = 1; j <= look; j += 2) bend = Math.max(bend, t.bend[t.idx(k.progress + j)]);
    // bend spans twelve samples. A short indoor sample can hide a very
    // tight turn in that window (e.g. 42 units instead of 60 in the Temple).
    const severity = Math.max(1, (4.6 / t.step) ** 2);
    bend *= severity;
    // Let a pass run out on a straight. In a bend grip, nerve and braking point
    // matter, even to a kart getting help from behind.
    const curve = THREE.MathUtils.smoothstep(bend, 0.018, 0.3);
    const limit = 84 - 13 * curve - 20 * THREE.MathUtils.smoothstep(bend, 0.25, 0.95);
    const corner = (limit * this.cornerK - lift * (13 + 4 * curve)) * TUNING.speedClass;
    const hurry = (k.turbo > 0 || k.boost > 0) && bend < 0.2;
    k.input.throttle = hurry || bend < 0.018 || k.speed <= corner ? 1 : k.speed > corner + 6 ? -0.65 : 0;

    // Start only on a sustained arc, with a clear exit. Ease out against the
    // slide to follow the same steering target, releasing as the road opens.
    if (this.drifter) {
      let long = 0;
      for (let j = 2; j <= 14; j += 2) long += t.bend[t.idx(k.progress + j)] * severity > 0.065 ? 1 : 0;
      const room = Math.min(t.roomL?.[i] ?? 99, t.roomR?.[i] ?? 99);
      if (!k.drifting) {
        k.input.drift = !lift && !k.turbo && !k.boost && !k.offRoad && !k.spin && !k.draft &&
          long >= S.driftLong && bend < 0.55 && room > 14 && k.speed > 45 && k.input.steer * inside > 0.21;
      } else {
        k.input.drift = long >= 2 && inside === k.driftDir && Math.abs(diff) < 0.8 && diff * inside > -0.16 && bend < 0.65;
        if (k.input.drift) {
          k.input.steer = THREE.MathUtils.clamp(k.input.steer - 0.53 * inside, -1, 1);
          k.input.throttle = 1;
        }
      }
    }
    if (Math.abs(diff) > 1.2 && k.speed > 25) k.input.throttle = -0.4;
    // Close racing is decided by the two karts. Only distant CPUs receive help,
    // measured against the nearest player and tapered away before the finish.
    let band = 1, gap = null;
    for (const h of this.rivals) {
      if (h === k || h.finished) continue;
      const g = (raceDistance(h, t) - raceDistance(k, t)) * (t.step || 5);   // units; + = you are ahead of it
      if (gap === null || Math.abs(g) < Math.abs(gap)) gap = g;
    }
    if (gap !== null) {
      const last = t.laps && k.lap >= t.laps - 1 ? 0.85 : 1;
      // Fade assistance on the home straight so an earned lead survives the line.
      const remaining = t.open ? t.finish - k.progress : k.lap >= t.laps - 1 ? t.n - k.progress : Infinity;
      const help = THREE.MathUtils.smoothstep(remaining * t.step, 20, 320);
      if (gap > 55) band = 1 + 0.14 * help * THREE.MathUtils.smoothstep(gap, 55, 315);
      else if (gap < -55) band = 1 - 0.11 * last * help * THREE.MathUtils.smoothstep(-gap, 55, 240);
    }
    band = 1 + (band - 1) * (this.bandScale ?? 1);                // the difficulty: how hard the pack pushes
    this.band = this.band ?? band;
    this.band += (band - this.band) * Math.min(1, dt * 1.5);       // eased: no sudden surges
    k.maxSpeedScale = this.skill * this.band;
    k.accelScale = Math.max(1, this.band);
    // unstick: reverse briefly when not moving
    if (Math.abs(k.speed) < 3) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 1.2) {
      k.input.throttle = -1;
      k.input.steer = -k.input.steer;
      if (this.stuck > 2.2) this.stuck = 0;
    }
  }
}

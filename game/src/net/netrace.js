// One race over several machines (docs/MULTIPLAYER.md). Every machine runs the whole race (sim.js), but
// decides only for the karts that are its own: your kart is driven here, with no wait for the network,
// and the others are drawn from what their machines say. The host's machine has the computer's karts
// and hands out the spells.
import { encodeStates } from './protocol.js';
import { Driver } from '../race.js';

const EVERY = 2;                                     // a kart state every second step: 30 a second
const AHEAD = 0.5;                                   // seconds a kart is carried on past its last word
const SNAP = 18;                                     // units off: put there, not slid there

// a kart whose driver is on another machine: where its last state says it must be by now
class Remote {
  constructor(kart) { this.kart = kart; this.last = null; this.off = { x: 0, y: 0, z: 0, yaw: 0 }; }

  heard(s, t) {
    if (this.last && t <= this.last.t) return;       // (an older one, come late)
    const k = this.kart, first = !this.last, was = { x: k.pos.x, y: k.pos.y, z: k.pos.z, yaw: k.yaw };
    const turn = this.last ? Math.atan2(Math.sin(s.yaw - this.last.yaw), Math.cos(s.yaw - this.last.yaw)) / (t - this.last.t) : 0;
    this.last = { ...s, t, turn: Math.max(-4, Math.min(4, turn)) };
    Object.assign(k, { steerS: s.steer, drifting: s.drifting, driftDir: s.driftDir, charge: s.charge, turbo: s.turbo, boost: s.boost, slow: s.slow, spin: s.spin, invis: s.invis,
      onGround: s.onGround, progress: s.progress, lap: s.lap });
    k.input.throttle = s.throttle;
    // it is not where it was drawn: the difference is worn off over a few steps, unless it is far
    this.place(this.now ?? t);
    const d = { x: was.x - k.pos.x, y: was.y - k.pos.y, z: was.z - k.pos.z, yaw: Math.atan2(Math.sin(was.yaw - k.yaw), Math.cos(was.yaw - k.yaw)) };
    this.off = first || Math.hypot(d.x, d.y, d.z) > SNAP ? { x: 0, y: 0, z: 0, yaw: 0 } : d;
  }

  place(t) {                                         // by its last state alone, carried on to time t
    const k = this.kart, s = this.last, u = Math.max(0, Math.min(AHEAD, t - s.t));
    k.pos.set(s.pos[0] + s.vel[0] * u, s.pos[1] + (s.onGround ? s.vel[1] * Math.min(u, 0.1) : 0), s.pos[2] + s.vel[2] * u);
    k.vel.set(s.vel[0], 0, s.vel[2]);
    k.vy = s.vel[1];
    k.yaw = s.yaw + s.turn * Math.min(u, 0.2);
  }

  step(t, dt) {
    this.now = t;
    if (!this.last) return;
    const k = this.kart, o = this.off, e = Math.exp(-dt * 9);
    this.place(t);
    for (const a of ['x', 'y', 'z', 'yaw']) o[a] *= e;
    k.pos.x += o.x; k.pos.y += o.y; k.pos.z += o.z; k.yaw += o.yaw;
    for (const a of ['boost', 'slow', 'spin', 'invis', 'turbo']) k[a] = Math.max(0, k[a] - dt);
  }
}

export class NetRace {
  // room: room.js; load: the race as the host gave it out; sim, items: this machine's
  constructor(room, load, sim, items, { drive }) {
    Object.assign(this, { room, sim, items, drive, race: load.race, field: load.field.map((f) => ({ ...f })), steps: 0, casts: 0, holds: [], asked: new Map() });
    this.remote = sim.karts.map((k, i) => (this.mine(i) ? null : new Remote(k)));
    sim.net = items.net = this;
    room.on.event = (from, m) => this.event(from, m);
    room.on.states = (from, s) => this.states(s);
    room.on.left = (id) => this.left(id);
  }

  mine(i) { return this.field[i]?.owner === this.room.id; }
  owns(k) { return this.mine(this.sim.karts.indexOf(k)); }
  index(k) { return this.sim.karts.indexOf(k); }
  send(what, data) { this.room.send(what, { race: this.race, ...data }); }

  // after every step of the race: where this machine's karts are
  stepped() {
    if (++this.steps % EVERY || this.sim.t < -1) return;
    const own = this.sim.karts.map((k, i) => [i, k]).filter(([i]) => this.mine(i));
    if (own.length) this.room.fast(encodeStates(this.race, this.sim.t, own));
  }

  states(s) { for (const k of s.karts) this.remote[k.kart]?.heard(k, s.t); }

  // a player is gone: the host's machine drives their kart from here on
  left(id) {
    const { sim } = this;
    this.field.forEach((f, i) => {
      if (f.owner !== id) return;
      f.owner = 0;
      if (!this.mine(i)) return;
      this.remote[i] = null;
      sim.drivers[i] = this.drive(sim.karts[i]);
      sim.tell('left', sim.karts[i]);
    });
  }

  // --- spells: the host hands them out; the one who casts says at whom; whose kart it is says it was hit
  take(k, box) {                                     // one of this machine's karts drove through a gem
    const kart = this.index(k);
    if (this.room.isHost) return this.hand(kart, box);
    if ((this.asked.get(kart) ?? -9) > this.sim.t - 1) return undefined;
    this.asked.set(kart, this.sim.t);
    this.items.taken(box);
    return this.send('take', { kart, box });
  }
  hand(kart, box) {
    const k = this.sim.karts[kart], item = this.items.pick(k);
    this.holds[kart] = item;
    this.send('give', { kart, box, item });
    this.items.given(k, item, box);
  }
  cast(k, item, target) {
    const { pos, yaw, progress } = k, id = (this.casts++ * 8 + this.index(k)) % 1000000;
    this.send('cast', { kart: this.index(k), item, id, target: target ? this.index(target) : null, x: pos.x, y: pos.y, z: pos.z, yaw, progress });
    this.holds[this.index(k)] = null;
    return id;
  }
  struck(k, owner, item, id) { this.send('hit', { kart: this.index(k), by: this.index(owner), item, id }); }
  finished(k) { this.send('finish', { kart: this.index(k), time: k.finishTime }); }

  event(from, m) {
    const { sim, items, room } = this, kart = sim.karts[m.kart];
    if (!kart || m.race !== this.race) return;
    if (room.isHost) {                               // a guest speaks for its own karts only
      if (this.field[m.kart].owner !== from) return;
      if (m.what === 'take') {
        const b = items.boxes[m.box];
        if (b && b.respawn <= 0 && !this.holds[m.kart] && b.mesh.position.distanceTo(kart.pos) < 60) this.hand(m.kart, m.box);
        return;
      }
      if (m.what === 'cast') { if (this.holds[m.kart] !== m.item) return; this.holds[m.kart] = null; }
      room.send(m.what, m, from);                    // ... and every other guest hears it from here
    } else if (this.mine(m.kart) && m.what !== 'give') return;
    if (m.what === 'give') items.given(kart, m.item, m.box);
    else if (m.what === 'cast') items.perform(m.item, kart, m.target === null ? null : sim.karts[m.target], m.id, m);
    else if (m.what === 'hit') items.hitElsewhere(kart, sim.karts[m.by], m.item, m.id);
    else if (m.what === 'finish' && !kart.finished) { kart.finished = true; kart.finishTime = m.time; }
  }
}

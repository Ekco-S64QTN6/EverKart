// EQ spells as kart items. Item gems sit in rows across the road; driving through one
// gives a spell (better ones the further back you are); the item button casts it (bindings.js).
// Every spell plays its real EverQuest particle effect (eqfx.js): the cast stage on the
// caster, the projectile stage on anything that travels, the impact stage on whoever it lands on.
import * as THREE from 'three';
import { LOOKS } from './particles.js';
import { kartAnchor, pointAnchor } from './eqfx.js';
import { TUNING } from './kart.js';
import { free } from './free.js';

export const SPELLS = {
  wolf: { name: 'Spirit of Wolf', icon: 'wolf' },              // speed burst
  fireball: { name: 'Flame Bolt', icon: 'fireball' },          // flies ahead along the track
  whirlwind: { name: 'Whirl till you hurl', icon: 'whirlwind' }, // left behind as a trap: you spin
  snare: { name: 'Snare', icon: 'snare' },                     // slows the kart just ahead
  gate: { name: 'Gate', icon: 'gate' },                        // jump forward along the line
  invis: { name: 'Invisibility', icon: 'invis' },              // spells pass through you
  lightning: { name: 'Shock of Lightning', icon: 'lightning' }, // strikes the race leader
  icecomet: { name: 'Ice Comet', icon: 'icecomet' },           // falls out of the sky on the racer ahead
};

// Making each spell readable: a glowing core on what flies, a marker on what lingers (the
// whirl's funnel, the snare's ring), a bolt from the sky, and a line in the HUD feed saying
// who cast what at whom.
const glowCache = {};
function glow(color) {
  if (glowCache[color]) return glowCache[color];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(0.25, color);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return (glowCache[color] = t);
}
const sprite = (color, size, opacity = 1) => {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }));
  sp.scale.setScalar(size);
  return sp;
};
function swirlTex() {
  if (glowCache.swirl) return glowCache.swirl;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const g = cv.getContext('2d');
  for (let k = 0; k < 6; k++) {
    g.strokeStyle = `rgba(${200 + k * 8},${230},255,${0.35 + 0.1 * (k % 2)})`;
    g.lineWidth = 6;
    g.beginPath();
    for (let x = 0; x <= 128; x += 4) g.lineTo(x, ((x * 0.5 + k * 22) % 64));
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (glowCache.swirl = t);
}

// weights by race position bucket: [leaders, middle, back]
const TABLE = {
  wolf: [2, 4, 5], fireball: [5, 4, 2], whirlwind: [5, 3, 1], snare: [1, 3, 3],
  gate: [0, 2, 4], invis: [3, 2, 1], lightning: [0, 1, 3], icecomet: [1, 3, 3],
};

function roll(place, count, rnd) {
  const b = place <= 2 ? 0 : place <= Math.ceil(count * 0.6) ? 1 : 2;
  const entries = Object.entries(TABLE);
  let r = rnd() * entries.reduce((s, [, w]) => s + w[b], 0);
  for (const [k, w] of entries) if ((r -= w[b]) <= 0) return k;
  return 'wolf';
}

// An invisible racer is seen through: its meshes in see-through copies of their materials (the karts
// share theirs: the wood, the iron - faded in place, every kart would fade), its own back after.
function ghost(k, on) {
  k.ghostly = on;
  k.mesh.traverse((o) => {
    if (on && o.material && !o.userData.solid) {
      o.userData.solid = o.material;
      o.material = o.material.clone();
      o.material.transparent = true;
      o.material.opacity = 0.3;
      o.material.depthWrite = false;
    } else if (!on && o.userData.solid) {
      o.material.dispose();
      o.material = o.userData.solid;
      delete o.userData.solid;
    }
  });
}

export class ItemSystem {
  // roadAt(x, y, z) -> the road's height there; rnd: the race's generator (rng.js); sfx: its sounds;
  // tell(line, about): a line for the players' feeds - line(me) words it for one of them, `about` are
  // the karts in it (hud.js)
  constructor({ scene, track, karts, order, fx, eqfx, roadAt = null, rnd, sfx = null, tell = null }) {
    this.scene = scene;
    this.rnd = rnd;
    this.sfx = sfx;
    this.tell = tell;
    this.fx = fx;                        // EQ-sprite cosmetics (gems, drift sparks)
    this.eq = eqfx;                      // EverQuest spell effects
    this.track = track;
    this.karts = karts;
    this.net = null;                     // a race over several machines (net/netrace.js)
    this.raceOrder = order;              // () -> karts sorted first..last
    this.boxes = [];
    this.shots = [];                     // flame bolts in flight
    this.traps = [];                     // whirls
    this.comets = [];                    // ice comets falling
    const gem = new THREE.OctahedronGeometry(1.6, 0);
    const gemMat = new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.9 });
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffaacc, transparent: true, opacity: 0.25, depthWrite: false });
    for (const frac of track.data.itemRows || [0.18, 0.5, 0.8]) {
      const i = track.open ? Math.floor(track.start + frac * (track.finish - track.start)) : Math.floor(frac * track.n);
      const tan = track.tangent(i);
      const side = new THREE.Vector3(-tan.z, 0, tan.x);
      // across the road as it is built here (its own width each side), each box on the road's
      // surface where it stands (the road is not level with the racing line everywhere)
      const wl = track.roadWL?.[i] ?? track.width, wr = track.roadWR?.[i] ?? track.width;
      for (const d of [-0.6 * wl, -0.2 * wl, 0.2 * wr, 0.6 * wr]) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(gem, gemMat));
        g.add(new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), haloMat));
        g.position.copy(track.path[i]).addScaledVector(side, d);
        g.position.y = (roadAt?.(g.position.x, track.path[i].y, g.position.z) ?? track.path[i].y) + 3.2;
        scene.add(g);
        this.boxes.push({ mesh: g, respawn: 0, y: g.position.y });
      }
    }
    for (const k of karts) {
      Object.assign(k, { item: null, boost: 0, slow: 0, spin: 0, invis: 0, itemTimer: 0 });
      k.anchor = kartAnchor(k);
    }
    this.marks = [];                     // short-lived visuals: bolts, flashes, snare rings
  }

  // a line in the players' feeds, worded for each: who(k, me) "You" / a name, whose(k, me)
  say(line, ...about) { this.tell?.(line, about); }
  who(k, me) { return k === me ? 'You' : k.name; }
  whose(k, me) { return k === me ? 'Your' : `${k.name}'s`; }
  drop(...objs) { for (const o of objs) { this.scene.remove(o); free(o); } }
  mark(obj, life, update) { this.scene.add(obj); this.marks.push({ obj, life, t: 0, update }); }
  flash(pos, color, size = 14, life = 0.45) {
    const sp = sprite(color, size);
    sp.position.copy(pos);
    this.mark(sp, life, (m, u) => { sp.material.opacity = 1 - u; sp.scale.setScalar(size * (0.6 + u)); });
  }

  // an EQ sound: at a kart / point in the world (it fades and pans), or right here when it is a
  // player's on this machine (kart.local)
  sound(name, k, opts = {}) {
    if (!this.sfx) return null;
    const mine = !!k?.local;
    return this.sfx.play(name, { ...opts, at: mine ? null : (opts.at ?? (k?.pos ? k.pos.clone() : null)), vol: (opts.vol ?? 1) * (mine ? 1 : 0.8) });
  }

  // a gem driven through: the spell out of it, by the racer's place; given: it is theirs, and the gem
  // is gone for a while
  pick(k) { const order = this.raceOrder(); return roll(order.indexOf(k) + 1, order.length, this.rnd); }
  taken(box) {
    const b = this.boxes[box];
    LOOKS.pickup(this.fx, b.mesh.position);
    b.respawn = 3;
    b.mesh.visible = false;
  }
  given(k, item, box) {
    if (this.boxes[box] && this.boxes[box].respawn <= 0) this.taken(box);
    if (this.net && !this.net.owns(k)) return;
    if (k.local) this.sound('pickup', k, { vol: 0.7 });
    k.item = item;
    k.itemTimer = 0.6 + this.rnd() * 2.5;         // CPU reaction time
  }

  // a spin-out: two whole turns that settle facing down the road (preUpdate), so when it wears off
  // the gas is all it takes - never a U-turn
  hit(k, spin = 1.3) {
    if (k.invis > 0 || k.spin > 0) return false;
    if (this.net && !this.net.owns(k)) return true;   // (its own machine spins it, and says so)
    k.spin = k.spinDur = spin;
    k.spinFrom = k.yaw;
    k.drifting = false;
    k.charge = 0;
    k.speed *= 0.3;
    return true;
  }

  // the effect's three stages: 0 cast (on the caster), 1 projectile, 2 impact (on the target)
  cast(kind, k) { this.eq.play(kind, 0, k.anchor, 1.0); }
  land(kind, target, seconds = 2.0) { this.eq.play(kind, 2, target.anchor || target, seconds); }

  use(k) {
    const kind = k.item;
    if (!kind) return;
    k.item = null;
    const order = this.raceOrder(), i = order.indexOf(k);
    const target = { lightning: order[0], snare: order[i - 1], icecomet: i > 0 ? order[i - 1] : order[1] }[kind] ?? null;
    this.perform(kind, k, target, this.net?.cast(k, kind, target) ?? 0);
  }

  // a spell cast by k (at `target`, if it is cast at someone). Over a network (net/netrace.js) every
  // machine performs it, from where the caster's was: `from` { x, y, z, yaw, progress }
  perform(kind, k, target, id, from = null) {
    const t = this.track, far = this.net && !this.net.owns(k);   // (cast on another machine: what it does to the kart comes from there)
    this.cast(kind, k);
    this.sound('cast', k, { vol: 0.75, dur: 1.1 });          // the first moment of EQ's casting chant
    this.say((me) => (k === me ? `You cast <b>${SPELLS[kind].name}</b>` : null), k);
    if (kind === 'wolf') { k.boost = 2.6; if (!far) k.speed = Math.max(k.speed, 70 * TUNING.speedClass); this.land(kind, k, 2.6); this.sound('wolf', k, { vol: 0.8 }); }
    else if (kind === 'invis') { k.invis = 5; this.land(kind, k, 2.5); this.sound('invis', k, { vol: 0.7 }); }
    else if (kind === 'gate') {
      this.sound('gate', k);
      this.flash(k.pos.clone().add(new THREE.Vector3(0, 3, 0)), '#9fd0ff', 18, 0.6);
      if (!far) {
        const i = t.idx(k.progress + 22);
        const p = t.path[i], tan = t.tangent(i);
        k.place([p.x, p.y + 2, p.z], Math.atan2(tan.x, -tan.z));
        k.speed = 40 * TUNING.speedClass;
        if (i < k.progress && !t.open) k.lap += 1;
        k.progress = i;
      }
      this.land(kind, k, 2.0);
      this.flash(k.pos.clone().add(new THREE.Vector3(0, 3, 0)), '#9fd0ff', 18, 0.6);
    } else if (kind === 'snare' || kind === 'lightning') {
      if (target && target !== k) {
        if (kind === 'snare') {
          if (target.invis <= 0) { target.slow = 3.5; this.snareRing(target); this.sound('snare', target); }
          this.say((me) => `${this.whose(k, me)} <b>Snare</b> slows ${target === me ? 'you' : target.name}`, k, target);
        } else {
          if (this.hit(target, 1.6)) target.slow = 2;
          this.bolt(target);
          this.sfx?.play('thunder', { vol: target.local ? 1 : 0.55 });      // thunder carries: everyone hears it
          this.say((me) => `${this.whose(k, me)} <b>Shock of Lightning</b> strikes ${target === me ? 'you' : target.name} (the leader)`, k, target);
        }
        this.land(kind, target, kind === 'snare' ? 3.5 : 2.0);
      }
    } else if (kind === 'fireball') {
      const shot = { id, pos: (from ? new THREE.Vector3(from.x, from.y, from.z) : k.pos.clone()).add(new THREE.Vector3(0, 3, 0)), dir: k.forward(), owner: k, along: (from?.progress ?? k.progress) + 2, life: 6 };
      shot.was = shot.pos.clone();                              // (its place a step ago, and where it is drawn: draw)
      shot.seen = shot.pos.clone();
      shot.anchor = pointAnchor(() => shot.seen, () => shot.dir);
      shot.trail = this.eq.play(kind, 1, shot.anchor, 6);
      shot.hum = this.sfx?.play('travel', { at: () => shot.seen, loop: true, vol: 0.9 });
      // a bright core and a tail you can follow down the track
      shot.core = sprite('#ff8a20', 7);
      shot.tail = [0.75, 0.55, 0.38].map((f) => sprite('#ff5a10', 7 * f, 0.8));
      shot.hist = [];
      for (const sp of [shot.core, ...shot.tail]) { sp.position.copy(shot.pos); this.scene.add(sp); }
      this.shots.push(shot);
    } else if (kind === 'icecomet') {
      // a comet of ice falls out of the sky onto the racer just ahead (the leader's falls on the
      // racer behind): it follows them down and lands in about a second - steering cannot dodge
      // it, Invisibility can
      if (target) {
        const c = { target, owner: k, t: 0, fall: 1.1, dir: new THREE.Vector3(0, -1, 0), hist: [] };
        c.pos = this.cometAt(c, 0);
        c.was = c.pos.clone();
        c.seen = c.pos.clone();
        c.anchor = pointAnchor(() => c.seen, () => c.dir);
        c.trail = this.eq.play(kind, 0, c.anchor, c.fall + 0.2);      // EverQuest's cold swirl, falling with it
        // a solid ball of ice in a glow, with a tail: it reads against a bright sky and at night
        c.core = new THREE.Group();
        c.core.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), new THREE.MeshBasicMaterial({ color: 0xe6f7ff })));
        c.core.add(new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), new THREE.MeshBasicMaterial({ color: 0x4f9dff, transparent: true, opacity: 0.45, depthWrite: false })));
        c.core.add(sprite('#9fd8ff', 11, 0.9));
        c.tail = [0.8, 0.62, 0.46, 0.32].map((f) => {
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow('#3f8cff'), transparent: true, depthWrite: false, opacity: 0.75 * f }));
          sp.scale.setScalar(6 * f);
          return sp;
        });
        for (const sp of [c.core, ...c.tail]) { sp.position.copy(c.pos); this.scene.add(sp); }
        c.hum = this.sfx?.play('travel', { at: () => c.seen, loop: true, vol: 0.8 });
        this.comets.push(c);
        this.say((me) => (target === me ? `${this.whose(k, me)} <b>Ice Comet</b> is falling on you` : null), target);
      }
    } else if (kind === 'whirlwind') {
      const at = from ? new THREE.Vector3(from.x, from.y, from.z) : k.pos.clone(), dir = from ? new THREE.Vector3(Math.sin(from.yaw), 0, -Math.cos(from.yaw)) : k.forward();
      const pos = at.addScaledVector(dir, -7).add(new THREE.Vector3(0, 0.5, 0));
      const trap = { id, pos, owner: k, life: 30, armed: 0.5, pulse: 0 };
      trap.anchor = pointAnchor(() => trap.pos);
      // a spinning funnel of wind standing on the road: you can see it and steer round it
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 1.0, 10, 20, 1, true),
        new THREE.MeshBasicMaterial({ map: swirlTex(), color: 0xe8fbff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      funnel.position.copy(pos).add(new THREE.Vector3(0, 5, 0));
      this.scene.add(funnel);
      trap.funnel = funnel;
      trap.wind = this.sfx?.play('whirl', { at: () => trap.pos, loop: true, vol: 0.7 });
      this.traps.push(trap);
      this.say((me) => (k === me ? 'A whirlwind left behind you' : null), k);
    }
  }

  // lightning: a jagged bolt from the sky onto the kart, and a flash
  bolt(target) {
    const top = target.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, 70, (Math.random() - 0.5) * 10));
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const p = top.clone().lerp(target.pos.clone().add(new THREE.Vector3(0, 2, 0)), k / 10);
      if (k > 0 && k < 10) p.add(new THREE.Vector3((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5));
      pts.push(p);
    }
    // thick glowing segments (a line is one pixel wide)
    const bolt = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xd8ecff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.MeshBasicMaterial({ color: 0x5b8cff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], b = pts[k + 1], len = a.distanceTo(b), mid = a.clone().add(b).multiplyScalar(0.5);
      for (const [m, r] of [[mat, 0.35], [halo, 1.1]]) {
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 5, 1, true), m);
        seg.position.copy(mid);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        bolt.add(seg);
      }
    }
    this.mark(bolt, 0.4, (m, u) => { const o = Math.random() < 0.3 ? 0.25 : 1 - u; mat.opacity = o; halo.opacity = 0.45 * o; });
    this.flash(target.pos.clone().add(new THREE.Vector3(0, 3, 0)), '#bfe0ff', 20, 0.4);
  }

  // snare: a pulsing ring of roots round the slowed kart while it lasts
  snareRing(target) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.35, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0x7bd36a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    this.mark(ring, 3.5, (m, u) => {
      ring.position.copy(target.seen).add(new THREE.Vector3(0, 0.8, 0));
      ring.scale.setScalar(1 + 0.12 * Math.sin(m.t * 12));
      ring.material.opacity = 0.85 * (1 - u * u);
      if (target.slow <= 0) m.life = 0;
    });
  }

  // where a falling comet is: out of the sky ahead of its target, down onto it, faster as it
  // falls (it is in view for the whole fall); it moves with the target all the way
  cometAt(c, u) {
    const to = c.target.pos.clone().add(new THREE.Vector3(0, 2.5, 0));
    const from = to.clone().addScaledVector(c.target.forward(), 30).add(new THREE.Vector3(0, 48, 0));
    return from.lerp(to, u * u);
  }

  // a CPU racer's moment for its spell: a bolt when someone is just ahead, a whirl when
  // someone is right behind, the wolf on a straight; the rest whenever
  // a computer racer: is now a good moment for the spell it holds? What it gets is rolled by race
  // position alone (TABLE), for everyone; how it uses it is its own. Its favourite spell (racers.js
  // `signature`) and a patient racer wait for the best moment (a tighter window); an early one casts
  // as soon as there is any use (preUpdate gives up waiting after a while all the same).
  wise(k) {
    const n = this.track.n, best = k.item === k.profile?.signature || k.style?.cast === 'patient', early = k.style?.cast === 'early';
    const gap = (o) => (this.track.open ? o.progress - k.progress : (o.lap * n + o.progress) - (k.lap * n + k.progress));
    const others = this.karts.filter((o) => o !== k);
    const place = this.raceOrder().indexOf(k);
    if (k.item === 'fireball') return others.some((o) => gap(o) > 2 && gap(o) < (best ? 16 : early ? 40 : 30));
    if (k.item === 'whirlwind') return others.some((o) => gap(o) < -1 && gap(o) > (best ? -6 : -12));
    if (k.item === 'wolf') { const straight = [6, 10, 14].every((j) => this.track.bend[this.track.idx(k.progress + j)] < (best ? 0.08 : 0.15)); return early ? this.track.bend[this.track.idx(k.progress + 6)] < 0.25 : straight; }
    if (k.item === 'icecomet') return place > 0 && (!best || gap(this.raceOrder()[place - 1]) < 25);   // someone ahead (close) to drop it on
    if (k.item === 'snare') return place > 0 && (!best || gap(this.raceOrder()[place - 1]) < 12);
    if (k.item === 'lightning') return !best || place >= 2;            // the leader is not itself, nor just ahead
    if (k.item === 'invis') return !best || others.some((o) => gap(o) < 0 && gap(o) > -10);   // saved for a threat behind
    return true;
  }

  // before kart physics: timers and their effect on the kart
  preUpdate(dt, isCpu) {
    for (const k of this.karts) {
      if (this.net && !this.net.owns(k)) continue;   // (all of it comes from its own machine)
      k.boost = Math.max(0, k.boost - dt);
      k.slow = Math.max(0, k.slow - dt);
      const spinning = k.spin > 0;
      k.spin = Math.max(0, k.spin - dt);
      k.invis = Math.max(0, k.invis - dt);
      k.effectScale = (k.boost > 0 ? 1.3 : 1) * (k.slow > 0 ? 0.6 : 1);
      if (k.boost > 0) k.input.throttle = 1;
      if (spinning) {
        k.input.throttle = 0; k.input.steer = 0;
        const tan = this.track.tangent(k.progress);
        k.spinHead = Math.atan2(tan.x, -tan.z);                        // the way down the road
        const rest = Math.atan2(Math.sin(k.spinHead - k.spinFrom), Math.cos(k.spinHead - k.spinFrom));
        const u = 1 - k.spin / k.spinDur, e = 1 - (1 - u) * (1 - u);    // fast at first, settling
        k.yaw = k.spin > 0 ? k.spinFrom + (4 * Math.PI + rest) * e : k.spinFrom + rest;
      }
      if (k.item && isCpu(k) && (k.itemTimer -= dt) <= 0 && (this.wise(k) || k.itemTimer < (k.style?.cast === 'patient' ? -10 : -6))) this.use(k);
    }
  }

  // a step of the race: gems taken, bolts, comets and whirls on their way, who they hit
  update(dt) {
    const at = new THREE.Vector3();
    const ours = this.net ? this.karts.filter((k) => this.net.owns(k)) : this.karts;   // (each machine answers for its own)
    this.boxes.forEach((b, box) => {
      if (b.respawn > 0) { b.respawn -= dt; b.mesh.visible = b.respawn <= 0; return; }
      at.copy(b.mesh.position).y = b.y;              // (its place: the bob is only drawn)
      const k = ours.find((q) => !q.item && q.pos.distanceToSquared(at) < 30);
      if (!k) return;
      if (this.net) this.net.take(k, box); else this.given(k, this.pick(k), box);
    });
    const t = this.track;
    for (const s of this.shots) {
      s.life -= dt;
      s.was.copy(s.pos);
      s.along += dt * 25 * TUNING.speedClass;     // path points per second (~150 units/s at 100cc: faster than any kart)
      const i = t.idx(Math.floor(s.along));
      const target = t.path[i].clone().add(new THREE.Vector3(0, 3, 0));
      s.dir = target.clone().sub(s.pos).setY(0).normalize();
      s.pos.lerp(target, Math.min(1, dt * 12));
      s.hist.unshift(s.pos.clone());
      if (s.hist.length > 9) s.hist.pop();
      for (const k of ours) {
        if (k === s.owner && s.life > 5.6) continue;
        if (k.pos.distanceToSquared(s.pos) < 36 && this.hit(k)) { this.burn(s, k); this.net?.struck(k, s.owner, 'fireball', s.id); break; }
      }
      if (s.life <= 0) { s.trail.stop(); s.hum?.stop(); this.drop(s.core, ...s.tail); }
    }
    for (const c of this.comets) {
      c.t += dt;
      c.was.copy(c.pos);
      const u = Math.min(1, c.t / c.fall);
      const p = this.cometAt(c, u);
      if (p.distanceToSquared(c.pos) > 1e-6) c.dir.copy(p).sub(c.pos).normalize();
      c.pos.copy(p);
      c.hist.unshift(c.pos.clone());
      if (c.hist.length > 9) c.hist.pop();
      if (u < 1) continue;
      c.done = true;
      c.trail.stop(); c.hum?.stop();
      this.drop(c.core, ...c.tail);
      const k = c.target;
      this.flash(c.pos.clone(), '#bfe8ff', 20, 0.55);
      this.sound('ice', k);
      if (this.hit(k)) {
        this.land('icecomet', k, 1.8);                              // EverQuest's impact: the frost burst
        this.sound('hit', k, { vol: 0.5 });
        this.say((me) => `${this.whose(c.owner, me)} <b>Ice Comet</b> hit ${k === me ? 'you' : k.name}`, c.owner, k);
      } else this.say((me) => `${this.whose(c.owner, me)} <b>Ice Comet</b> passed through ${k === me ? 'you' : k.name}`, c.owner, k);
    }
    this.comets = this.comets.filter((c) => !c.done);
    for (const w of this.traps) {
      w.life -= dt;
      w.armed -= dt;
      if ((w.pulse -= dt) <= 0) { w.pulse = 1.2; this.eq.play('whirlwind', 0, w.anchor, 1.2); }   // the spell, hanging in the air
      if (w.armed <= 0) {
        for (const k of ours) if (k.pos.distanceToSquared(w.pos) < 30 && this.hit(k, 1.6)) { this.whirl(w, k); this.net?.struck(k, w.owner, 'whirlwind', w.id); break; }
      }
      if (w.life <= 0) { this.drop(w.funnel); w.wind?.stop(0.5); }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
    this.traps = this.traps.filter((w) => w.life > 0);
  }

  // a bolt, a whirl that caught someone
  burn(s, k) {
    s.life = 0;
    this.land('fireball', k, 1.5);
    this.flash(s.pos.clone(), '#ffb040', 16, 0.5);
    this.sound('fire', k);
    this.sound('hit', k, { vol: 0.6 });
    this.say((me) => `${this.whose(s.owner, me)} <b>Flame Bolt</b> hit ${k === me ? 'you' : k.name}`, s.owner, k);
  }
  whirl(w, k) {
    w.life = 0;
    this.land('whirlwind', k, 1.6);
    this.sound('whoosh', k);
    this.say((me) => `${this.whose(w.owner, me)} <b>Whirlwind</b> spun ${k === me ? 'you' : k.name} round`, w.owner, k);
  }
  // ... on another player's machine: here the same bolt or whirl is spent
  hitElsewhere(k, owner, kind, id) {
    const s = kind === 'fireball' && this.shots.find((q) => q.id === id && q.owner === owner && q.life > 0);
    const w = kind === 'whirlwind' && this.traps.find((q) => q.id === id && q.owner === owner && q.life > 0);
    if (s) this.burn(s, k); else if (w) this.whirl(w, k);
  }

  // a drawn frame: everything where it is now, u (0 .. 1) of the way through the race's last step
  draw(u, dt) {
    const now = performance.now();
    for (const b of this.boxes) {
      b.mesh.rotation.y += dt * 1.8;
      if (b.mesh.visible && Math.random() < dt * 4) LOOKS.gemSparkle(this.fx, b.mesh.position);
      b.mesh.position.y = b.y + Math.sin(now / 300 + b.mesh.position.x) * 0.3;   // a gentle bob round its place
    }
    const tail = (s) => s.tail.forEach((sp, j) => {
      const i = (j + 1) * 2, a = s.hist[Math.min(s.hist.length - 1, i)], b = s.hist[Math.min(s.hist.length - 1, i - 1)];
      if (a) sp.position.lerpVectors(a, b, u);
    });
    for (const s of this.shots) {
      s.seen.lerpVectors(s.was, s.pos, u);
      s.core.position.copy(s.seen);
      s.core.scale.setScalar(6.5 + Math.sin(now / 40) * 0.8);
      tail(s);
    }
    for (const c of this.comets) {
      c.seen.lerpVectors(c.was, c.pos, u);
      c.core.position.copy(c.seen);
      c.core.rotation.x += dt * 5; c.core.rotation.y += dt * 3;
      tail(c);
    }
    for (const w of this.traps) {
      w.funnel.rotation.y += dt * 9;
      w.funnel.material.map.offset.x += dt * 0.8;
      w.funnel.material.opacity = Math.min(1, w.life / 2);
    }
    for (const k of this.karts) if (k.invis > 0 !== !!k.ghostly) ghost(k, k.invis > 0);
    for (const m of this.marks) {
      m.t += dt;
      if (m.update) m.update(m, Math.min(1, m.t / m.life));
      if (m.t >= m.life) this.drop(m.obj);
    }
    this.marks = this.marks.filter((m) => m.t < m.life);
  }

  // the race is over or starts again: nothing of it left in the scene, no sound still playing
  dispose() {
    for (const b of this.boxes) this.drop(b.mesh);
    for (const s of this.shots) { s.trail.stop(); s.hum?.stop(); this.drop(s.core, ...s.tail); }
    for (const c of this.comets) { c.trail.stop(); c.hum?.stop(); this.drop(c.core, ...c.tail); }
    for (const w of this.traps) { this.drop(w.funnel); w.wind?.stop(0.1); }
    for (const m of this.marks) this.drop(m.obj);
    this.boxes = this.shots = this.comets = this.traps = this.marks = [];
  }
}

// The race intro, as kart racers do it: a flyover down the course - a drone's runs along the road
// past each of its sights (Hoshkar on his island, the raid, the monk's train, Phara Dar); a sight the
// road does not show (Butcherblock's chessboard, the ice giants' fort) gets a run of its own, in
// towards the place itself; a flock in the sky (North Karana's griffons) gets a run alongside it.
// The runs down the road fly high where nothing is overhead, looking a long way down the course.
// Cut together in course order; then one crane move over the grid, from high in front of the field
// down past the racers into your chase camera, and the 3-2-1. The camera never holds still.
import * as THREE from 'three';

const PASS_T = 3.6, PASS_SPEED = 52;                 // seconds per run down the road, units a second
const BANNER = 8.5;                                  // a drone's height under the start banner (course.js: its lower edge is 13 up)
const HIGH = 90, HIGH_SIGHT = 55;                    // its height over the road with nothing overhead (the roads are 30-50 wide: at 18, even 30, it showed little of the course); past a sight, lower
const FLOCK_D = 55;                                  // how far beside a flock the drone flies (level with it: over the trees)
const GRID_T = 5.5;                                  // the crane move over the grid
const UP = new THREE.Vector3(0, 1, 0);
const lift = (v, y) => v.clone().add(new THREE.Vector3(0, y, 0));

export class Intro {
  constructor(stage) {
    const { track, npcs } = stage;
    this.stage = stage;
    this.track = track;
    const along = [0];
    for (let i = 1; i < track.n; i++) along.push(along[i - 1] + track.path[i].distanceTo(track.path[i - 1]));
    const N = (PASS_T * PASS_SPEED) / (along[track.n - 1] / (track.n - 1));   // path points one run covers
    this.passes = this.pick(npcs.shots || [], N);
    for (const ps of this.passes) this.height(ps);
    this.fly = this.passes.length * PASS_T;
    this.length = this.fly + GRID_T;
    this.facts = { sights: this.passes.map((ps) => `${ps.F?.title || 'the road'}${ps.line ? ' (off the road)' : ''}`), passes: this.passes.length, PASS_T, FLY: this.fly, GRID_T, INTRO: this.length };   // (tools)
  }

  at(k) {                                            // a point on the line at a fractional path index
    const { track } = this, i = Math.floor(k);
    return track.path[track.idx(i)].clone().lerp(track.path[track.idx(i + 1)], k - i);
  }

  // the runs: past the five most important sights, apart, in course order
  pick(shots, N) {
    const { track } = this;
    const nearestIdx = (p) => {
      let j = 0, bd = Infinity;
      for (let i = 0; i < track.n; i++) {
        const q = track.path[i], d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2 + ((q.y - p.y) * 3) ** 2;
        if (d < bd) { bd = d; j = i; }
      }
      return j;
    };
    const span = (j) => {                            // approach the sight, pass it
      let k0 = j - N * 0.8, k1 = j + N * 0.2;
      if (track.open) { if (k0 < 0) { k1 -= k0; k0 = 0; } if (k1 > track.n - 2) { k0 -= k1 - (track.n - 2); k1 = track.n - 2; } k0 = Math.max(0, k0); }
      return [k0, k1];
    };
    const out = shots.map((F) => {
      const j = nearestIdx(F.pos), k = span(j);
      // stop a good way short of it (a dragon fills the lens up close): back off the whole run
      const clear = F.height * 1.6 + (F.radius || 0) + 14;
      while (k[1] > 1 && this.at(k[1]).distanceTo(F.pos) < clear && (!track.open || k[0] > 0)) { k[0] -= 1; k[1] -= 1; }
      if (track.open) k[0] = Math.max(0, k[0]);
      return { j, F, k, clear };
    });
    // a course with few sights: runs down its most open stretches as well
    for (const f of [0.3, 0.6, 0.85]) {
      if (out.length >= 3) break;
      const j = Math.floor(f * (track.n - 1));
      if (out.every((o) => Math.abs(o.j - j) > N)) out.push({ j, F: null, k: span(j) });
    }
    const pick = [];                                 // (a track lists its scenes most important first)
    for (const o of [...out].sort((a, b) => (a.F?.rank ?? 99) - (b.F?.rank ?? 99))) {
      if (pick.length >= 5) break;
      if (o.F?.flock) o.flock = true;               // a run alongside it, wherever it is
      else if (o.F && !o.F.follow && !this.seen(o, N)) {
        o.line = this.approach(o.F);                 // a run of its own
        if (!o.line) continue;                       // (nowhere to see it from: left out)
      }
      const own = (x) => x.line || x.flock;
      if (pick.every((q) => (own(o) || own(q) ? !o.F || !q.F || o.F.pos.distanceTo(q.F.pos) > 90 : Math.abs(q.j - o.j) > N * 0.5))) pick.push(o);
    }
    return pick.sort((a, b) => a.j - b.j);
  }

  height(ps) {                                       // its height over the road: a drone's, under any roof
    const { track, stage } = this, [k0, k1] = ps.k, hs = [], top = ps.F ? HIGH_SIGHT : HIGH;
    // (and under the start and finish banners, swooping down to them: over them, it looked through the cloth)
    const apart = (i, j) => { const d = Math.abs(track.idx(i) - j); return track.open ? d : Math.min(d, track.n - d); };
    const under = (i) => BANNER + 0.5 * Math.max(0, Math.min(...[track.start, ...(track.open ? [track.finish] : [])].map((j) => apart(i, j))) - 4);
    for (let i = Math.floor(k0); i <= Math.ceil(k1) + 1; i++) {
      const roof = stage.cast(lift(track.path[track.idx(i)], 2), UP, HIGH + 10);
      hs.push(Math.min(roof ? Math.max(4, roof.distance - 4) : top, under(i)));
    }
    const lo = hs.map((_, i) => Math.min(...hs.slice(Math.max(0, i - 4), i + 5)));
    ps.h = lo.map((_, i) => { const w = lo.slice(Math.max(0, i - 3), i + 4); return Math.min(top, w.reduce((a, b) => a + b, 0) / w.length); });
    ps.i0 = Math.floor(k0);
  }

  // where a sight's middle is now (moving subjects: where they are)
  spot(F) {
    const who = F.follow || F.flock;
    const at = who ? who.reduce((acc, f) => acc.add(f.npc.position), new THREE.Vector3()).divideScalar(who.length) : F.pos.clone();
    at.y += F.flock ? 0 : F.lookH || F.height * 0.5;
    return at;
  }

  // nothing between two points but the sight itself
  open(from, to, r = 0) {
    const d = to.clone().sub(from), L = d.length();
    return L < r + 1 || !this.stage.cast(from, d.divideScalar(L), L - r - 1);
  }

  // does the run down the road show it: near enough to make out, nothing in the way, to the end of
  // the run (which starts and stops sooner, or later, where that shows it better)
  seen(ps, N) {
    const { track } = this, at = this.spot(ps.F), reach = Math.min(170 + ps.F.height * 4, this.stage.scene.fog.far * 0.6);
    const views = (by) => [0.3, 0.5, 0.7, 0.95].map((u) => {
      const P = lift(this.at(ps.k[0] + by + (ps.k[1] - ps.k[0]) * u), 12), far = P.distanceTo(at);
      return far < reach && far > ps.clear * 0.9 && this.open(P, at, ps.F.radius || 4);
    });
    let best = 0, most = 0;
    for (const f of [0, -0.12, -0.25, -0.4, 0.12, -0.55]) {
      const by = f * N;
      if (track.open && (ps.k[0] + by < 0 || ps.k[1] + by > track.n - 2)) continue;
      const v = views(by), score = v.filter(Boolean).length + (v[3] ? 1 : 0);
      if (score > most) [best, most] = [by, score];
    }
    if (most < 3) return false;
    ps.k = [ps.k[0] + best, ps.k[1] + best];
    return true;
  }

  // a drone's run in towards a sight away from the road: the straightest way with the sight in full
  // view all the way, over the ground and under any roof
  approach(F) {
    const { stage } = this, at = this.spot(F), near = Math.max(F.radius || 0, 8) + F.height * 1.3 + 16;
    let best = null, most = 2.5;
    for (const far of [near + 100, near + 55, near + 25]) {
      for (let a = 0; a < 24; a++) {
        const dir = new THREE.Vector3(Math.cos((a / 24) * Math.PI * 2), 0, Math.sin((a / 24) * Math.PI * 2)), side = new THREE.Vector3(-dir.z, 0, dir.x);
        const pts = [0, 0.33, 0.67, 1].map((u) => {          // in towards it, drifting across
          const p = at.clone().addScaledVector(dir, far + (near - far) * u).addScaledVector(side, (far * 0.3) * (0.7 - u));
          const floor = stage.cast(p.clone().setY(F.pos.y + 45), UP.clone().negate(), 110) || stage.cast(p.clone().setY(F.pos.y + 8), UP.clone().negate(), 60);
          const g = floor ? Math.max(floor.point.y, F.pos.y - 12) : F.pos.y;
          const roof = stage.cast(p.clone().setY(g + 2), UP, 24);
          return p.setY(g + (roof ? Math.max(4, roof.distance - 2) : 13 + F.height * 0.25));
        });
        const views = pts.filter((p) => this.open(p, at, F.radius || 4)).length, way = pts.slice(1).filter((p, i) => this.open(pts[i], p)).length;
        const climb = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
        const score = views + way - climb / 25 - (views < 3 || way < 3 ? 4 : 0);
        if (score > most && this.clearCurve(pts)) { most = score; best = pts; }
      }
      if (best) break;
    }
    return best && new THREE.CatmullRomCurve3(best, false, 'centripetal');
  }

  // the smooth line through those points, all of it, clear of walls and the ground (between its
  // points it bends: Everfrost's run to the giants' fort went through the zone wall)
  clearCurve(pts) {
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(24);
    return c.every((p, i) => !this.buried(p) && (!i || this.open(c[i - 1], p)));
  }

  // under the ground: the first surface above it faces up, i.e. a floor seen from below (ceilings face down)
  buried(pos) {
    const hit = this.stage.cast(pos.clone().add(new THREE.Vector3(0, -2, 0)), UP, 62);
    return hit && hit.face.normal.clone().transformDirection(this.stage.zone.collider.matrixWorld).y > 0.2 ? hit : null;
  }

  // not through a wall, not under the ground
  keepOut(pos, from) {
    const { stage } = this, dir = pos.clone().sub(from);
    const wall = stage.cast(from, dir.clone().normalize(), dir.length());
    if (wall) pos.copy(from).addScaledVector(dir.normalize(), Math.max(1, wall.distance - 1.5));
    const hit = this.buried(pos);
    if (hit) pos.y = hit.point.y + 2;
    return pos;
  }

  // ti seconds in: the camera's place. chase: the player's chase camera, where the crane lands
  shoot(ti, camera, chase, karts, items) {
    if (ti < this.fly) return this.flyover(ti, camera, items);
    return this.crane((ti - this.fly) / GRID_T, camera, chase, karts, items);
  }

  flyover(ti, camera, items) {
    const { track, stage, passes } = this;
    const pi = THREE.MathUtils.clamp(Math.floor(ti / PASS_T), 0, passes.length - 1), ps = passes[pi], F = ps.F;
    const u = THREE.MathUtils.clamp((ti - pi * PASS_T) / PASS_T, 0, 1);
    const [k0, k1] = ps.k, k = k0 + (k1 - k0) * u;
    if (ps.line) return this.visit(ps, u, camera, items);
    if (ps.flock) return this.alongside(ps, u, camera, items);
    const P = this.at(k), T = this.at(k + 1).sub(this.at(k - 1)).setY(0).normalize();
    const side = new THREE.Vector3(-T.z, 0, T.x);
    const hi = k - ps.i0, h0 = ps.h[Math.max(0, Math.floor(hi))] ?? 12, h1 = ps.h[Math.max(0, Math.ceil(hi))] ?? h0;
    const h = h0 + (h1 - h0) * (hi - Math.floor(hi));
    const at = F ? this.spot(F) : null;
    // fly down the road a little to the far side of the sight (it stays in frame), looking down
    // the road and turning to the sight as it comes up
    const sg = at ? -Math.sign(at.clone().sub(P).dot(side)) || 1 : 0;
    const room = sg > 0 ? (track.roadWR?.[Math.round(k)] ?? 10) : (track.roadWL?.[Math.round(k)] ?? 10);
    const pos = lift(P, h).addScaledVector(side, sg * Math.min(10, room * 0.6));
    this.keepOut(pos, lift(P, Math.min(h, 4)));
    const ahead = this.at(k + 10 + h * 0.25);          // (high up: further down the course, looking down onto it, ~30 degrees)
    camera.position.copy(pos);
    camera.lookAt(at ? ahead.lerp(at, 0.3 + 0.45 * THREE.MathUtils.smoothstep(u, 0.1, 0.8)) : ahead);
    camera.fov = 62;
    camera.updateProjectionMatrix();
    if (F?.actor?.breath && !F.fired && u > 0.45) {   // the dragon breathes fire as the drone comes by
      F.fired = true;
      stage.npcs.breathe(F.actor, this.at(k + 10), stage.eqfx);
    }
    this.lit(pos, at);
    this.gems(items, false);                         // no spell gems in front of the lens
  }

  // the run in towards a sight away from the road
  visit(ps, u, camera, items) {
    const at = this.spot(ps.F);
    camera.position.copy(ps.line.getPoint(u * 0.92));
    camera.lookAt(at);
    camera.fov = 58;
    camera.updateProjectionMatrix();
    this.lit(camera.position, at);
    this.gems(items, false);
  }

  // a run alongside a flock: from ahead of it, beside it and a little below, until it has flown past
  alongside(ps, u, camera, items) {
    const at = this.spot(ps.F), L = ps.F.flock[0].life, e = THREE.MathUtils.smootherstep(u, 0, 1);
    const fwd = new THREE.Vector3(-Math.sin(L.ang), 0, Math.cos(L.ang)).multiplyScalar(Math.sign(L.w) || 1);
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(-Math.sign(L.w) || 1);   // (outside its turn)
    const pos = at.clone().addScaledVector(fwd, FLOCK_D * (0.9 - 1.6 * e)).addScaledVector(side, FLOCK_D * 0.75).add(new THREE.Vector3(0, 6 - 6 * e, 0));
    this.keepOut(pos, at);
    camera.position.copy(pos);
    camera.lookAt(at.clone().addScaledVector(fwd, 6));
    camera.fov = 58;
    camera.updateProjectionMatrix();
    this.lit(pos, at);
    this.gems(items, false);
  }

  // a soft light on the sight: it reads at dusk and at night too
  lit(pos, at) {
    const { fill, light } = this.stage;
    fill.intensity = at ? 30 + 90 * (1 - light) : 0;
    if (at) fill.position.copy(pos).lerp(at, 0.55);
  }

  crane(v, camera, chase, karts, items) {            // over the grid into your chase camera
    const u = THREE.MathUtils.clamp(v, 0, 1), e = u * u * u * (u * (u * 6 - 15) + 10);
    this.stage.fill.intensity = 0;
    this.gems(items, true);
    const you = karts[0], f = you.forward(), sd = new THREE.Vector3(-f.z, 0, f.x);
    const mid = karts.reduce((acc, kk) => acc.add(kk.seen), new THREE.Vector3()).divideScalar(karts.length);
    const front = Math.max(...karts.map((kk) => kk.seen.clone().sub(mid).dot(f)));
    const head = lift(you.seen, 2.4);
    const A = this.keepOut(lift(mid, 20).addScaledVector(f, front + 26), lift(mid, 3));     // high, in front of the field
    const B = this.keepOut(lift(mid, 11).addScaledVector(sd, 6), lift(mid, 3));             // over the middle of it
    const C = this.keepOut(lift(you.seen, 4).addScaledVector(sd, 7).addScaledVector(f, 5), head);   // beside you
    const crane = new THREE.CatmullRomCurve3([A, B, C, chase.pos.clone()], false, 'centripetal');
    const lookCurve = new THREE.CatmullRomCurve3([lift(mid, 1), lift(mid, 1.5), head.clone(), chase.look.clone()], false, 'centripetal');
    camera.position.copy(crane.getPoint(e));
    camera.lookAt(lookCurve.getPoint(e));
    camera.fov = 56 + (chase.fov - 56) * THREE.MathUtils.smoothstep(u, 0.7, 1);   // into the race lens
    camera.updateProjectionMatrix();
  }

  gems(items, on) {
    if (this.gemsOn === on) return;
    this.gemsOn = on;
    for (const b of items.boxes) b.mesh.visible = on && b.respawn <= 0;
  }

  // skipped, or over
  end(items) { this.stage.fill.intensity = 0; this.gems(items, true); }
}

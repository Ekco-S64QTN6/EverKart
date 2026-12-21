// A wide view of the course, two scenes, then a descent behind the grid. Choose both ends
// of each camera move before it starts. Nothing steers or pushes the lens during a shot.
import * as THREE from 'three';

const PASS_T = 3.2, GRID_T = 4.8;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = (p, h) => p.clone().add(V(0, h, 0));
const UP = V(0, 1, 0);
const mix = (a, b, t) => a.clone().lerp(b, t);

// Establishing views in game coordinates. Leave the horizon in frame over the shallows,
// and show the entire spire before cutting in to the portal beneath it.
const VISTAS = {
  airplane: ['The ascent', [-1888, 1440, -518], [-1722, 1390, -450], [-714, 803, 245]],
  northkarana: ['The wizard spires', [-3560, 119, -706], [-3620, 92, -816], [-3686, 106, -1210]],
  erudsxing: ['Kerra Isle', [-2045, 69, -1040], [-2020, 49, -931], [-1780, -6, -685]],
};

export class Intro {
  constructor(stage) {
    this.stage = stage;
    this.track = stage.track;
    const shots = [...stage.npcs.shots].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    this.passes = [];
    const vista = VISTAS[stage.name];
    if (vista) {
      const [title, start, end, target] = vista;
      const shot = { title, a: V(...start), b: V(...end), aim: V(...target), lens: 55 };
      if (this.clear(shot)) this.passes.push(shot);
    }
    if (!this.passes.length) this.roadView(shots[0]);
    if (stage.name === 'airplane') {
      // Keep clear of the orbits of the drakes. A tight orbit around a single
      // flier can put its wing between the camera and the rest of the island.
      for (const [title, a, b, aim, lens] of [
        ['The spire', V(-1585, 1291, 1123), V(-1497, 1250, 1251), V(-1210, 1230, 993), 53],
        ['Eye of Veeshan', V(-500, 1321, 1282), V(-462, 1301, 1290), V(-375, 1268, 1400), 46],
      ]) {
        const shot = { title, a, b, aim, lens };
        if (this.clear(shot)) this.passes.push(shot);
      }
    }
    for (const F of shots) {
      if (this.passes.length === 3) break;
      if (this.passes.some((p) => p.title === F.title || (p.F && p.F.pos.distanceTo(F.pos) < 70))) continue;
      const shot = this.sceneView(F);
      if (shot) this.passes.push(shot);
    }
    this.fly = PASS_T * this.passes.length;
    this.length = this.fly + GRID_T;
    this.facts = { sights: this.passes.map((p) => p.title), passes: this.passes.length, PASS_T, FLY: this.fly, GRID_T, INTRO: this.length };
  }

  open(a, b, margin = 0) {
    const d = b.clone().sub(a), len = d.length();
    return len <= margin || !this.stage.cast(a, d.normalize(), len - margin);
  }

  clear({ a, b, aim, endAim = aim }) {
    // Test the flight and the view separately, including clearance above and below the lens.
    if (![0, -1.5, 1.5].every((h) => this.open(up(a, h), up(b, h)))) return false;
    for (let k = 0; k <= 6; k++) {
      const p = mix(a, b, k / 6);
      if (this.stage.cast(up(p, -2), UP, 4) || !this.open(p, mix(aim, endAim, k / 6), 1)) return false;
    }
    return true;
  }

  nearest(pos) {
    let j = 0, min = Infinity;
    this.track.path.forEach((p, i) => {
      const d = p.distanceToSquared(pos);
      if (d < min) { min = d; j = i; }
    });
    return j;
  }

  roadView(F) {
    const T = this.track, at = (i) => T.path[T.idx(i)];
    // Look along a bend from above. In low halls take a shorter, lower dolly.
    for (const [height, reach] of [[56, 100], [26, 72], [10, 44]]) {
      const n = Math.round(reach / T.step);
      for (let k = 0; k < 16; k++) {
        const i = k === 0 && F ? this.nearest(F.pos) : Math.floor(T.n * (k + 0.5) / 16);
        if (i < n + 10 || i >= T.n - 10) continue;
        const a = up(at(i - n), height), b = up(at(i - Math.round(n * 0.55)), height * 0.8);
        const aim = up(at(i), 3), endAim = up(at(i + Math.round(n * 0.25)), 3);
        if (a.distanceTo(aim) < reach * 0.8 || b.distanceTo(endAim) < reach * 0.55) continue;
        if (!this.open(up(at(i - n), 2), a)) continue;
        const shot = { title: 'The course', a, b, aim, endAim, lens: 60 };
        if (this.clear(shot)) { this.passes.push(shot); return; }
      }
    }
  }

  sceneView(F) {
    const road = this.track.path[this.nearest(F.pos)];
    const aim = up(F.pos, F.lookH ?? F.height * 0.54);
    const base = road.clone().sub(aim).setY(0);
    if (base.lengthSq() < 1) base.set(1, 0, 0);
    base.normalize();
    // Frame the whole area where the action takes place. Following a running actor directly
    // made the camera whip round at the turn and wobble with every animation step.
    const radius = F.flock ? Math.max(...F.flock.map((s) => s.life.R)) : F.radius || 0;
    // Small parties benefit from a closer, higher angle over the rail. Give a
    // moving group its whole orbit and leave room for the wings of a dragon.
    const party = F.height < 10 && radius <= 14;
    const distance = party ? Math.max(19, radius * 1.8) : Math.max(26, F.height * 1.7 + radius * 1.6);
    for (const scale of [1, 0.72]) {
      const d = distance * scale;
      if (d > this.stage.scene.fog.far * 0.75) continue;
      for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
        const dir = base.clone().applyAxisAngle(UP, k * Math.PI / 4), side = V(-dir.z, 0, dir.x);
        const a = up(aim, d * (party ? 0.53 : 0.35)).addScaledVector(dir, d * 1.28).addScaledVector(side, -d * 0.28);
        const b = up(aim, d * (party ? 0.35 : 0.19)).addScaledVector(dir, d).addScaledVector(side, d * 0.1);
        const shot = { title: F.title, F, a, b, aim, lens: 52, road };
        if (this.clear(shot)) return shot;
      }
    }
  }

  shoot(t, camera, chase, karts, items) {
    const { stage } = this;
    const fly = t < this.fly && this.passes.length;
    this.gems(items, !fly);
    if (!fly) {
      stage.fill.intensity = 0;
      const u = THREE.MathUtils.clamp((t - this.fly) / GRID_T, 0, 1);
      // Already moving at the cut. Ease to a stop with no change of direction at handoff.
      const e = u + u * u * (1 - u);
      const pos = chase.pos, look = chase.look;
      if (!this.grid) {
        // Start above the front row, tracking backwards down the staggered grid.
        // Both ends face down-course so the camera never swings through its target.
        const forward = karts[0].forward();
        const front = mix(karts.at(-1).seen, (karts.at(-2) ?? karts[0]).seen, 0.5);
        this.grid = { a: pos, aim: look };
        outer: for (const length of [1, 0.75, 0.5, 0.25, 0]) {
          const row = mix(karts[0].seen, front, length);
          for (const height of [17, 13, 10]) {
            const a = up(row, height).addScaledVector(forward, -6);
            const aim = up(row, 2).addScaledVector(forward, 8);
            if (this.clear({ a, b: pos, aim, endAim: look })) {
              this.grid = { a, aim };
              break outer;
            }
          }
        }
      }
      camera.position.lerpVectors(this.grid.a, pos, e);
      camera.lookAt(mix(this.grid.aim, look, e));
      camera.fov = THREE.MathUtils.lerp(60, chase.fov * chase.fovScale, e);
    } else {
      const i = Math.max(0, Math.floor(t / PASS_T)), p = this.passes[i];
      const u = THREE.MathUtils.clamp(t / PASS_T - i, 0, 1);
      const e = 0.65 * u + 0.35 * THREE.MathUtils.smoothstep(u, 0, 1);
      camera.position.lerpVectors(p.a, p.b, e);
      camera.lookAt(p.endAim ? mix(p.aim, p.endAim, e) : p.aim);
      camera.fov = p.lens;
      stage.fill.intensity = p.F ? 30 + 90 * (1 - stage.light) : 0;
      stage.fill.position.copy(camera.position).lerp(p.aim, 0.55);
      if (p.F?.actor?.breath && !p.fired && u > 0.25) {
        p.fired = true;
        stage.npcs.breathe(p.F.actor, p.road.clone(), stage.eqfx);
      }
    }
    camera.updateProjectionMatrix();
  }

  gems(items, on) {
    if (this.gemsOn === on) return;
    this.gemsOn = on;
    for (const b of items.boxes) b.mesh.visible = on && b.respawn <= 0;
  }

  end(items) { this.stage.fill.intensity = 0; this.gems(items, true); }
}

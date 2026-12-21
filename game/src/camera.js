// The chase camera: behind the kart, a little above it, looking down the road. One per player.
// It is moved once a drawn frame (whatever the frame rate), from the pose the kart is drawn in.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);   // the same motion at any frame rate

export const LENS = {
  back: 15, up: 12, ahead: 14, aim: 2.5,             // behind the kart, over it; the point it looks at
  turn: 8, follow: 7.6, zoom: 4, out: 2.5,          // how fast it turns with the kart, follows, zooms, comes back out from a wall
  soon: 0.32, brace: 11,                            // what will be in its way in so many seconds: how fast it draws in for it
  shove: 9, most: 2.5, cut: 20,                     // a knock: how fast it catches up, the most it stays behind; a jump this long is a cut
  fov: 70, wide: 14, boost: 6,                      // the lens: standing, at top speed, in a turbo
};

export class ChaseCamera {
  // cast(origin, direction, far) -> the zone's first surface that way ({ distance, point, face }) or null
  constructor(camera, cast, { fovScale = 1, track = null } = {}) {
    this.camera = camera;
    this.track = track;
    this.pitch = this.pitchTarget = 0;
    this.cast = cast;
    this.fovScale = fovScale;                        // (a half of the screen is wide and low: a longer lens)
    this.pos = new THREE.Vector3();                  // where the camera is drawn from
    this.ideal = new THREE.Vector3();                // where it would be with nothing in the way (smoothed)
    this.look = new THREE.Vector3();
    this.fov = LENS.fov;
    this.yaw = null;
    this.reach = null;                               // how far behind the kart it may be (walls pull it in)
    this.near = { reach: Infinity, for: 0 };         // something coming up: how close it will have to be, and for how long yet
    this.rearWas = false;
    this.was = null;                                 // where the kart was drawn last
    this.slack = new THREE.Vector3();                // a knock still to catch up with
    this.going = new THREE.Vector3();                // how the kart moves (units a second, up and down hill too)
  }

  // kart: the one followed; rear: looking behind; hold: before the race (no lag); top: the class's top speed
  update(kart, dt, { rear = false, hold = false, top = 80 } = {}) {
    const at = kart.seen;
    // (a spin-out turns the kart, not the camera: it holds the way down the road, where the kart ends up)
    const want = kart.spin > 0 && kart.spinHead !== undefined ? kart.spinHead : kart.seenYaw;
    // the kart rubs a wall or another racer: it is put aside in one frame, further than its speed takes
    // it. The kart shows the knock; the picture does not jump with it, it catches up over a few frames.
    // (Carried somewhere else altogether - a rescue, a spell - the camera cuts there with it)
    let away = false;
    if (this.was && kart.vel && dt > 0) {
      const mx = at.x - this.was.x, mz = at.z - this.was.z;
      away = Math.hypot(mx, mz) > LENS.cut + 1.5 * Math.hypot(kart.vel.x, kart.vel.z) * dt;
      // (after a hitch the race has not run as long as the clock says: no knock to read there)
      if (dt < 0.05) { this.slack.x -= mx - kart.vel.x * dt; this.slack.z -= mz - kart.vel.z * dt; }
      this.slack.multiplyScalar(1 - ease(LENS.shove, dt)).clampLength(0, LENS.most);
      this.going.set(kart.vel.x, this.going.y + ((at.y - this.was.y) / dt - this.going.y) * ease(10, dt), kart.vel.z);
    }
    this.was = (this.was || new THREE.Vector3()).copy(at);
    hold ||= away || this.yaw === null;              // (the first time: there at once)
    if (hold) { this.slack.set(0, 0, 0); this.going.set(0, 0, 0); this.yaw = want; }
    this.yaw += wrap(want - this.yaw) * ease(LENS.turn, dt);
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    // looking behind: the camera cuts to in front of the kart, looking back down the road at the
    // racers behind - a cut both ways, as kart racers do it, never a swing round
    const rs = rear ? -1 : 1, cut = rear !== this.rearWas;
    this.rearWas = rear;
    if (cut) this.reach = null;                      // the walls are measured afresh for the new view
    // big races (ogres, trolls, barbarians) sit tall in the cart: lift the camera over them
    const tall = Math.max(0, (kart.racer?.info?.height || 6) - 6);
    const eye = at.clone().add(this.slack);
    const ideal = eye.clone().addScaledVector(fwd, (-LENS.back - tall * 0.8) * rs);
    ideal.y += LENS.up + tall * 1.3;
    // Damping a world-space position as well as yaw doubles the delay on bends.
    // Keep the boom on the same bearing as the aim. Only height needs a spring.
    ideal.y = THREE.MathUtils.lerp(this.ideal.y, ideal.y, hold || cut ? 1 : ease(LENS.follow, dt));
    this.ideal.copy(ideal);
    // keep it inside the zone: a wall behind the kart pulls the camera in at once; it eases back out
    // only as the way clears - never snapping in and out from one frame to the next
    const head = at.clone();
    head.y += 5 + tall;
    const to = this.ideal.clone().sub(head);
    const dist = to.length();
    to.normalize();
    const wall = this.cast(head, to, dist + 2);
    const allowed = wall ? Math.max(2, wall.distance - 2) : dist;
    this.held = allowed < dist - 1;                  // (checks: something is in its way)
    // and what is about to come between them (the arch just driven under, as the road drops away behind
    // it): the same look from where the kart will be in a moment. It draws in for that beforehand
    const clear = this.comingUp(head, dist), near = this.near;
    near.for -= dt;
    if (hold || cut || near.for <= 0) near.reach = Infinity;
    if (clear < dist - 1 && clear <= near.reach + 1) { near.reach = Math.min(near.reach, clear); near.for = LENS.soon; }
    const way = Math.min(allowed, near.reach);
    if (this.reach === null || hold || allowed < this.reach) this.reach = Math.min(allowed, dist);
    this.reach = Math.min(dist, this.reach + (way - this.reach) * ease(way < this.reach ? LENS.brace : LENS.out, dt));
    this.pos.copy(head).addScaledVector(to, this.reach);
    // never below the ground (downhill, the slope behind the kart is higher than the kart): look
    // down from above head height, but from under any ceiling
    let top_ = Math.max(this.pos.y, head.y) + 8;
    const roof = this.cast(this.pos, UP, top_ - this.pos.y);
    if (roof) top_ = roof.point.y - 0.3;
    const floor = this.cast(new THREE.Vector3(this.pos.x, top_, this.pos.z), DOWN, top_ - this.pos.y + 30);
    if (floor && this.pos.y < floor.point.y + 2.5) this.pos.y = Math.min(floor.point.y + 2.5, top_);
    this.look.copy(eye).addScaledVector(fwd, LENS.ahead * rs);
    this.look.y += LENS.aim;
    // Keep the tyres in frame in the shorter two-player viewport.
    this.look.y -= (1 - this.fovScale) * 11;
    if (this.track) this.frameGrade(kart, dt, hold || cut, rear, top);
    // a wider view at speed
    const fov = LENS.fov + LENS.wide * Math.min(1, Math.max(0, kart.speed) / top) + (kart.turbo > 0 || kart.boost > 0 ? LENS.boost : 0);
    this.fov += (fov - this.fov) * ease(LENS.zoom, dt);
    this.apply();
  }

  frameGrade(kart, dt, reset, rear, top) {
    const T = this.track;
    const view = this.look.clone().sub(this.pos);
    const yaw = Math.atan2(view.x, -view.z), reach = Math.hypot(view.x, view.z);
    let pitch = 0;
    if (!reset && !rear && !kart.spin && kart.speed > 15 && !kart.offRoad) {
      // Sample the change along the road, relative to this lane (not the centre line).
      // A passing manoeuvre on a straight should not make the camera steer back.
      const n = Math.max(2, Math.round(0.4 * Math.min(top, kart.speed) / T.step));
      const ahead = T.path[T.idx(kart.progress + n)].clone().sub(T.path[kart.progress]);
      const length = Math.hypot(ahead.x, ahead.z);
      const angle = wrap(Math.atan2(ahead.x, -ahead.z) - yaw);
      const weight = THREE.MathUtils.smoothstep(kart.speed, 15, top * 0.8)
        * (1 - THREE.MathUtils.smoothstep(Math.abs(angle), 1.1, 1.8));
      if (length > 5) {
        pitch = THREE.MathUtils.clamp(ahead.y / length * 0.22, -0.08, 0.08) * weight;
      }
    }
    // Two stages keep a change of path sample or a sudden drop in speed from
    // becoming a step in angular velocity. Cut both stages on a rear view or rescue.
    const slope = reset ? 1 : ease(LENS.follow, dt);
    this.pitchTarget += (pitch - this.pitchTarget) * slope;
    this.pitch += (this.pitchTarget - this.pitch) * slope;
    this.look.y += this.pitch * reach;
  }

  // the least it will be clear behind the kart over the next moment, if it goes on as it goes (as far
  // as it can). Looked at in short steps: an arch is between the two for a few frames only
  comingUp(head, dist) {
    const far = this.going.length() * LENS.soon;
    if (far < 2) return dist;
    const on = this.going.clone().normalize(), back = this.ideal.clone().sub(head).normalize();
    const ahead = this.cast(head, on, far + 3), go = ahead ? Math.max(0, ahead.distance - 3) : far;
    let clear = dist;
    for (const u of [0.2, 0.4, 0.6, 0.8, 1]) {
      const wall = this.cast(head.clone().addScaledVector(on, go * u), back, dist + 2);
      if (wall) clear = Math.min(clear, Math.max(2, wall.distance - 2));
    }
    return clear;
  }

  // the camera itself, as the chase view has it
  apply() {
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this.camera.fov = this.fov * this.fovScale;
    this.camera.updateProjectionMatrix();
  }
}

// What the checking tools (game/tools/) ask of a running race, by its address (?record, ?cam=120,
// ?npc=3 ...) or through `window`: a camera put somewhere, a spell shown, every frame written down.
// Nothing here does anything in a race started from the menus.
import * as THREE from 'three';
import { cast } from './world.js';
import { LOOKS } from './particles.js';

export class Checks {
  constructor(race, params) {
    this.race = race;
    this.p = params;
    const { stage, sim, views, items, env } = race, { track, scene, zone } = stage;
    window.__ek = { THREE, renderer: env.renderer, race, sim, items, views, sky: stage.sky, karts: sim.karts, track, player: views[0].kart, scene,
      camera: views[0].camera, npcs: stage.npcs, zone, sfx: env.sfx, eqfx: stage.eqfx, cast, decorOnRoad: stage.course.userData.decorOnRoad,
      road: stage.course.userData.roadDebug, groundAt: stage.groundAt, npcCount: stage.npcs.placed.length, fights: stage.npcs.fights.length };
    // what is drawn at a screen pixel (which mesh / material is that?)
    window.__pick = (px, py) => {
      const rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1), views[0].camera);
      return rc.intersectObjects(scene.children, true).filter((h) => h.object.visible && h.object !== zone.collider).slice(0, 4)
        .map((h) => ({ name: h.object.name, parent: h.object.parent?.name, type: h.object.type, d: Math.round(h.distance), mat: h.object.material?.type,
          map: h.object.material?.map?.name || !!h.object.material?.map, color: h.object.material?.color?.getHexString(), y: +h.point.y.toFixed(1) }));
    };
  }

  // a spell in hand (?give=fireball, on kart ?giveTo)
  step() {
    const { sim } = this.race;
    if (!this.p.get('give') || sim.t < 2) return;
    const g = sim.karts[parseInt(this.p.get('giveTo') || '0', 10)];
    if (!g.item) { g.item = this.p.get('give'); g.itemTimer = 1.5; }
  }

  // the camera put somewhere else, after the race has placed it
  camera() {
    const { p } = this, { stage, sim, views } = this.race, { track, npcs } = stage, { camera } = views[0];
    if (p.has('npc') && npcs.placed.length) {        // look at an NPC
      const s = npcs.placed[parseInt(p.get('npc'), 10) % npcs.placed.length];
      const c = s.npc.position.clone().add(new THREE.Vector3(0, s.height * 0.5, 0));
      const yv = s.npc.rotation.y + (window.__npcView ?? 0);   // from the front, or round the side
      camera.position.copy(c).addScaledVector(new THREE.Vector3(-Math.sin(yv), 0, -Math.cos(yv)), s.height * 1.4).add(new THREE.Vector3(0, s.height * 0.15, 0));
      camera.lookAt(c);
    }
    const at = window.__camAt ?? (p.has('cam') ? parseInt(p.get('cam'), 10) : null);
    if (at !== null) {                               // down the road at a path point
      const i = track.idx(at), a = track.path[track.idx(i - 5)], b = track.path[track.idx(i + 4)];
      const side = window.__camSide ?? 0, s = track.tangent(i);   // (units to the right of the line)
      camera.position.set(a.x - s.z * side, a.y + (window.__camUp ?? 5), a.z + s.x * side);
      camera.lookAt(b.x, b.y + 1, b.z);
    }
    if (window.__camFix) window.__camFix();          // a free camera
    if (window.__top) {                              // straight down on the track (top_shot.mjs)
      const { x, y, z, span, above } = window.__top, h = (span / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.set(x, y + h, z);
      camera.up.set(0, 0, -1);
      camera.lookAt(x, y, z);
      camera.near = Math.max(0.5, h - above);        // nothing higher than `above` over the road
      camera.updateProjectionMatrix();
    }
    if (p.has('showcase')) {                         // the grid from the side
      const k = sim.karts[parseInt(p.get('showcase') || '0', 10)];
      camera.position.copy(k.seen).addScaledVector(new THREE.Vector3(Math.cos(k.yaw), 0, Math.sin(k.yaw)), 9).addScaledVector(k.forward(), -5).add(new THREE.Vector3(0, 4.5, 0));
      camera.lookAt(k.seen.clone().add(new THREE.Vector3(0, 2.5, 0)));
    }
  }

  // after a drawn frame: what the race is doing; ?record: every frame of kart 0 and its camera (ride_check.mjs)
  frame(now, place) {
    const { p } = this, { stage, sim, views, intro } = this.race, { kart, camera } = views[0], { t, karts } = sim;
    window.__ek.state = { t, intro: intro.facts, place, item: kart.item, lap: kart.lap, progress: kart.progress, speed: kart.speed, pos: kart.pos.toArray(),
      onGround: kart.onGround, laps: karts.map((k) => k.lap), progs: karts.map((k) => k.progress), rescues: karts.map((k) => k.rescues) };
    if (p.has('record') && t > -4) {
      const dir = camera.getWorldDirection(new THREE.Vector3()), s = kart.seen, c = camera.position, f = (v, n = 2) => +v.toFixed(n);
      (window.__rec ??= []).push([f(now / 1000, 4), kart.progress, f(s.x), f(s.y), f(s.z), f(kart.vy), kart.onGround ? 1 : 0, f(kart.speed), f(c.x), f(c.y), f(c.z),
        kart.rescues, f(Math.atan2(dir.x, -dir.z), 4), f(Math.asin(dir.y), 4), f(kart.seenYaw, 4), f(Math.hypot(c.x - s.x, c.z - s.z)),
        kart.spin > 0 ? 1 : 0, kart.drifting ? 1 : 0, f(t, 3), views[0].chase.held, f(camera.fov, 2), kart.turbo > 0, views[0].chase.rearWas, f(s.clone().project(camera).x / 2, 5)]);
    }
    const beat = (ms, key) => { const b = Math.floor(now / ms); if (this[key] === b) return false; this[key] = b; return true; };
    if (p.get('spell') && beat(1600, 'spellBeat')) {  // a spell's EverQuest stages on the player, over and over
      const [kind, st] = p.get('spell').split(':'), stage_ = parseInt(st || '0', 10);
      if (stage_ === 1) {
        const pos = kart.seen.clone().addScaledVector(kart.forward(), 10).add(new THREE.Vector3(0, 3, 0));
        stage.eqfx.play(kind, 1, { basis: () => kart.anchor.basis(), point: () => pos }, 1.4);
      } else stage.eqfx.play(kind, stage_, kart.anchor, 1.4);
    }
    if (p.get('fx')) {                               // an effect in front of the camera
      const at = kart.seen.clone().addScaledVector(kart.forward(), 14).add(new THREE.Vector3(0, 3, 0)), name = p.get('fx');
      if (['explosion', 'gate', 'roots', 'lightning', 'pickup'].includes(name)) { if (beat(700, 'fxBeat')) LOOKS[name](stage.fx, at); }
      else LOOKS[name]?.(stage.fx, at, [0.35, 0.65, 1]);
      if (name === 'fireballTrail') LOOKS.fireballCore(stage.fx, at);
    }
  }
}

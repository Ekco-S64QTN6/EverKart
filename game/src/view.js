// One player's part of the screen: their kart's camera, HUD, controls, and where it is drawn.
import * as THREE from 'three';
import { ChaseCamera } from './camera.js';
import { Hud } from './hud.js';

// the parts of a W x H screen for n players: the whole of it; one above the other (wide views, as
// the 16-bit kart racers did it); quarters
export function layout(n, W, H) {
  if (n <= 1) return [{ x: 0, y: 0, w: W, h: H }];
  const h = Math.floor(H / 2), w = Math.floor(W / 2);
  if (n === 2) return [{ x: 0, y: 0, w: W, h }, { x: 0, y: H - h, w: W, h }];
  return [[0, 0], [W - w, 0], [0, H - h], [W - w, H - h]].slice(0, n).map(([x, y]) => ({ x, y, w, h }));
}
// a half of the screen is wide and low: a longer lens, or the road would be a strip in the middle
const FOV = { 1: 1, 2: 0.72, 3: 1, 4: 1 };

export class View {
  // index of n; far: how far the zone is drawn; cast: the zone's walls (camera.js)
  constructor(index, n, { kart, seat, track, laps, far, cast, minimap, hidden }) {
    Object.assign(this, { index, n, kart, seat, latch: {} });
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.5, far);
    this.camera.layers.enable(1 + index);            // (its own rain and snow: weather.js)
    this.chase = new ChaseCamera(this.camera, cast, { fovScale: FOV[n], track });
    this.hud = new Hud(kart, track, laps, { minimap, hidden });
    this.note = null;                                // a line in the middle of the view for a moment: { text, until }
  }

  fit(W, H, whole) {
    this.rect = layout(whole ? 1 : this.n, W, H)[whole ? 0 : this.index];
    this.camera.aspect = this.rect.w / this.rect.h;
    this.camera.updateProjectionMatrix();
    const own = layout(this.n, W, H)[this.index];
    this.hud.fit(own, Math.max(0.5, Math.min(1, own.h / 820)));
  }

  // the controls as the race's steps take them: a press counts once, in the first step after it
  read() {
    const c = (this.ctl = this.seat.read());
    this.latch.item ||= c.itemPressed;
    this.latch.rescue ||= c.rescuePressed;
    return c;
  }
  controls() {
    const c = { ...this.ctl, itemPressed: this.latch.item, rescuePressed: this.latch.rescue };
    this.latch = {};
    return c;
  }

  dispose() { this.hud.dispose(); }
}

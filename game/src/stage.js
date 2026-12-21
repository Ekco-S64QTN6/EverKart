// Where a race runs: the zone, the course through it, its people, its sky, weather, light and music
// - everything that stays when a race starts again. Loaded once per track; dispose() gives it all
// back (the GPU's memory, the music, the callbacks), so the next track starts from nothing.
import * as THREE from 'three';
import { loadZone, cast, makeSky, addToCollider, DAY_MINUTES } from './world.js';
import { rollWeather, Weather } from './weather.js';
import { carveZone } from './roadbed.js';
import { Track } from './race.js';
import { placeNpcs, forgetNpcs } from './npcs.js';
import { buildCourse } from './course.js';
import { Fx } from './particles.js';
import { EqFx } from './eqfx.js';
import { free, texturesOf } from './free.js';
import { makeRng } from './rng.js';

const DOWN = new THREE.Vector3(0, -1, 0);

export async function loadStage(trackName, { params, settings, rnd, sfx }) {
  const data = await (await fetch(`tracks/${trackName}.json`)).json();
  const track = new Track(data);
  const zone = await loadZone(data.zone, params);
  track.measure(zone.collider, cast);
  const scene = new THREE.Scene();
  const S = new Stage(trackName, data, track, zone, scene);
  try {
    await S.build(params, settings, rnd, sfx);
  } catch (e) { S.dispose(); throw e; }              // half a stage is given back like a whole one
  return S;
}

class Stage {
  constructor(name, data, track, zone, scene) {
    Object.assign(this, { name, data, track, zone, scene, gone: false, weathers: [], weather: null });
    this.off = new AbortController();                // every listener of this stage goes with it
    this.cast = (o, d, far) => cast(zone.collider, o, d, far);
    this.groundAt = (x, y, z) => cast(zone.collider, new THREE.Vector3(x, y, z), DOWN, 60)?.point.y ?? null;
  }

  async build(params, settings, rnd, sfx) {
    const { scene, zone, track, data } = this;
    this.params = params;
    this.sfx = sfx;
    scene.background = new THREE.Color(zone.look.sky);
    scene.fog = new THREE.Fog(...zone.look.fog);
    scene.add(zone.visual, zone.collider);
    if (params.has('hour') && zone.look.dome) zone.look.dome.hour = parseFloat(params.get('hour'));   // (checks: the sky at an hour)
    this.sky = zone.look.outdoor ? await makeSky(zone.look.dome) : null;
    if (this.sky) { this.sky.scale.setScalar((zone.look.far * 0.9) / 5000); scene.add(this.sky); }   // inside the view distance
    // karts and NPCs (the zone is unlit, its light baked in): EQ lights characters almost evenly, so
    // a strong ambient under a gentle sky / ground split - a dragon's wing seen from below is not black
    this.hemi = new THREE.HemisphereLight(0xfff2dd, 0x8a7458, 1.1);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.9);
    this.fill = new THREE.PointLight(0xfff0dd, 0, 140, 1.2);   // the intro's scene shots (karts and NPCs only: the zone is unlit)
    scene.add(this.hemi, this.ambient, this.fill);
    this.course = buildCourse(scene, track, zone.collider, cast, zone.visual);
    // the road is the zone's own ground, shaped to the road bed (the karts drive on it)
    if (!data.course?.skyway && !params.has('nocarve')) carveZone(zone.visual, zone.collider, this.course.userData.roadQuery, this.cast);
    addToCollider(zone.collider, this.course.userData.roadGeometry);   // the karts drive on the road
    this.npcs = await placeNpcs(scene, track, zone, data.zone, makeRng(rnd.int(2 ** 32)));   // on the ground as cut for the road
    // the hour of the day dims the zone, the course, the fog and the light on the karts together
    this.courseMats = [];
    this.course.traverse((o) => { if (o.material?.color) this.courseMats.push([o.material, o.material.color.clone()]); });
    this.fogBase = new THREE.Color(zone.look.sky);
    this.light = this.lightKey = -1;
    this.fogMix = null;                              // (the weather's grey, once it is rolled)
    this.setLight(1);
    this.fx = new Fx(scene);
    this.eqfx = new EqFx(scene);
    await Promise.all([this.fx.load(), this.eqfx.load()]);
    this.weather = rollWeather(data.zone, settings.weather, params.get('weather'), rnd);   // (?weather=rain|snow forces it, for checks)
    if (this.weather) {
      this.weatherFor(0).dress(scene, this.fogBase, this.sky);
      this.fogMix = this.weathers[0].fogMix;
      this.lightKey = -1;
      this.setLight((this.sky ? this.sky.userData.light : 1) * this.weathers[0].lightNow);
    }
    this.eqfx.prewarm();
  }

  // the rain or snow round a view's own camera (each view sees only its own: layer 1 + view)
  weatherFor(view) {
    if (!this.weather) return null;
    return (this.weathers[view] ??= new Weather(this.scene, this.weather, { ground: this.groundAt, layer: 1 + view,
      thunder: view ? null : () => this.sfx.play('thunder', { vol: 0.8 }) }));
  }

  road(x, y, z) { return !!this.course.userData.roadQuery.at(x, y - 1, z, true)?.inner; }
  roadHeight(x, y, z) { return this.course.userData.roadQuery.at(x, y, z, true)?.h; }

  setLight(l) {
    // outdoors the fog is the zone's colour times the hour's tint (the sky's fogTint: EverQuest's
    // own blend - a red tint round sunrise and sunset, dark at night), and brightens or dims with
    // the weather (rain, a lightning flash); indoors it dims with the light
    const { sky, scene } = this, tint = sky?.userData.fogTint, wx = sky ? l / Math.max(0.05, sky.userData.light) : 1;
    const own = sky?.userData.fogColor;              // under a dome: the colour of its horizon
    const key = l + (tint ? tint.r * 3 + tint.g * 5 + tint.b * 7 : 0) + (own ? own.r * 11 + own.g * 13 + own.b * 17 : 0);
    if (Math.abs(key - this.lightKey) < 0.002) return;
    this.lightKey = key;
    this.light = l;
    this.zone.setLight(l);
    const L = Math.pow(l, 2.2);                      // l is display brightness; colours are linear
    for (const [m, base] of this.courseMats) m.color.copy(base).multiplyScalar(L);
    if (own) {
      scene.fog.color.copy(own);
      if (this.fogMix) scene.fog.color.lerp(this.fogMix.grey.clone().multiplyScalar(Math.pow(sky.userData.light, 2.2)), this.fogMix.amount);
      scene.fog.color.multiplyScalar(Math.pow(Math.min(1.6, wx), 2.2));
    } else if (tint) scene.fog.color.copy(this.fogBase).multiply(tint).multiplyScalar(Math.pow(wx, 2.2));
    else scene.fog.color.copy(this.fogBase).multiplyScalar(L);
    scene.background.copy(scene.fog.color);
    this.hemi.intensity = 1.1 * (0.4 + 0.6 * l);
    this.ambient.intensity = 0.9 * (0.4 + 0.6 * l);
  }

  // a drawn frame: the zone's people, effects, sky, weather and animated textures
  update(dt, karts, cameras) {
    const { sky, weather, params } = this;
    this.npcs.update(dt, karts, this.eqfx, cameras);
    this.fx.update(dt);
    this.eqfx.update(dt);
    if (sky) sky.userData.update(cameras[0], dt, params.has('day') ? parseFloat(params.get('day')) : DAY_MINUTES);
    if (weather) cameras.forEach((c, i) => this.weatherFor(i).update(dt, c));
    if (sky || weather) this.setLight(Math.min(1.4, (sky ? sky.userData.light : 1) * (weather ? this.weathers[0].lightNow : 1)));
    this.zone.animate(dt);                           // fire, lava, water: EQ's animated textures
  }

  // Everything the intro will show is in the scene and on the GPU before the camera moves: every
  // shader compiled and every texture uploaded now - the first sight of a creature, a prop or an
  // animated texture would otherwise stall a frame just as the flyover reaches it (one whole frame
  // drawn with every character in it: each one's bone texture is made on its first draw - made
  // mid-race, each stalled the GPU for tens of milliseconds)
  warm(renderer, camera) {
    for (const s of this.npcs.placed) for (const m of s.meshes) m.visible = true;
    renderer.compile(this.scene, camera);
    renderer.render(this.scene, camera);
    const warm = new Set(this.zone.frames);
    this.scene.traverse((o) => { for (const t of texturesOf(o)) warm.add(t); });
    for (const t of warm) if (t.image) renderer.initTexture(t);
  }

  // the race is over or starts again: its spells and sparks out of the air
  clear() { this.fx?.clear(); this.eqfx?.clear(); if (this.fill) this.fill.intensity = 0; }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.off.abort();
    this.npcs?.dispose();
    free(this.scene);
    this.zone.collider.geometry.dispose();
    this.zone.liquid?.geometry.dispose();
    for (const t of this.zone.frames) t.dispose();
    this.scene.clear();
    forgetNpcs();                                    // (the models of this zone's people: loaded again if it is raced again)
  }
}

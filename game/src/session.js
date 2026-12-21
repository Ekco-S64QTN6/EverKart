// A race from the grid to the results: the karts and who drives them, the players' views, the
// intro, the countdown, pausing, the finish. It runs on a stage (stage.js) and leaves nothing of
// itself there (dispose): starting again is a new Race on the same stage, in an instant.
import { profileOf } from './racers.js';
import * as THREE from 'three';
import { Kart, TUNING, seatDriver, animateKart } from './kart.js';
import { Driver } from './race.js';
import { RaceSim, STEP, gridSlots, placeOnGrid } from './sim.js';
import { ItemSystem } from './items.js';
import { View } from './view.js';
import { Intro } from './intro.js';
import { Checks } from './checks.js';
import { fmt, ordinal } from './hud.js';
import { readMenu, primeMenu, actionLabel, controlsTable } from './input.js';
import { LOOKS, pointScale } from './particles.js';
import { free } from './free.js';
import { makeRng } from './rng.js';
import { racerLabel } from './ui.js';
import { makeMinimap } from './course.js';
import { NetRace } from './net/netrace.js';

const COLORS = [0xc0392b, 0x2e86c1, 0x27ae60, 0xd4ac0d, 0x8e44ad, 0xe67e22, 0x16a085, 0x7f8c8d];
const MAX_STEPS = 8;                                 // a frame that took longer: the race waits, it does not jump

// spec: { players: [{ racer, name, seat }], rivals: [{ code, armor, name, info }], laps, cls (the
// engine class), level (the rivals' difficulty), seed, showIntro, minimap, net }
// net: { room, load } - a race over several machines (net/room.js): a player without a seat is at
// another one, the race keeps the host's clock, and nobody can pause it
// env: { renderer, sfx, params, over(rows), menu: { again, menu, quit } }
export async function startRace(stage, spec, env) {
  const race = new Race(stage, spec, env);
  try {
    await Promise.all(race.sim.karts.map((k) => seatDriver(k, k.entry, k.entry.info)));
  } catch (e) { race.dispose(); throw e; }
  spec.net?.room.loaded(spec.net.load.race, race.intro.facts.INTRO + 4);   // (GO: once everyone is here)
  return race;
}

class Race {
  constructor(stage, spec, env) {
    Object.assign(this, { stage, spec, env, acc: 0, last: null, paused: false, done: false });
    this.off = new AbortController();                // every listener of this race goes with it
    const { track, scene } = stage, { params, sfx } = env, n = spec.players.length, { net } = spec;
    const rnd = makeRng(spec.seed);
    const auto = params.has('autopilot');
    // the players take the last slots of the grid, like a GP; the rivals the ones ahead
    const field = [...spec.players, ...spec.rivals].slice(0, track.data.grid.length);
    const slots = gridSlots(track);
    const karts = field.map((e, i) => {
      const k = new Kart(COLORS[i % COLORS.length], e.name);
      k.entry = e.racer ? { ...e.racer, name: e.name } : e;
      k.profile = profileOf(k.entry.code);           // how this racer's kart handles, and races (racers.js)
      k.colorHex = COLORS[i % COLORS.length].toString(16).padStart(6, '0');
      k.local = i < n && !!spec.players[i].seat;     // a player on this machine
      placeOnGrid(k, slots[i], track, stage.groundAt);
      scene.add(k.mesh);
      return k;
    });
    const players = karts.slice(0, n), own = karts.filter((k) => k.local);
    const driver = (k, skill) => new Driver(k, track, ((karts.indexOf(k) % 3) - 1) * 0.8, skill, { rnd, rivals: players, field: karts, band: spec.level.band });
    const drivers = karts.map((k, i) => (i < n ? (auto && k.local ? driver(k, 0.95) : null)
      : net && !net.room.isHost ? null : driver(k, Math.min(1, spec.level.skill + 0.06 * rnd()))));
    this.intro = new Intro(stage);
    const intro = auto || params.has('nointro') || !spec.showIntro ? 0 : this.intro.length;
    this.intro.facts.INTRO = intro;
    this.items = new ItemSystem({ scene, track, karts, rnd, sfx, fx: stage.fx, eqfx: stage.eqfx, order: () => this.sim.order(),
      roadAt: (x, y, z) => stage.roadHeight(x, y, z), tell: (line, about) => this.tell(line, about) });
    this.sim = new RaceSim({ track, karts, drivers, items: this.items, laps: spec.laps, collider: stage.zone.collider, rnd,
      onRoad: (x, y, z) => stage.road(x, y, z), t: -3.5 - intro });
    if (net) {
      this.net = new NetRace(net.room, net.load, this.sim, this.items, { drive: (k) => driver(k, 0.95) });
      this.go = null;                                // when GO is, on the host's clock: once everyone has loaded
      net.room.on.go = (at) => { this.go = at; };
    }
    this.views = own.map((kart, i) => new View(i, own.length, { kart, seat: spec.players[karts.indexOf(kart)].seat, track, laps: spec.laps, far: stage.zone.look.far,
      cast: stage.cast, minimap: spec.minimap && own.length !== 3, hidden: params.has('nohud') }));
    this.hands = karts.map((k) => this.views.find((v) => v.kart === k) ?? null);   // whose controls drive each kart
    this.rolling = own.map(() => sfx.play('kart', { vol: 0, loop: true }));   // each player's kart: the mine cart rolling
    this.title = document.getElementById('course');
    this.title.querySelector('b').textContent = track.data.title || '';
    this.title.querySelector('span').textContent = `${spec.cls.name} · ${track.open ? 'Start to finish' : `${spec.laps} lap${spec.laps === 1 ? '' : 's'}`}`;
    this.title.querySelector('i').textContent = net ? ' · Waiting for the other racers…' : ` · ${actionLabel('menu')} to skip`;
    this.lines = document.getElementById('split');
    this.lines.dataset.n = own.length;
    this.lines.innerHTML = '';
    if (own.length === 3) {                          // the spare quarter: the course, with everyone on it
      this.map = makeMinimap(track, this.lines, true);
      this.lines.insertAdjacentHTML('beforeend', `<b>${track.data.title}</b>`);
    }
    this.skip = false;                               // skipping the intro: any player's OK (readMenu) or these keys
    addEventListener('keydown', (e) => { if (['Enter', ' ', 'Escape'].includes(e.key)) this.skip = true; }, { signal: this.off.signal });
    if (window.everkart?.desktop) addEventListener('blur', () => { if (!net && !this.paused && this.sim.t > 0 && !this.done && !auto) this.pause(true); }, { signal: this.off.signal });
    this.pauseMenu();
    primeMenu();                                     // (a button still held from the menus is not a press here)
    this.fit();
    this.checks = new Checks(this, params);
    for (const k of karts) k.draw(1);
    for (const v of this.views) v.chase.update(v.kart, 0, { hold: true });
  }

  get inIntro() { return this.sim.t < -3.5; }

  fit() {
    this.whole = this.inIntro;
    [this.W, this.H] = [innerWidth, innerHeight];
    for (const v of this.views) v.fit(this.W, this.H, this.whole);
    this.lines.hidden = this.whole || this.views.length < 2;
  }

  // a line of the race, in each player's own words; gold for those it is about
  tell(line, about) {
    for (const v of this.views) {
      const html = line(v.kart);
      if (html) v.hud.feed(html, about.includes(v.kart));
    }
  }

  // --- pausing -------------------------------------------------------------------------------------
  pauseMenu() {
    const el = (this.pauseEl = document.getElementById('pause')), { menu } = this.env, signal = this.off.signal;
    this.buttons = [...el.querySelectorAll('button')];
    const act = { resume: () => this.pause(false), restart: menu.again, title: menu.menu, quit: menu.quit };
    for (const b of this.buttons) b.addEventListener('click', act[b.dataset.act], { signal });
    el.querySelector('h2').textContent = this.net ? 'The race goes on' : 'Paused';
    el.querySelector('[data-act=restart]').hidden = !!this.net;
    this.buttons = this.buttons.filter((b) => !b.hidden);
  }

  pause(on, why = '') {
    this.paused = on;
    this.pauseEl.hidden = !on;
    this.pauseEl.querySelector('p').textContent = why;
    if (on) this.pauseEl.querySelector('table').innerHTML = controlsTable();
    this.sel = 0;
    // the Start press that opened the menu is not also its OK (that pressed Resume at once: Start
    // seemed to do nothing); Start again, or B, resumes
    if (on) { this.buttons[0].focus(); primeMenu(); }
    if (!this.net) this.env.sfx.pause(on);
  }

  stepPause() {
    const m = readMenu();
    if (m.up || m.down) {
      this.sel = (this.sel + (m.down ? 1 : -1) + this.buttons.length) % this.buttons.length;
      this.buttons[this.sel].focus();
    }
    if (m.back) this.pause(false);
    else if (m.ok) document.activeElement?.click();
  }

  // --- a drawn frame -----------------------------------------------------------------------------------
  frame(now) {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(0.25, (now - this.last) / 1000));
    this.last = now;
    const { sim, stage, env } = this;
    const ctl = this.views.map((v) => v.read());
    const racing = (this.net || !this.inIntro) && !this.done && !this.views.every((v) => v.kart.finished);
    if (racing && !this.paused && ctl.some((c) => c.padLost)) this.pause(true, 'A controller was unplugged. Plug it back in, or carry on with the keyboard.');
    else if (racing && ctl.some((c) => c.pausePressed)) this.pause(!this.paused);
    const resized = this.W !== innerWidth || this.H !== innerHeight;
    if (resized) this.fit();
    if (this.paused) this.stepPause();
    if (this.paused && !this.net) {
      if (resized) this.draw(now, 0, this.acc / STEP, sim.order());   // (a resized window is blank till it is drawn)
      return;
    }
    if (this.inIntro) {
      const asked = readMenu(false).ok || this.skip;
      if (asked && !this.net) sim.t = -3.5;
    }
    this.skip = false;
    if (this.whole !== this.inIntro) { this.fit(); if (!this.inIntro) this.intro.end(this.items); }
    // the race, in its own steps
    this.acc = Math.min(this.acc + (this.net ? this.due() : dt * this.pace), STEP * MAX_STEPS * this.pace);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.checks.step();
      sim.step(this.hands.map((v) => (this.paused ? null : v?.controls())));   // (the menu is open over a race that goes on: hands off)
    }
    const u = this.acc / STEP;
    const order = sim.order();
    this.news();
    this.draw(now, dt, u, order);
    this.finish(order);
    env.sfx.listen(this.shown.map((v) => v.camera));
    this.checks.frame(now, order.indexOf(this.views[0].kart) + 1);
  }

  // over a network: how far this race is behind the shared clock; a machine that was away for a while
  // (its window dragged, its disk busy) picks it up from where it is now
  due() {
    if (this.go === null) return 0;
    const behind = (this.spec.net.room.clock() - this.go) / 1000 - (this.sim.t + this.acc);
    if (behind < 1) return Math.max(0, behind);
    this.sim.t += behind;
    return 0;
  }

  get pace() { return parseFloat(this.env.params.get('pace') || '1'); }   // (checks: a race run faster than real time)

  // what the last steps brought: sounds, rumble, messages for the players concerned
  news() {
    const { sfx } = this.env, t = this.sim.t;
    for (const e of this.sim.take()) {
      if (e.what === 'rescue') (window.__ek.rescueAt ??= []).push([e.at, ...e.from, e.why]);
      if (e.what === 'left') this.tell(() => `<b>${e.kart.name}</b> has left: the computer drives on`, []);
      const v = this.views.find((q) => q.kart === e.kart);
      if (!v) continue;
      if (e.what === 'finish') sfx.play('ding', { vol: 0.9 });      // EQ's level-up ding
      else if (e.what === 'spin') v.seat.rumble(0.8, 300);
      else if (e.what === 'draft') sfx.play('whoosh', { vol: 0.45 });
      else if (e.what === 'turbo') v.seat.rumble(0.35, 150);
      else if (e.what === 'bump') { sfx.play('bump', { vol: Math.min(1, e.hard / 30) }); v.seat.rumble(Math.min(0.6, e.hard / 60), 120); }
      else if (e.what === 'lap' && e.lap === this.spec.laps - 1) { v.note = { text: 'Final lap', until: t + 2.2 }; }
      else if (e.what === 'lap' && e.lap > 0 && e.lap < this.spec.laps) v.note = { text: fmt(e.time), until: t + 2.2 };
    }
    // the countdown: a click on 3, 2, 1 and the GO chime
    const count = t >= -3 && t < 0 ? Math.ceil(-t) : t >= 0 && t < 1 ? 0 : null;
    if (count !== this.count && count !== null) sfx.play(count ? 'tick' : 'go', { vol: count ? 1 : 0.8, rate: count ? 0.9 : 1 });
    this.count = count;
  }

  draw(now, dt, u, order) {
    const { sim, stage, items, intro, env } = this, { karts, t } = sim, { renderer } = env, whole = this.inIntro;
    for (const k of karts) {
      k.draw(u);
      animateKart(k, dt, now / 1000);
      if (t >= 0) this.trail(k);
    }
    items.draw(u, dt);
    this.views.forEach((v, i) => {
      const { kart } = v;
      v.chase.update(kart, dt, { hold: t < -3, rear: !!v.ctl.lookBack && t >= -3 && !sim.drivers[i], top: 80 * this.spec.cls.speed });
      v.hud.root.classList.toggle('intro', whole);
      v.hud.update(t, order.indexOf(kart) + 1, karts);
      v.hud.message(this.message(v, t, order));
      const sp = Math.abs(kart.speed), quiet = this.views.length > 1 ? 0.6 : 1;   // each kart's rumble follows its speed
      this.rolling[i].rate(0.55 + Math.min(1.42, sp / (80 + 0.45 * (this.spec.cls.speed - 1) * 80)) * 0.75);
      this.rolling[i].volume(quiet * (!whole && !kart.finished ? 0.08 + 0.32 * Math.min(1, sp / 70) : 0.05));
    });
    this.map?.(karts, ...this.views.map((v) => v.kart));
    const ti = t + 3.5 + this.intro.facts.INTRO;     // seconds into the intro
    if (this.net && this.go !== null) this.title.querySelector('i').textContent = '';
    this.title.hidden = !whole || ti >= intro.fly || env.params.has('nohud');   // the course's name over the flyover (nothing over the grid)
    if (whole) intro.shoot(ti, this.views[0].camera, this.views[0].chase, karts, items);
    this.checks.camera();
    this.shown = whole ? [this.views[0]] : this.views;
    stage.update(dt, karts, this.shown.map((v) => v.camera));
    renderer.info.reset();
    renderer.setScissorTest(this.shown.length > 1);
    for (const v of this.shown) {
      const { x, y, w, h } = v.rect, c = v.camera;
      renderer.setViewport(x, innerHeight - y - h, w, h);
      renderer.setScissor(x, innerHeight - y - h, w, h);
      // what follows the camera, for this one: the sky; a kart right in front of the lens is not drawn
      if (stage.sky) stage.sky.position.copy(c.position);
      for (const k of karts) k.mesh.visible = whole || k === v.kart || k.seen.distanceToSquared(c.position) > 36;
      const scale = pointScale(c, h * renderer.getPixelRatio());
      stage.fx.view(scale);
      stage.eqfx.view(scale);
      renderer.render(stage.scene, c);
    }
  }

  // sparks under a drift (blue: a small turbo is ready, orange: a big one), flames behind a turbo
  trail(k) {
    const { fx } = this.stage;
    const side = new THREE.Vector3(Math.cos(k.seenYaw), 0, Math.sin(k.seenYaw)), fwd = new THREE.Vector3(Math.sin(k.seenYaw), 0, -Math.cos(k.seenYaw));
    const rear = (s) => k.seen.clone().addScaledVector(fwd, -3.3).addScaledVector(side, 2.3 * s).add(new THREE.Vector3(0, 0.7, 0));
    if (k.drifting && k.charge > 0.25) {
      const c = k.charge >= TUNING.turbo2[0] ? [1, 0.55, 0.15] : k.charge >= TUNING.turbo1[0] ? [0.35, 0.65, 1] : [1, 0.95, 0.8];
      LOOKS.driftSpark(fx, rear(1), c);
      LOOKS.driftSpark(fx, rear(-1), c);
    }
    if (k.turbo > 0) { LOOKS.turbo(fx, rear(0.5)); LOOKS.turbo(fx, rear(-0.5)); }
  }

  // the line in the middle of a player's view
  message(v, t, order) {
    const k = v.kart, { track } = this.stage;
    if (t < -3) return '';
    if (t < 0) return String(Math.ceil(-t));
    if (t < 1) return 'GO!';
    if (k.finished) return t - k.finishTime < 4 || this.views.length > 1 ? `${ordinal(order.indexOf(k) + 1)} place!` : '';
    // wrong way: driving against the line for a second
    const tan = track.tangent(k.progress);
    if (k.vel.x * tan.x + k.vel.z * tan.z >= -8) v.wrong = null; else v.wrong ??= t;
    if (v.wrong !== null && t - v.wrong > 1) return 'WRONG WAY';
    return v.note && t < v.note.until ? v.note.text : '';
  }

  // every player is home: a moment to take it in, then the results
  finish(order) {
    const { sim, stage } = this;
    if (this.done || !this.views.every((v) => v.kart.finished)) return;
    const since = sim.t - Math.max(...this.views.map((v) => v.kart.finishTime));
    if (since < 4 || (this.net && since < 20 && !sim.karts.every((k, i) => k.finished || this.spec.net.load.field[i].cpu))) return;   // (the other players: a while longer)
    this.done = true;
    for (const v of this.views) v.hud.message('');
    this.env.over(order.map((k) => ({ name: k.name, race: racerLabel(k.entry.info, k.entry.armor), you: k.local,
      time: k.finished ? fmt(k.finishTime) : stage.track.open ? `${this.views[0].hud.done(k)}%` : `lap ${Math.max(1, k.lap + 1)}` })));
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    if (this.paused) this.pause(false);
    if (this.net) Object.assign(this.spec.net.room.on, { go: null, event: null, states: null, left: null });
    this.off.abort();
    for (const r of this.rolling) r.stop(0.1);
    this.items.dispose();
    this.env.sfx.silence();
    for (const k of this.sim.karts) { this.stage.scene.remove(k.mesh); free(k.mesh); }
    for (const v of this.views) v.dispose();
    this.title.hidden = this.lines.hidden = true;
    this.stage.clear();
    this.env.renderer.setScissorTest(false);
    this.env.renderer.setViewport(0, 0, innerWidth, innerHeight);
  }
}

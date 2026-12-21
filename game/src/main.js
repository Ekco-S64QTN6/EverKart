// EverKart: one screen, one loop. The front end (frontend/) picks a race; a race runs on a stage
// (stage.js: the zone and everything in it) as a session (session.js: the karts, the players, the
// rules) and ends back here. Nothing reloads the page: each is started and given back in place.
//
// Addresses, for development and the checking tools: ?track=kael[&racer=HUM_3][&players=2] straight
// into a race, ?menu / ?standings for a screen; &mute &nointro &nohud &autopilot &seed=1 &laps=1 ...
import * as THREE from 'three';
import { TUNING } from './kart.js';
import { RACERS, TRACKS, hideResults, loadRacers, opponents, showResults } from './ui.js';
import { startFrontend, campaignRace, recordCampaignRace } from './frontend/frontend.js';
import { settings, onSetting, DIFFICULTY, speedClass } from './settings.js';
import { Seat, pads } from './input.js';
import { Sfx } from './sfx.js';
import { Music } from './music.js';
import { loadStage } from './stage.js';
import { startRace } from './session.js';
import { makeRng, newSeed } from './rng.js';
import { Online } from './net/online.js';

const params = new URLSearchParams(location.search);
const log = (line) => window.everkart?.log?.(line);   // a line in the desktop app's log file
// errors anywhere end up in the console (and so in the log file)
addEventListener('error', (e) => console.error('[error]', e.message, e.filename ? `${e.filename}:${e.lineno}` : '', e.error?.stack || ''));
addEventListener('unhandledrejection', (e) => console.error('[unhandled]', e.reason?.stack || e.reason));

// MSAA intermittently loses whole draws on ANGLE/NVIDIA even in a frozen scene (render_check.mjs).
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
const pixelRatio = () => Math.min(devicePixelRatio, 2) * settings().renderScale;   // the options' render resolution
let fitted = '';
const size = () => {
  fitted = `${innerWidth}x${innerHeight}`;
  let ratio = pixelRatio();
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight);
  // a graphics card short of memory gives a smaller picture than it was asked for, without a word:
  // drawn at the size it did give, or only a corner of the race would be on the screen
  const gl = renderer.getContext(), { domElement: c } = renderer;
  for (let k = 0; k < 4 && !gl.isContextLost() && gl.drawingBufferWidth < c.width; k++) {
    ratio *= gl.drawingBufferWidth / c.width;
    log(`[screen] the graphics card gave ${gl.drawingBufferWidth}x${gl.drawingBufferHeight} of ${c.width}x${c.height}: drawing at ${(ratio * 100).toFixed(0)}%`);
    renderer.setPixelRatio(ratio);
  }
};
size();
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;                     // (a split screen draws several times a frame: counted together)
document.body.appendChild(renderer.domElement);
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); log('[crash] the graphics context was lost'); });
renderer.domElement.addEventListener('webglcontextrestored', () => log('[crash] the graphics context is back'));

const sfx = new Sfx(!params.has('mute'));            // EverQuest's own sound effects
const music = new Music(sfx), MUSIC = 0.85;          // and its zones' tunes
onSetting((k, v) => {
  if (k === 'renderScale') size();
  if (k === 'sfxVolume') sfx.volume(0.8 * v);
  if (k === 'musicVolume') music.volume(MUSIC * v);
});

// --- what is on the screen: the front end or a race, never both -----------------------------------------
let front = null, stage = null, race = null, spec = null;

const toMenu = (screen = 'main') => {
  if (screen !== 'room') online.leave();
  endRace();
  stage?.dispose();
  stage = null;
  music.volume(MUSIC * settings().musicVolume);
  music.menu();                                      // (until a track has loaded, and its own begins)
  front = startFrontend({ renderer, screen, onRace: play, music, online });
};

// races with players on other machines: the room (net/online.js), and what happens in it
const online = new Online({ log });
online.on.load = (load) => { front?.loading(load.track); play({ track: load.track, net: { room: online.room, load } }); };
online.on.over = () => { if (race || !front) toMenu('room'); };
online.on.closed = () => { if (race || !front) toMenu('online'); };

function endRace() {
  hideResults();
  race?.dispose();
  race = null;
}

// A race from the front end (or the address): pick = { track, players: [{ racer, seat }], campaign }.
// The front end's loading screen stays up until the first frame can be drawn.
async function play(pick) {
  const t0 = performance.now(), S = settings();
  const camp = pick.campaign ? campaignRace() : null, { load, room } = pick.net ?? {};
  // over a network the host says what race it is, and who is in it: a player of this machine has a seat
  if (load) pick.players = load.field.filter((f) => !f.cpu).map((f) => ({ racer: f.racer, name: f.name, seat: f.owner === room.id ? new Seat() : null }));
  const cls = speedClass(load ? load.cls : camp ? camp.speedClass ?? 1 : S.speedClass);   // the engine class: every kart's pace
  TUNING.speedClass = cls.speed;
  const seed = load ? load.seed : params.has('seed') ? parseInt(params.get('seed'), 10) : newSeed();
  log(`[race] ${pick.track} ${cls.name} seed ${seed} ${pick.players.map((p) => `${p.racer.code}_${p.racer.armor}`).join(' + ')} ${innerWidth}x${innerHeight} ${pads().map((g) => g.id).join(', ') || 'no pad'}`);
  try {
    const rnd = makeRng(seed);
    if (stage?.name !== pick.track || stage.weatherMode !== S.weather) {
      endRace();
      stage?.dispose();
      stage = null;
      await sfx.load();
      sfx.volume(0.8 * S.sfxVolume);
      stage = await loadStage(pick.track, { params, settings: S, rnd, sfx });
      stage.weatherMode = S.weather;
      log(`[race] ${pick.track} ready in ${Math.round(performance.now() - t0)} ms${stage.weather ? `, ${stage.weather.kind} ${stage.weather.strength.toFixed(2)}` : ''}`);
    }
    const { data } = stage, info = (f) => ({ ...f, info: RACERS.find((r) => r.code === f.code) });
    // (a racer this machine has not got, or not in that armor: somebody stands in)
    const known = (f) => { const r = RACERS.find((q) => q.code === f.code) ?? RACERS[0]; return { ...f, code: r.code, armor: r.armors.some((a) => a.id === f.armor) ? f.armor : r.armors[0].id, info: r }; };
    // the field: the campaign's rivals (the same all cup), or a fresh one
    const want = data.grid.length - pick.players.length;
    let rivals = load ? load.field.filter((f) => f.cpu).map((f) => known({ ...f.racer, name: f.name })) : camp ? camp.field.map(info).filter((f) => f.info) : [];
    if (rivals.length < want && !load) rivals = [...rivals, ...opponents(pick.players.map((p) => p.racer), want - rivals.length, rnd)];
    const laps = parseInt(params.get('laps') || '0', 10) || S.laps;       // (0: the track's own)
    spec = { pick, camp, cls, seed, net: pick.net, rivals: rivals.slice(0, want), level: DIFFICULTY[load ? load.level : camp ? camp.difficulty : S.difficulty] || DIFFICULTY[1],
      players: pick.players.map((p, i) => ({ ...p, racer: (load ? known : info)(p.racer), name: p.name ? p.name : pick.players.length > 1 ? `Player ${i + 1}` : 'You' })),
      laps: data.open ? 1 : load ? load.laps : laps || data.laps || 3, showIntro: load ? load.intro : S.intro, minimap: S.minimap };
    race = await startRace(stage, spec, env);
    stage.warm(renderer, race.views[0].camera);
    music.volume(MUSIC * S.musicVolume);
    music.play(pick.track, data.music, S.musicStyle);
    front?.dispose();
    front = null;
    // the host went, or called the race off, while this machine was still loading
    if (load && (online.room !== room || !room.racing || room.race !== load.race)) toMenu(online.room === room ? 'room' : 'online');
  } catch (e) {
    console.error('[race]', e?.stack || e);
    log(`[race] ${pick.track} could not start: ${e?.stack || e}`);
    if (load) online.leave(`${pick.track} could not be loaded here`);
    endRace();
    stage?.dispose();
    stage = null;
    if (front) front.failed(pick.track); else { toMenu('main'); front.failed(pick.track); }
  }
}

// the same race again: at once, on the same stage (no flyover a second time)
async function again() {
  if (!race) return;
  endRace();
  const seed = newSeed();
  spec = { ...spec, seed, showIntro: false };
  log(`[race] ${stage.name} again, seed ${seed}`);
  race = await startRace(stage, spec, env);
}

const env = {
  renderer, sfx, music, params,
  menu: { again: () => { again(); }, menu: () => toMenu('main'), quit: () => (window.everkart?.quit ? window.everkart.quit() : window.close()) },
  // the results, and where they lead
  over(rows) {
    const { pick, camp, net } = spec;
    if (net) { showResults(rows, [['Back to the room', () => { if (net.room.isHost) net.room.over(); else toMenu('room'); }], ['Leave', () => toMenu('main')]]); return; }
    if (camp) {                                      // the campaign: points, then the standings
      recordCampaignRace(rows.map((r) => r.name));
      showResults(rows, [['Standings', () => toMenu('standings')]]);
      return;
    }
    const next = TRACKS[(TRACKS.findIndex((x) => x.id === pick.track) + 1) % TRACKS.length].id;
    showResults(rows, [['Race again', () => { again(); }],
      ['Next track', () => { endRace(); stage.dispose(); stage = null; music.stop(); front = startFrontend({ renderer, screen: 'loading', load: next, onRace: play, music, online }); play({ ...pick, track: next }); }],
      ['Main menu', () => toMenu('main')]]);
  },
};

// --- the loop. It never stops on an unexpected error: it is logged (once per message) and the game
// carries on - a frozen screen is the worst failure a game can have
const seenErrors = new Set();
let frames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  frames++;
  if (fitted !== `${innerWidth}x${innerHeight}`) size();   // (the window changed: before anything is drawn in it)
  try { (race || front)?.frame(now); } catch (e) {
    const msg = String(e?.stack || e);
    if (seenErrors.has(msg)) return;
    seenErrors.add(msg);
    console.error('[loop]', msg);
    log(`[loop] ${msg}`);
  }
}

// heartbeat into the desktop app's log file: where the game was when it stopped
if (window.everkart?.log) {
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(), fps = (frames * 1000) / (now - last);
    frames = 0; last = now;
    const k = race?.views[0].kart, m = renderer.info.memory;
    const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + 'MB' : '';
    log(`[beat] ${race ? `${stage.name} t=${race.sim.t.toFixed(1)} progress=${k.progress} lap=${k.lap} speed=${k.speed.toFixed(0)}` : front ? 'menu' : 'loading'}`
      + ` fps=${fps.toFixed(0)} heap=${mem} geometries=${m.geometries} textures=${m.textures} draw=${renderer.info.render.calls} tris=${renderer.info.render.triangles}`);
  }, 5000);
}

window.__app = { play, again, toMenu, music, online, get stage() { return stage; }, get race() { return race; }, get front() { return front; } };   // (tools)
requestAnimationFrame(loop);
loadRacers().then(() => {
  const racer = (s) => { const [code, armor] = s.split('_'); return { code, armor: parseInt(armor ?? '3', 10) }; };
  if (params.has('track')) {
    const n = Math.min(4, parseInt(params.get('players') || '1', 10)), codes = (params.get('racer') || 'HUM_3,DWM_2,ELF_2,OGM_1').split(',');
    const seats = n === 1 ? [new Seat()] : Array.from({ length: n }, (_, i) => new Seat({ pad: pads()[i]?.index ?? null, keyboard: i < 2 ? i : null }));
    play({ track: params.get('track'), players: seats.map((seat, i) => ({ seat, racer: racer(codes[i] || codes[0]) })) });
  } else toMenu(params.has('standings') ? 'standings' : params.has('menu') ? 'main' : 'title');
});

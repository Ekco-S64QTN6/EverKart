// EverKart's front end: every screen outside the race, in one style, over the 3D showroom.
//
//   title -> main menu -> Single Race:  class -> racer -> track -> race
//                      -> Split Screen: who plays -> class -> a racer each -> track -> race
//                      -> Online:       racer -> host or join -> the room -> race ... -> the room
//                      -> Campaign:     class -> cup -> racer -> race, standings, race ... -> podium
//                      -> Options:      video, audio, gameplay, controls
//                      -> Quit (the desktop app)
//
// Keyboard, mouse and controller all work everywhere. Left / right (and up / down) repeat while
// held, faster the longer they are held: hold to run through the whole racer list.
import { profileOf, statBars } from '../racers.js';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/800.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import './frontend.css';
import { Showroom } from './showroom.js';
import { RACERS, TRACKS, opponents } from '../ui.js';
import { settings, setSetting, DIFFICULTY, SPEED_CLASSES, speedClass, applyFullscreen } from '../settings.js';
import { ACTIONS, Edges, LAYOUTS, buttonName, keyBinds, keyName, padBinds, readMenuPad, rebind } from '../bindings.js';
import { Seat, activePad, capturePress, keyHeld, pads } from '../input.js';
import { makeRng, newSeed } from '../rng.js';
import { MAX_PLAYERS, PROTOCOL, shortPrints } from '../net/protocol.js';

// --- the campaign: four cups, points per race, a trophy per cup ------------------------------------
export const CUPS = [
  { id: 'antonica', name: 'Antonica Cup', sub: 'Plains, forest and desert of the old continent, and the crossing to Odus', tracks: ['northkarana', 'ecommons', 'nektulos', 'oasis', 'erudsxing'] },
  { id: 'faydwer', name: 'Faydwer Cup', sub: 'Elves, orcs and the restless dead', tracks: ['gfaydark', 'butcher', 'unrest'] },
  { id: 'planes', name: 'Planes Cup', sub: 'Through the realms of the gods', tracks: ['fearplane', 'hateplane', 'growthplane', 'mischiefplane', 'airplane'] },
  { id: 'dragons', name: 'Dragon Cup', sub: 'Vox’s and Nagafen’s lands, Velious and the dragons’ peak', tracks: ['everfrost', 'lavastorm', 'kael', 'veeshan', 'vpeak'] },
];
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const CKEY = 'ek.campaign', TKEY = 'ek.trophies';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not kept */ } };
export const loadCampaign = () => read(CKEY, null);
const trophies = () => read(TKEY, {});
// a cup's trophy is won in each class (100cc keeps the plain cup key trophies were first kept under)
const trophyKey = (cupId, cls) => ((cls ?? 1) === 1 ? cupId : `${cupId}.${speedClass(cls).name}`);

// the race the campaign is on: { track, racer, field, difficulty, cup, race, of }
export function campaignRace() {
  const c = loadCampaign();
  if (!c) return null;
  const cup = CUPS.find((x) => x.id === c.cup);
  if (!cup || c.race >= cup.tracks.length) return null;
  return { track: cup.tracks[c.race], racer: c.racer, field: c.field, difficulty: c.difficulty, speedClass: c.speedClass ?? 1, cup, race: c.race, of: cup.tracks.length };
}

// after a campaign race: order = the racers' names, first to last
export function recordCampaignRace(order) {
  const c = loadCampaign();
  if (!c) return;
  c.last = order.map((name, i) => ({ name, gained: POINTS[i] ?? 0 }));
  for (const r of c.last) c.points[r.name] = (c.points[r.name] || 0) + r.gained;
  c.race += 1;
  write(CKEY, c);
}

// --- menu sounds (EverQuest's own) -----------------------------------------------------------------
const sounds = {};
function sound(name, vol = 0.5) {
  const v = settings().sfxVolume * vol;
  if (v <= 0) return;
  const a = (sounds[name] ??= new Audio(`sfx/${name}.ogg`)).cloneNode();
  a.volume = Math.min(1, v);
  a.play().catch(() => {});
}

// --- input: actions with hold-to-repeat --------------------------------------------------------------
const PAD = { ok: 'ok', back: 'back', lb: 'lb', rb: 'rb', extra: 'extra' };
class Nav {
  constructor() {
    this.keys = new Set();
    this.hold = {};
    this.edges = new Edges();
    this.queue = [];
    this.off = new AbortController();
    const signal = this.off.signal;
    const DIR = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
    const KEY = { enter: 'ok', ' ': 'ok', escape: 'back', backspace: 'back', q: 'lb', e: 'rb', tab: 'rb', r: 'extra', y: 'extra' };
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (e.repeat) return;
      if (e.target.tagName === 'INPUT' && !['enter', 'escape', 'arrowup', 'arrowdown', 'tab'].includes(k)) return;   // (typing)
      this.keys.add(k);
      if (DIR[k]) {                            // a tap always counts (holding adds the repeats)
        this.queue.push(DIR[k]);
        this.hold[DIR[k]] = { t: 0, next: 0.34 };
        e.preventDefault();
      } else if (KEY[k]) { this.queue.push(KEY[k]); e.preventDefault(); }
    }, { signal });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()), { signal });
    addEventListener('blur', () => this.keys.clear(), { signal });
    // a button already down as a screen opens (A held from driving over the line) is not a press
    const m = readMenuPad(activePad());
    for (const name of Object.keys(PAD)) this.edges.down(name, m[name]);
  }

  dispose() { this.off.abort(); }

  // the actions this frame
  poll(dt) {
    const only = this.seat;                   // (a player's own turn to choose: only their controls count)
    if (only && only.keyboard === null) this.queue = this.queue.filter((a) => a === 'back');
    const out = this.queue.splice(0);
    const m = readMenuPad(only ? only.pad() : activePad());
    const k = (...n) => (!only || only.keyboard !== null) && n.some((x) => this.keys.has(x));
    const dirs = { left: k('arrowleft', 'a') || m.left, right: k('arrowright', 'd') || m.right, up: k('arrowup', 'w') || m.up, down: k('arrowdown', 's') || m.down };
    for (const [d, on] of Object.entries(dirs)) {
      const h = this.hold[d];
      if (!on) { delete this.hold[d]; continue; }
      if (!h) { this.hold[d] = { t: 0, next: 0.34 }; out.push(d); continue; }
      h.t += dt;
      if (h.t >= h.next) {                    // repeat, quicker the longer it is held
        out.push(d);
        h.next = h.t + Math.max(0.045, 0.14 - (h.t - 0.34) * 0.06);
      }
    }
    for (const [name, act] of Object.entries(PAD)) if (this.edges.down(name, m[name])) out.push(act);
    return out;
  }

  anyPressed() { return this.keys.size > 0 || pads().some((p) => p.buttons.some((x) => x.pressed)); }
}

// --- small builders --------------------------------------------------------------------------------
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hints = (list) => list.map(([k, label]) => `<span><kbd>${k}</kbd>${label}</span>`).join('');
const trophySvg = (color = '#f6c453', dim = false) => `<svg viewBox="0 0 64 72" aria-hidden="true" style="opacity:${dim ? 0.28 : 1}">
  <defs><linearGradient id="tg${color.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6d8"/><stop offset=".5" stop-color="${color}"/><stop offset="1" stop-color="#5a3a0a"/></linearGradient></defs>
  <path d="M14 6h36v10c0 14-8 24-18 24S14 30 14 16z" fill="url(#tg${color.slice(1)})" stroke="#2a1606" stroke-width="2"/>
  <path d="M14 10H5c0 10 5 16 12 17M50 10h9c0 10-5 16-12 17" fill="none" stroke="${color}" stroke-width="3"/>
  <rect x="28" y="40" width="8" height="12" fill="${color}" stroke="#2a1606" stroke-width="1.5"/>
  <rect x="18" y="52" width="28" height="8" rx="1" fill="${color}" stroke="#2a1606" stroke-width="1.5"/>
  <rect x="14" y="60" width="36" height="7" rx="1" fill="#3a220c" stroke="#2a1606" stroke-width="1.5"/></svg>`;
const MEDAL = { 1: ['#f6c453', 'Gold'], 2: ['#cfd6de', 'Silver'], 3: ['#c8834a', 'Bronze'] };

const genderOf = (r) => (r.npc ? 'Norrath' : r.gender === 'Male' ? '♂ Male' : '♀ Female');
const armorName = (r, id) => (r.armors.find((a) => a.id === id) || r.armors[0]).name;
const trackInfo = {};
async function trackFacts(id) {
  if (trackInfo[id]) return trackInfo[id];
  try {
    const d = await (await fetch(`tracks/${id}.json`)).json();
    let len = 0;
    for (let i = 1; i < d.path.length; i++) len += Math.hypot(d.path[i][0] - d.path[i - 1][0], d.path[i][2] - d.path[i - 1][2]);
    trackInfo[id] = { open: !!d.open, laps: d.laps || 3, length: Math.round(len), racers: d.grid?.length || 8 };
  } catch { trackInfo[id] = null; }
  return trackInfo[id];
}

// ======================================================================================================
// the front end
// ======================================================================================================
let asked = false;                                   // (a new version is looked for once a session)

// onRace(pick): run a race ({ track, players: [{ racer, seat }], campaign }); the loading screen stays
// up until dispose(). screen: the first one ('loading' with load: a track already on its way)
export function startFrontend({ renderer, onRace, music = null, online = null, screen = 'title', load = null }) {
  const S = settings();
  applyFullscreen(S.fullscreen);
  const root = h(`<div id="fe"><div class="vignette"></div></div>`);
  document.body.appendChild(root);
  const room = new Showroom(renderer);
  const nav = new Nav();
  const hintBar = h('<div class="fe-hints"></div>');
  root.appendChild(hintBar);
  let current = null, last = performance.now();

  // the racers: one entry per race (and per NPC model), each with the armor last chosen for it
  const saved = (localStorage.getItem('ek.racer') || 'HUM_3').split('_');
  const armorOf = JSON.parse(localStorage.getItem('ek.armors') || '{}');
  const racerItems = RACERS.map((r) => ({ code: r.code, info: r,
    armor: armorOf[r.code] ?? (r.armors.find((a) => a.id === 2) || r.armors[r.armors.length - 1]).id }));
  const iSaved = Math.max(0, racerItems.findIndex((x) => x.code === saved[0]));
  if (racerItems[iSaved] && racerItems[iSaved].info.armors.some((a) => a.id === +saved[1])) racerItems[iSaved].armor = +saved[1];
  let racerSel = iSaved;
  let trackSel = Math.max(0, TRACKS.findIndex((t) => t.id === localStorage.getItem('ek.track')));
  let flow = null;               // { kind: 'single' } or { kind: 'campaign', cup }; players: their seats and racers

  const screens = {};
  function go(name, arg) {
    if (current) { current.el.classList.remove('on'); current.leave?.(); }
    current = screens[name];
    current.enter?.(arg);
    hintBar.innerHTML = hints(current.hints?.() || []);
    requestAnimationFrame(() => current.el.classList.add('on'));
  }
  function add(name, el, def) {
    el.classList.add('fe-screen');
    root.insertBefore(el, hintBar);
    screens[name] = { el, ...def };
  }
  const OK = ['Enter', 'Select'], BACK = ['Esc', 'Back'];

  // --- title ---------------------------------------------------------------------------------------
  let attract = 0;
  add('title', h(`<div>
      <div class="fe-title-wrap"><div class="fe-logo">EverKart</div><div class="fe-tag">Kart racing through the zones of Norrath</div></div>
      <div class="fe-press">Press any button</div>
      <div class="fe-corner l">${esc(typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'development build')} · ${TRACKS.length} tracks · ${RACERS.length} racers</div>
      <div class="fe-corner r">Music: DJ NeoBitz’s remixes of EverQuest’s tunes<br>EverQuest is a trademark of Daybreak Game Company LLC · fan project</div>
    </div>`), {
    enter() { room.setItems(racerItems, racerSel); room.setMode('row'); attract = 0; },
    update(dt) {
      attract += dt;
      if (attract > 2.6) { attract = 0; room.select(room.sel + 1); }   // the racers turn by, one by one
    },
    action() { sound('whoosh', 0.35); go('main'); },
    hints: () => [],
  });
  screens.title.el.addEventListener('click', () => { sound('whoosh', 0.35); go('main'); });

  // --- main menu -----------------------------------------------------------------------------------
  const mainItems = [
    { id: 'race', name: 'Single Race', sub: 'Any track, any racer' },
    { id: 'versus', name: 'Split Screen', sub: 'Two to four players on this screen' },
    { id: 'online', name: 'Online', sub: 'With players on other machines' },
    { id: 'campaign', name: 'Campaign', sub: 'Four cups across Norrath: points, standings, trophies' },
    { id: 'options', name: 'Options', sub: 'Video, sound, racing and controls' },
    ...(window.everkart?.quit ? [{ id: 'quit', name: 'Quit', sub: 'Back to the real Norrath' }] : []),
  ];
  let mainSel = 0;
  const mainEl = h(`<div><div class="fe-main-logo"><div class="fe-logo">EverKart</div><div class="fe-tag">Kart racing through the zones of Norrath</div></div>
    <div class="fe-menu">${mainItems.map((m, i) => `<div class="fe-item" data-i="${i}"><b>${m.name}</b><small>${m.sub}</small></div>`).join('')}</div></div>`);
  const mainMark = () => mainEl.querySelectorAll('.fe-item').forEach((e, i) => e.classList.toggle('sel', i === mainSel));
  const mainChoose = () => {
    const id = mainItems[mainSel].id;
    sound('pickup', 0.45);
    if (id === 'race') { flow = { kind: 'single', players: [{ seat: new Seat() }] }; go('class'); }
    else if (id === 'versus') go('join');
    else if (id === 'online') { flow = { kind: 'online', players: [{ seat: new Seat() }] }; go('racer'); }
    else if (id === 'campaign') { flow = { kind: 'campaign', players: [{ seat: new Seat() }] }; go('class'); }
    else if (id === 'options') go('options');
    else if (id === 'quit') window.everkart.quit();
  };
  add('main', mainEl, {
    enter() { room.setItems(racerItems, racerSel); room.setMode('single', { side: 0.9 }); mainMark(); },
    action(a) {
      if (a === 'up' || a === 'down') { mainSel = (mainSel + (a === 'up' ? -1 : 1) + mainItems.length) % mainItems.length; mainMark(); sound('tick', 0.3); }
      else if (a === 'ok') mainChoose();
      else if (a === 'back') go('title');
    },
    hints: () => [['↑↓', 'Choose'], OK, BACK],
  });
  mainEl.querySelectorAll('.fe-item').forEach((e) => {
    e.addEventListener('mouseenter', () => { mainSel = +e.dataset.i; mainMark(); });
    e.addEventListener('click', () => { mainSel = +e.dataset.i; mainChoose(); });
  });

  // --- split screen: who plays. Every controller is a player, and each half of the keyboard ------------
  const SLOTS = 4, HALF = ['W A S D, Space, E', 'Arrows, Right Ctrl, Right Shift'];
  let joined = [];                                   // [{ pad } or { half }] in the order they joined
  const joinEdges = new Edges();
  const joinEl = h(`<div>
      <div class="fe-head"><h1>Who is racing?</h1><span class="fe-sub">Two to four players, one view each</span></div>
      <div class="fe-cups fe-join"></div>
      <div class="fe-row fe-panel"><b></b></div>
    </div>`);
  const padName = (p) => (p?.id || 'Controller').replace(/\s*\(.*$/, '').replace(/^\w{4}-\w{4}-/, '') || 'Controller';
  const joinDraw = () => {
    joinEl.querySelector('.fe-cups').innerHTML = Array.from({ length: SLOTS }, (_, i) => {
      const j = joined[i];
      const how = j ? (j.half !== undefined ? ['Keyboard', joined.filter((x) => x.half !== undefined).length > 1 ? HALF[j.half] : 'The whole keyboard'] : [padName(pads().find((p) => p.index === j.pad)), `Controller ${j.pad + 1}`]) : null;
      return `<div class="fe-cup fe-panel ${j ? 'sel' : ''}"><div class="fe-cc">${i + 1}</div><h3>${j ? `Player ${i + 1}` : 'Open'}</h3>
        <div class="sub">${how ? `${esc(how[0])}<br>${how[1]}` : 'A on a controller, Space or Enter on the keyboard'}</div></div>`;
    }).join('');
    joinEl.querySelector('.fe-row b').textContent = joined.length > 1 ? 'Everyone in? Player 1 presses again to go on' : 'Press to join';
  };
  add('join', joinEl, {
    enter() {
      room.setMode('empty');
      joined = [];
      joinEdges.was = { Space: true, Enter: true, Escape: true };   // (the press that opened this screen is not a join)
      for (const p of pads()) for (const b of ['ok', 'back']) joinEdges.was[`${p.index}${b}`] = true;
      joinDraw();
    },
    update() {
      const press = (who, ok, back) => {             // one device: joins, goes on (player 1), leaves
        const i = joined.findIndex((j) => j.pad === who.pad && j.half === who.half);
        if (ok && i < 0 && joined.length < SLOTS) { joined.push(who); sound('pickup', 0.5); joinDraw(); }
        else if (ok && i === 0 && joined.length > 1) joinDone();
        else if (back && i >= 0) { joined.splice(i, 1); sound('whoosh', 0.3); joinDraw(); }
        else if (back) { sound('whoosh', 0.3); go('main'); }
      };
      for (const p of pads()) {
        const m = readMenuPad(p), ok = joinEdges.down(`${p.index}ok`, m.ok), back = joinEdges.down(`${p.index}back`, m.back);
        if (ok || back) press({ pad: p.index }, ok, back);
      }
      const gone = joined.filter((j) => j.pad !== undefined && !pads().some((p) => p.index === j.pad));
      if (gone.length) { joined = joined.filter((j) => !gone.includes(j)); joinDraw(); }
      for (const [code, half] of [['Space', 0], ['Enter', 1]]) if (joinEdges.down(code, keyHeld(code))) press({ half }, true, false);
      if (joinEdges.down('Escape', keyHeld('Escape'))) {
        const k = joined.findLast((j) => j.half !== undefined);
        press(k || {}, false, true);
      }
    },
    action() {},
    hints: () => [['A / Space / Enter', 'Join'], ['B / Esc', 'Leave']],
  });
  const joinDone = () => {
    sound('pickup', 0.5);
    const both = joined.filter((j) => j.half !== undefined).length > 1;
    flow = { kind: 'versus', players: joined.map((j) => ({ seat: new Seat(j.half !== undefined ? { pad: null, keyboard: both ? j.half : true } : { pad: j.pad, keyboard: null }) })) };
    go('class');
  };

  // --- the engine class, chosen first as kart racers do it: 50cc, 100cc, 150cc ------------------------
  let classSel = speedClass(S.speedClass) === SPEED_CLASSES[S.speedClass] ? S.speedClass : 1;
  const classEl = h(`<div>
      <div class="fe-head"><h1>Choose your class</h1><span class="fe-sub"></span></div>
      <div class="fe-cups fe-classes"></div>
    </div>`);
  const classDraw = () => {
    classEl.querySelector('.fe-sub').textContent = flow?.kind === 'campaign' ? 'Every race of the cup at this pace; a trophy for each class' : 'Every kart in the race runs at this pace';
    classEl.querySelector('.fe-cups').innerHTML = SPEED_CLASSES.map((c, i) => `<div class="fe-cup fe-panel ${i === classSel ? 'sel' : ''}" data-i="${i}">
        <div class="fe-cc">${c.name}</div><div class="sub">${c.sub}</div>
        <div class="fe-speed">${SPEED_CLASSES.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div></div>`).join('');
    classEl.querySelectorAll('.fe-cup').forEach((e) => e.addEventListener('click', () => {
      const i = +e.dataset.i;
      if (i === classSel) classChoose(); else { classSel = i; sound('tick', 0.25); classDraw(); }
    }));
  };
  const classChoose = () => {
    sound('pickup', 0.5);
    setSetting('speedClass', classSel);
    go(flow?.kind === 'campaign' ? 'cups' : 'racer');
  };
  add('class', classEl, {
    enter() { room.setMode('empty'); classDraw(); },
    action(a) {
      if (a === 'left' || a === 'right' || a === 'up' || a === 'down') {
        const d = a === 'left' || a === 'up' ? -1 : 1;
        const j = Math.max(0, Math.min(SPEED_CLASSES.length - 1, classSel + d));
        if (j !== classSel) { classSel = j; sound('tick', 0.25); classDraw(); }
      } else if (a === 'ok') classChoose();
      else if (a === 'back') { sound('whoosh', 0.3); go(flow?.kind === 'versus' ? 'join' : 'main'); }
    },
    hints: () => [['◀ ▶', 'Class'], OK, BACK],
  });

  // --- racer select: a turning row of the real racers in their karts ---------------------------------
  const racerEl = h(`<div>
      <div class="fe-head"><h1>Choose your racer</h1><span class="fe-sub"></span><span class="fe-count"></span></div>
      <div class="fe-plate fe-panel">
        <div class="fe-arrow l">◀</div>
        <div><h2></h2><div class="who"></div><div class="kind"></div><div class="stats"></div><div class="armor"></div></div>
        <div class="fe-arrow r">▶</div>
      </div>
      <div class="fe-ribbon"></div>
    </div>`);
  const kick = (side) => { const a = racerEl.querySelector(`.fe-arrow.${side}`); a.classList.add('kick'); setTimeout(() => a.classList.remove('kick'), 120); };
  let turn = 0;                                      // whose racer is being chosen (split screen: each in turn)
  const taken = (i) => flow?.players?.slice(0, turn).some((p) => p.racer?.code === racerItems[i].code);
  const racerDraw = () => {
    const it = racerItems[racerSel], r = it.info;
    racerEl.querySelector('h2').textContent = r.race;
    racerEl.querySelector('.who').textContent = `${genderOf(r)} · ${r.npc ? 'EverQuest NPC' : 'Player race'}`;
    // how their kart drives: the archetype and its bars (by racer: the armor changes none of it)
    const P = profileOf(r.code), bars = statBars(P);
    racerEl.querySelector('.kind').innerHTML = `<b>${esc(P.name)}</b> <span>${esc(P.about)} · Drift ${Math.round(P.charge * 100)}%</span>`;
    racerEl.querySelector('.stats').innerHTML = [['Speed', bars.speed], ['Acceleration', bars.accel], ['Handling', bars.handling], ['Weight', bars.weight]]
      .map(([label, v]) => `<div class="stat"><span>${label}</span><i><b style="width:${Math.round(v * 100)}%"></b></i></div>`).join('');
    const arm = racerEl.querySelector('.armor');
    if (r.armors.length > 1) {
      arm.innerHTML = `<span>▴</span><span>${esc(armorName(r, it.armor))}</span><span class="pips">${r.armors.map((a) => `<i class="pip ${a.id === it.armor ? 'on' : ''}"></i>`).join('')}</span><span>▾</span>`;
    } else arm.innerHTML = `<span style="opacity:.6">${esc(armorName(r, it.armor))}</span>`;
    racerEl.querySelector('.fe-count').textContent = `${racerSel + 1} / ${racerItems.length}`;
    racerEl.querySelector('h1').textContent = flow?.players?.length > 1 ? `Player ${turn + 1}: choose your racer` : 'Choose your racer';
    racerEl.querySelector('.fe-sub').textContent = `${flow?.kind === 'campaign' ? `${flow.cup.name} · ` : ''}${speedClass(S.speedClass).name}`;
    // a ribbon of where you are in the list (eleven marks around the selection)
    const n = racerItems.length, marks = [];
    for (let k = -5; k <= 5; k++) marks.push(`<i class="${k === 0 ? 'on' : ''}" style="opacity:${1 - Math.abs(k) * 0.15}"></i>`);
    racerEl.querySelector('.fe-ribbon').innerHTML = n > 1 ? marks.join('') : '';
    room.select(racerSel);
  };
  const racerMove = (d) => {
    const n = racerItems.length, by = Math.sign(d);
    while (taken((racerSel + d + 2 * n) % n)) d += by;   // (past a racer another player has)
    racerSel = (racerSel + d + 2 * n) % n;
    room.select(room.sel + d);          // the row keeps turning the same way (it wraps round)
    kick(d < 0 ? 'l' : 'r');
    sound('tick', 0.25);
    racerDraw();
  };
  const armorStep = (d) => {
    const it = racerItems[racerSel], list = it.info.armors.map((a) => a.id);
    if (list.length < 2) return;
    it.armor = list[(list.indexOf(it.armor) + d + list.length) % list.length];
    armorOf[it.code] = it.armor;
    localStorage.setItem('ek.armors', JSON.stringify(armorOf));
    sound('tick', 0.3);
    racerDraw();
  };
  const racerChoose = () => {
    const it = racerItems[racerSel];
    if (turn === 0) localStorage.setItem('ek.racer', `${it.code}_${it.armor}`);
    sound('pickup', 0.5);
    flow.players[turn].racer = { code: it.code, armor: it.armor };
    if (flow.kind === 'online') {
      online.racer = flow.players[0].racer;
      online.room?.update({ racer: online.racer });
      go(online.room ? 'room' : 'online');
    } else if (flow.kind === 'campaign') startCampaign(flow.cup, flow.players[0]);
    else if (turn + 1 < flow.players.length) { turn++; racerTurn(); }
    else go('track');
  };
  const racerTurn = () => {                          // the next player's turn: their controls, a racer nobody has
    nav.seat = flow?.players?.length > 1 ? flow.players[turn].seat : null;
    while (taken(racerSel)) racerSel = (racerSel + 1) % racerItems.length;
    racerDraw();
  };
  add('racer', racerEl, {
    enter() {
      room.setItems(racerItems, racerSel);
      room.select(racerSel, true);
      room.setMode('row');
      turn = 0;
      racerTurn();
    },
    leave() { nav.seat = null; },
    action(a) {
      if (a === 'left' || a === 'right') racerMove(a === 'left' ? -1 : 1);
      else if (a === 'up' || a === 'rb') armorStep(1);
      else if (a === 'down' || a === 'lb') armorStep(-1);
      else if (a === 'extra') racerMove(1 + Math.floor(Math.random() * (racerItems.length - 1)));
      else if (a === 'ok') racerChoose();
      else if (a === 'back' && turn > 0) { sound('whoosh', 0.3); turn--; racerTurn(); }
      else if (a === 'back') { sound('whoosh', 0.3); go(flow?.kind === 'online' ? (online.room ? 'room' : 'main') : flow?.kind === 'campaign' ? 'cups' : 'class'); }
    },
    hints: () => [['◀ ▶', 'Racer (hold to run)'], ['▲ ▼', 'Armor'], ['R / Y', 'Random'], OK, BACK],
  });
  racerEl.querySelector('.fe-arrow.l').addEventListener('click', () => racerMove(-1));
  racerEl.querySelector('.fe-arrow.r').addEventListener('click', () => racerMove(1));
  racerEl.querySelector('h2').addEventListener('click', racerChoose);
  racerEl.addEventListener('wheel', (e) => racerMove(e.deltaY > 0 ? 1 : -1), { passive: true });

  // --- track select: a cover flow of the tracks ----------------------------------------------------------
  const trackEl = h(`<div>
      <div class="fe-head"><h1>Choose your track</h1><span class="fe-count"></span></div>
      <div class="fe-flow">${TRACKS.map((t, i) => `<div class="fe-card" data-i="${i}"><img src="ui/track_${t.id}.jpg" alt=""><div class="cap">${esc(t.name)}</div></div>`).join('')}</div>
      <div class="fe-detail fe-panel"><h2></h2><p></p><div class="fe-facts"></div></div>
    </div>`);
  const cards = [...trackEl.querySelectorAll('.fe-card')];
  const trackDraw = async () => {
    cards.forEach((c, i) => {
      let k = i - trackSel;
      const n = TRACKS.length;
      if (k > n / 2) k -= n;
      if (k < -n / 2) k += n;
      const a = Math.abs(k);
      c.classList.toggle('sel', k === 0);
      c.style.transform = `translateX(${k * 52}%) translateZ(${-a * 220}px) rotateY(${-Math.sign(k) * Math.min(a, 1) * 32}deg) scale(${k === 0 ? 1 : 0.86})`;
      c.style.opacity = a > 3 ? 0 : 1 - a * 0.18;
      c.style.zIndex = 50 - a;
      c.style.filter = k === 0 ? 'none' : `brightness(${0.55 - a * 0.08})`;
    });
    const t = TRACKS[trackSel];
    trackEl.querySelector('.fe-count').textContent = `${trackSel + 1} / ${TRACKS.length}`;
    trackEl.querySelector('.fe-detail h2').textContent = t.name;
    trackEl.querySelector('.fe-detail p').textContent = t.sub;
    const facts = trackEl.querySelector('.fe-facts');
    facts.innerHTML = '';
    const f = await trackFacts(t.id);
    if (TRACKS[trackSel] !== t || !f) return;
    const laps = S.laps || f.laps;
    const cup = CUPS.find((c) => c.tracks.includes(t.id));
    facts.innerHTML = [f.open ? 'Point to point' : `${laps} lap${laps === 1 ? '' : 's'}`,
      `${(f.length * (f.open ? 1 : laps)).toLocaleString()} units`, `${f.racers} racers`, cup ? cup.name : '']
      .filter(Boolean).map((x) => `<span>${x}</span>`).join('');
  };
  const trackMove = (d) => { trackSel = (trackSel + d + TRACKS.length) % TRACKS.length; sound('tick', 0.25); trackDraw(); };
  const trackChoose = () => {
    const t = TRACKS[trackSel];
    localStorage.setItem('ek.track', t.id);
    sound('pickup', 0.5);
    race(t.id, flow.players);
  };
  add('track', trackEl, {
    enter() { room.setMode('empty'); trackDraw(); },
    action(a) {
      if (a === 'left' || a === 'up') trackMove(-1);
      else if (a === 'right' || a === 'down') trackMove(1);
      else if (a === 'ok') trackChoose();
      else if (a === 'back') { sound('whoosh', 0.3); go('racer'); }
    },
    hints: () => [['◀ ▶', 'Track'], OK, BACK],
  });
  cards.forEach((c) => c.addEventListener('click', () => { const i = +c.dataset.i; if (i === trackSel) trackChoose(); else { trackSel = i; trackDraw(); } }));
  trackEl.addEventListener('wheel', (e) => trackMove(e.deltaY > 0 ? 1 : -1), { passive: true });

  // --- campaign: the cups --------------------------------------------------------------------------------
  let cupSel = 0, cupRow = 0, cupDiff = S.difficulty;
  const cupEl = h(`<div>
      <div class="fe-head"><h1>Campaign</h1><span class="fe-sub"></span></div>
      <div class="fe-cups"></div>
      <div class="fe-row fe-panel"><span>Rivals</span><span class="ar">◀</span><b></b><span class="ar">▶</span></div>
    </div>`);
  const cupDraw = () => {
    const won = trophies();
    cupEl.querySelector('.fe-sub').textContent = `${speedClass(S.speedClass).name} · race every track of a cup: points for each finish, a trophy for the cup`;
    cupEl.querySelector('.fe-cups').innerHTML = CUPS.map((c, i) => {
      const best = won[trophyKey(c.id, S.speedClass)];
      const m = MEDAL[best];
      return `<div class="fe-cup fe-panel ${i === cupSel ? 'sel' : ''}" data-i="${i}">${trophySvg(m ? m[0] : '#f6c453', !m)}
        <h3>${c.name}</h3><div class="sub">${c.sub}</div>
        <ol>${c.tracks.map((id) => `<li>${esc(TRACKS.find((t) => t.id === id)?.name || id)}</li>`).join('')}</ol>
        <div class="won" style="color:${m ? m[0] : 'var(--ek-dim)'}">${m ? `${m[1]} trophy` : `No ${speedClass(S.speedClass).name} trophy yet`}</div></div>`;
    }).join('');
    cupEl.querySelectorAll('.fe-cup').forEach((e) => e.addEventListener('click', () => {
      const i = +e.dataset.i;
      if (i === cupSel) cupChoose(); else { cupSel = i; cupRow = 0; cupDraw(); }
    }));
    cupEl.querySelector('.fe-row b').textContent = DIFFICULTY[cupDiff].name;
    cupEl.querySelector('.fe-row').classList.toggle('sel', cupRow === 1);
    cupEl.querySelector('.fe-cups').classList.toggle('dim', cupRow === 1);
  };
  const cupChoose = () => { sound('pickup', 0.5); setSetting('difficulty', cupDiff); flow = { ...flow, cup: CUPS[cupSel] }; go('racer'); };
  add('cups', cupEl, {
    enter() { room.setItems(racerItems, racerSel); room.setMode('empty'); cupDraw(); },
    action(a) {
      if (a === 'up' || a === 'down') { cupRow = a === 'down' ? 1 : 0; sound('tick', 0.25); cupDraw(); }
      else if (a === 'left' || a === 'right') {
        const d = a === 'left' ? -1 : 1;
        if (cupRow === 0) cupSel = (cupSel + d + CUPS.length) % CUPS.length;
        else cupDiff = Math.max(0, Math.min(DIFFICULTY.length - 1, cupDiff + d));
        sound('tick', 0.25);
        cupDraw();
      } else if (a === 'ok') cupChoose();
      else if (a === 'back') { sound('whoosh', 0.3); go('class'); }
    },
    hints: () => [['◀ ▶', 'Cup'], ['▼', 'Rivals'], OK, BACK],
  });

  function startCampaign(cup, player) {
    const { racer } = player;
    const field = opponents([racer], 7, makeRng(newSeed())).map((o) => ({ code: o.code, armor: o.armor, name: o.name }));
    write(CKEY, { cup: cup.id, racer, field, difficulty: cupDiff, speedClass: S.speedClass, race: 0, points: {}, last: [] });
    const r = campaignRace();
    race(r.track, [player], { campaign: true });
  }

  // --- campaign standings (after each race) and the podium ----------------------------------------------
  const standEl = h(`<div>
      <div class="fe-head"><h1>Standings</h1><span class="fe-sub"></span></div>
      <div class="fe-table fe-panel"><table></table></div>
    </div>`);
  const standRows = (c) => {
    const names = ['You', ...c.field.map((f) => f.name)];
    const infoOf = (n) => (n === 'You' ? c.racer : c.field.find((f) => f.name === n));
    return names.map((n) => ({ name: n, info: infoOf(n), total: c.points[n] || 0, gained: c.last.find((x) => x.name === n)?.gained || 0 }))
      .sort((a, b) => b.total - a.total || b.gained - a.gained);
  };
  const racerLine = (x) => { const r = RACERS.find((q) => q.code === x?.code); return r ? `${r.race}${r.npc ? '' : ' ' + (r.gender === 'Male' ? '♂' : '♀')}` : ''; };
  add('standings', standEl, {
    enter() {
      const c = loadCampaign();
      if (!c) { go('main'); return; }
      const cup = CUPS.find((x) => x.id === c.cup);
      const rows = standRows(c);
      standEl.querySelector('.fe-sub').textContent = `${cup.name} · ${speedClass(c.speedClass).name} · after race ${c.race} of ${cup.tracks.length}`;
      standEl.querySelector('table').innerHTML = rows.map((r, i) => `<tr class="${r.name === 'You' ? 'you' : ''}"><td class="p">${i + 1}</td>
        <td class="n">${esc(r.name)}</td><td class="r">${esc(racerLine(r.info))}</td><td class="g">${r.gained ? '+' + r.gained : ''}</td><td class="t">${r.total}</td></tr>`).join('');
      const lead = rows[0].info;
      const it = { code: lead.code, armor: lead.armor, info: RACERS.find((q) => q.code === lead.code) };
      room.setItems([it], 0);
      room.setMode('single', { side: 0.8 });
    },
    action(a) {
      if (a !== 'ok' && a !== 'back') return;
      sound('pickup', 0.5);
      const next = campaignRace();
      if (next) race(next.track, [{ racer: next.racer, seat: new Seat() }], { campaign: true });
      else go('podium');
    },
    hints: () => [['Enter', 'Continue']],
  });

  const podEl = h(`<div><div class="fe-podium"><h1></h1><p></p></div></div>`);
  add('podium', podEl, {
    enter() {
      const c = loadCampaign();
      if (!c) { go('main'); return; }
      const cup = CUPS.find((x) => x.id === c.cup);
      const rows = standRows(c);
      const place = rows.findIndex((r) => r.name === 'You') + 1;
      const m = MEDAL[place];
      const ccName = speedClass(c.speedClass).name, tk = trophyKey(cup.id, c.speedClass);
      podEl.querySelector('h1').textContent = m ? `${cup.name} ${ccName} · ${m[1]}` : `${cup.name} ${ccName}`;
      podEl.querySelector('p').textContent = m ? `You finish ${place === 1 ? 'first' : place === 2 ? 'second' : 'third'} with ${rows[place - 1].total} points.`
        : `You finish ${place}th with ${rows[place - 1].total} points. The podium awaits next time.`;
      if (m) { const t = trophies(); if (!t[tk] || place < t[tk]) { t[tk] = place; write(TKEY, t); } sound('ding', 0.6); }
      room.setMode('podium', { items: rows.slice(0, 3).map((r) => ({ code: r.info.code, armor: r.info.armor, info: RACERS.find((q) => q.code === r.info.code) })) });
      localStorage.removeItem(CKEY);
    },
    action(a) { if (a === 'ok' || a === 'back') { sound('whoosh', 0.3); go('main'); } },
    hints: () => [['Enter', 'Continue']],
  });

  // --- options ---------------------------------------------------------------------------------------
  const pct = (v) => `<span class="fe-bar"><i style="width:${Math.round(v * 100)}%"></i></span><span>${Math.round(v * 100)}%</span>`;
  const OPTS = {
    Video: [
      { k: 'fullscreen', name: 'Display', vals: [true, false], show: (v) => (v ? 'Fullscreen' : 'Window'), apply: applyFullscreen },
      { k: 'renderScale', name: 'Render resolution', vals: [0.5, 0.67, 0.75, 0.85, 1], show: (v) => `${Math.round(v * 100)}%`, note: 'Lower runs faster on older graphics cards' },
      { k: 'intro', name: 'Race intro', vals: [true, false], show: (v) => (v ? 'Course flyover' : 'Straight to the grid') },
      ...(window.everkart?.update ? [{ k: 'updates', name: 'New versions', vals: [true, false], show: (v) => (v ? 'Tell me' : 'Never mind'),
        note: 'When EverKart starts it looks on GitHub for a new version' }] : []),
    ],
    Audio: [
      { k: 'musicVolume', name: 'Music', vals: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], show: pct },
      { k: 'musicStyle', name: 'Soundtrack', vals: ['race', 'neobitz', 'eq'], show: (v) => ({ race: 'Race mix', neobitz: 'DJ NeoBitz', eq: 'EverQuest’s own' })[v],
        note: 'Race mix adds bass, drums and new instrumental parts to each zone’s theme. Switch to hear a preview.', apply: () => hear() },
      { k: 'sfxVolume', name: 'Sound effects', vals: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], show: pct, apply: () => sound('tick', 0.6) },
    ],
    Racing: [
      { k: 'difficulty', name: 'Rivals', vals: [0, 1, 2], show: (v) => DIFFICULTY[v].name, note: 'How fast the other racers drive, and how hard they keep up' },
      { k: 'laps', name: 'Laps', vals: [0, 1, 2, 3, 4, 5], show: (v) => (v ? `${v}` : 'The track’s own') },
      { k: 'minimap', name: 'Minimap', vals: [true, false], show: (v) => (v ? 'Shown' : 'Hidden') },
      { k: 'weather', name: 'Weather', vals: ['random', 'always', 'clear'], show: (v) => ({ random: 'Changing', always: 'Always', clear: 'Clear skies' })[v], note: 'Rain and snow where they fall in Norrath' },
    ],
    Controls: [
      { k: 'padLayout', name: 'Controller layout', vals: Object.keys(LAYOUTS), show: (v) => ({ snes: 'Classic: A drives, B casts', triggers: 'Triggers: RT drives, LT brakes' })[v],
        note: 'Classic is the 16-bit kart racer\u2019s: four buttons under the thumb, hop and drift on the shoulders', apply: () => setSetting('padBinds', {}) },
      { bind: 'left', name: 'Steer left', keysOnly: 'Left stick, D-pad' }, { bind: 'right', name: 'Steer right', keysOnly: 'Left stick, D-pad' },
      ...ACTIONS.map(([bind, name]) => ({ bind, name })),
      { name: 'Put every key and button back', act: () => { setSetting('padBinds', {}); setSetting('keyBinds', {}); }, show: () => '' },
    ],
  };
  // the soundtrack's row plays a little of it: the same tune each way
  let hush = 0;
  const hear = () => {
    if (!music) return;
    music.volume(0.85 * S.musicVolume);
    music.play('mischiefplane', 'rivervale_0.ogg', S.musicStyle);
    clearTimeout(hush);
    hush = setTimeout(() => music.menu(), 14000);
  };
  const TABS = Object.keys(OPTS);
  let tab = 0, optSel = 0;
  const optEl = h(`<div>
      <div class="fe-head"><h1>Options</h1></div>
      <div class="fe-tabs">${TABS.map((t, i) => `<div class="fe-tab" data-i="${i}">${t}</div>`).join('')}</div>
      <div class="fe-opts fe-panel"></div>
    </div>`);
  // a control's row: its keys, its buttons; a key or button pressed on it takes it over
  let catching = null;                               // the row waiting for a press, and how to give up
  const bindShow = (o) => {
    if (catching?.o === o) return '<b class="press">Press a key or a button…</b>';
    const keys = keyBinds(S.keyBinds)[o.bind].map(keyName).join('  '), pad = o.keysOnly ?? padBinds(S.padLayout, S.padBinds)[o.bind].map(buttonName).join('  ');
    return `<span class="key">${esc(keys)}</span><span class="pad">${esc(pad)}</span>`;
  };
  const bindCatch = (o) => {
    catching = { o, stop: capturePress((got) => {
      catching = null;
      if (got?.key) setSetting('keyBinds', rebind(keyBinds(S.keyBinds), o.bind, got.key));
      else if (got && !o.keysOnly) setSetting('padBinds', rebind(padBinds(S.padLayout, S.padBinds), o.bind, got.button));
      if (got) sound('pickup', 0.4);
      if (current === screens.options) optDraw();
    }) };
    optDraw();
  };
  const optDraw = () => {
    optEl.querySelectorAll('.fe-tab').forEach((e, i) => e.classList.toggle('sel', i === tab));
    const list = OPTS[TABS[tab]];
    optEl.querySelector('.fe-opts').classList.toggle('binds', TABS[tab] === 'Controls');
    optEl.querySelector('.fe-opts').innerHTML = list.map((o, i) => `<div class="fe-opt ${i === optSel ? 'sel' : ''} ${o.bind ? 'bind' : ''}" data-i="${i}"><span>${o.name}</span>
      <span class="v">${o.bind ? bindShow(o) : o.act ? '' : `<span class="ar">◀</span>${o.show(S[o.k])}<span class="ar">▶</span>`}</span>${o.note ? `<div class="note">${o.note}</div>` : ''}</div>`).join('');
    optEl.querySelectorAll('.fe-opt').forEach((e) => e.addEventListener('click', () => { optSel = +e.dataset.i; optPress(); }));
    hintBar.innerHTML = hints(current.hints());
  };
  // OK on a row: a control waits for its new key or button, anything else goes to its next value
  const optPress = () => {
    const o = OPTS[TABS[tab]][optSel];
    if (o.bind) return bindCatch(o);
    if (o.act) { o.act(); sound('pickup', 0.4); return optDraw(); }
    const i = o.vals.indexOf(S[o.k]);
    optChange(i === o.vals.length - 1 ? -i : 1);
  };
  const optChange = (d) => {
    const o = OPTS[TABS[tab]]?.[optSel];
    if (!o?.vals) return;
    const i = o.vals.findIndex((v) => v === S[o.k]);
    const j = Math.max(0, Math.min(o.vals.length - 1, (i < 0 ? 0 : i) + d));
    if (o.vals[j] === S[o.k]) return;
    setSetting(o.k, o.vals[j]);
    o.apply?.(o.vals[j]);
    if (o.k !== 'sfxVolume') sound('tick', 0.3);
    optDraw();
  };
  add('options', optEl, {
    enter() { room.setMode('empty'); tab = 0; optSel = 0; optDraw(); },
    leave() { catching?.stop(); clearTimeout(hush); music?.menu(); },
    action(a) {
      if (catching) return;                          // (the press belongs to the control waiting for it)
      const list = OPTS[TABS[tab]];
      if (a === 'lb' || a === 'rb') { tab = (tab + (a === 'lb' ? -1 : 1) + TABS.length) % TABS.length; optSel = 0; sound('tick', 0.3); optDraw(); }
      else if (a === 'up' || a === 'down') { optSel = (optSel + (a === 'up' ? -1 : 1) + list.length) % list.length; sound('tick', 0.2); optDraw(); }
      else if (a === 'left' || a === 'right') optChange(a === 'left' ? -1 : 1);
      else if (a === 'ok') optPress();
      else if (a === 'back') { sound('whoosh', 0.3); go('main'); }
    },
    hints: () => [['Q E / LB RB', 'Section'], ['↑↓', 'Option'], OPTS[TABS[tab]][optSel]?.bind ? ['Enter / A', 'Change its key or button'] : ['◀ ▶', 'Change'], BACK],
  });
  optEl.querySelectorAll('.fe-tab').forEach((e) => e.addEventListener('click', () => { tab = +e.dataset.i; optSel = 0; optDraw(); }));

  // --- races with players on other machines (net/online.js): host or join, then the room ----------------
  // a list of rows: { name, note, show, vals / step (◀ ▶), act (OK), input } - the options screen's look
  function rows(el, list) {
    let sel = 0, shown = [], drawn = null;
    const draw = () => {
      const on = shown[sel]?.id;                     // (a list that moves: the choice stays on the same one)
      shown = list().filter(Boolean);
      const there = on === undefined ? -1 : shown.findIndex((o) => o.id === on);
      sel = there >= 0 ? there : Math.max(0, Math.min(sel, shown.length - 1));
      const typing = document.activeElement?.closest?.('.fe-opt')?.dataset.id, at = document.activeElement?.selectionStart;
      const html = shown.map((o, i) => `<div class="fe-opt ${i === sel ? 'sel' : ''} ${o.off ? 'off' : ''}" data-i="${i}" data-id="${o.name}"><span>${o.name}</span><span class="v">${
        o.input ? `<input maxlength="${o.input.max}" value="${esc(o.input.value)}" placeholder="${esc(o.input.hint ?? '')}" spellcheck="false">`
          : `${o.step ? '<span class="ar">◀</span>' : ''}${o.show ?? ''}${o.step ? '<span class="ar">▶</span>' : ''}`}</span>${o.note ? `<div class="note">${o.note}</div>` : ''}</div>`).join('');
      if (html === drawn) return;                    // (the room tells its news every second or so: a click must not lose its row)
      drawn = html;
      el.innerHTML = html;
      el.querySelectorAll('.fe-opt').forEach((e) => {
        const i = +e.dataset.i, o = shown[i], field = e.querySelector('input');
        e.addEventListener('click', () => { if (sel !== i) { sel = i; mark(); } if (!field) press(); });
        field?.addEventListener('input', () => o.input.set(field.value));
        field?.addEventListener('focus', () => { sel = i; mark(); });
        if (field && typing === o.name) { field.focus(); field.setSelectionRange(at, at); }
      });
      focus();
    };
    const mark = () => el.querySelectorAll('.fe-opt').forEach((e, i) => { e.classList.toggle('sel', i === sel); if (i === sel) e.scrollIntoView({ block: 'nearest' }); });
    const focus = () => { const f = el.querySelector('.fe-opt.sel input'); if (f) f.focus(); else if (el.contains(document.activeElement)) document.activeElement.blur(); };
    const press = () => { const o = shown[sel]; if (!o || o.off) return; if (o.act) { sound('pickup', 0.4); o.act(); } else if (o.step) { sound('tick', 0.3); o.step(1); draw(); } };
    return { draw, reset() { sel = 0; shown = []; }, action(a) {
      if (a === 'up' || a === 'down') { sel = (sel + (a === 'up' ? -1 : 1) + shown.length) % shown.length; mark(); focus(); sound('tick', 0.2); }
      else if ((a === 'left' || a === 'right') && shown[sel]?.step && !shown[sel].off) { sound('tick', 0.3); shown[sel].step(a === 'left' ? -1 : 1); draw(); }
      else if (a === 'ok') press();
    } };
  }
  let said = '', busy = false, address = localStorage.getItem('ek.host') || '', reply = null;
  const say = (line) => { said = line; drawOnline(); };
  const drawOnline = () => { if (current === screens.online) { onlineRows.draw(); if (online?.lobby) roomsDraw(); onlineEl.querySelector('.fe-says').textContent = said; } else if (current === screens.room) roomDraw(); };
  const attempt = async (line, f) => {               // something that takes a moment, and may not work
    if (busy) return;
    busy = true;
    say(line);
    try { const out = await f(); busy = false; say(typeof out === 'string' ? out : ''); } catch (e) { busy = false; say(e.message); }
  };
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); } catch { throw new Error('The clipboard is not available here'); } };
  const pasted = async () => { try { return await navigator.clipboard.readText(); } catch { throw new Error('The clipboard is not available here'); } };

  // the Online screen: on the left your name, hosting, and the other ways in; on the right the public rooms
  // (lobby/), read every few seconds while the screen is up, one press to join
  const onlineEl = h(`<div class="fe-online">
      <div class="fe-head"><h1>Online</h1><span class="fe-sub">Every player built the game from their own EverQuest files; nothing of EverQuest is sent</span></div>
      <div class="fe-opts fe-panel fe-left"></div>
      <div class="fe-panel fe-public"><h2>Public rooms</h2><div class="fe-opts fe-list"></div><div class="note"></div></div>
      <div class="fe-says"></div>
    </div>`);
  let side = 0;                                      // 0: the left, 1: the public rooms
  const onlineRows = rows(onlineEl.querySelector('.fe-left'), () => [
    { name: 'Your name', input: { max: 20, value: S.name, hint: 'A racer', set: (v) => setSetting('name', v) } },
    online?.lobby && { name: 'Host a public race', show: '', note: 'It joins the list on the right: anyone can come in',
      act: () => attempt('Opening the room…', async () => { await online.host(); online.publish(true); go('room'); }) },
    { name: 'Host a private race', show: '', note: 'Friends join with an invitation, or on this network by your address',
      act: () => attempt('Opening the room…', async () => { await online.host(); go('room'); }) },
    { name: 'Join on this network', input: { max: 24, value: address, hint: 'The host’s address, then Enter', set: (v) => { address = v; } }, note: 'The host’s room shows it: 192.168.…',
      act: () => attempt('Knocking…', async () => { await online.knock(address); localStorage.setItem('ek.host', address); go('room'); }) },
    { name: 'Join with an invitation', show: '', note: 'Copy the host’s code first, then press here: your reply is copied, ready to send back to them',
      act: () => attempt('Reading the invitation…', async () => {
        reply?.stop();
        const r = (reply = await online.reply(await pasted()));
        await copy(r.code);
        r.in.then(() => { if (current === screens.online) go('room'); }, (e) => { if (reply === r) say(e.message); });
        return 'Your reply is copied: send it to the host, and wait here until they have pasted it';
      }) },
  ]);
  const pub = onlineEl.querySelector('.fe-public');
  let open = null, reading = null, mine = {}, lost = '';   // the rooms (null: not read yet); our own tracks' fingerprints
  const roomsRows = rows(pub.querySelector('.fe-opts'), () => (open ?? []).map((r) => {
    const same = Object.keys(mine).filter((t) => r.tracks[t] === mine[t]).length, all = Object.keys(mine).length;
    const no = r.protocol !== PROTOCOL ? 'Another version of EverKart' : !same ? 'No track is the same in both games' : r.players >= MAX_PLAYERS ? 'Full' : r.racing ? 'Racing now' : '';
    const track = TRACKS.find((t) => t.id === r.track)?.name;
    return { id: r.id, name: esc(r.host), show: `${track ? `${esc(track)} · ` : ''}${speedClass(r.cls).name} · ${r.players} of ${MAX_PLAYERS}`, off: !!no,
      note: no || (same < all ? `${same} of your ${all} tracks are the same there` : ''),
      act: () => attempt(`Knocking at ${r.host}’s room…`, async () => { await online.enterListed(r.id); go('room'); }) };
  }));
  const sideShow = () => {
    if (side === 1 && !open?.length) side = 0;
    onlineEl.querySelector('.fe-left').classList.toggle('idle', side !== 0);
    pub.classList.toggle('idle', side !== 1);
  };
  const roomsDraw = () => {
    roomsRows.draw();
    pub.querySelector('.note').textContent = lost || (open === null ? 'Reading the list…' : !open.length ? 'Nobody is hosting right now: host a public race, and others find it here'
      : 'Players connect straight to the host: the two of you can see each other’s internet address');
    sideShow();
  };
  const read = async () => {
    try { mine = shortPrints((await online.me()).tracks); const was = open?.length; open = await online.rooms(); if (!was) roomsRows.reset(); lost = ''; } catch (e) { lost = e.message; }
    if (current === screens.online) roomsDraw();
  };
  add('online', onlineEl, {
    enter() {
      room.setMode('empty'); said = online?.why ?? ''; onlineRows.reset(); side = 0; flow ??= { kind: 'online', players: [{ seat: new Seat() }] };
      pub.hidden = !online?.lobby;
      if (online?.lobby) { open = null; roomsRows.reset(); read(); reading = setInterval(read, 5000); }
      drawOnline();
    },
    leave() { clearInterval(reading); document.activeElement?.blur(); },
    action(a) {
      if (a === 'back') { sound('whoosh', 0.3); reply?.stop(); reply = null; go('racer'); return; }
      if ((a === 'left' || a === 'right') && online?.lobby && open?.length && side !== (a === 'right' ? 1 : 0)) {
        side = a === 'right' ? 1 : 0; document.activeElement?.blur(); sound('tick', 0.25);
        if (side === 0) onlineRows.draw(); else roomsRows.draw();
        sideShow();
        return;
      }
      (side ? roomsRows : onlineRows).action(a);
    },
    hints: () => [['↑↓', 'Choose'], ...(online?.lobby ? [['◀ ▶', 'Public rooms']] : []), OK, BACK],
  });
  pub.addEventListener('mousedown', () => { if (side !== 1 && open?.length) { side = 1; sideShow(); } });
  onlineEl.querySelector('.fe-left').addEventListener('mousedown', () => { if (side !== 0) { side = 0; sideShow(); } });

  const roomEl = h(`<div class="fe-room">
      <div class="fe-head"><h1>The room</h1><span class="fe-sub"></span></div>
      <div class="fe-opts fe-panel"></div>
      <div class="fe-table fe-panel fe-players"><table></table></div><div class="fe-says"></div>
    </div>`);
  const nth = (list, v, d) => list[(list.indexOf(v) + d + list.length) % list.length];
  const roomRows = rows(roomEl.querySelector('.fe-opts'), () => {
    const R = online.room;
    if (!R) return [];
    const { setup } = R, mine = R.mine, open = TRACKS.filter((t) => R.tracks.find((x) => x.id === t.id)?.ok).map((t) => t.id), host = R.isHost;
    const set = (k, list) => (host ? (d) => R.set({ [k]: nth(list, setup[k], d) }) : undefined);
    const closed = TRACKS.filter((t) => R.tracks.find((x) => x.id === t.id)?.ok === false).length;
    return [
      { name: 'Track', show: esc(TRACKS.find((t) => t.id === setup.track)?.name ?? (host ? 'Choose one' : 'The host chooses')), step: set('track', open),
        note: closed ? `${closed} left out: not the same in every player’s game` : '' },
      { name: 'Class', show: speedClass(setup.cls).name, step: set('cls', [0, 1, 2]) },
      { name: 'Laps', show: setup.laps || 'The track’s own', step: set('laps', [0, 1, 2, 3, 4, 5]) },
      { name: 'Computer racers', show: setup.rivals ? DIFFICULTY[setup.level].name : 'None', step: host ? (d) => { const k = nth([-1, 0, 1, 2], setup.rivals ? setup.level : -1, d); R.set(k < 0 ? { rivals: false } : { rivals: true, level: k }); } : undefined },
      { name: 'Your racer', show: esc(racerLine(mine?.racer)), act: () => go('racer') },
      host && online.lobby && { name: 'Who can join', show: online.public ? 'Everyone' : 'People you invite', step: () => online.publish(!online.public),
        note: !online.public ? '' : online.lobby.state === 'open' ? 'On the public list. Whoever joins and you can see each other’s internet address' : online.lobby.state === 'lost' ? `${esc(online.lobby.why)}. Trying again; invitations still work` : 'Going on the public list…' },
      host && { name: 'Invite', show: 'Copy a code', act: () => attempt('Making an invitation…', async () => { await copy(await online.invite()); return 'The invitation is copied: send it to a friend (one code, one friend), then paste their reply below'; }),
        note: online.addresses.length ? `On this network, friends can join at ${online.addresses.join(' or ')}` : '' },
      host && online.asked && { name: 'Their reply', show: 'Paste it', act: () => attempt('Connecting…', async () => { await online.take(await pasted()); return 'Connecting… they appear here once they are through'; }) },
      host ? { name: 'Start the race', show: '', off: !R.ready || R.players.length < 2, act: startOnline, note: R.players.length < 2 ? 'Waiting for someone to join' : !setup.track ? 'Choose a track' : R.ready ? '' : 'Waiting until everyone is ready' }
        : { name: mine?.ready ? 'Ready!' : 'Ready?', show: mine?.ready ? 'Waiting for the host' : '', act: () => R.update({ ready: !mine?.ready }) },
      // (last, and asked twice: a room open to everyone needs a way to show someone out)
      host && R.players.length > 1 && { name: 'Take a player out', show: esc(outOf(R).name), step: (d) => { const ids = R.players.slice(1).map((p) => p.id); out = { id: nth(ids, outOf(R).id, d), sure: false }; },
        act: () => { const p = outOf(R); if (out?.sure) { out = null; R.remove(p.id); say(`${p.name} is out of the room`); } else { out = { id: p.id, sure: true }; roomDraw(); } },
        note: out?.sure ? `Press again: ${esc(outOf(R).name)} leaves the room` : '' },
    ];
  });
  let out = null;                                    // the player chosen to be taken out; sure: asked once already
  const outOf = (R) => R.players.slice(1).find((p) => p.id === out?.id) ?? (out = null, R.players[1]);
  let inRoom = 0;
  const roomDraw = () => {
    const R = online.room;
    if (!R) return;
    if (R.players.length > inRoom && !busy) said = '';   // (someone came in: that is the news)
    inRoom = R.players.length;
    roomEl.querySelector('.fe-sub').textContent = R.isHost ? 'You are the host' : R.players[0] ? `${R.players[0].name} is the host` : 'Coming in…';
    roomEl.querySelector('table').innerHTML = R.players.map((p, i) => `<tr class="${p.id === R.id ? 'you' : ''}"><td class="p">${i + 1}</td><td class="n">${esc(p.name)}</td>
      <td class="r">${esc(racerLine(p.racer))}</td><td class="g">${p.id === 0 ? 'host' : p.ready ? 'ready' : ''}</td><td class="t">${p.ping ? `${p.ping} ms` : ''}</td></tr>`).join('');
    roomEl.querySelector('.fe-says').textContent = said;
    roomRows.draw();
  };
  const startOnline = async () => {
    const R = online.room, { setup } = R, f = await trackFacts(setup.track);
    if (!R.ready) return;
    const rivals = setup.rivals ? opponents(R.players.map((p) => p.racer), Math.max(0, (f?.racers ?? 8) - R.players.length), makeRng(newSeed())) : [];
    R.start({ seed: newSeed(), laps: f?.open ? 1 : setup.laps || f?.laps || 3, intro: S.intro, rivals });
  };
  add('room', roomEl, {
    enter() { room.setMode('empty'); said = ''; flow = { kind: 'online', players: [{ seat: new Seat() }] }; if (!online?.room) { setTimeout(() => go('online')); return; } roomRows.reset(); roomDraw(); },
    leave() { document.activeElement?.blur(); },
    action(a) { if (a === 'back') { sound('whoosh', 0.3); online.leave(); go('online'); } else roomRows.action(a); },
    hints: () => [['↑↓', 'Choose'], ['◀ ▶', 'Change'], OK, ['Esc', 'Leave the room']],
  });
  if (online) online.on.change = () => {
    if (current === screens.room && !online.room) go('online');
    else if (online.why && current === screens.room) { said = online.why; online.why = ''; roomDraw(); } else drawOnline();
  };

  // --- a new version (electron/update.cjs): what is new, and on Windows one button to get it -------------
  let upd = null, updSel = 0, updBusy = '';            // (Later: on to the main menu)
  const updEl = h(`<div class="fe-update"><div class="fe-panel"><h1></h1><div class="sub"></div><div class="notes"></div>
      <div class="fe-buttons"></div><div class="fe-says"></div></div></div>`);
  const updButtons = () => (upd?.install ? ['Update now', 'Later'] : ['Show me where', 'Later']);
  const updDraw = () => {
    updEl.querySelector('h1').textContent = `EverKart ${upd.version} is out`;
    updEl.querySelector('.sub').textContent = upd.install ? 'One button: it downloads, installs and builds what changed from your EverQuest files, then starts again'
      : 'Get it from the download page (on Linux: git pull, then ./install.sh)';
    updEl.querySelector('.notes').innerHTML = upd.notes.map((l) => (l.trim() ? `<p class="${l.startsWith('•') ? 'li' : ''}">${esc(l)}</p>` : '<br>')).join('');
    updEl.querySelector('.fe-buttons').innerHTML = updBusy ? '' : updButtons().map((b, i) => `<div class="fe-item ${i === updSel ? 'sel' : ''}" data-i="${i}"><b>${b}</b></div>`).join('');
    updEl.querySelectorAll('.fe-buttons .fe-item').forEach((e) => e.addEventListener('click', () => { updSel = +e.dataset.i; updChoose(); }));
    updEl.querySelector('.fe-says').textContent = updBusy;
  };
  const updChoose = async () => {
    if (updBusy) return;
    sound('pickup', 0.45);
    if (updSel === 1) { go('main'); return; }
    if (!upd.install) { window.everkart.update.page(); go('main'); return; }
    updBusy = 'Downloading…';
    updDraw();
    const r = await window.everkart.update.get((f) => { updBusy = f >= 1 ? 'Starting the Setup: EverKart will be back in a moment' : `Downloading… ${Math.round(f * 100)}%`; updDraw(); });
    if (!r.ok) { updBusy = ''; updDraw(); updEl.querySelector('.fe-says').textContent = r.why; }
  };
  add('update', updEl, {
    enter() { room.setMode('empty'); updSel = 0; updDraw(); },
    action(a) {
      if (updBusy) return;
      if (a === 'left' || a === 'right' || a === 'up' || a === 'down') { updSel = 1 - updSel; sound('tick', 0.3); updDraw(); }
      else if (a === 'ok') updChoose();
      else if (a === 'back') { sound('whoosh', 0.3); go('main'); }
    },
    hints: () => [['◀ ▶', 'Choose'], OK, ['Esc', 'Later']],
  });
  if (window.everkart?.update && S.updates && !asked) {
    asked = true;
    window.everkart.update.check().then((u) => {
      if (!u || root.isConnected === false || (current !== screens.title && current !== screens.main)) return;
      upd = u;
      go('update');
    }).catch(() => {});
  }

  // --- loading, then the race -------------------------------------------------------------------------
  const TIPS = [
    'Follow close behind a kart to fill the draft meter. Pull alongside as the boost kicks in.',
    'Steer out while drifting to hold a wider curve.',
    'Hold drift through a long bend: blue sparks are a small turbo, orange a big one.',
    'Steering into a drift charges it faster.',
    'A spell gem gives you an EverQuest spell: Spirit of Wolf, Flame Bolt, Snare, Gate and more.',
    'Off the road you lose speed. A turbo carries you over the rough.',
    `Stuck? ${keyName(keyBinds(S.keyBinds).rescue[0])} (${buttonName(padBinds(S.padLayout, S.padBinds).rescue[0])} on a controller) puts you back on the track.`,
    'In Veeshan’s Peak, Hoshkar breathes fire on karts that come too close to his island.',
  ];
  const loadEl = h(`<div><div class="fe-load"><div class="in"><h1></h1><p></p><div class="tip"></div></div><div class="fe-spin"></div></div></div>`);
  add('loading', loadEl, {
    enter({ track, sub } = { track: load, sub: 'Single race' }) {
      room.setMode('empty');
      loadEl.querySelector('.fe-load').style.backgroundImage = `url(ui/track_${track}.jpg)`;
      loadEl.querySelector('h1').textContent = TRACKS.find((t) => t.id === track)?.name || track;
      loadEl.querySelector('p').textContent = sub;
      loadEl.querySelector('.tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
    },
    action() {},
    hints: () => [],
  });

  function race(track, players, opts = {}) {
    const c = opts.campaign ? campaignRace() : null;
    go('loading', { track, sub: c ? `${c.cup.name} · race ${c.race + 1} of ${c.of}` : players.length > 1 ? `${players.length} players` : 'Single race' });
    setTimeout(() => onRace({ track, players, ...opts }), 60);   // let the loading screen draw before the zone loads
  }
  // a race could not start: back here, and say so
  function failed(track) {
    go('main');
    const note = h(`<div class="fe-note fe-panel">${esc(TRACKS.find((t) => t.id === track)?.name || track)} could not be loaded. Build the game's data again (the installer does it) and try once more.</div>`);
    root.appendChild(note);
    setTimeout(() => note.remove(), 9000);
  }
  function dispose() {                               // the race is on the screen
    current?.leave?.();
    if (online) online.on.change = null;
    nav.dispose();
    root.remove();
    room.dispose();
  }

  // --- a frame (main.js's loop) ---------------------------------------------------------------------------
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const acts = nav.poll(dt);
    if (current === screens.title && acts.length === 0 && nav.anyPressed()) acts.push('ok');
    for (const a of acts) current.action(a);
    current.update?.(dt);
    room.update(dt);
    room.render();
  }
  go(screen);
  return { go, frame, dispose, failed, loading: (track) => go('loading', { track, sub: 'Online race' }) };
}

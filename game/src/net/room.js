// A room of players about to race each other, and the race's line to all of them. The host's machine
// holds the room: every guest is connected to it alone, and what one says the host checks and passes
// on. Nothing here knows about the screen or about WebRTC (link.js): it talks through links.
//
//   room.players  [{ id, name, racer: { code, armor }, ready, ping }], the host first (id 0)
//   room.setup    { track, cls, laps, level, rivals } - the host's choices
//   room.tracks   [{ id, ok }] - ok: the same in every player's game (protocol.js refusal)
//   room.on       change() load(race) go(at) event(from, m) states(from, s, raw) left(id) over() closed(why)
import { MAX_PLAYERS, PROTOCOL, cleanText, decode, decodeStates, encode, refusal, sharedTracks } from './protocol.js';

const HELLO = 10, RATE = { event: 120, state: 90 };  // seconds to say who you are; messages a second from one player
const EVENT_OF_RACE = new Set(['take', 'cast', 'hit', 'finish']);

class Room {
  constructor({ name, racer, version, tracks, now = () => performance.now() }) {
    Object.assign(this, { now, on: {}, tracks: [], race: 0, racing: false, closed: false });
    this.me = { protocol: PROTOCOL, version, name: cleanText(name, 20) || 'A racer', racer, tracks };
    this.players = [];
    this.setup = { track: null, cls: 1, laps: 0, level: 1, rivals: true };
  }
  say(what, ...args) { this.on[what]?.(...args); }
  get mine() { return this.players.find((p) => p.id === this.id); }
}

export class Host extends Room {
  constructor(opts) {
    super(opts);
    this.id = 0;
    this.isHost = true;
    this.barred = new Set();                         // who was shown out (as the public list names them), and stays out
    this.guests = new Map();                         // id -> { link, hello, loaded, used: how much it sent this second }
    this.players = [{ id: 0, name: this.me.name, racer: this.me.racer, ready: true, ping: 0 }];
    this.tell();
  }

  clock() { return this.now(); }

  // a link that has just opened: a guest, once it has said hello
  add(link) {
    let id = 1;
    while (this.guests.has(id)) id++;
    const g = { id, link, hello: null, loaded: -1, since: this.now(), used: { t: 0, event: 0, state: 0 } };
    this.guests.set(id, g);
    link.on.event = (raw) => this.heard(g, raw);
    link.on.state = (raw) => this.states(g, raw);
    link.on.close = (why) => this.left(g, why);
    return id;
  }

  // more than a game ever sends: the rest of this second is not listened to
  allowed(g, kind) {
    const s = Math.floor(this.now() / 1000);
    if (g.used.t !== s) g.used = { t: s, event: 0, state: 0 };
    return ++g.used[kind] <= RATE[kind];
  }

  heard(g, raw) {
    if (!this.allowed(g, 'event')) return;
    const m = decode(raw);
    if (!m) return;
    if (!g.hello) {
      if (m.what !== 'hello') return;
      const why = this.players.length >= MAX_PLAYERS ? 'The room is full' : refusal(this.me, m);
      if (why) { g.link.send(encode('refuse', { why })); this.guests.delete(g.id); setTimeout(() => g.link.close(why), 400); return; }
      g.hello = m;
      g.link.send(encode('welcome', { id: g.id, version: this.me.version }));
      this.players.push({ id: g.id, name: this.unique(m.name), racer: m.racer, ready: false, ping: null });
      this.tell();
    } else if (m.what === 'ping') {
      g.link.send(encode('pong', { t: m.t, host: this.clock() }));
      if (m.rtt !== null) this.players.find((p) => p.id === g.id).ping = Math.round(m.rtt);
    } else if (m.what === 'me') {
      const p = this.players.find((q) => q.id === g.id);
      Object.assign(p, { name: this.unique(m.name, g.id), racer: m.racer, ready: m.ready });
      this.tell();
    } else if (m.what === 'loaded') { if (m.race === this.race) { g.loaded = m.race; this.waiting(); } }
    else if (m.what === 'bye') g.link.close(m.why);
    else if (EVENT_OF_RACE.has(m.what) && this.racing && m.race === this.race) this.say('event', g.id, m);
  }

  states(g, raw) {
    if (!this.racing || !g.hello || !this.allowed(g, 'state')) return;
    const s = decodeStates(raw);
    if (!s || s.race !== (this.race & 255) || !s.karts.every((k) => this.field[k.kart]?.owner === g.id)) return;   // (only its own karts)
    this.say('states', g.id, s);
    for (const o of this.guests.values()) if (o !== g && o.loaded === this.race) o.link.fast(raw);
  }

  unique(name, but = -1) {                           // two players of one name: told apart
    const taken = (n) => this.players.some((p) => p.id !== but && p.name === n);
    const base = name || 'A racer';
    let out = base;
    for (let k = 2; taken(out); k++) out = `${base.slice(0, 17)} ${k}`;
    return out;
  }

  left(g, why) {
    if (!this.guests.delete(g.id)) return;
    this.players = this.players.filter((p) => p.id !== g.id);
    if (this.racing) for (const f of this.field) if (f.owner === g.id) f.owner = 0;
    if (g.hello) { this.say('left', g.id, why); this.tell(); this.waiting(); }
  }

  // the host shows a player out of the room
  remove(id) {
    const g = this.guests.get(id), why = 'The host took you out of the room';
    if (!g) return;
    if (g.link.who) this.barred.add(g.link.who);
    g.link.send(encode('bye', { why }));
    this.left(g, why);
    setTimeout(() => g.link.close(why), 400);
  }

  // the room as it is now, to everyone
  tell() {
    const all = [this.me.tracks, ...[...this.guests.values()].filter((g) => g.hello).map((g) => g.hello.tracks)], ok = new Set(sharedTracks(all));
    this.tracks = Object.keys(this.me.tracks).map((id) => ({ id, ok: ok.has(id) }));
    if (this.setup.track && !ok.has(this.setup.track)) this.setup.track = null;
    this.send('room', { players: this.players, ...this.setup, tracks: this.tracks });
    this.say('change');
  }
  set(part) { Object.assign(this.setup, part); this.tell(); }
  update({ racer, name }) { Object.assign(this.players[0], racer && { racer }, name && { name: cleanText(name, 20) }); this.tell(); }

  get ready() { return !this.racing && !!this.setup.track && this.players.every((p) => p.ready && p.racer); }

  // the race: field = the karts from the back of the grid: the players, then the rivals the host drives
  start({ seed, laps, rivals, intro }) {
    this.race++;
    this.racing = true;
    this.went = false;
    this.field = [...this.players.map((p) => ({ owner: p.id, cpu: false, name: p.name, racer: p.racer })),
      ...rivals.map((r) => ({ owner: 0, cpu: true, name: r.name, racer: { code: r.code, armor: r.armor } }))].slice(0, 8);
    this.by = this.now() + 90000;                    // who has not loaded by then is left behind
    const load = { race: this.race, track: this.setup.track, seed, cls: this.setup.cls, laps, level: this.setup.level, intro, field: this.field };
    this.send('load', load);
    this.say('load', load);
  }
  // this machine is ready; wait: seconds from GO's announcement to GO (the flyover and the countdown)
  loaded(race, wait) { if (race === this.race) { this.wait = wait; this.mineLoaded = race; this.waiting(); } }
  waiting() {
    if (!this.racing || this.went || this.mineLoaded !== this.race) return;
    if ([...this.guests.values()].some((g) => g.hello && this.field.some((f) => f.owner === g.id) && g.loaded !== this.race) && this.now() < this.by) return;
    this.went = true;
    const at = this.clock() + this.wait * 1000;
    this.send('go', { race: this.race, at });
    this.say('go', at);
  }
  over() { if (!this.racing) return; this.racing = false; for (const p of this.players) if (p.id) p.ready = false; this.send('over', { race: this.race }); this.say('over'); this.tell(); }

  // now and then (a second or so): who never said hello, who is not loading
  tick() {
    for (const g of this.guests.values()) if (!g.hello && this.now() - g.since > HELLO * 1000) g.link.close('No hello');
    this.waiting();
    if (!this.racing) this.tell();                   // (the pings move)
  }

  send(what, data, but = null) { const t = encode(what, data); for (const g of this.guests.values()) if (g.hello && g.id !== but) g.link.send(t); }
  fast(buf) { for (const g of this.guests.values()) if (g.loaded === this.race) g.link.fast(buf); }
  close(why = 'The host closed the room') { if (this.closed) return; this.closed = true; this.send('bye', { why }); const all = [...this.guests.values()]; setTimeout(() => all.forEach((g) => g.link.close(why)), 300); }
}

export class Guest extends Room {
  constructor(opts) {
    super(opts);
    this.id = null;
    this.isHost = false;
    this.offsets = [];                               // [{ rtt, offset }]: the host's clock against this one's
    this.asked = 0;
  }

  join(link) {
    this.link = link;
    link.on.event = (raw) => this.heard(raw);
    link.on.state = (raw) => { const s = this.racing ? decodeStates(raw) : null; if (s && s.race === (this.race & 255)) this.say('states', 0, s); };
    link.on.close = (why) => { if (this.closed) return; this.closed = true; this.say('closed', this.why ?? why); };
    link.send(encode('hello', this.me));
  }

  // the host's clock, now: from the quickest of the last answers (the least of it was waiting)
  get best() { return this.offsets.reduce((a, b) => (b.rtt < a.rtt ? b : a), { rtt: Infinity, offset: 0 }); }
  clock() { return this.now() + this.best.offset; }

  heard(raw) {
    const m = decode(raw);
    if (!m) return;
    if (m.what === 'refuse') { this.why = m.why; this.link.close(m.why); }
    else if (m.what === 'bye') { this.why = m.why; this.link.close(m.why); }
    else if (m.what === 'welcome') { this.id = m.id; this.ping(); }
    else if (m.what === 'pong') {
      const t = this.now(), rtt = t - m.t;
      if (rtt < 0 || rtt > 5000) return;
      this.offsets.push({ rtt, offset: m.host + rtt / 2 - t });
      if (this.offsets.length > 12) this.offsets.shift();
      if (this.offsets.length < 5) this.ping();      // (a few at once to begin with)
    } else if (m.what === 'room') {
      const { players, tracks, track, cls, laps, level, rivals } = m;
      Object.assign(this, { players, tracks, setup: { track, cls, laps, level, rivals } });
      this.say('change');
    } else if (m.what === 'load') {
      if (!m.field.some((f) => f.owner === this.id)) return;
      Object.assign(this, { race: m.race, racing: true, field: m.field });
      this.say('load', m);
    } else if (m.what === 'go') { if (m.race === this.race) this.say('go', m.at); }
    else if (m.what === 'over') { if (m.race === this.race) { this.racing = false; this.say('over'); } }
    else if (this.racing && m.race === this.race) this.say('event', 0, m);
  }

  ping() { this.link.send(encode('ping', { t: this.now(), rtt: this.offsets.length ? this.best.rtt : null })); }
  tick() { if (this.id !== null) this.ping(); }
  update({ racer = this.mine?.racer ?? this.me.racer, name = this.mine?.name ?? this.me.name, ready = this.mine?.ready ?? false }) { this.link.send(encode('me', { name, racer, ready })); }
  loaded(race) { this.link.send(encode('loaded', { race })); }
  send(what, data) { this.link.send(encode(what, data)); }
  fast(buf) { this.link.fast(buf); }
  close(why = 'The player left') { if (this.closed) return; this.closed = true; this.link?.send(encode('bye', { why })); const l = this.link; setTimeout(() => l?.close(why), 300); }
}

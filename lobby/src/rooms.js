// The public list of open races, and the knock at a room's door: everything the meeting point does,
// without a word of Cloudflare's (index.js has that), so it is tested like the rest of the game.
//
// A host keeps one connection (a WebSocket) open and says on it what its room looks like. A guest reads
// the list and knocks at one: its connection code goes to the host, the host's reply comes back, and
// from then on the two machines talk directly. Nothing is written down: a room is its host's open
// connection, and is gone with it. `ctx` gives the connections back after the object has slept.
import { LISTED, MAX_PLAYERS, checked } from '../../game/src/net/protocol.js';

const ROOMS = 200, SHOWN = 60;                       // rooms in all; in one answer
const EACH = { rooms: 3, knocks: 12, words: 40 };    // one address: open rooms, knocks a minute; one host: messages a minute
const WAITING = 8, REPLY = 9000;                     // knocks at one door at once; ms a host has to answer
const SILENT = 75000;                                // ms without a sign of life (the game says "ping" every 25 s)

const random = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

// who knocks, as this one host may know it: the same guest is the same word at its door, and means
// nothing at any other (so a player who was shown out cannot walk straight back in)
async function nameless(key, address) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key} ${address}`));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// an address as the limits count it: one household. IPv6 gives each home a whole block (its first half)
export function household(ip) {
  const a = String(ip || 'unknown').toLowerCase();
  if (!a.includes(':')) return a;
  const [head, tail] = a.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  return (tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]).slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

export class Rooms {
  constructor(ctx, { now = () => Date.now(), reply = REPLY } = {}) {
    Object.assign(this, { ctx, now, reply, asked: 0, waiting: new Map(), used: new Map() });
  }

  // more than a game ever asks for, in this minute
  often(key, most) {
    const m = Math.floor(this.now() / 60000);
    if (this.minute !== m) { this.minute = m; this.used.clear(); }
    const n = (this.used.get(key) || 0) + 1;
    this.used.set(key, n);
    return n > most;
  }

  // the hosts here now: [socket, what it is]; one that has gone silent is let go
  hosts() {
    return this.ctx.getWebSockets().map((ws) => [ws, ws.deserializeAttachment()]).filter(([ws, me]) => {
      if (!me) return false;
      if (this.now() - Math.max(me.heard, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0) < SILENT) return true;
      try { ws.close(1001, 'silent'); } catch { /* gone already */ }
      return false;
    });
  }

  list() {
    const all = this.hosts().filter(([, me]) => me.room).map(([, { id, since, room }]) => ({ id, age: Math.round((this.now() - since) / 1000), ...room }));
    const free = (r) => !r.racing && r.players < MAX_PLAYERS;
    return all.sort((a, b) => free(b) - free(a) || a.age - b.age).slice(0, SHOWN);
  }

  // may a host at this address open another room? -> null, or why not
  refuse(address) {
    if (this.ctx.getWebSockets(household(address)).length >= EACH.rooms) return 'Too many rooms are open from your address';
    return this.ctx.getWebSockets().length >= ROOMS ? 'The list is full: try again later, or invite friends with a code' : null;
  }

  // a host's connection (accepted with its household as its tag). key: the room's own secret, made by its
  // host: a guest has the same name at its door when the host has had to connect again
  opened(ws, key) {
    const t = this.now(), me = { id: random(6), key, since: t, heard: t, room: null };
    ws.serializeAttachment(me);
    ws.send(JSON.stringify({ what: 'open', id: me.id }));
  }

  // what a host says: how its room is now, or its reply to a knock
  heard(ws, raw) {
    const me = ws.deserializeAttachment();
    if (!me || this.often(`host ${me.id}`, EACH.words)) { ws.close(1008, 'too much'); return; }
    const m = checked(LISTED, raw);
    if (m?.what === 'room') { const { what, ...room } = m; ws.serializeAttachment({ ...me, heard: this.now(), room }); }
    else if (m?.what === 'answer') { const w = this.waiting.get(m.n); if (w?.ws === ws) w.done({ code: m.code, why: m.code ? null : m.why || 'The host did not let you in' }); }
  }

  gone(ws) { for (const w of [...this.waiting.values()]) if (w.ws === ws) w.done({ code: null, why: 'The room has just closed' }); }

  // a guest knocks: its code to the host, the host's reply back -> { code, why }
  async knock(id, address, code) {
    const no = (why) => ({ code: null, why });
    if (this.often(`knock ${household(address)}`, EACH.knocks)) return no('Too many tries: wait a minute');
    if (!LISTED.knock({ n: 0, who: 'x', code })) return no('That is not an EverKart code');
    const key = this.hosts().find(([, h]) => h.id === id)?.[1].key, who = key && await nameless(key, household(address));
    const [ws, me] = this.hosts().find(([, h]) => h.id === id && h.room) ?? [];   // (as it is after that moment)
    if (!ws) return no('The room has just closed');
    if (me.room.racing) return no('They are racing now: try again when they are back');
    if (me.room.players >= MAX_PLAYERS) return no('The room is full');
    if ([...this.waiting.values()].filter((w) => w.ws === ws).length >= WAITING) return no('Many are at the door: try again in a moment');
    const n = (this.asked = (this.asked + 1) % 1e6);
    return new Promise((ok) => {
      const done = (out) => { clearTimeout(late); this.waiting.delete(n); ok(out); };
      const late = setTimeout(() => done(no('The host did not answer')), this.reply);
      this.waiting.set(n, { ws, done });
      try { ws.send(JSON.stringify({ what: 'knock', n, who, code })); } catch { done(no('The room has just closed')); }
    });
  }
}

// The game's side of the public room list (lobby/): reading it and knocking at a room, or keeping this
// machine's own room on it. It passes one code each way; the race itself never goes near it.
import { LISTED, checked } from './protocol.js';

const PING = 25000, SLOW = 12000, AGAIN = [2000, 5000, 15000, 30000];   // ms: a sign of life; patience with an answer; before trying again
const AWAY = 'The public list cannot be reached';

export class Lobby {
  constructor(base, { log = () => {} } = {}) { Object.assign(this, { base: base.replace(/\/+$/, ''), log, ws: null, state: 'off', why: '' }); }

  async ask(path, opts = {}) {
    let r;
    try { r = await fetch(this.base + path, { ...opts, signal: AbortSignal.timeout(SLOW) }); } catch { throw new Error(AWAY); }
    const out = await r.json().catch(() => null);
    if (!r.ok || !out) throw new Error(AWAY);
    return out;
  }

  // the open rooms, each checked like anything else another machine says
  async rooms() {
    const { rooms } = await this.ask('/rooms');
    return (Array.isArray(rooms) ? rooms : []).flatMap((r) => {
      const room = LISTED.room(r);
      return room && /^[0-9a-f]{12}$/.test(r.id) ? [{ id: r.id, ...room }] : [];
    });
  }

  // our code to a room's host -> the host's reply
  async knock(id, code) {
    const a = await this.ask(`/rooms/${id}`, { method: 'POST', body: code });
    if (typeof a.code !== 'string') throw new Error(LISTED.answer({ n: 0, code: null, why: a.why })?.why || 'The host did not answer');
    return a.code;
  }

  // keep a room on the list until close(). room: it as it is now (protocol.js LISTED.room);
  // knocked(code, who) -> our reply's code, or it throws why not; changed() the list's state moved
  open(room, { knocked, changed = () => {} }) {
    this.close();
    const key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');   // (who a guest is at our door hangs on it: the same one for as long as the room is open)
    Object.assign(this, { room, knocked, changed, key, tries: 0 });
    this.connect();
  }

  turn(state, why = '') { if (this.state === state && this.why === why) return; Object.assign(this, { state, why }); this.changed?.(); }

  connect() {
    const ws = (this.ws = new WebSocket(`${this.base.replace(/^http/, 'ws')}/host?key=${this.key}`)), mine = () => this.ws === ws;
    if (this.state !== 'lost') this.turn('opening');
    ws.onmessage = async (e) => {
      if (!mine() || e.data === 'pong') return;
      const m = checked(LISTED, e.data);
      if (m?.what === 'open') { this.tries = 0; this.id = m.id; this.said = null; this.tell(); this.turn('open'); this.log('[net] the room is on the public list'); }
      else if (m?.what === 'knock') {
        const a = await this.knocked(m.code, m.who).then((code) => ({ code, why: null }), (x) => ({ code: null, why: x.message.slice(0, 160) }));
        if (mine()) ws.send(JSON.stringify({ what: 'answer', n: m.n, ...a }));
      }
    };
    ws.onclose = (e) => {
      if (!mine()) return;
      clearInterval(this.beat);
      this.turn('lost', e.code === 4000 && e.reason ? e.reason : AWAY);
      this.next = setTimeout(() => this.connect(), AGAIN[Math.min(this.tries++, AGAIN.length - 1)]);
    };
    clearInterval(this.beat);
    this.beat = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, PING);
  }

  // the room as it is now (only what has changed is sent, once a second at most)
  update(room) { this.room = room; if (this.state === 'open' && !this.due) this.due = setTimeout(() => { this.due = null; this.tell(); }, this.said ? 1000 : 0); }
  tell() {
    const text = JSON.stringify({ what: 'room', ...this.room });
    if (text === this.said || this.ws?.readyState !== 1) return;
    this.said = text;
    this.ws.send(text);
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    clearInterval(this.beat); clearTimeout(this.next); clearTimeout(this.due);
    this.due = null;
    ws?.close();
    Object.assign(this, { state: 'off', why: '' });
  }
}

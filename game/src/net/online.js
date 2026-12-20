// This machine's part in races with players on other machines: hosting a room or joining one, and the
// ways two machines find each other. The first two need no server of ours:
//   - on one network: the host's app answers at its own address (electron/lan.cjs), a guest types it;
//   - anywhere: an invitation and its reply, two codes passed on by any chat. Over the internet a free
//     public service (STUN) tells each machine its own address from outside; nothing of the game goes
//     through it. Behind two strict routers no way through may exist: the game says so;
//   - the public list (lobby/), if this build has one: a host may put its room on it, and anyone can
//     knock there. It hands over the same two codes.
import { MAX_PLAYERS, PROTOCOL, shortPrints } from './protocol.js';
import { LOBBY } from './address.js';
import { Lobby } from './lobby.js';
import { Guest, Host } from './room.js';
import { Peer } from './link.js';
import { settings } from '../settings.js';

const STUN = ['stun:stun.cloudflare.com:3478'];
const DOOR = 8;                                      // guests on their way in at once
const VERSION = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev';

export class Online {
  // on: change() the room moved; load(race), over(), closed(why) for main.js
  constructor({ log = () => {} } = {}) {
    Object.assign(this, { log, room: null, on: {}, why: '', prints: null, racer: null, addresses: [], coming: new Set() });
    const list = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('lobby')) || LOBBY;   // (?lobby=: a list on this machine, for trying it)
    this.lobby = list ? new Lobby(list, { log }) : null;
    // a guest at this machine's door, on the local network
    window.everkart?.lan?.onKnock((code) => this.admit(code).catch((e) => { this.log(`[net] a knock was refused: ${e.message}`); return null; }));
  }

  // a guest's code -> our reply's; throws, in words for the guest, when it stays outside.
  // who: the guest's name at the public list; one from the local network is not asked
  async admit(code, { who = null } = {}) {
    const room = this.room;
    if (!room?.isHost) throw new Error('The room has just closed');
    if (who && room.barred.has(who)) throw new Error('The host does not want you back in this room');
    if (who && room.racing) throw new Error('They are racing now: try again when they are back');
    if (room.players.length >= MAX_PLAYERS) throw new Error('The room is full');
    if (this.coming.size >= DOOR) throw new Error('Many are at the door: try again in a moment');
    const peer = new Peer(who ? { stun: STUN } : {});
    peer.who = who;
    this.coming.add(peer);
    peer.on.open = () => { this.coming.delete(peer); if (this.room === room) room.add(peer); else peer.close('The room has just closed'); };
    peer.on.close = () => this.coming.delete(peer);
    return peer.answer(code).catch((e) => { peer.close(); throw e; });
  }

  async me() {                                       // what the other machines are told about this one
    try { this.prints ??= await (await fetch('prints.json')).json(); } catch { throw new Error('This copy has no track fingerprints: build the game again'); }
    return { name: settings().name || 'A racer', racer: this.racer, version: VERSION, tracks: this.prints };
  }

  opened(room) {
    this.leave();
    this.why = '';
    this.room = room;
    room.on.change = () => { this.relist(); this.on.change?.(); };
    room.on.load = (load) => { this.relist(); this.on.load?.(load); };
    room.on.over = () => { this.relist(); this.on.over?.(); };
    room.on.closed = (why) => { this.log(`[net] ${why}`); if (this.room !== room) return; this.room = null; clearInterval(this.beat); this.why = why; this.on.closed?.(why); this.on.change?.(); };
    this.beat = setInterval(() => room.tick(), 1500);
  }

  async host() {
    const room = new Host(await this.me());
    this.opened(room);
    this.addresses = (await window.everkart?.lan?.open()) ?? [];
    this.log(`[net] hosting (protocol ${PROTOCOL}) at ${this.addresses.length} address(es) of this network`);
    return room;
  }

  // a guest's link: the room exists once the host has said welcome
  async enter(peer) {
    const up = new Promise((ok, no) => { peer.on.open = ok; peer.on.close = (why) => no(new Error(why)); });
    const [me] = await Promise.all([this.me(), up]), room = new Guest(me);   // (it may open while our own facts are read)
    this.opened(room);
    room.join(peer);
  }

  // join at an address of this network
  async knock(address) {
    if (!window.everkart?.lan) throw new Error('Only the desktop app can join by address: use an invitation');
    const peer = new Peer(), code = await window.everkart.lan.knock(address, await peer.offer());
    if (!code) { peer.close(); throw new Error('Nobody is hosting at that address (or the host’s firewall is in the way)'); }
    await peer.accept(code);
    return this.enter(peer);
  }

  // the public list: who hosts now; a guest knocks at one of them; the host's room on it, or off it
  rooms() { return this.lobby.rooms(); }
  async enterListed(id) {
    const peer = new Peer({ stun: STUN });
    try { await peer.accept(await this.lobby.knock(id, await peer.offer())); } catch (e) { peer.close(); throw e; }
    return this.enter(peer);
  }
  get public() { return !!this.lobby && this.lobby.state !== 'off'; }
  publish(on) {
    if (on && this.room?.isHost) this.lobby.open(this.listing(), { knocked: (code, who) => this.admit(code, { who }), changed: () => this.on.change?.() });
    else this.lobby?.close();
    this.on.change?.();
  }
  listing() {                                        // what the list shows of this room
    const { me, players, setup, racing } = this.room;
    return { protocol: PROTOCOL, version: me.version, host: players[0].name, track: setup.track, cls: setup.cls, players: players.length, racing, tracks: shortPrints(me.tracks) };
  }
  relist() { if (this.public && this.room?.isHost) this.lobby.update(this.listing()); }

  // anywhere: the host's invitation -> the guest's reply -> the host takes it
  async invite() {
    this.asked?.close();
    const peer = (this.asked = new Peer({ stun: STUN })), room = this.room;
    peer.on.open = () => { if (this.asked === peer) this.asked = null; room.add(peer); };
    peer.on.close = (why) => { this.why = why; this.on.change?.(); };
    return peer.offer();
  }
  async take(reply) { if (!this.asked) throw new Error('Copy an invitation first'); await this.asked.accept(reply); }
  async reply(invitation) {                          // -> { code, in: settles when the host has let us in }
    const peer = new Peer({ stun: STUN }), code = await peer.answer(invitation, { patient: true });
    return { code, in: this.enter(peer), stop: () => peer.close('Given up') };
  }

  leave(why) {
    clearInterval(this.beat);
    this.asked?.close();
    this.asked = null;
    window.everkart?.lan?.close();
    this.lobby?.close();
    for (const p of [...this.coming]) p.close();
    const r = this.room;
    this.room = null;
    if (r) r.on = {};
    r?.close(why);
  }
}

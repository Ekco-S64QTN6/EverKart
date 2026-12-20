// One player's connection to another, straight from machine to machine (WebRTC, built into the app):
// `sure` carries events, every one in order; `fast` carries kart states, where a late one is worth
// nothing. No server of ours is in it. Two machines find each other by a code each way - the host's
// offer, the guest's answer - which any way of passing a few words carries: the host's own app on
// the local network (electron/main.cjs), a message pasted into a chat, or a lobby service.
//
// A code holds only what a connection needs (addresses, a key's fingerprint, a password made for this
// one connection), and the description the browser wants is built here from those checked parts:
// nothing another machine wrote is handed on as it is.
const GATHER = 2500;                                 // ms to collect this machine's addresses
const CONNECT = 20000;                               // ms to get through, or it is given up
const QUIET = 20000;                                 // ms without a word: the other side is gone (one that loads a track can be busy for a while)
const PATIENCE = 600000;                             // ms a guest waits for the host to paste the reply
const KNOCK = 4000;                                  // ms between a waiting guest's knocks

const b64 = { to: (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), from: (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/')) };
const OK = { ufrag: /^[\w+/-]{4,256}$/, pwd: /^[\w+/-]{22,256}$/, print: /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, addr: /^[0-9a-fA-F:.]{3,45}$|^[0-9a-f-]{36}\.local$/ };

// a browser's description -> a code; kind: 'o' (an offer) or 'a' (an answer)
export function toCode(kind, sdp) {
  const one = (re) => sdp.match(re)?.[1];
  const cands = [...sdp.matchAll(/^a=candidate:\S+ 1 udp (\d+) (\S+) (\d+) typ (host|srflx|relay)/gim)].slice(0, 12)
    .map(([, pri, addr, port, typ]) => `${addr}|${port}|${typ[0]}|${pri}`);
  return `EK1${kind}.${b64.to([one(/^a=ice-ufrag:(\S+)/m), one(/^a=ice-pwd:(\S+)/m), one(/^a=fingerprint:sha-256 (\S+)/im)?.toUpperCase(), ...cands].join('\n'))}`;
}

// a code -> the description for the browser; throws in plain words when it is not one
export function fromCode(kind, code) {
  const m = /^\s*EK1([oa])\.([\w-]{40,4000})\s*$/.exec(code || '');
  if (!m) throw new Error('That is not an EverKart code (or not all of it was copied)');
  if (m[1] !== kind) throw new Error(kind === 'a' ? 'That is an invitation, not an answer to yours' : 'That is an answer, not an invitation');
  let parts;
  try { parts = b64.from(m[2]).split('\n'); } catch { throw new Error('That code is damaged: copy all of it again'); }
  const [ufrag, pwd, print, ...cands] = parts;
  if (!OK.ufrag.test(ufrag || '') || !OK.pwd.test(pwd || '') || !OK.print.test(print || '')) throw new Error('That code is damaged: copy all of it again');
  const lines = cands.slice(0, 12).map((c, i) => {
    const [addr, port, typ, pri] = c.split('|'), p = Number(port), r = Number(pri);
    const kindOf = { h: 'host', s: 'srflx', r: 'relay' }[typ];
    if (!OK.addr.test(addr || '') || !kindOf || !Number.isInteger(p) || p < 1 || p > 65535 || !Number.isInteger(r) || r < 0 || r > 4294967295) throw new Error('That code is damaged: copy all of it again');
    return `a=candidate:${i + 1} 1 udp ${r} ${addr} ${p} typ ${kindOf}${kindOf === 'host' ? '' : ' raddr 0.0.0.0 rport 0'}`;
  });
  return { type: kind === 'o' ? 'offer' : 'answer', sdp: ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', ...lines, 'a=end-of-candidates', `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`,
    `a=fingerprint:sha-256 ${print}`, `a=setup:${kind === 'o' ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', ''].join('\r\n') };
}

// What a race needs of a connection, whatever carries it (Peer below; Pipe, in a test):
//   send(text) every one arrives / fast(buffer) may be lost; on.open() .event(text) .state(buffer) .close(why)
export class Peer {
  // stun: servers that tell this machine its address on the internet (free, public; they see an
  // address and nothing of the game). None: the local network, or a machine with an open port
  constructor({ stun = [] } = {}) {
    this.on = {};
    this.open = this.gone = false;
    const pc = (this.pc = new RTCPeerConnection({ iceServers: stun.length ? [{ urls: stun }] : [] }));
    this.sure = pc.createDataChannel('sure', { negotiated: true, id: 0, ordered: true });
    this.quick = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    this.quick.binaryType = 'arraybuffer';
    const up = () => {
      if (this.open || this.gone || this.sure.readyState !== 'open' || this.quick.readyState !== 'open') return;
      this.open = true;
      clearTimeout(this.giveUp);
      clearInterval(this.knocking);
      this.knocking = null;
      this.heard = performance.now();
      this.watch = setInterval(() => { if (performance.now() - this.heard > QUIET) this.close('The connection was lost'); }, 1000);
      this.on.open?.();
    };
    this.sure.onopen = this.quick.onopen = up;
    this.sure.onmessage = (e) => { this.heard = performance.now(); this.on.event?.(e.data); };
    this.quick.onmessage = (e) => { this.heard = performance.now(); this.on.state?.(e.data); };
    this.sure.onclose = () => this.close('The other side left');
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' && !this.knocking) this.close(this.open ? 'The connection was lost' : 'The two machines could not reach each other'); };
  }

  async described() {                                // this machine's description, with its addresses in it
    const { pc } = this;
    if (pc.iceGatheringState !== 'complete') await new Promise((done) => {
      const t = setTimeout(done, GATHER);
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } });
    });
    return pc.localDescription.sdp;
  }

  wait() { this.giveUp = setTimeout(() => this.close('The two machines could not reach each other'), CONNECT); }

  // the host invites: offer() -> a code; accept(their answer's code)
  async offer() { await this.pc.setLocalDescription(await this.pc.createOffer()); return toCode('o', await this.described()); }
  async accept(code) { const d = fromCode('a', code); await this.pc.setRemoteDescription(d); this.wait(); }
  // the guest: answer(the invitation's code) -> the code to send back
  // patient: the code goes by hand, and the host may take minutes over it. Until then this side keeps
  // knocking at the host's addresses: the browser gives up after some 15 s, and a home router lets the
  // host's first word in only while something has just gone out to it
  async answer(code, { patient = false } = {}) {
    const offer = fromCode('o', code);
    await this.pc.setRemoteDescription(offer);
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    const back = toCode('a', await this.described());
    if (!patient) this.wait();
    else {
      const at = offer.sdp.match(/candidate:.*/g) ?? [];
      this.knocking = setInterval(() => { for (const candidate of at) this.pc.addIceCandidate({ candidate, sdpMid: '0' }).catch(() => {}); }, KNOCK);
      this.giveUp = setTimeout(() => this.close('Nobody took the reply'), PATIENCE);
    }
    return back;
  }

  send(text) { if (this.open && !this.gone) this.sure.send(text); }
  fast(buf) { if (this.open && !this.gone && this.quick.bufferedAmount < 16384) this.quick.send(buf); }   // (a full pipe: this one is skipped, the next is fresher)

  close(why = 'The other side left') {
    if (this.gone) return;
    this.gone = true;
    clearTimeout(this.giveUp);
    clearInterval(this.knocking);
    clearInterval(this.watch);
    this.pc.close();
    this.on.close?.(why);
  }
}

// Both ends of a connection inside one machine, as slow and as lossy as asked (seconds; a share of the
// kart states): how the rest is tested without a network. step(dt) carries what is on its way.
export function pipe({ delay = 0, jitter = 0, loss = 0, rnd = Math.random } = {}) {
  const ends = [{}, {}], way = [];
  let now = 0;
  ends.forEach((end, i) => {
    const to = ends[1 - i];
    let last = 0;                                    // (events keep their order, however the delay varies)
    const post = (kind, data, due) => way.push({ kind, data, due, to });
    Object.assign(end, {
      on: {}, open: true, gone: false, sent: 0,
      send(text) { if (!end.gone) post('event', text, (last = Math.max(last, now + delay + rnd() * jitter))); },
      fast(buf) { if (end.gone) return; end.sent += buf.byteLength; if (rnd() >= loss) post('state', buf.slice(0), now + delay + rnd() * jitter); },
      close(why = 'The other side left') { if (end.gone) return; end.gone = to.gone = true; end.on.close?.(why); to.on.close?.(why); },
    });
  });
  const step = (dt) => {
    now += dt;
    const due = way.filter((m) => m.due <= now).sort((a, b) => a.due - b.due);
    for (const m of due) { way.splice(way.indexOf(m), 1); if (!m.to.gone) m.to.on[m.kind]?.(m.data); }
  };
  return { a: ends[0], b: ends[1], step };
}

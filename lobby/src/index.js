// EverKart's meeting point on the internet (a Cloudflare Worker, free plan): rooms.js behind three
// addresses. What it costs, what it knows and how to run your own: README.md beside this folder.
//   GET  /rooms            the open rooms
//   POST /rooms/<id>       a guest's code -> { code, why }
//   GET  /host?key=<secret> (WebSocket)  a host and its room
import { DurableObject } from 'cloudflare:workers';
import { Rooms, household } from './rooms.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const ID = /^\/rooms\/([0-9a-f]{12})$/, KEY = /^[0-9a-f]{32}$/, LONGEST = 6000;

export class Hall extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = new Rooms(ctx);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));   // (answered while this object sleeps)
  }

  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url), address = request.headers.get('cf-connecting-ip');
    if (pathname === '/rooms') return json({ rooms: this.rooms.list() });
    if (pathname === '/host') {
      const why = this.rooms.refuse(address), [theirs, ours] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(ours, [household(address)]);
      if (why) ours.close(4000, why); else this.rooms.opened(ours, searchParams.get('key'));
      return new Response(null, { status: 101, webSocket: theirs });
    }
    return json(await this.rooms.knock(ID.exec(pathname)[1], address, await request.text()));
  }

  webSocketMessage(ws, raw) { this.rooms.heard(ws, raw); }
  webSocketClose(ws) { this.rooms.gone(ws); }
  webSocketError(ws) { this.rooms.gone(ws); }
}

// what is not one of the three addresses is turned away here, and wakes nothing
export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url), { method } = request;
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const ok = (method === 'GET' && (pathname === '/rooms' || (pathname === '/host' && KEY.test(searchParams.get('key') || '') && request.headers.get('upgrade') === 'websocket')))
      || (method === 'POST' && ID.test(pathname) && Number(request.headers.get('content-length') || LONGEST + 1) <= LONGEST);
    if (!ok) return json({ why: 'EverKart’s meeting point: nothing to see here' }, 404);
    return env.HALL.get(env.HALL.idFromName('hall')).fetch(request);
  },
};

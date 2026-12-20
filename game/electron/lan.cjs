// Finding a race on the local network: while this machine hosts one, its app answers here, and only
// here: a guest's app posts its connection code, the game (net/online.js) makes the reply, and from
// then on the two games talk directly. Nothing else is served, and only the local network is let in.
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');

const PORT = 47777, LIMIT = 6000, PER_MINUTE = 60;   // the door; the longest code; knocks a minute

// this network and no other: private, link-local and carrier / VPN ranges, and this machine itself
const near = new net.BlockList();
for (const [a, n] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16], ['127.0.0.0', 8], ['100.64.0.0', 10]]) near.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['fc00::', 7], ['fe80::', 10], ['::1', 128]]) near.addSubnet(a, n, 'ipv6');
const isNear = (ip) => { const a = String(ip).replace(/^::ffff:/i, '').replace(/%.*$/, ''), v = net.isIP(a); return v !== 0 && near.check(a, v === 4 ? 'ipv4' : 'ipv6'); };

function addresses() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal && isNear(i.address)).map((i) => i.address);
}

// ask(code) -> the reply's code, or null
function open(ask, { port = PORT, host = '0.0.0.0' } = {}) {
  let minute = 0, knocks = 0;
  const server = http.createServer((req, res) => {
    const end = (status, body = '') => { if (!res.headersSent) res.writeHead(status, { 'content-type': 'text/plain', connection: 'close' }); res.end(body); };
    const now = Math.floor(Date.now() / 60000);
    if (now !== minute) { minute = now; knocks = 0; }
    // (the header: a web page open in a browser cannot send it here without being asked first, and is refused)
    if (!isNear(req.socket.remoteAddress) || req.method !== 'POST' || req.url !== '/everkart/join' || req.headers['x-everkart'] !== '1') return end(404);
    if (++knocks > PER_MINUTE) return end(429);
    let body = '';
    req.setEncoding('latin1');
    req.on('data', (d) => { body += d; if (body.length > LIMIT) { end(413); req.destroy(); } });
    req.on('end', async () => { if (body.length > LIMIT) return; const code = await (async () => ask(body))().catch(() => null); end(code ? 200 : 403, code || ''); });
    return undefined;
  });
  server.requestTimeout = server.headersTimeout = 8000;
  server.maxConnections = 32;
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, host, () => ok(server)); });
}

// at a host's door: address as a person types it ("192.168.1.20", perhaps with a port)
function knock(address, code) {
  const m = /^\s*([0-9.]{7,15})(?::(\d{1,5}))?\s*$/.exec(String(address));
  if (!m || net.isIP(m[1]) !== 4 || !isNear(m[1]) || String(code).length > LIMIT) return Promise.resolve(null);
  return new Promise((ok) => {
    const req = http.request({ host: m[1], port: Number(m[2] || PORT), path: '/everkart/join', method: 'POST', timeout: 8000, headers: { 'x-everkart': '1', 'content-type': 'text/plain', 'content-length': Buffer.byteLength(code) } }, (res) => {
      let body = '';
      res.setEncoding('latin1');
      res.on('data', (d) => { body += d; if (body.length > LIMIT) req.destroy(); });
      res.on('end', () => ok(res.statusCode === 200 ? body : null));
      res.on('error', () => ok(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => ok(null));
    req.end(code);
  });
}

module.exports = { addresses, isNear, knock, open, PORT };

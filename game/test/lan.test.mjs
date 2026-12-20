// The host's door on the local network (electron/lan.cjs): who it answers, and what it turns away.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
const lan = createRequire(import.meta.url)('../electron/lan.cjs');

async function door(ask, f) {
  const server = await lan.open(ask, { port: 0, host: '127.0.0.1' });
  try { await f(server.address().port); } finally { server.close(); server.closeAllConnections(); }
}
const ask = (port, { method = 'POST', path = '/everkart/join', headers = { 'x-everkart': '1' }, body = '' } = {}) => new Promise((ok) => {
  const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, text: t })); res.on('error', () => ok({ status: 0 })); });
  req.on('error', () => ok({ status: 0 }));
  req.end(body);
});

test('a guest at the door gets the host’s reply', () => door(async (code) => `reply to ${code}`, async (port) => {
  assert.equal(await lan.knock(`127.0.0.1:${port}`, 'EK1o.abc'), 'reply to EK1o.abc');
  assert.equal(await lan.knock(` 127.0.0.1:${port} `, 'EK1o.abc'), 'reply to EK1o.abc', 'as a person types it');
}));

test('a host that says no, or breaks, is a no', async () => {
  await door(async () => null, async (port) => assert.equal(await lan.knock(`127.0.0.1:${port}`, 'x'), null));
  await door(() => { throw new Error('broken'); }, async (port) => assert.equal(await lan.knock(`127.0.0.1:${port}`, 'x'), null));
});

test('nothing but a join is answered', () => door(async () => 'yes', async (port) => {
  assert.equal((await ask(port, { method: 'GET' })).status, 404);
  assert.equal((await ask(port, { path: '/' })).status, 404);
  assert.equal((await ask(port, { headers: {} })).status, 404, 'a web page open in a browser');
  assert.equal((await ask(port)).text, 'yes');
}));

test('a flood is turned away: too long, too often', () => door(async () => 'yes', async (port) => {
  assert.notEqual((await ask(port, { body: 'x'.repeat(20000) })).status, 200);
  const all = [];
  for (let i = 0; i < 80; i++) all.push((await ask(port)).status);
  assert.ok(all.filter((s) => s === 200).length <= 60 && all.includes(429), JSON.stringify(all));
}));

test('only this network: no address beyond it is knocked at or let in', async () => {
  for (const a of ['192.168.1.20', '10.0.0.5', '172.20.1.1', '169.254.3.3', '::ffff:192.168.1.20', 'fe80::1%eth0', '::1']) assert.ok(lan.isNear(a), a);
  for (const a of ['8.8.8.8', '172.32.0.1', '192.169.0.1', '2606:4700::1', 'example.com', '', undefined]) assert.ok(!lan.isNear(a), String(a));
  for (const a of ['8.8.8.8', 'example.com', '192.168.1.20/path', '127.0.0.1:99999999', 'user@192.168.1.1']) assert.equal(await lan.knock(a, 'x'), null, a);
});

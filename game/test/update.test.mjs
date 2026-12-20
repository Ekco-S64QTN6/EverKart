// New versions (electron/update.cjs): a newer release found on "GitHub" (a server on this machine), drafts
// and older ones passed over, nothing when it cannot be reached, and a download kept only when it is the
// file the release describes. Electron is stood in for: its `net.fetch` is the same fetch as Node's.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'everkart-update-'));
require.cache[require.resolve('electron')] = { exports: {
  app: { isPackaged: false, getVersion: () => '0.3.0', getPath: () => temp, quit() {} },
  net: { fetch: (...a) => fetch(...a) },
} };
const update = require('../electron/update.cjs');

const SETUP = crypto.randomBytes(3 << 20);           // a 3 MB "Setup"
const DIGEST = `sha256:${crypto.createHash('sha256').update(SETUP).digest('hex')}`;
let release = null;
const server = http.createServer((q, r) => {
  if (q.url === '/latest') { r.writeHead(release ? 200 : 404, { 'content-type': 'application/json' }); r.end(JSON.stringify(release ?? {})); }
  else if (q.url === '/EverKart-Setup.exe') { r.writeHead(200); r.end(SETUP); }
  else { r.writeHead(404); r.end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const at = `http://127.0.0.1:${server.address().port}`;
process.env.EVERKART_UPDATES = `${at}/latest`;
test.after(() => { server.close(); fs.rmSync(temp, { recursive: true, force: true }); });

const make = (o = {}) => ({ tag_name: 'v0.4.0', html_url: 'https://github.com/x/releases/tag/v0.4.0', draft: false, prerelease: false,
  body: '## What is new\n\n- **Split screen** for [four](https://x)\n- Faster builds',
  assets: [{ name: 'EverKart-Setup.exe.sha256', size: 64, browser_download_url: `${at}/EverKart-Setup.exe.sha256` }, { name: 'EverKart-Setup.exe', size: SETUP.length, digest: DIGEST, browser_download_url: `${at}/EverKart-Setup.exe` }], ...o });

test('versions compare part by part', () => {
  assert.ok(update.newer('v0.3.1', '0.3.0'));
  assert.ok(update.newer('0.10.0', '0.9.9'));
  assert.ok(!update.newer('0.3.0', '0.3.0'));
  assert.ok(!update.newer('0.2.9', '0.3.0'));
});

test('a newer release is found, its notes as plain lines', async () => {
  release = make();
  const r = await update.check();
  assert.equal(r.version, '0.4.0');
  assert.deepEqual(r.notes, ['What is new', '', '• Split screen for four', '• Faster builds']);
  assert.equal(r.install, process.platform === 'win32');      // (it installs itself on Windows only)
});

test('drafts, pre-releases, the same version and an unreachable list are passed over', async () => {
  for (const o of [{ draft: true }, { prerelease: true }, { tag_name: 'v0.3.0' }]) {
    release = make(o);
    assert.equal(await update.check(), null, JSON.stringify(o));
  }
  release = null;
  assert.equal(await update.check(), null);
  process.env.EVERKART_UPDATES = 'http://127.0.0.1:9/latest';    // (nothing listens there)
  assert.equal(await update.check(), null);
  process.env.EVERKART_UPDATES = `${at}/latest`;
});

test('the download is kept when it is the file the release describes', async () => {
  release = make();
  await update.check();
  const seen = [];
  const file = await update.download((f) => seen.push(f));
  assert.ok(fs.readFileSync(file).equals(SETUP));
  assert.equal(seen.at(-1), 1);
  assert.ok(seen.length >= 3 && seen.every((f, i) => !i || f >= seen[i - 1]), 'progress only goes forward');
  fs.rmSync(file);
});

test('a download with another fingerprint or size is thrown away', async () => {
  for (const asset of [{ digest: `sha256:${'0'.repeat(64)}` }, { size: SETUP.length + 1 }]) {
    release = make({ assets: make().assets.map((a) => (a.name.endsWith('.exe') ? { ...a, ...asset } : a)) });
    await update.check();
    await assert.rejects(update.download(() => {}), /not the file it should be/);
    assert.deepEqual(fs.readdirSync(temp), [], 'nothing is left behind');
  }
});

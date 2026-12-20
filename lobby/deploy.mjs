// Puts the meeting point on your Cloudflare account and writes its address into the game
// (game/src/net/address.js). First time: `npx wrangler login`.     npm run deploy
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), file = path.join(here, '../game/src/net/address.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'everkart-')), out = path.join(dir, 'out.ndjson');
const run = spawnSync('npx', ['wrangler', 'deploy'], { cwd: here, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: out } });
const said = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
fs.rmSync(dir, { recursive: true });
const address = said.filter((e) => e.type === 'deploy').flatMap((e) => e.targets ?? []).find((t) => /^https:\/\/[\w.-]+$/.test(t));
if (run.status || !address) { console.error('\nNot deployed (see above).'); process.exit(1); }
const text = fs.readFileSync(file, 'utf8');
fs.writeFileSync(file, text.replace(/LOBBY = '[^']*'/, `LOBBY = '${address}'`));
const list = await fetch(`${address}/rooms`).then((r) => r.json()).catch((e) => ({ why: e.message }));
console.log(`\n${address} ${Array.isArray(list.rooms) ? 'answers' : `does not answer yet (${list.why}): a new address can take a minute`}.\nIt is in game/src/net/address.js now: rebuild the app (cd game && npm run dist).`);

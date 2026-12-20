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
// A new name takes a minute to exist, and a computer that asks for it too early remembers for a while that
// there is none. So ask the name servers over https first, and this computer only once they know it.
const soon = async (f) => { for (let k = 0; k < 40; k++) { const v = await f().catch(() => null); if (v) return v; if (!k) console.log('\nWaiting for the address ...'); await new Promise((r) => setTimeout(r, 3000)); } return null; };
const known = await soon(async () => (await (await fetch(`https://cloudflare-dns.com/dns-query?type=A&name=${new URL(address).hostname}`, { headers: { accept: 'application/dns-json' } })).json()).Answer?.length);
const answers = known && await soon(async () => Array.isArray((await (await fetch(`${address}/rooms`)).json()).rooms));
console.log(`\n${address} ${answers ? 'answers' : 'does not answer from here yet: open it with /rooms at its end in a few minutes'}.\nIt is in game/src/net/address.js now: rebuild the app (cd game && npm run dist).`);

// Verify every built PC has the real attachment points, then inspect hand poses in npcview.
// node game/tools/gear_check.mjs <outdir>  (dev server)
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { HOST, launch } from './browser.mjs';

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const dir = new URL('../public/npcs/', import.meta.url);
const files = fs.readdirSync(dir).filter((f) => /^pc_.*\.glb$/.test(f));
assert.ok(files.length);
for (const file of files) {
  const bytes = fs.readFileSync(new URL(file, dir));
  const scene = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  for (const grip of ['R_POINT_TRACK', 'L_POINT_TRACK', 'SHIELD_POINT_TRACK']) {
    const socket = scene.nodes.filter((n) => n.name?.endsWith(grip));
    if (grip === 'SHIELD_POINT_TRACK' && !socket.length && scene.nodes.some((n) => n.name === 'BAMFO_L_TRACK')) continue;
    assert.equal(socket.length, 1, file + ' ' + grip);
  }
}
console.log(files.length, 'models with all three attachment points');
const browser = await launch();
try {
  for (const [name, models, hold, clips] of [
    ['shields', 'HUM_a3,BAM_a3,DWF_a3,OGM_a3', 'R:IT1,S:IT200;R:IT84,S:IT214', 'P01,C05,C07'],
    ['dual', 'ELF_a2,HOM_a2,TRM_a2', 'R:IT42,L:IT5;R:IT20,L:IT22', 'L02,C02,C06'],
    ['heavy', 'BAM_a3,DWM_a3,HUF_a3', 'R:IT53;R:IT25;R:IT24', 'P01,C03,C04'],
    ['caster', 'HIF_a13,GNF_a12,ERM_a13', 'R:IT126;R:WIZSTAFF', 'P01,T04,T06'],
    ['trades', 'HUF_a1,DWM_a1', 'R:IT14;R:IT52;R:IT43', 'P01,C05,C04'],
    ['monk', 'HUM_a4', '', 'P01,C08,T08'],
    ['bow', 'ELM_a1,ELF_a2', 'L:IT4', 'P01,L02,C09'],
  ]) {
    const page = await browser.newPage();
    const query = new URLSearchParams({ models: models.split(',').map((m) => 'pc_' + m).join(','), hold, clips,
      yaw: '0,80', t: '0.25,0.6', s: '1.4', far: '2.75' });
    const errors = [];
    page.on('console', (m) => { if (/no bone|no item|no model/.test(m.text())) errors.push(m.text()); });
    await page.goto(`${HOST}/tools/npcview.html?${query}`);
    await page.waitForFunction(() => window.__done);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
    await page.close();
  }
} finally { await browser.close(); }
